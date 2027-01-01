// Read-only adapters for Kimi Code 2.x and OpenCode 2.x. Keep raw text out of
// discovery, history indexing and observation. Only an explicit chat read asks
// for user/assistant text, after matching the project and opaque session key.
import {lstatSync,readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {homedir} from 'node:os';
import {basename,dirname,isAbsolute,join,relative,resolve} from 'node:path';

export const kimiHome=()=>process.env.KIMI_CODE_HOME||join(homedir(),'.kimi-code');
export const openCodePath=(home=join(process.env.XDG_DATA_HOME||join(homedir(),'.local','share'),'opencode'))=>join(home,'opencode.db');
const limit=32*1024*1024;
const same=(root,path)=>typeof path==='string'&&isAbsolute(path)&&relative(root,path)==='';
const safe=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(value);
function file(path){
  const info=lstatSync(path,{throwIfNoEntry:false});
  if(info?.isFile()&&info.nlink===1)return info;
}
function read(path){
  if(file(path)?.size<=limit)return readFileSync(path,'utf8');
  return '';
}
function parse(value){try{return JSON.parse(value);}catch{return null;}}
function plain(value){
  if(typeof value==='string')return value;
  if(Array.isArray(value))return value.filter(p=>p?.type==='text'&&typeof p.text==='string').map(p=>p.text).join('\n');
  return '';
}
function addReceipt(row,tool,content,time){
  const data=parse(plain(content));
  if(!data||typeof data!=='object'||Array.isArray(data))return;
  // A real receipt can also carry prompts, summaries or private URIs. The
  // short-lived observer cache retains identity and timing fields only.
  const {lead,project,id,mode,contextKey}=data;
  row.receipts.push({tool,data:{lead,project,id,mode,contextKey},time,index:row.events.length});
}
function message(row,role,content,time){
  const text=plain(content).trim();
  if(text)row.messages.push({role,text,time});
}
function session(id,title){return {id,title,messages:[],receipts:[],events:[]};}

function kimiJournal(raw,row,{messages,observe,since=0}){
  const calls=new Map();
  for(const line of raw.split('\n')){
    if(!line||!messages&&!observe&&!line.includes('"tool.call"')&&!line.includes('"tool.result"'))continue;
    const r=parse(line);
    if(!r||r.agentId&&r.agentId!=='main')continue;
    const time=Number.isFinite(r.time)?r.time:0;
    if(time<since)continue;
    if(r.type==='context.append_loop_event'){
      const e=r.event;
      if(e?.type==='tool.call'&&e.toolCallId){
        const tool=/^mcp__hivantoji__(swarm_start|swarm_context|swarm_explore)$/.exec(e.name)?.[1];
        if(tool)calls.set(e.toolCallId,{tool,uuid:e.uuid});
        else calls.delete(e.toolCallId);
      }else if(e?.type==='tool.result'){
        const call=calls.get(e.toolCallId);
        calls.delete(e.toolCallId);
        if(call&&(!e.parentUuid||!call.uuid||e.parentUuid===call.uuid)&&!e.result?.isError)
          addReceipt(row,call.tool,e.result?.output,time);
      }else if(messages&&e?.type==='content.part'&&e.part?.type==='text')message(row,'assistant',e.part.text,time);
    }else if(messages&&r.type==='context.append_message'&&r.message?.role==='user'&&
      r.message.origin?.kind==='user')message(row,'user',r.message.content,time);
    else if(observe){
      if(r.type==='turn.ended')row.events.push({kind:'end',outcome:r.reason,time});
      else if(r.type==='usage.record'&&r.usageScope==='turn')row.events.push({kind:'usage',raw:r.usage,time});
      else if(safe(r.subagentId)){
        if(r.type==='subagent.spawned')row.events.push({kind:'spawn',child:r.subagentId,parent:r.parentAgentId||'main',time});
        else if(['subagent.completed','subagent.failed','subagent.cancelled'].includes(r.type))
          row.events.push({kind:'finish',child:r.subagentId,outcome:r.type.slice(9),raw:r.usage,time});
      }
    }
  }
  return row;
}

function* kimiSessions(options){
  const {root,home=kimiHome(),filter,scan=true,messages,observe,since=0,cache}=options;
  const base=resolve(home,'sessions');
  if(!lstatSync(base,{throwIfNoEntry:false})?.isDirectory())return;
  const index=new Map();
  for(const line of read(join(home,'session_index.jsonl')).split('\n')){
    const entry=parse(line);
    if(safe(entry?.sessionId))index.set(entry.sessionId,entry);
  }
  for(const entry of [...index.values()].reverse()){
    const {sessionId:id,sessionDir:dir}=entry;
    if(filter&&!filter(id)||!same(root,entry.workDir)&&!same(root,entry.projectRoot)||
      typeof dir!=='string'||!isAbsolute(dir)||basename(dir)!==id||!same(base,dirname(dirname(dir))))continue;
    try{
      const main=join(dir,'agents','main');
      if(![dirname(dir),dir,dirname(main),main].every(path=>lstatSync(path,{throwIfNoEntry:false})?.isDirectory()))continue;
      const state=parse(read(join(dir,'state.json')));
      if(state?.id&&state.id!==id||state?.cwd&&!same(entry.workDir,state.cwd))continue;
      // A replaceable title is the first user prompt. A fork inherits older
      // wire entries. Neither should surface as a new independent session.
      if(state?.forkedFrom&&!Number.isFinite(state.createdAt))continue;
      const cutoff=state?.forkedFrom?Math.max(since,state.createdAt):since;
      const row=session(id,observe||messages||state?.titleKind==='replaceable'?undefined:state?.title);
      if(scan||messages||observe){
        const path=join(main,'wire.jsonl'),info=file(path);
        if(!info||info.size>limit)continue;
        const stamp=info.size+':'+info.mtimeMs;
        const saved=cache?.get(id);
        if(saved?.stamp===stamp){if(saved.row)yield saved.row;continue;}
        if(!saved&&info.mtimeMs<since){cache?.set(id,{stamp});continue;}
        kimiJournal(readFileSync(path,'utf8'),row,{...options,since:cutoff});
        cache?.set(id,{stamp,row});
      }
      yield row;
    }catch{/* Rotated transcript or session still being created. */}
  }
}

function openCodeTool(part){
  const direct=/^hivantoji[._](swarm_start|swarm_context|swarm_explore)$/.exec(part.name);
  if(direct)return direct[1];
  // OpenCode 2.7 Code Mode places MCP results inside execute. Only the
  // runtime's successful tool metadata counts, never the JS input or text.
  const calls=part.state.metadata?.toolCalls;
  if(part.name==='execute'&&Array.isArray(calls)&&calls.length===1&&calls[0]?.status==='completed')
    return /^hivantoji\.(swarm_start|swarm_context|swarm_explore)$/.exec(calls[0].tool)?.[1];
}

const timing='time_busy,time_idle,idle_outcome';
const usage='tokens_input,tokens_output,tokens_cache_read,tokens_cache_write,tokens_reasoning';
function openCodeJournal(db,row,{messages,observe,since=0,managed,request}){
  if(messages){
    for(const r of db.prepare("SELECT time_created,data FROM session_message WHERE session_id=? AND type='user' AND length(data)<=2097152 ORDER BY seq").iterate(row.id)){
      message(row,'user',parse(r.data)?.text,r.time_created);
    }
  }
  if(!managed){
    const types=messages?"'tool','text'":"'tool'";
    const parts=db.prepare('SELECT p.type,p.data,p.time_created,p.time_updated FROM session_part p '+
      'JOIN session_message m ON m.id=p.message_id AND m.session_id=p.session_id '+
      "WHERE p.session_id=? AND m.type='assistant' AND p.type IN ("+types+') AND p.time_updated>=? '+
      'AND length(p.data)<=2097152 ORDER BY m.seq,p.ordinal');
    for(const p of parts.iterate(row.id,since)){
      const part=parse(p.data);
      if(p.type==='text')message(row,'assistant',part?.text,p.time_created);
      else if(part?.state?.status==='completed'&&!part.state.isError){
        const tool=openCodeTool(part);
        if(tool)addReceipt(row,tool,part.state.content,p.time_updated);
      }
    }
  }
  if(!observe)return;
  let from=since,until=Number.MAX_SAFE_INTEGER;
  if(!managed){
    const receipt=row.receipts.find(r=>r.tool==='swarm_start'&&r.data.id===request?.id);
    if(!receipt)return;
    from=receipt.time;
    const next=db.prepare("SELECT min(time_created) AS time FROM session_message WHERE session_id=? AND type='user' AND time_created>?").get(row.id,from);
    until=next.time??until;
    if(next.time)row.record.time_idle=null;
    for(const item of db.prepare("SELECT time_created,data FROM session_message WHERE session_id=? AND type='assistant' AND time_created>=? AND time_created<? AND length(data)<=2097152 ORDER BY seq").iterate(row.id,from,until)){
      const data=parse(item.data),tokens=data?.tokens;
      if(next.time&&data?.time?.completed&&data.finish!=='tool-calls'){
        row.record.time_idle=data.time.completed;
        row.record.time_busy=from;
        row.record.idle_outcome=data.finish==='stop'&&!data.error?'succeeded':'failed';
      }
      if(data?.time?.completed&&tokens)row.events.push({kind:'usage',time:item.time_created,raw:{
        tokens_input:tokens.input,tokens_output:tokens.output,tokens_cache_read:tokens.cache?.read,
        tokens_cache_write:tokens.cache?.write,tokens_reasoning:tokens.reasoning}});
    }
  }
  const queue=[row.id],seen=new Set(queue);
  const children=db.prepare('SELECT id,time_created,'+timing+','+usage+' FROM session_v2 '+
    'WHERE parent_id=? AND fork_session_id IS NULL AND time_created>=? AND time_created<? ORDER BY time_created,id LIMIT 9');
  for(const parent of queue){
    for(const child of children.iterate(parent,from,until)){
      if(!safe(child.id)||seen.has(child.id))continue;
      seen.add(child.id);
      row.events.push({kind:'spawn',parent,child:child.id,time:child.time_created,record:child});
      // Let the watcher surface the ninth member as an authorization error.
      if(queue.length>=9)return;
      queue.push(child.id);
    }
  }
}

function* openCodeSessions(options){
  const {root,home,filter,scan=true,messages,observe,since=0,sessionId}=options;
  const path=openCodePath(home);
  if(!file(path))return;
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=50');
    const query='SELECT id,directory,title,'+timing+' FROM session_v2 WHERE parent_id IS NULL AND fork_session_id IS NULL AND '+
      (sessionId?'id=?':'time_updated>=? ORDER BY time_updated DESC');
    for(const entry of db.prepare(query).iterate(sessionId||since)){
      if(!safe(entry.id)||!same(root,entry.directory)||filter&&!filter(entry.id))continue;
      const row=session(entry.id,entry.title);
      if(observe)row.record=entry;
      if(scan||messages||observe)openCodeJournal(db,row,options);
      yield row;
    }
  }finally{db.close();}
}

export function* clientSessions(options){
  try{
    if(options.lead==='kimi')yield* kimiSessions(options);
    if(options.lead==='opencode')yield* openCodeSessions(options);
  }catch{/* A missing, busy or incompatible client store is not evidence. */}
}
