import {bindInbox} from './guard.mjs';
import {pulses} from './watch/pulse.mjs';
import {resources} from './resources.mjs';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,existsSync} from 'node:fs';
import {dirname} from 'node:path';

// A status read may probe the existing SQLite lock without becoming an
// owner or creating a file. The explicit recovery action must lock again.
export function schedulerIdle(file){
  const path=file+'.owner.sqlite';
  if(!existsSync(path))return true;
  let db;
  try{
    db=new DatabaseSync(path,{readOnly:true});
    db.prepare('SELECT count(*) FROM sqlite_schema').get();
    return true;
  }catch{return false;}
  finally{db?.close();}
}

// Only one scheduler may recover work. Bridge processes can still append
// public projections to a separate table without taking the scheduler lock.
export function store(file=':memory:',scope){
  if(file!==':memory:') mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const owner=new DatabaseSync(file===':memory:'?file:file+'.owner.sqlite');
  const pulse=pulses();
  let db;
  function close(){pulse.close();db?.close();owner.close();}
  try {
    owner.exec('PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE');
    db=new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout=2500; PRAGMA synchronous=FULL; '+
      'CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, data TEXT NOT NULL); '+
      'CREATE TABLE IF NOT EXISTS bridge_runs(id TEXT PRIMARY KEY, data TEXT NOT NULL)');
    const put=db.prepare('INSERT INTO tasks VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data');
    const get=db.prepare('SELECT data FROM tasks WHERE id=?');
    const external=db.prepare('SELECT data FROM bridge_runs WHERE id=?');
    const list=db.prepare("SELECT id,json_extract(data,'$.run.start') AS start,json_extract(data,'$.run.status') AS status,substr(json_extract(data,'$.goal'),1,48) AS title FROM tasks "+
      "UNION ALL SELECT 'bridge-'||id,json_extract(data,'$.start'),'archive','Bridge · '||json_extract(data,'$.title') FROM bridge_runs ORDER BY start DESC");
    function save(state){
      if(state.run.projectId){
        const {total,partial}=resources(state);
        state.run.sessionUsage={total,partial};
      }
      if(file!==':memory:'){bindInbox(state.run,db);pulse.update(state);}
      return put.run(state.run.id,JSON.stringify(state));
    }
    function read(id){
      if(typeof id!=='string')return null;
      if(!id.startsWith('bridge-'))return JSON.parse(get.get(id)?.data??'null');
      const run=JSON.parse(external.get(id.slice(7))?.data??'null');
      if(!run)return null;
      return {archive:true,run:{...run,id,result:'Bridge 只读快照 · '+run.title+' · '+run.status}};
    }
    // Existing schedulers recover their checkpoints on boot. A project browser
    // must never recover unrelated jobs when starting a new one, even in the
    // same project. The only recovery candidate is the explicitly chosen id.
    let candidates=[];
    if(!scope)candidates=list.all();
    else if(scope.recover)candidates=db.prepare(`SELECT id,'running' AS status FROM tasks
      WHERE id=? AND json_valid(data) AND json_extract(data,'$.root')=? AND json_extract(data,'$.run.id')=id
      AND json_extract(data,'$.run.status')='running'`).all(scope.recover,scope.root);
    for(const {id,status} of candidates){
      if(status!=='running')continue;
      const state=read(id);
      if(state.run.guard){
        state.run.needsInput=false;
        state.run.guard.pending=[];
        if(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='decisions'").get())
          db.prepare('DELETE FROM decisions WHERE epoch=?').run(state.run.guard.epoch);
      }
      if(state.kind==='observation'||state.kind==='discussion'&&!state.run.guard){
        Object.assign(state.run,{status:'stop',end:Date.now(),result:'原生或讨论会话断开，记录仅供回放'});
        save(state);
        continue;
      }
      if(state.kind==='code'){
        Object.assign(state.run,{kind:'code',status:state.schema===4?'paused':'failed',end:Date.now(),
          result:state.schema===4?'代码任务中断，可从最近检查点继续 · '+id:'旧版任务仅可回放'});
        save(state);
        continue;
      }
      Object.assign(state.run,{status:'paused',end:Date.now(),result:'上次运行中断，继续时可能重发未确认的请求。'});
      save(state);
    }
    return {save,read,list:()=>list.all(),close};
  } catch(e){close();throw e;}
}
