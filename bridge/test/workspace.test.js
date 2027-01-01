import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { beginDelivery, checkout, cleanWorktrees, managedWorktrees, restoreWorktree,
  resumeWorktree } from '../src/workspace.js';
import { registry } from '../src/worktree-store.js';

function fixture(t) {
  const parent = realpathSync.native(mkdtempSync(join(tmpdir(), 'hivantoji-tree-')));
  const prev = process.env.HIVANTOJI_HOME;
  process.env.HIVANTOJI_HOME = join(parent, 'private home');
  t.after(() => {
    if (prev === undefined) delete process.env.HIVANTOJI_HOME;
    else process.env.HIVANTOJI_HOME = prev;
    rmSync(parent, { recursive: true, force: true, maxRetries: 4 });
  });
  return function init(group = 'first') {
    const root = join(parent, group, 'same name');
    const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=', '-c', 'commit.gpgSign=false',
      '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', ...args],
      { windowsHide: true, encoding: 'utf8', stdio: 'pipe' }).trim();
    git('init', '-q', '-b', 'main', root);
    writeFileSync(join(root, 'tracked'), 'base');
    git('-C', root, 'add', 'tracked');
    git('-C', root, 'commit', '-qm', 'base');
    const base = git('-C', root, 'rev-parse', 'HEAD');
    const make = async (batch, id) => {
      const tree = await checkout(root, id, base, batch.batch);
      batch.track(id);
      return tree.cwd;
    };
    return { root, base, git, make };
  };
}
const id = '0123456789ab';

test('same-name repositories stay distinct, and active, paused and locked trees survive bulk cleanup', async t => {
  const init = fixture(t);
  const a = init(), b = init('second');
  const batch = await beginDelivery(a.root, 'run'), other = await beginDelivery(b.root, 'run');
  const cwd = await a.make(batch, id), second = await b.make(other, id);
  assert.notEqual(dirname(cwd), dirname(second));
  assert.equal((await cleanWorktrees(a.root, { id }))[0].action, 'skipped');
  await assert.rejects(beginDelivery(a.root, 'run'), /使用中/);
  await batch.finish('paused');
  assert.equal((await cleanWorktrees(a.root))[0].action, 'skipped');
  a.git('-C', a.root, 'worktree', 'lock', cwd);
  assert.match((await cleanWorktrees(a.root, { id }))[0].reason, /锁定/);
  a.git('-C', a.root, 'worktree', 'unlock', cwd);
  assert.equal((await cleanWorktrees(a.root, { id }))[0].action, 'removed');
  const resumed = await beginDelivery(a.root, 'run');
  assert.equal((await resumeWorktree(a.root, id, resumed, a.base)).cwd, cwd);
  assert.ok(existsSync(join(cwd, 'tracked')));
  assert.deepEqual(await resumed.finish('done'), { removed: 1, retained: 0 });
  assert.ok(existsSync(second));
  await other.finish('done');
});

test('expiry sweeps only old failed deliveries, preserving local files, paused runs and all branches', async t => {
  const { root, base, make, git } = fixture(t)();
  const ids = ['100000000000','200000000000','300000000000','400000000000','500000000000'];
  const failed = await beginDelivery(root, 'failed');
  const [old, dirty, recent, hidden] = await Promise.all(ids.slice(0, 4).map(key => make(failed, key)));
  writeFileSync(join(dirty, 'tracked'), 'local');
  git('-C', dirty, 'add', 'tracked');
  git('-C', hidden, 'update-index', '--assume-unchanged', 'tracked');
  writeFileSync(join(hidden, 'tracked'), 'not visible in git status');
  await failed.finish('failed');
  const paused = await beginDelivery(root, 'paused');
  const saved = await make(paused, ids[4]);
  await paused.finish('paused');
  assert.ok(existsSync(old));
  registry(root, db => db.prepare('UPDATE trees SET updatedAt=1 WHERE id<>?').run(ids[2]));
  await (await beginDelivery(root, 'next')).finish('done');
  assert.ok(!existsSync(old));
  assert.equal(readFileSync(join(dirty, 'tracked'), 'utf8'), 'local');
  assert.equal(readFileSync(join(hidden, 'tracked'), 'utf8'), 'not visible in git status');
  assert.ok(existsSync(recent) && existsSync(saved));
  assert.equal(git('-C', root, 'rev-parse', 'swarm/' + ids[0]), base);
  const resumed = await beginDelivery(root, 'failed');
  await assert.rejects(resumeWorktree(root, ids[0], resumed, 'a'.repeat(40)), /提交已移动/);
  assert.ok(!existsSync(old));
  assert.equal((await resumeWorktree(root, ids[0], resumed, base)).cwd, old);
  await resumed.finish('paused');
});

test('refuse changed branches, path traversal and replacement directories', async t => {
  const { root, git, make } = fixture(t)();
  const batch = await beginDelivery(root, 'run');
  const cwd = await make(batch, id);
  git('-C', cwd, 'switch', '-q', '-c', 'different');
  assert.deepEqual(await batch.finish('done'), { removed: 0, retained: 1 });
  assert.ok(existsSync(cwd));
  git('-C', cwd, 'switch', '-q', 'swarm/' + id);
  await cleanWorktrees(root, { id });
  await assert.rejects(restoreWorktree(root, '../main'), /编号/);
  writeFileSync(cwd, 'occupied');
  await assert.rejects(restoreWorktree(root, id), /EEXIST/);
  assert.equal(readFileSync(cwd, 'utf8'), 'occupied');
  assert.equal((await managedWorktrees(root))[0].status, 'removed');
});

test('concurrent checkouts for one repository survive a failed sibling and release the queue', async t => {
  const { root, base, git, make } = fixture(t)();
  const batch = await beginDelivery(root, 'parallel');
  const results = await Promise.allSettled([
    make(batch, '111111111111'),
    checkout(root, '222222222222', 'not-a-valid-base', batch.batch),
    make(batch, '333333333333'),
    make(batch, '444444444444'),
  ]);
  assert.deepEqual(results.map(r => r.status), ['fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
  for (const result of results.filter(r => r.status === 'fulfilled')) {
    assert.equal(git('-C', result.value, 'rev-parse', 'HEAD'), base);
  }
  assert.equal((await managedWorktrees(root)).length, 3);
  assert.deepEqual(await batch.finish('done'), { removed: 3, retained: 0 });
});
