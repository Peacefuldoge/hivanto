import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {dirname} from 'node:path';
import {existsSync,mkdirSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {discoverSession} from './session-discovery.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,24);
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const validSession=/^(codex|antigravity|deepseek|workbuddy|claude|kimi|opencode):[a-f0-9]{24}$/;
export const sessionKey=(lead,native)=>lead+':'+hash(native);
export const projectId=root=>hash(process.platform==='win32'?root.toLowerCase():root);

// Only opaque identities and provenance go to the dashboard, never the digest text.
export function sessionFields(run){
  const fields={};
  if(/^[a-f0-9]{24}$/.test(run.projectId))fields.projectId=run.projectId;
  if(run.inheritanceRequested===true||run.inheritanceRequested===1)fields.inheritanceRequested=true;
  if(validSession.test(run.sessionId)){
    fields.sessionId=run.sessionId;
    for(const key of ['previousRunId','inheritedFrom'])if(uuid.test(run[key]))fields[key]=run[key];
  }
  return fields;
}

export const sessionColumns=`
  json_extract(data,'$.run.sessionId') AS sessionId,
  json_extract(data,'$.run.end') AS end,
  json_extract(data,'$.run.events[#-1].t') AS activity,
  json_extract(data,'$.run.sessionUsage.total') AS tokens,
  json_extract(data,'$.run.sessionUsage.partial') AS partial`;

// Data for all rows comes from persisted counters, never from a provider query.
export const isWorkspaceSession=id=>typeof id==='string'&&/^workspace:[a-f0-9]{24}$/.test(id);
export function aggregate(rows){
  const groups=new Map(),now=Date.now();
  for(const row of rows){
    if(!validSession.test(row.sessionId)&&!isWorkspaceSession(row.sessionId))continue;
    const key=row.sessionId;
    if(!groups.has(key))groups.set(key,{batches:0,tokens:0,measured:0,partial:false,durationMs:0});
    const s=groups.get(key);
    s.batches++;
    s.durationMs+=Math.max(0,(row.end??(row.status==='running'?now:row.start))-row.start);
    if(Number.isSafeInteger(row.tokens)&&row.tokens>=0){s.tokens+=row.tokens;s.measured++;}
    else s.partial=true;
    if(row.partial)s.partial=true;
    row.sessionStats=s;
    s.currentId??=row.id; // caller provides descending activity order
  }
  return rows;
}

// The caller has already checked the exact root, scope, lead and scheduler limit.
// Never replay a transcript, raw diff, failed output, tool calls or authorizations.
function digest(state,scrub){
  const {run,goal,checks,commits,target}=state;
  const text=(value,n)=>scrub(String(value??''),n).slice(0,n);
  const result={runId:run.id,mode:run.mode,goal:text(goal,240),
    summary:text(state.handover||run.result,600)};
  if(state.kind==='code'){
    const last=checks?.at(-1);
    if(/^swarm\/[a-f0-9]{12}$/.test(target))result.branch=target;
    result.commits=(commits??[]).map(c=>c.sha).filter(s=>/^[a-f0-9]{40,64}$/.test(s)).slice(-8);
    if(last)result.validation={passed:last.test?.passed===true,approved:last.review?.approved===true};
  }
  return result;
}

export function sessionManager({root,file,lead},rt,authorized,notify){
  const project=projectId(root),keys=new Map(),pending=new Set();
  let closed=false;
  const lookup=rt.discoverSession||discoverSession;
  function issue(tool,owner){
    if(keys.size>=32)keys.delete(keys.keys().next().value);
    const contextKey=randomUUID();
    keys.set(contextKey,{id:contextKey,start:Date.now(),tool,owner});
    return {contextKey,lead,project:root};
  }
  async function identify(ticket){
    if(ticket.owner)return ticket.owner;
    try{
      const native=await lookup({...ticket,root,lead});
      if(native)return sessionKey(lead,native);
    }catch{/* A missing or unreadable log never implies a match. */}
  }
  function previous(sessionId,exclude){
    if(file===':memory:'||!existsSync(file))return;
    const db=new DatabaseSync(file,{readOnly:true});
    try{
      if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='tasks'").get())return;
      const rows=db.prepare(`SELECT id,data FROM tasks WHERE json_valid(data)
        AND json_extract(data,'$.run.sessionId')=? AND json_extract(data,'$.run.projectId')=?
        AND rowid<coalesce((SELECT rowid FROM tasks WHERE id=?),9223372036854775807)
        ORDER BY rowid DESC`).iterate(sessionId,project,exclude);
      for(const {id,data} of rows){
        const state=JSON.parse(data);
        if(uuid.test(id)&&state.run.id===id&&authorized(state))return state;
      }
    }finally{db.close();}
  }
  async function prepare({contextKey,inherit}){
    const fields={projectId:project,...(inherit===true?{inheritanceRequested:true}:{})};
    function unbound(){
      if(file!==':memory:')fields.watchPendingUntil=Date.now()+90000;
      return {fields};
    }
    if(!contextKey)return unbound();
    const ticket=keys.get(contextKey);
    keys.delete(contextKey);
    if(!ticket||Date.now()-ticket.start>900000)throw Error('对话凭据无效或已使用，请重新调用 swarm_context 或 swarm_explore');
    const until=Date.now()+3500;
    do{
      const sessionId=await identify(ticket);
      if(sessionId){
        fields.sessionId=sessionId;
        const prior=previous(sessionId,'');
        if(ticket.route){
          if((prior?.run.id||'')!==ticket.route.id||!active(sessionId,ticket.route.id,'query'))
            throw Error('对话批次已变化，请重新判断任务');
          inherit=ticket.route.inherit&&inherit!==false;
          if(inherit)fields.inheritanceRequested=true;
          else delete fields.inheritanceRequested;
        }
        if(prior)fields.previousRunId=prior.run.id;
        if(inherit===true&&prior?.run.status==='done'){
          fields.inheritedFrom=prior.run.id;
          return {fields,context:digest(prior,rt.scrub)};
        }
        return {fields};
      }
      await sleep(180);
    }while(Date.now()<until);
    return unbound();
  }
  // Older clients have no preflight. Match the exact start receipt after it is
  // written. A late match groups the run but cannot retroactively inject context.
  function follow(state,fields,finished,cancelled){
    if(fields.sessionId||file===':memory:')return;
    const {id,start,mode}=state.run;
    const slowAfter=fields.watchPendingUntil;
    let ended=false;
    const tick=async()=>{
      pending.delete(timer);
      if(closed||ended)return;
      try{
        // A manual override can arrive via another process or during the log read.
        if(cancelled(id))return;
        const sessionId=await identify({id,start,mode,tool:'swarm_start'});
        if(closed||ended||cancelled(id))return;
        if(sessionId){
          const prior=previous(sessionId,id);
          const link={sessionId,watchPendingUntil:null,...(prior?{previousRunId:prior.run.id}:{})};
          const db=new DatabaseSync(file);
          try{
            const updated=db.prepare(`UPDATE tasks SET data=json_patch(data,?) WHERE id=?
              AND json_extract(data,'$.run.projectId')=? AND json_extract(data,'$.run.sessionId') IS NULL
              AND json_extract(data,'$.run.status')='running' AND json_extract(data,'$.run.executionId')=?`)
              .run(JSON.stringify({run:link}),id,project,state.run.executionId);
            if(!updated.changes)return;
          }finally{db.close();}
          Object.assign(fields,link);
          Object.assign(state.run,link);
          notify(state);
          return;
        }
      }catch{/* Logs or archive may still be busy. */}
      if(!closed&&!ended){
        timer=setTimeout(tick,Date.now()>=slowAfter?15000:1250).unref();
        pending.add(timer);
      }
    };
    let timer=setTimeout(tick,300).unref();
    pending.add(timer);
    const stop=()=>{ended=true;clearTimeout(timer);pending.delete(timer);};
    finished.then(stop,stop);
  }
  // Exiting suppresses routing until explicit activation or another launch.
  function active(session,id,intent){
    mkdirSync(dirname(file),{recursive:true,mode:0o700});
    const db=new DatabaseSync(file);
    try{
      db.exec('PRAGMA busy_timeout=2500; CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS chat_modes(chat TEXT PRIMARY KEY, stoppedAt TEXT)');
      const key=project+'/'+session;
      if(intent==='exit'||intent==='activate')
        db.prepare('INSERT OR REPLACE INTO chat_modes VALUES(?,?)').run(key,intent==='exit'?id:null);
      const row=db.prepare('SELECT stoppedAt FROM chat_modes WHERE chat=?').get(key);
      return row?row.stoppedAt!==id:!!id;
    }finally{db.close();}
  }
  async function turn({intent,contextKey,update},append){
    const {fields}=await prepare({contextKey});
    if(!fields.sessionId||file===':memory:')return {action:'unverified'};
    const prior=previous(fields.sessionId,'');
    const id=prior?.run.id||'';
    if(!active(fields.sessionId,id,intent))return {action:'inactive'};
    if(intent==='activate'||intent==='query')return {action:'active',id:id||undefined,phase:prior?.run.status};
    if(prior?.run.status==='running'){
      if(intent!=='continue'||!update?.trim()||update.length>1000)return {action:'wait',id};
      return {action:append(id,update.trim())?'appended':'wait',id};
    }
    const inherit=intent==='continue'&&prior?.run.status==='done';
    const settings=prior?.run.preferences??{mode:prior?.run.mode||'solo'};
    const receipt=issue('swarm_context',fields.sessionId);
    keys.get(receipt.contextKey).route={id,inherit};
    return {action:'start',previousRunId:id||undefined,inherit,settings,...receipt};
  }
  return {issue,prepare,turn,follow,close(){closed=true;for(const timer of pending)clearTimeout(timer);pending.clear();keys.clear();}};
}
