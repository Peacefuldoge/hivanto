import {openSync,readSync,closeSync,readdirSync,realpathSync,lstatSync} from 'node:fs';
import {join,resolve,relative,sep,isAbsolute} from 'node:path';
import {homedir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';

const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const same=(a,b)=>typeof a==='string'&&relative(resolve(a.replace(/^\\\\\?\\/,'')||'.'),resolve(b))==='';
const day=t=>[t.getFullYear(),String(t.getMonth()+1).padStart(2,'0'),String(t.getDate()).padStart(2,'0')].join(sep);
const cap=2**21;

// Process complete lines only. Truncated tails are re-read on the next poll.
// The cursor never retains tool arguments, prompts or private message bodies.
function read(file,feed,accept,needle){
  const stat=lstatSync(file);
  if(!stat.isFile()||stat.size===feed.offset)return;
  if(stat.size<feed.offset)throw Error('Codex 会话记录发生轮换');
  const fd=openSync(file,'r');
  try{
    let offset=feed.offset??Math.max(0,stat.size-4*cap);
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

function header(path){
  const fd=openSync(path,'r');
  try{
    const b=Buffer.alloc(cap);
    const n=readSync(fd,b,0,b.length,0);
    const end=b.indexOf(10);
    if(end<0||end>=n)return;
    const o=JSON.parse(b.toString('utf8',0,end));
    if(o.type==='session_meta')return o.payload;
  }finally{closeSync(fd);}
}
export function createWatcher({root,id,start,emit,home=process.env.CODEX_HOME||join(homedir(),'.codex')}){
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
      for(const r of records)if(key||same(r.cwd,root))files.add(r.rollout_path);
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
      if(!info.isFile()||!key&&checked.get(file)===info.size)continue;
      const path=realpathSync.native(file),rel=relative(realpathSync.native(base),path);
      if(isAbsolute(rel)||rel.startsWith('..')||!path.endsWith('.jsonl'))continue;
      result.push([path,info.mtimeMs,info.size]);
    }catch{}
    return result.sort((a,b)=>b[1]-a[1]).slice(0,48).map(([path,,size])=>{
      if(!key)checked.set(path,size);
      return path;
    });
  }
  function bind(){
    if(Date.now()<retryAt)return;
    retryAt=Date.now()+800;
    for(const path of candidates()){
      let h;
      try{h=header(path);}catch{continue;}
      if(!h||h.parent_thread_id||h.source?.subagent||!uuid.test(h.id)||!same(h.cwd,root))continue;
      const feed={id:h.id,path,who:'/root',alias:'lead'};
      read(path,feed,row=>{
        if(main)return accept(feed,row);
        const p=row.payload,x=p.item;
        if(row.type!=='event_msg'||p.type!=='item_completed'||x?.type!=='McpToolCall'||
          x.server!=='hivanto'||x.tool!=='swarm_start'||x.status!=='completed'||p.thread_id&&p.thread_id!==h.id)return;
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
  return {async poll(){
    if(!main)bind();
    else read(main.path,main,row=>accept(main,row));
    if(!main)return {bound:false};
    for(const feed of feeds.values()){
      if(feed===main)continue;
      if(!feed.path){
        for(const path of candidates(feed.id)){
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
    for(const msg of waiting.splice(0)){
      const sender=paths.get(msg.from);
      if(!sender){waiting.push(msg);continue;}
      emit({kind:'message',id:sender,to:msg.to});
      if(msg.final&&sender!=='lead')finish(sender,'done');
    }
    return {bound:true,done:terminal==='done',failed:terminal==='failed',stopped:terminal==='stop',missing:missing+waiting.length};
  }};
}
