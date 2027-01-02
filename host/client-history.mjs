// Read-only adapters for Claude Code, Kimi Code 2.x and OpenCode 2.x. Keep raw text out of
// discovery, history indexing and observation. Only an explicit chat read asks
// for user/assistant text, after matching the project and opaque session key.
import {lstatSync,readdirSync,readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {homedir} from 'node:os';
import {basename,dirname,isAbsolute,join,relative,resolve} from 'node:path';

export const kimiHome=()=>process.env.KIMI_CODE_HOME||join(homedir(),'.kimi-code');
export const claudeHome=()=>process.env.CLAUDE_CONFIG_DIR||join(homedir(),'.claude');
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

// Claude Code derives the folder from the project path. Different paths can
// share one, so every session must also name this project as its first cwd.
function claudeDirs(home,root){
  const base=join(home,'projects'),slug=root.replace(/[^a-zA-Z0-9]/g,'-').toLowerCase();
  if(!lstatSync(base,{throwIfNoEntry:false})?.isDirectory())return [];
  return readdirSync(base,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name).filter(name=>{
    const key=name.toLowerCase();
    return key===slug||slug.length>200&&key.startsWith(slug.slice(0,200));
  }).map(name=>join(base,name));
}
const claudeRows=(raw,since)=>raw.split('\n').flatMap(line=>{
  const r=line&&parse(line);
  return r&&!(Date.parse(r.timestamp)<since)?[r]:[];
});
function claudeMembers(dir){
  const base=join(dir,'subagents'),members=new Map();
  if(!lstatSync(base,{throwIfNoEntry:false})?.isDirectory())return members;
  for(const name of readdirSync(base)){
    const id=/^agent-([a-zA-Z0-9_-]{1,128})\.jsonl$/.exec(name)?.[1],info=id&&file(join(base,name));
    if(info)members.set(id,{id,path:join(base,name),stamp:info.size+':'+info.mtimeMs,
      meta:parse(read(join(base,'agent-'+id+'.meta.json')))});
  }
  return members;
}
const delegation=block=>block?.type==='tool_use'&&['Agent','Task'].includes(block.name);
const blocks=r=>Array.isArray(r.message?.content)?r.message.content:[];
function claudeUsage(rows){
  const turns=new Map(),sum={input_tokens:0,cache_read_input_tokens:0,cache_creation_input_tokens:0,output_tokens:0};
  for(const r of rows)if(r.type==='assistant'&&r.message?.id&&r.message.usage)turns.set(r.message.id,r.message.usage);
  if(!turns.size)return;
  for(const u of turns.values())for(const key of Object.keys(sum))sum[key]+=u[key]??0;
  return sum;
}
// Runtime notices settle a background member. A user quoting one does not.
function claudeNotice(r){
  const text=r.type==='queue-operation'&&r.operation==='enqueue'?r.content:
    r.type==='user'&&(r.isMeta||r.origin?.kind==='task-notification')?plain(r.message?.content):'';
  if(typeof text!=='string'||!text.startsWith('<task-notification>'))return;
  const id=/<task-id>([\w-]+)<\/task-id>/.exec(text)?.[1],status=/<status>(\w+)<\/status>/.exec(text)?.[1];
  return id&&{id,outcome:['killed','stopped'].includes(status)?'cancelled':status};
}
function claudeTurn(rows,row,members,since){
  const byCall=new Map([...members.values()].filter(m=>m.meta?.toolUseId).map(m=>[m.meta.toolUseId,m]));
  const open=new Set(),settled=new Set(),spawned=new Set(),notified=new Set();
  const details=new Map(),metered=new Map();
  const load=m=>{
    if(!details.has(m.id))details.set(m.id,claudeRows(read(m.path),since));
    return details.get(m.id);
  };
  function finish(id,outcome,time){
    if(!spawned.has(id)||settled.has(id))return;
    settled.add(id);open.delete(id);
    row.events.push({kind:'finish',child:id,outcome,raw:members.has(id)?claudeUsage(load(members.get(id))):undefined,time});
  }
  function spawn(id,parent,time){
    if(!safe(id)||spawned.has(id))return;
    spawned.add(id);open.add(id);
    row.events.push({kind:'spawn',child:id,parent,time});
    if(members.has(id))load(members.get(id)).forEach(walker(id));
  }
  for(const source of [rows,...[...members.values()].map(load)])
    for(const r of source){const notice=claudeNotice(r);if(notice)notified.add(notice.id);}
  function walker(parent){
    const calls=new Map();
    return r=>{
      const time=Date.parse(r.timestamp)||0,main=parent==='main';
      const notice=claudeNotice(r);
      if(notice)finish(notice.id,notice.outcome,time);
      if(r.type==='assistant'){
        const {id,usage,stop_reason:reason}=r.message||{};
        if(main&&usage){
          const prev=id&&metered.get(id);
          if(prev){prev.raw=usage;prev.time=time;}
          else{const ev={kind:'usage',raw:usage,time};if(id)metered.set(id,ev);row.events.push(ev);}
        }
        for(const block of blocks(r))if(delegation(block)){
          const member=byCall.get(block.id);
          calls.set(block.id,member?.id);
          if(member)spawn(member.id,parent,time);
        }
        if(!main)return;
        if(r.isApiErrorMessage||['max_tokens','refusal','model_context_window_exceeded'].includes(reason))
          row.events.push({kind:'end',outcome:'failed',time});
        else if(['end_turn','stop_sequence'].includes(reason)&&!open.size)row.events.push({kind:'end',outcome:'completed',time});
      }else if(r.type==='user'){
        for(const block of blocks(r)){
          if(block.type==='tool_result'&&calls.has(block.tool_use_id)){
            const info=r.toolUseResult,id=calls.get(block.tool_use_id)??info?.agentId;
            if(!id)continue;
            spawn(id,parent,time);
            if(block.is_error)finish(id,'failed',time);
            else if(info?.status==='completed')finish(id,'completed',time);
            // Versions that omit the notice still mark the member's own record.
            else if(!notified.has(id)&&members.get(id)?.meta?.finished)
              finish(id,load(members.get(id)).findLast(x=>x.type==='assistant')?.message?.stop_reason==='end_turn'?'completed':'failed',time);
          }else if(main&&block.type==='text'&&/^\[Request interrupted by user/.test(block.text))
            row.events.push({kind:'end',outcome:'interrupted',time});
        }
      }else if(main&&r.type==='system'&&r.subtype==='turn_duration'&&!open.size)
        row.events.push({kind:'end',outcome:'completed',time});
    };
  }
  return walker('main');
}
// Commands, notices and compaction summaries are stored as user rows too.
function claudePrompt(r){
  if(r.isMeta||r.isCompactSummary||r.isVisibleInTranscriptOnly||r.origin&&r.origin.kind!=='human')return '';
  const text=plain(r.message?.content);
  return /^\s*(?:<(?:command-|local-command-|task-notification|system-reminder|bash-)|\[Request interrupted)/.test(text)?'':text;
}
function* claudeSessions(options){
  const {root,home=claudeHome(),filter,scan=true,messages,observe,since=0,cache}=options;
  for(const dir of claudeDirs(home,root)){
    const entries=readdirSync(dir).flatMap(name=>{
      const id=/^([a-f0-9-]{36})\.jsonl$/i.exec(name)?.[1];
      const info=id&&(!filter||filter(id))&&file(join(dir,name));
      return info&&info.size<=limit?[{id,info,path:join(dir,name)}]:[];
    }).sort((a,b)=>b.info.mtimeMs-a.info.mtimeMs);
    for(const {id,info,path} of entries){
      try{
        const members=observe?claudeMembers(join(dir,id)):new Map();
        const stamp=[info.size+':'+info.mtimeMs,...[...members.values()].map(m=>m.id+m.stamp+!!m.meta?.finished)].join();
        const saved=cache?.get(id);
        if(saved?.stamp===stamp){if(saved.row)yield saved.row;continue;}
        if(!saved&&info.mtimeMs<since){cache?.set(id,{stamp});continue;}
        const row=session(id),calls=new Map(),rows=[];
        let cwd,custom;
        for(const line of readFileSync(path,'utf8').split('\n')){
          if(!line||cwd&&!messages&&!observe&&!/mcp__hivantoji__|"tool_result"|-title"/.test(line))continue;
          const r=parse(line);
          if(!r||r.sessionId&&r.sessionId!==id)continue;
          if(r.type==='custom-title')custom=r.customTitle||custom;
          else if(r.type==='ai-title')row.title=r.aiTitle||row.title;
          cwd??=typeof r.cwd==='string'?r.cwd:undefined;
          if(cwd&&!same(root,cwd))break;
          const time=Date.parse(r.timestamp)||0;
          // A branched conversation repeats earlier rows with their origin.
          if(r.isSidechain||r.forkedFrom||time<since)continue;
          rows.push(r);
        }
        if(!cwd||!same(root,cwd)){cache?.set(id,{stamp});continue;}
        row.title=messages||observe?undefined:custom||row.title;
        // Receipts must be anchored between the events that surround them.
        const step=observe?claudeTurn(rows,row,members,since):()=>{};
        for(const r of rows){
          const time=Date.parse(r.timestamp)||0;
          step(r);
          if(r.type==='assistant')for(const block of blocks(r)){
            if(block.type==='tool_use'){
              const tool=/^mcp__hivantoji__(swarm_start|swarm_context|swarm_explore)$/.exec(block.name)?.[1];
              if(tool)calls.set(block.id,tool);
            }else if(messages&&block.type==='text'&&!r.isApiErrorMessage)message(row,'assistant',block.text,time);
          }else if(r.type==='user'){
            for(const block of blocks(r)){
              const tool=block.type==='tool_result'&&calls.get(block.tool_use_id);
              if(!tool)continue;
              calls.delete(block.tool_use_id);
              if(!block.is_error)addReceipt(row,tool,block.content,time);
            }
            if(messages)message(row,'user',claudePrompt(r),time);
          }
        }
        cache?.set(id,{stamp,row});
        yield row;
      }catch{/* Rotated transcript or session still being created. */}
    }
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
    if(options.lead==='claude')yield* claudeSessions(options);
    if(options.lead==='kimi')yield* kimiSessions(options);
    if(options.lead==='opencode')yield* openCodeSessions(options);
  }catch{/* A missing, busy or incompatible client store is not evidence. */}
}
