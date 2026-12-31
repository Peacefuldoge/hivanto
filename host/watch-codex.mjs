import {openSync,readSync,closeSync,readdirSync,realpathSync,lstatSync} from 'node:fs';
import {join,resolve,relative,sep,isAbsolute} from 'node:path';
import {homedir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {sessionKey} from './sessions.mjs';
import {matchesReceipt} from './session-discovery.mjs';

const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const same=(a,b)=>typeof a==='string'&&relative(resolve(a.replace(/^\\\\\?\\/,'')||'.'),resolve(b))==='';
const day=t=>[t.getFullYear(),String(t.getMonth()+1).padStart(2,'0'),String(t.getDate()).padStart(2,'0')].join(sep);
const cap=2**21;

const count=n=>Number.isSafeInteger(n)&&n>=0;
function counts(raw){
  if(!count(raw?.total_tokens))return;
  const out={total:raw.total_tokens};
  for(const [key,field] of [['input','input_tokens'],['output','output_tokens'],
    ['cached','cached_input_tokens'],['reasoning','reasoning_output_tokens']]){
    if(count(raw[field]))out[key]=raw[field];
  }
  return out;
}

// The foreground lead may have many older turns. Subtract its last snapshot
// preceding swarm_start. Children are newly spawned and start at zero.
function usageUpdate(feed,info){
  const current=counts(info?.total_token_usage);
  if(!current||current.total<=(feed.highWater??-1))return;
  if(!feed.base){
    const last=counts(info.last_token_usage);
    // A large transcript may start outside the bounded read. In that case
    // count only known increments and flag the incomplete observation.
    feed.partial=feed.truncated&&last?.total!==current.total;
    feed.base={};
    if(feed.partial){
      for(const [key,n] of Object.entries(current))
        if(count(last?.[key])&&n>=last[key])feed.base[key]=n-last[key];
      feed.base.total??=current.total;
    }
  }
  if(current.total<=(feed.base.total??-1))return;
  feed.highWater=current.total;
  const usage={};
  for(const [key,n] of Object.entries(current)){
    const before=feed.base.total===undefined?0:feed.base[key];
    if(count(before)&&n>=before)usage[key]=n-before;
  }
  if(feed.partial)usage.partial=true;
  const used=info.last_token_usage?.total_tokens,size=info.model_context_window;
  if(count(used)&&count(size)&&size>0)Object.assign(usage,{used,size,estimated:true});
  feed.pendingUsage=usage;
}

// Process complete lines only. Truncated tails are re-read on the next poll.
// The cursor never retains tool arguments, prompts or private message bodies.
function read(file,feed,accept,needle){
  const stat=lstatSync(file);
  if(!stat.isFile()||stat.size===feed.offset)return;
  if(stat.size<feed.offset)throw Error('Codex 会话记录发生轮换');
  const fd=openSync(file,'r');
  try{
    let offset=feed.offset??Math.max(0,stat.size-4*cap);
    if(needle)feed.truncated=offset>0;
    const block=Buffer.alloc(Math.min(4*cap,stat.size-offset));
    const size=readSync(fd,block,0,block.length,offset);
    // Search for the unique batch marker before parsing any unrelated turns.
    if(needle&&!block.subarray(0,size).includes(needle))return;
    let from=0;
    while(from<size){
      const end=block.indexOf(10,from);
      if(end<0||end>=size)break;
      if(end-from<cap){
        let data;
        try{data=JSON.parse(block.toString('utf8',from,end));}catch{}
        if(data?.payload)accept(data);
      }
      from=end+1;
    }
    feed.offset=offset+(!from&&size>cap?size:from);
  }finally{closeSync(fd);}
}

export function completedTool(row,thread,tool){
  const p=row?.payload,x=p?.item;
  if(row?.type==='event_msg'&&p?.type==='item_completed'&&x?.type==='McpToolCall'&&
    x.server==='hivantoji'&&x.tool===tool&&x.status==='completed'&&!x.result?.isError&&
    (!p.thread_id||p.thread_id===thread))return x;
}

function header(path){
  const fd=openSync(path,'r');
  try{
    const b=Buffer.alloc(Math.min(cap,lstatSync(path).size));
    const n=readSync(fd,b,0,b.length,0);
    const end=b.indexOf(10);
    if(end<0||end>=n)return;
    const o=JSON.parse(b.toString('utf8',0,end));
    if(o.type==='session_meta')return o.payload;
  }finally{closeSync(fd);}
}
export function createWatcher({root,id,start,emit,receipt,expectedSession,home=process.env.CODEX_HOME||join(homedir(),'.codex')}){
  const base=join(home,'sessions');
  let main,turn,terminal,missing=0,retryAt=0;
  const paths=new Map([['/root','lead']]),feeds=new Map(),seen=new Set(),waiting=[],ended=new Set(),checked=new Map();
  function candidates(key){
    const files=new Set();
    // The index is optional and is used only to locate the matching JSONL file.
    let db;
    try{
      db=new DatabaseSync(join(home,'state_5.sqlite'),{readOnly:true});
      const records=key?db.prepare('SELECT rollout_path FROM threads WHERE id=?').all(key):
        db.prepare("SELECT rollout_path,cwd FROM threads WHERE updated_at>=? AND archived=0 ORDER BY updated_at DESC LIMIT 48").all(Math.floor(start/1000)-3600);
      for(const r of records)if(key||receipt||expectedSession||same(r.cwd,root))files.add(r.rollout_path);
    }catch{}finally{db?.close();}
    for(const folder of new Set([day(new Date(start)),day(new Date()),day(new Date(start-86400000))])){
      const dir=join(base,folder);
      try{for(const file of readdirSync(dir)){
        if(file.startsWith('rollout-')&&file.endsWith((key||'')+'.jsonl'))files.add(join(dir,file));
      }}catch{}
    }
    const result=[];
    for(const file of files)try{
      const info=lstatSync(file);
      // On Windows LastWriteTime may stay at creation until the writer closes.
      // File size and a matching MCP receipt are reliable while a turn is live.
      if(!info.isFile()||info.nlink!==1||!key&&checked.get(file)===info.size+':'+info.mtimeMs)continue;
      const path=realpathSync.native(file),rel=relative(realpathSync.native(base),path);
      if(isAbsolute(rel)||rel.startsWith('..')||!path.endsWith('.jsonl'))continue;
      result.push([path,info.mtimeMs,info.size]);
    }catch{}
    return result.sort((a,b)=>b[1]-a[1]).slice(0,48);
  }
  function bind(){
    if(!receipt&&Date.now()<retryAt)return;
    retryAt=Date.now()+800;
    for(const [path,mtime,size] of candidates()){
      const changed=checked.has(path);
      checked.set(path,size+':'+mtime);
      let h;
      try{h=header(path);}catch{continue;}
      if(!h||h.parent_thread_id||h.source?.subagent||!uuid.test(h.id)||!receipt&&!expectedSession&&!same(h.cwd,root))continue;
      if(expectedSession&&sessionKey('codex',h.id)!==expectedSession)continue;
      // A multi-root chat may target a second repository explicitly. Only a
      // recent receipt with the exact returned project can bind such a thread.
      if(receipt&&!same(h.cwd,root)&&!changed&&mtime<start-5000)continue;
      const feed={id:h.id,path,who:'/root',alias:'lead'};
      read(path,feed,row=>{
        if(main)return receipt?undefined:accept(feed,row);
        const p=row.payload,x=p.item;
        if(row.type==='event_msg'&&p.type==='token_count'&&(!p.thread_id||p.thread_id===h.id)){
          feed.base=counts(p.info?.total_token_usage)??feed.base;
          return;
        }
        if(!completedTool(row,h.id,receipt?.tool??'swarm_start'))return;
        if(receipt){
          let data;
          try{data=JSON.parse(x.result.content[0].text);}catch{return;}
          if(!matchesReceipt(data,receipt))return;
          main=feed;
          return;
        }
        let key=x.result?.structuredContent?.card?.run?.id;
        if(!key)try{key=JSON.parse(x.result.content[0].text).id;}catch{}
        if(key!==id)return;
        main=feed;turn=p.turn_id;feeds.set(h.id,feed);
      },id);
      if(main)return;
    }
  }
  function finish(alias,kind){
    if(ended.has(alias))return;
    ended.add(alias);emit({kind,id:alias});
  }
  function accept(feed,{type,payload:p,timestamp}){
    if(terminal&&feed===main)return;
    const time=Date.parse(timestamp);
    if(!Number.isFinite(time)||time<start-2000)return;
    if(type==='event_msg'){
      if(p.thread_id&&p.thread_id!==feed.id)return;
      if(feed===main&&turn&&p.turn_id&&p.turn_id!==turn)return;
      if(p.type==='token_count'){
        if(feed===main||feed.live)usageUpdate(feed,p.info);
        return;
      }
      if(feed!==main&&p.type==='task_started'){
        if(turn&&p.root_turn_id&&p.root_turn_id!==turn)return;
        if(ended.delete(feed.alias))emit({kind:'resume',id:feed.alias});
      }
      const x=p.item;
      if(p.type==='item_completed'&&x?.type==='SubAgentActivity'){
        const key=x.agent_thread_id,who=x.agent_path;
        if(!uuid.test(key)||!/^\/root(?:\/[\p{L}\p{N}_.-]+){1,8}$/u.test(who))return;
        if(x.kind==='started'&&!feeds.has(key)){
          const parent=paths.get(who.slice(0,who.lastIndexOf('/')));
          if(!parent||paths.has(who)){missing++;return;}
          const alias='M'+paths.size;
          emit({kind:'spawn',id:alias,parent});
          paths.set(who,alias);
          feeds.set(key,{id:key,who,alias,parent,offset:0});
        }else if(feeds.has(key)){
          const alias=feeds.get(key).alias;
          if(x.kind==='completed')finish(alias,'done');
          if(['failed','errored','aborted','interrupted','cancelled'].includes(x.kind))finish(alias,'failed');
        }
      }
      if(['task_complete','task_failed','turn_aborted'].includes(p.type)){
        const status=p.type==='task_complete'?'done':p.type==='task_failed'?'failed':'stop';
        if(feed===main)terminal=status;
        else if(feed.live)finish(feed.alias,status);
      }
    }
    if(type!=='response_item'||p.type!=='agent_message'||p.recipient!==feed.who||p.author===p.recipient)return;
    const head=p.content?.[0]?.text?.match(/^Message Type: (MESSAGE|NEW_TASK|FINAL_ANSWER)\r?\nTask name: ([^\r\n]+)\r?\nSender: ([^\r\n]+)\r?\nPayload:/);
    if(!head||head[2]!==p.recipient||head[3]!==p.author)return;
    if(p.id&&seen.has(p.id))return;
    if(p.id)seen.add(p.id);
    if(head[1]==='NEW_TASK'&&!feed.live){feed.live=true;return;}
    if(feed!==main&&!feed.live)return;
    waiting.push({from:p.author,to:feed.alias,final:head[1]==='FINAL_ANSWER'});
  }
  return {get nativeSessionId(){return main?.id;},
    discover(){if(!main)bind();return main?.id;},
    async poll(){
    if(!main)bind();
    else read(main.path,main,row=>accept(main,row));
    if(!main)return {bound:false};
    for(const feed of feeds.values()){
      if(feed===main)continue;
      if(!feed.path){
        for(const [path] of candidates(feed.id)){
          let h;
          try{h=header(path);}catch{continue;}
          const spawn=h?.source?.subagent?.thread_spawn;
          const parent=feeds.get(spawn?.parent_thread_id??h?.parent_thread_id);
          if(h?.id===feed.id&&parent?.alias===feed.parent&&(spawn?.agent_path??h.agent_path)===feed.who&&
            (!h.parent_thread_id||h.parent_thread_id===parent.id)){feed.path=path;break;}
        }
      }
      if(feed.path)read(feed.path,feed,row=>accept(feed,row));
    }
    for(const feed of feeds.values())if(feed.pendingUsage){
      emit({kind:'usage',id:feed.alias,usage:feed.pendingUsage});
      delete feed.pendingUsage;
    }
    for(const msg of waiting.splice(0)){
      const sender=paths.get(msg.from);
      if(!sender){waiting.push(msg);continue;}
      emit({kind:'message',id:sender,to:msg.to});
      if(msg.final&&sender!=='lead')finish(sender,'done');
    }
    return {bound:true,done:terminal==='done',failed:terminal==='failed',stopped:terminal==='stop',missing:missing+waiting.length};
  }};
}
