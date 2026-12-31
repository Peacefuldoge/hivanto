import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {sessionFields,isWorkspaceSession} from '../sessions.mjs';
import {watchDirectory} from './pulse.mjs';

// Native conversation keys already include the client. A move between spaces
// carries only this local switch, never a subscription, destination or Dot grant.
const file=()=>join(dirname(watchDirectory('')),'conversations.sqlite');
const identity=run=>isWorkspaceSession(run.sessionId)?run.sessionId:sessionFields(run).sessionId;

function read(fn){
  const db=new DatabaseSync(file(),{readOnly:true});
  try{
    db.exec('PRAGMA busy_timeout=1000');
    return fn(db);
  }finally{db.close();}
}

export function watchDisabled(run){
  const id=identity(run)||(run.watchPendingUntil&&run.id);
  return !!id&&existsSync(file())&&read(db=>db.prepare('SELECT enabled FROM choices WHERE id=?').get(id)?.enabled===0);
}

export function disabledWorkspaceChats(){
  if(!existsSync(file()))return new Set();
  return read(db=>new Set(db.prepare("SELECT id FROM choices WHERE enabled=0 AND id GLOB 'workspace:*'").all().map(r=>r.id)));
}

function write(fn){
  mkdirSync(dirname(file()),{recursive:true,mode:0o700});
  const db=new DatabaseSync(file());
  try{
    db.exec(`PRAGMA busy_timeout=1500;
      CREATE TABLE IF NOT EXISTS choices(id TEXT PRIMARY KEY,enabled INTEGER,pending INTEGER,changed INTEGER);
      BEGIN IMMEDIATE`);
    const result=fn(db);
    db.exec('COMMIT');
    return result;
  }finally{db.close();}
}

export function rememberWatch(run,enabled){
  const id=identity(run);
  // Older clients may identify the conversation only after the start receipt.
  if(!id&&!run.projectId)return;
  write(db=>db.prepare('INSERT OR REPLACE INTO choices VALUES(?,?,?,?)')
    .run(id||run.id,Number(enabled),Number(!id),Date.now()));
}

// A pending choice is valid for the whole run, including slow discovery.
export function forgetPendingWatch(run){
  if(run.watchPendingUntil&&!run.sessionId&&existsSync(file()))
    write(db=>db.prepare('DELETE FROM choices WHERE id=? AND pending=1').run(run.id));
}

export function bindWatchChoice(run){
  const id=identity(run);
  if(!id||!existsSync(file()))return true;
  return write(db=>{
    const pending=db.prepare('DELETE FROM choices WHERE id=? AND pending=1 RETURNING *').get(run.id);
    if(pending)db.prepare(`INSERT INTO choices VALUES(?,?,0,?)
      ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled,changed=excluded.changed
      WHERE choices.changed<=excluded.changed`).run(id,pending.enabled,pending.changed);
    return db.prepare('SELECT enabled FROM choices WHERE id=?').get(id)?.enabled!==0;
  });
}
