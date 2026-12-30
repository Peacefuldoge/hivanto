import {lstat,readFile,readdir} from 'node:fs/promises';
import {homedir} from 'node:os';
import {isAbsolute,join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {zstdDecompress} from 'node:zlib';
import {load} from './providers.mjs';

const {projectKey,deepseekTokens,addUsage}=await load('usage');

const decompress=promisify(zstdDecompress);
const launch='mcp__hivanto__swarm_start';
const limit=32*1024*1024;
const safeId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);
const state=kind=>kind==='completed'?'done':['aborted','interrupted'].includes(kind)?'stop':
  ['error','blocked','max-tokens','failed'].includes(kind)?'failed':undefined;
const canonical=path=>process.platform==='win32'?resolve(path).toLowerCase():resolve(path);

// DSH's readable project directory is lossy. Every candidate must also have
// the exact cwd in its v4 header and either an MCP receipt or an owned ACP id.
function matches(message,id){
  if(!id||message?.isError||!Array.isArray(message?.content))return false;
  for(const block of message.content){
    if(block?.type!=='text'||typeof block.text!=='string')continue;
    try{
      const result=JSON.parse(block.text);
      if(result?.id===id&&result.lead==='deepseek')return true;
    }catch{/* Ordinary tool text is not an MCP start receipt. */}
  }
  return false;
}

// Keep only lifecycle metadata and numeric usage. In particular, never cache model content,
// private reasoning, tool arguments, message bodies, names or result URLs.
function journal(raw,key,root,id){
  const lines=raw.toString('utf8').split('\n');
  const header=JSON.parse(lines[0]);
  if(header.type!=='session'||header.version!==4||header.id!==key||
     typeof header.cwd!=='string'||!isAbsolute(header.cwd)||canonical(header.cwd)!==canonical(root))return;
  const rows=[],calls=new Set();
  let anchor,size;
  for(let i=1;i<lines.length;i++){
    const line=lines[i];
    if(!line||!/"type"\s*:\s*"(?:turn\/(?:start|end)|subagent\/catalog|request\/context|assistant\/message|agent\/inbox\/spliced|user\/message|tool\/(?:call|result|ptc-dispatch(?:-start)?)|session\/end-seed)"/.test(line.slice(0,150)))continue;
    const {type,seq,time,data:d}=JSON.parse(line);
    if(!Number.isSafeInteger(seq)||!Number.isFinite(time)||!d)continue;
    const add=(kind,fields={})=>rows.push({seq,time,kind,...fields});
    if(type==='session/end-seed'&&header.isSeeded){
      // A fork can contain an inherited copy of another run's start receipt.
      rows.length=0;calls.clear();anchor=size=undefined;
    }else if(type==='request/context'){
      size=Number.isSafeInteger(d.contextWindow)&&d.contextWindow>0?d.contextWindow:undefined;
    }else if(type==='assistant/message'){
      // Only committed usage counts. Stream chunks can repeat the same totals.
      add('usage',{usage:deepseekTokens(d.usage),size});
    }else if(type==='tool/call'||type==='tool/ptc-dispatch-start'){
      if(d.name===launch){
        if(type==='tool/call'&&d.callId)calls.add(d.callId);
        if(type!=='tool/call'&&d.parentCallId&&d.subCallId!=null)calls.add(JSON.stringify([d.parentCallId,d.subCallId]));
      }
      const step=d.name==='wait_agent'?'wait':['write','edit','apply_patch'].includes(d.name)?'implement':
        ['read','glob','grep'].includes(d.name)?'analyze':null;
      if(step)add('progress',{step});
    }else if(type==='tool/result'&&calls.delete(d.message?.source?.callId)&&matches(d.message,id)){
      anchor=seq;
    }else if(type==='tool/ptc-dispatch'&&d.name===launch&&
      calls.delete(JSON.stringify([d.parentCallId,d.subCallId]))&&matches(d,id)){
      anchor=seq;
    }else if(type==='subagent/catalog'&&safeId(d.childId)){
      add('spawn',{child:d.childId,created:d.childCreatedAt});
    }else if(type==='turn/start')add('begin');
    else if(type==='turn/end')add('end',{result:state(d.reason?.kind)});
    else if(type==='agent/inbox/spliced'||type==='user/message'){
      const messages=type==='user/message'?[d]:d.inserted;
      if(!Array.isArray(messages))continue;
      for(const m of messages){
        const s=m?.source;
        if(!safeId(s?.senderSessionId)||typeof m.id!=='string')continue;
        if(s.kind==='agent-message')add('delivery',{sender:s.senderSessionId,token:m.id});
        if(s.kind==='subagent-settled'&&state(s.stopReason))
          add('settled',{sender:s.senderSessionId,token:m.id,result:state(s.stopReason)});
      }
    }
  }
  return {anchor,rows,parent:header.parentSession,origin:header.origin,created:header.createdAt};
}

export function createWatcher({root,id,start=Date.now(),sessionId,emit,
  home=process.env.DSH_HOME||join(homedir(),'.dsh')}){
  const dir=join(home,'sessions',projectKey(root));
  const cache=new Map(),members=new Map(),sent=new Set(),ended=new Map(),steps=new Map();
  const counters=new Map();
  let current=sessionId,closed=false,terminalAt;
  async function read(key){
    if(!safeId(key))return;
    const folder=join(dir,key);
    if(!(await lstat(folder).catch(()=>null))?.isDirectory())return;
    for(const suffix of ['.zstd','']){
      const path=join(folder,'session.v4.jsonl'+suffix);
      const info=await lstat(path).catch(()=>null);
      if(!info?.isFile()||info.nlink!==1||info.size>limit)continue;
      const stamp=path+':'+info.size+':'+info.mtimeMs;
      if(cache.get(key)?.stamp===stamp)return cache.get(key).data;
      // On Windows a session held open for the turn may keep its old mtime.
      // Record a baseline without reading the history, then notice new bytes.
      if(!current&&!cache.has(key)&&info.mtimeMs<start-5000){
        cache.set(key,{stamp});
        continue;
      }
      try{
        const bytes=await readFile(path);
        const data=journal(suffix?await decompress(bytes,{maxOutputLength:limit}):bytes,key,root,id);
        cache.set(key,{stamp,data});
        return data;
      }catch{
        // An in-progress compressed frame may be incomplete. Retry next poll.
        return cache.get(key)?.data;
      }
    }
  }

  async function poll(){
    if(closed||!(await lstat(dir).catch(()=>null))?.isDirectory())return {bound:false};
    if(!current){
      for(const entry of await readdir(dir,{withFileTypes:true})){
        if(!entry.isDirectory())continue;
        const candidate=await read(entry.name);
        if(!candidate||candidate.origin==='subagent'||candidate.anchor===undefined)continue;
        current=entry.name;
        for(const key of cache.keys())if(key!==current)cache.delete(key);
        break;
      }
    }
    const lead=current&&await read(current);
    if(!lead||(!sessionId&&lead.anchor===undefined))return {bound:false};
    members.set(current,'lead');
    const queue=[current],records=[],parents=new Map(),hasTerminal=new Set(),active=new Set();
    let terminal,until=Infinity;
    for(const key of queue){
      const log=key===current?lead:await read(key);
      if(!log)continue;
      if(key!==current){
        const {parent,created}=parents.get(key);
        if(log.parent!==parent||log.origin!=='subagent'||(created&&log.created!==created))continue;
      }
      const received=new Set();
      let started=false,initial=false;
      for(const r of log.rows){
        if(key===current&&!sessionId&&r.seq<=lead.anchor)continue;
        if(key!==current&&r.time>=until)continue;
        const time=Math.max(r.time,parents.get(key)?.at||0);
        if(r.kind==='spawn'){
          if(queue.includes(r.child))continue;
          if(queue.length>8)throw Error('DeepSeek 原生成员超过八名');
          parents.set(r.child,{parent:key,created:r.created,at:time});
          queue.push(r.child);
        }
        if(r.kind==='begin'){
          if(key===current)terminal=undefined;
          else active.add(key);
          if(!started){started=true;continue;}
        }
        if(r.kind==='end'){
          if(key===current){
            terminal=r.result;
            if(!sessionId){
              until=log.rows.find(e=>e.kind==='begin'&&e.seq>r.seq)?.time??Infinity;
              break;
            }
          }else{
            active.delete(key);
            if(r.result)hasTerminal.add(key);
          }
        }
        if(r.kind==='delivery'||r.kind==='settled'){
          if(received.has(r.token))continue;
          received.add(r.token);
          // The initial relay to a new child is the same delegation as spawn.
          if(!initial&&!started&&key!==current&&r.kind==='delivery'&&log.parent===r.sender){
            initial=true;continue;
          }
        }
        records.push({...r,key,time});
      }
    }
    if(closed)return {bound:false};
    // The child may start a millisecond before the parent commits its catalog.
    // Clip earlier events to that instant, preserving parent-before-child ties.
    // Assign aliases in catalog order before resolving interleaved inboxes.
    records.sort((a,b)=>a.time-b.time);
    for(const r of records)if(r.kind==='spawn'&&!members.has(r.child))members.set(r.child,'M'+members.size);
    const visible=new Set([current]);
    function finish(key,result){
      if(!result||ended.has(key)||key===current)return;
      ended.set(key,result);
      emit({kind:result,id:members.get(key)});
    }
    const changed=new Set();
    let missing=0;
    for(const r of records){
      const {key,kind}=r;
      const id=members.get(key);
      if(kind==='spawn')visible.add(r.child);
      const signature=JSON.stringify([key,r.token||r.seq,kind]);
      if(sent.has(signature))continue;
      if(!visible.has(key)||r.sender&&!visible.has(r.sender)){missing++;continue;}
      sent.add(signature);
      if(kind==='usage'){
        // The session/sequence signature above deduplicates journal rereads.
        const value=counters.get(id)||{};
        if(r.usage)value.sum=addUsage(value.sum,r.usage);
        else value.partial=true;
        value.window=r.size&&r.usage?{size:r.size,used:r.usage.total,estimated:true}:{};
        counters.set(id,value);
        if(value.sum)changed.add(id);
      }else if(kind==='spawn')emit({kind,id:members.get(r.child),parent:id});
      else if(kind==='delivery'&&r.sender!==key)emit({kind:'message',id:members.get(r.sender),to:id});
      else if(kind==='end')finish(key,r.result);
      else if(kind==='settled'&&!hasTerminal.has(r.sender)&&parents.get(r.sender)?.parent===key)finish(r.sender,r.result);
      else if(kind==='begin'&&ended.delete(key)){
        steps.delete(key);
        emit({kind:'resume',id});
      }else if(kind==='progress'&&steps.get(key)!==r.step){
        steps.set(key,r.step);
        emit({kind,id,step:r.step});
      }
    }
    for(const id of changed){
      const {sum,partial,window}=counters.get(id);
      emit({kind:'usage',id,usage:{...sum,...window,...(partial&&{partial:true})}});
    }
    if(terminal==='stop')return {bound:true,stopped:true,missing};
    if(!terminal)terminalAt=undefined;
    else terminalAt??=Date.now();
    const failed=!!terminal&&(terminal!=='done'||members.size===1||[...ended.values()].some(s=>s!=='done'));
    // Give a late child journal a chance to land after the lead's closing
    // event. A missing journal must not manufacture a terminal child event.
    const awaiting=[...active].some(key=>!ended.has(key));
    const done=!!terminal&&!failed&&(ended.size===members.size-1||!awaiting&&Date.now()-terminalAt>=5000);
    return {bound:true,done,failed,missing,...(failed?{reason:members.size===1?'DeepSeek 没有公开本批的原生委派':'DeepSeek 原生回合未完成'}:{})};
  }
  return {poll,close(){closed=true;cache.clear();members.clear();sent.clear();ended.clear();steps.clear();counters.clear();}};
}
