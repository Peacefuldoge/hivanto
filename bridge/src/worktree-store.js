import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Two projects with the same basename must never share retention or restore state.
export function projectKey(project) {
  const name = basename(project).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
  return (name || 'repo') + '-' + createHash('sha256').update(project).digest('hex').slice(0, 16);
}

export function checkId(id) {
  if (typeof id !== 'string' || !/^[0-9a-f]{12}$/.test(id)) throw Error('工作树编号错误');
  return id;
}

export function directory(project, create = false) {
  let dir = resolve(process.env.HIVANTOJI_HOME || join(homedir(), '.hivantoji'));
  if (create) mkdirSync(dir, { recursive: true, mode: 0o700 });
  dir = realpathSync.native(dir);
  for (const part of ['worktrees', projectKey(project)]) {
    dir = join(dir, part);
    if (create) {
      try { mkdirSync(dir, { mode: 0o700 }); }
      catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    if (!lstatSync(dir).isDirectory() || relative(dir, realpathSync.native(dir)))
      throw Error('工作树存储目录不可使用链接');
  }
  return dir;
}

// Each transition is atomic across scheduler and CLI processes. Never hold a
// database write lock while waiting for Git, model output or a user's reply.
export function registry(project, fn, { create = false, readOnly = false } = {}) {
  const file = join(directory(project, create), 'worktrees.sqlite');
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw Error('工作树登记文件异常');
  if (!stat && !create) throw Error('找不到工作树登记文件');
  const db = new DatabaseSync(file, { readOnly });
  try {
    db.exec('PRAGMA busy_timeout=5000');
    if (!readOnly) db.exec('BEGIN IMMEDIATE');
    if (create) db.exec('CREATE TABLE IF NOT EXISTS trees (id TEXT PRIMARY KEY, batch TEXT, status TEXT, updatedAt INTEGER, pid INTEGER)');
    const result = fn(db, dirname(file));
    if (!readOnly) db.exec('COMMIT');
    return result;
  } finally { db.close(); }
}

export function entry(dir, row) {
  const { id, updatedAt } = row;
  let { status } = row;
  if (status === 'running' && row.pid > 0) {
    // Treat an interrupted process as paused. Never expire a crash on a timer.
    try { process.kill(row.pid, 0); }
    catch (e) { if (e.code === 'ESRCH') status = 'paused'; }
  }
  return { id, branch: 'swarm/' + checkId(id), cwd: join(dir, id), status, updatedAt };
}

export function register(project, id, batch) {
  registry(project, db => db.prepare("INSERT INTO trees VALUES (?, ?, 'running', ?, ?)")
    .run(checkId(id), batch, Date.now(), process.pid), { create: true });
}

export function setStatus(db, id, status, at = Date.now()) {
  db.prepare('UPDATE trees SET status=?, updatedAt=?, pid=? WHERE id=?')
    .run(status, at, status === 'running' ? process.pid : null, checkId(id));
}

export function claim(project, id, accept) {
  return registry(project, (db, dir) => {
    const row = db.prepare('SELECT * FROM trees WHERE id=?').get(checkId(id));
    if (!row) throw Error('找不到受管工作树');
    const tree = entry(dir, row);
    if (tree.status === 'running' || !accept(tree, row)) throw Error('工作树使用中或状态已变化');
    setStatus(db, id, 'running');
    return tree;
  });
}
