import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {watchDirectory} from './pulse.mjs';
import {connect,tick} from './service.mjs';

const root=process.argv[2];
const lock=new DatabaseSync(join(watchDirectory(root),'worker.sqlite'));
let db;
try{
  // Cross-process lease; OS releases it on crash. Never lock the task store.
  try{lock.exec('BEGIN EXCLUSIVE');}
  catch(error){
    if(error.errcode!==5)throw error;
    await new Promise(resolve=>process.send('ready',resolve));
    process.exit(0);
  }
  db=connect(root);
  process.send('ready');
  let failures=0;
  while(true){
    try{
      if(!await tick(db,root)){
        // Serialize final idle check with new subscriptions.
        db.exec('BEGIN IMMEDIATE');
        const active=db.prepare("SELECT 1 FROM subscriptions WHERE active UNION ALL SELECT 1 FROM outbox WHERE state='queued' LIMIT 1").get();
        if(!active)lock.exec('COMMIT');
        db.exec('COMMIT');
        if(!active)break;
      }
      failures=0;
    }catch{if(++failures>=5)break;}
    await sleep(1000);
  }
}finally{db?.close();lock.close();}
