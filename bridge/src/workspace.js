import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { lstat, mkdir, readFile, realpath, rmdir } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { locate } from './config.js';
import { checkId, claim, directory, entry, register, registry, setStatus } from './worktree-store.js';

const exec = promisify(execFile);
async function git(cwd, args) {
  const bin = locate('git');
  if (!bin) throw new Error('找不到 Git，无法创建独立工作树');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
  env.GIT_TERMINAL_PROMPT = '0';
  env.GIT_OPTIONAL_LOCKS = '0';
  const result = await exec(bin, ['-c', 'core.hooksPath=', '-c', 'core.fsmonitor=false',
    '-c', 'submodule.recurse=false', ...args], {
    cwd, env, windowsHide: true, timeout: 30000, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  });
  return result.stdout.trimEnd();
}

export async function gitBase(project, strict = false) {
  try {
    const top = await realpath(await git(project, ['rev-parse', '--show-toplevel']));
    if (top !== (await realpath(project))) return null;
    return await git(project, ['rev-parse', '--verify', 'HEAD^{commit}']);
  } catch (e) {
    if (strict) throw e;
    return null;
  }
}

// Concurrent Git processes can see a sibling worktree before its commondir
// file is written. Serialize creation per canonical project in this process.
// Keep the reservation, branch checks and cleanup inside the same turn.
const additions = new Map();
async function add(project, id, base) {
  const prior = additions.get(project);
  const { promise, resolve: release } = Promise.withResolvers();
  additions.set(project, promise);
  try {
    await prior;
    return await createWorktree(project, id, base);
  } finally {
    release();
    if (additions.get(project) === promise) additions.delete(project);
  }
}

async function createWorktree(project, id, base) {
  const branch = 'swarm/' + checkId(id);
  const cwd = join(directory(project, true), id);
  // Never let Git reuse an existing directory, even if it looks empty.
  await mkdir(cwd, { mode: 0o700 });
  try {
    await git(project, ['worktree', 'add', '-q', ...(base ? ['-b', branch, cwd, base] : [cwd, branch])]);
  } catch (e) {
    await rmdir(cwd).catch(() => {}); // Empty reservation only.
    throw e;
  }
  return { cwd, branch };
}

export async function checkout(root, id, base, batch = null) {
  if (!base) throw Error('独立工作树需要从带有提交的 Git 仓库根目录启动。');
  const project = await realpath(root);
  const tree = await add(project, id, base);
  register(project, id, batch);
  return tree;
}

const legacy = (project, id) => join(dirname(project), basename(project) + '.swarm-' + checkId(id));

// Older checkpoints are allowed to resume at the original sibling location.
// They never enter the cleanup registry.
export async function verifyWorktree(root, task) {
  const project = await realpath(root);
  const { id, cwd, branch } = task;
  const invalid = () => Error('工作树位置或分支已改变，已停止派发，请核对后重试');
  if ((cwd !== legacy(project, id) && cwd !== join(directory(project), id)) ||
      branch !== 'swarm/' + id || (await realpath(cwd)) !== cwd ||
      !(await lstat(join(cwd, '.git'))).isFile()) throw invalid();
  const common = async dir => realpath(await git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']));
  if (await git(cwd, ['symbolic-ref', 'HEAD']) !== 'refs/heads/' + branch ||
      !(await gitBase(cwd)) || (await common(cwd)) !== (await common(project))) throw invalid();
}

export async function managedWorktrees(root, id) {
  const project = await realpath(root);
  try {
    await lstat(join(directory(project), 'worktrees.sqlite'));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  return registry(project, (db, dir) => {
    const rows = id === undefined ? db.prepare('SELECT * FROM trees ORDER BY updatedAt, id').all()
      : db.prepare('SELECT * FROM trees WHERE id=?').all(checkId(id));
    return rows.map(row => entry(dir, row));
  }, { readOnly: true });
}

export function finishBridgeTasks(root, tasks) {
  registry(realpathSync.native(root), db => {
    for (const { id, status } of tasks) {
      setStatus(db, id, status === 'succeeded' ? 'done' : status === 'cancelled' ? 'stop' : 'failed');
    }
  });
}

export async function finishWorktree(root, id, status) {
  const project = await realpath(root);
  registry(project, db => setStatus(db, id, status));
}

// A manual restore follows the current local branch. A scheduler resume must
// additionally match the exact commit saved in the checkpoint.
async function recreate(project, tree, head) {
  const sha = await git(project, ['rev-parse', '--verify', 'refs/heads/' + tree.branch]);
  if (head && sha !== head) throw Error('工作树提交已移动，已停止恢复');
  await add(project, tree.id);
  await verifyWorktree(project, tree);
}

export async function restoreWorktree(root, id) {
  const project = await realpath(root);
  const tree = claim(project, id, t => t.status === 'removed');
  try {
    await recreate(project, tree);
  } catch (e) {
    await finishWorktree(project, id, 'removed');
    throw e;
  }
  await finishWorktree(project, id, 'restored');
  return { ...tree, status: 'restored', updatedAt: Date.now() };
}

export async function resumeWorktree(root, id, lifecycle, head) {
  const project = await realpath(root);
  const branch = 'swarm/' + checkId(id);
  if (lifecycle?.owns(id)) return { cwd: join(directory(project), id), branch };
  const [tree] = await managedWorktrees(project, id);
  if (!tree) {
    const old = legacy(project, id);
    const existing = await lstat(old).catch(e => { if (e.code !== 'ENOENT') throw e; });
    if (existing || !lifecycle || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head))
      return { cwd: old, branch };
    // A user may already have removed a pre-registry checkout. Resume only
    // an exact checkpoint on its original local branch. Git refuses a second
    // checkout if the tree moved, is locked, or is still registered elsewhere.
    const cwd = join(directory(project, true), id);
    await recreate(project, { id, branch, cwd }, head);
    register(project, id, lifecycle.batch);
    lifecycle.track(id);
    return { cwd, branch };
  }
  const claimed = claim(project, id, (_, row) => row.batch === (lifecycle?.batch ?? null));
  try {
    if (claimed.status === 'removed') await recreate(project, claimed, head);
    lifecycle?.track(id);
    return { cwd: claimed.cwd, branch };
  } catch (e) {
    await finishWorktree(project, id, claimed.status);
    throw e;
  }
}

async function unsafeReason(project, tree) {
  const { cwd, branch } = tree;
  await verifyWorktree(project, tree);
  // Require the reverse registration too. An edited .git marker must not
  // redirect removal to a different checkout in the same repository.
  const admin = await realpath(await git(cwd, ['rev-parse', '--absolute-git-dir']));
  const marker = (await readFile(join(admin, 'gitdir'), 'utf8')).trimEnd();
  if (relative(join(cwd, '.git'), resolve(admin, marker))) return '工作树登记不匹配';
  const listing = await git(project, ['worktree', 'list', '--porcelain', '-z']);
  const record = listing.split('\0\0').map(r => r.split('\0')).find(lines =>
    lines[0].startsWith('worktree ') && !relative(cwd, lines[0].slice(9)));
  if (!record?.includes('branch refs/heads/' + branch)) return '工作树登记不匹配';
  if (record.some(s => /^locked(?: |$)/.test(s))) return '工作树已锁定';
  for (const state of ['index.lock', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer', 'BISECT_START']) {
    if (await lstat(join(admin, state)).catch(e => { if (e.code !== 'ENOENT') throw e; }))
      return 'Git 操作尚未完成';
  }
  if ((await git(cwd, ['ls-files', '-v', '-z'])).split('\0').some(s => s && !s.startsWith('H ')))
    return '索引中存在跳过检查的文件';
  if (await git(cwd, ['status', '--porcelain', '--ignored', '--untracked-files=all', '--ignore-submodules=none']))
    return '有未提交、未跟踪或被忽略的文件';
  return null;
}

async function remove(project, tree, { dryRun, explicit, expired } = {}) {
  const { id, branch, status, updatedAt } = tree;
  const skip = reason => ({ id, branch, action: 'skipped', reason });
  if (status === 'running') return skip('工作树使用中');
  if (status === 'removed') return skip('已回收');
  if (status === 'paused' && !explicit) return skip('已暂停');
  if (!['done', 'failed', 'stop', 'paused', 'restored'].includes(status)) return skip('未知状态');
  let reserved = false, removed = false;
  try {
    if (!dryRun) {
      claim(project, id, t => t.status === status && t.updatedAt === updatedAt);
      reserved = true;
    }
    const reason = await unsafeReason(project, tree);
    if (reason) return skip(reason);
    if (dryRun) return { id, branch, action: 'would-remove' };
    // Git performs its own final clean/lock check. Never --force or prune.
    await git(project, ['worktree', 'remove', '--', tree.cwd]);
    removed = true;
    return { id, branch, action: 'removed' };
  } catch {
    return skip('工作树状态变化、校验失败或 Git 拒绝移除');
  } finally {
    if (reserved) registry(project, db => setStatus(db, id, removed ? 'removed' : status,
      removed || expired ? Date.now() : updatedAt));
  }
}

export async function cleanWorktrees(root, { id, dryRun = false } = {}) {
  const project = await realpath(root);
  if (id !== undefined) checkId(id);
  const rows = await managedWorktrees(project, id);
  if (id && !rows.length) throw Error('找不到受管工作树');
  const results = [];
  for (const tree of rows) results.push(await remove(project, tree, { dryRun, explicit: !!id }));
  return results;
}

const retention = 7 * 24 * 60 * 60 * 1000;
export async function beginDelivery(root, batch) {
  const project = await realpath(root);
  if (!batch || typeof batch !== 'string') throw Error('缺少交付批次');
  // Reserve all existing members, including previous candidates and workers
  // deferred by the planner, before considering expiry in other batches.
  const ids = registry(project, (db, dir) => {
    const rows = db.prepare("SELECT * FROM trees WHERE batch=? AND status!='removed'").all(batch);
    for (const row of rows) {
      if (entry(dir, row).status === 'running') throw Error('工作树仍在使用中');
      setStatus(db, row.id, 'running');
    }
    return new Set(rows.map(r => r.id));
  }, { create: true });
  return {
    batch,
    owns: id => ids.has(id),
    track: id => ids.add(id),
    async finish(status) {
      const rows = registry(project, (db, dir) => {
        for (const id of ids) setStatus(db, id, status);
        // Bound maintenance work so an old backlog cannot delay every new delivery.
        const expired = db.prepare("SELECT * FROM trees WHERE batch<>? AND status IN ('failed','stop') AND updatedAt<=? ORDER BY updatedAt LIMIT 8")
          .all(batch, Date.now() - retention);
        const own = status === 'done' ? db.prepare("SELECT * FROM trees WHERE batch=? AND status='done'").all(batch) : [];
        return [...own, ...expired].map(row => entry(dir, row));
      });
      let removed = 0;
      for (const tree of rows) {
        const own = ids.has(tree.id);
        const result = await remove(project, tree, { expired: !own });
        if (own && result.action === 'removed') removed++;
      }
      return { removed, retained: ids.size - removed };
    },
  };
}
