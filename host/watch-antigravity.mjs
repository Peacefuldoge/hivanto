// The App and CLI publish transcript.jsonl paths in their native hook contract.
// Read tool receipts, never message bodies as commands or private model fields.
// https://antigravity.google/docs/hooks/
import {lstat,open,readdir} from 'node:fs/promises';
import {homedir} from 'node:os';
import {isAbsolute,join,relative} from 'node:path';
import {load} from './providers.mjs';
import {matchesReceipt} from './session-discovery.mjs';

const {addUsage}=await load('usage');

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const defaults=name=>join(homedir(),'.gemini',name,'brain');
const parse=s=>{try{return JSON.parse(s);}catch{return null;}};
const unpack=s=>typeof s==='string'?parse(s)??s:s;
const trimHeader=s=>String(s??'').replace(/^(?:Created At: [^\n]+\n)?(?:Completed At: [^\n]+\n)?/,'').trim();
const terminal=state=>['done','completed','finished','success'].includes(state)?'done':
  ['error','failed'].includes(state)?'failed':['stopped','killed','cancelled'].includes(state)?'stop':undefined;

// Reject symbolic links on every untrusted component, including the conversation
// directory. In particular, never open a logAbsoluteUri supplied in a receipt.
async function locate(brain,key){
  if(!uuid.test(key))return;
  try{
    let dir=brain;
    for(const name of [key,'.system_generated','logs']){
      dir=join(dir,name);
      if(!(await lstat(dir)).isDirectory())return;
    }
    const file=join(dir,'transcript.jsonl');
    const stat=await lstat(file);
    if(stat.isFile()&&stat.nlink===1)return {file,stat};
  }catch{/* The client may not have flushed this session yet. */}
}
async function transcript(info,needle){
  if(!info)return [];
  const {file,stat}=info;
  // Avoid unbounded reads in long chats. Stop following if the batch marker
  // disappears rather than attributing historic traffic to a different run.
  const size=Math.min(8*1024*1024,stat.size);
  const fd=await open(file,'r').catch(()=>null);
  if(!fd)return [];
  try{
    const buffer=Buffer.alloc(size);
    const {bytesRead}=await fd.read(buffer,0,size,stat.size-size);
    const text=buffer.toString('utf8',0,bytesRead);
    if(needle&&!text.includes(needle))return [];
    return text.split('\n').map(parse).filter(row=>Number.isInteger(row?.step_index));
  }finally{await fd.close();}
}

// Both App and CLI worker logs start with a system assignment. Confirm a
// foreground launch, including when the first row lies outside the tail read.
async function foreground(info,first){
  if(first?.step_index===0)return first.type!=='SYSTEM_MESSAGE';
  if(info.stat.size<=8*1024*1024)return true;
  const fd=await open(info.file,'r').catch(()=>null);
  if(!fd)return false;
  try{
    const buf=Buffer.alloc(512);
    const {bytesRead}=await fd.read(buf,0,buf.length,0);
    const header=buf.toString('utf8',0,bytesRead).split('\n')[0].split('"content"')[0];
    return /"type"\s*:\s*"USER_INPUT"/.test(header)&&/"source"\s*:\s*"USER_EXPLICIT"/.test(header);
  }finally{await fd.close();}
}

// Planner steps report uncached input and cache reads separately. Count the
// model response once, never the corresponding tool receipt or ACP lead echo.
function usageFor(rows,after=-1,cutoff=Infinity){
  const seen=new Set();
  let sum,partial=after<0&&rows[0]?.step_index>0;
  for(const r of rows){
    if(r.step_index<=after||seen.has(r.step_index))continue;
    if(r.type==='USER_INPUT'&&r.step_index!==0||Date.parse(r.created_at)>=cutoff)break;
    if(r.source!=='MODEL'||r.type!=='PLANNER_RESPONSE'||r.status!=='DONE')continue;
    seen.add(r.step_index);
    const {input_tokens:fresh,cache_read_tokens:cached,output_tokens:output}=r;
    if(![fresh,cached,output].every(n=>Number.isSafeInteger(n)&&n>=0)||
       !Number.isSafeInteger(fresh+cached+output)){partial=true;continue;}
    const input=fresh+cached;
    sum=addUsage(sum,{input,cached,output,total:input+output});
  }
  return sum&&{...sum,...(partial&&{partial:true})};
}

// Parallel calls have GENERIC receipts in invocation order. Require a matching
// tool name and a successful receipt, never act on fields in user or model text.
function records(rows){
  const events=[];
  let pending=[];
  for(const row of rows){
    const base={index:row.step_index,time:Date.parse(row.created_at)||0};
    if(row.type==='PLANNER_RESPONSE'&&row.source==='MODEL'){
      pending=Array.isArray(row.tool_calls)?[...row.tool_calls]:[];
      if(!pending.length&&row.content&&row.status==='DONE')events.push({...base,kind:'turn'});
      else if(row.status==='ERROR')events.push({...base,kind:'failed'});
      else if(pending.length)events.push({...base,kind:'active'});
    }else if(row.type==='GENERIC'&&row.source==='MODEL'){
      const call=pending.shift();
      if(!call||row.status!=='DONE')continue;
      events.push({...base,kind:'tool',name:call.name,args:call.args||{},result:trimHeader(row.content)});
    }else if(row.type==='SYSTEM_MESSAGE'&&row.source==='SYSTEM'&&row.status==='DONE'){
      const receipt=row.content?.match(/(?:^|\n)<SYSTEM_MESSAGE>\s*\[Message\] timestamp=\S+ sender=([0-9a-f-]{36}) priority=\S+ content=(COMPLETED \/ TASK_COMPLETED|FAILED \/ TASK_FAILED|KILLED \/ TASK_KILLED)(?:\r?\n|$)/i);
      if(receipt)events.push({...base,kind:'receipt',key:receipt[1],status:terminal(receipt[2].split(' ')[0].toLowerCase())});
    }else if(row.type==='USER_INPUT')events.push({...base,kind:'input'});
  }
  return events;
}
function resultFor(e,tool){
  if(e.kind!=='tool')return false;
  const lazy=e.name==='call_mcp_tool'&&unpack(e.args.ServerName)==='hivantoji'&&unpack(e.args.ToolName)===tool;
  if(!lazy&&e.name!=='mcp_hivantoji_'+tool)return false;
  return parse(e.result);
}
export async function historicalReceipts(brain,key){
  const file=await locate(brain,key);
  if(!file)return [];
  const rows=await transcript(file,'swarm_start');
  if(!rows.length||!await foreground(file,rows[0]))return [];
  return records(rows).map(e=>resultFor(e,'swarm_start')).filter(Boolean);
}
function binding(e,id,root,receipt){
  const out=resultFor(e,receipt?.tool??'swarm_start');
  if(receipt)return matchesReceipt(out,receipt);
  return out?.id===id&&out.lead==='antigravity'&&out.mode==='native'&&out.status==='running'&&
    typeof out.project==='string'&&isAbsolute(out.project)&&relative(root,out.project)==='';
}

function children(e){
  if(e.name==='swarm'&&unpack(e.args.action)==='add'){
    const row=parse(e.result);
    if(row?.status==='added'&&uuid.test(row.conversation_id))return [{key:row.conversation_id,name:row.name}];
  }
  if(e.name!=='invoke_subagent'||!/^Created the following subagent/i.test(e.result))return [];
  const specs=unpack(e.args.Subagents);
  const out=[];
  for(const [i,m] of [...e.result.matchAll(/"conversationId"\s*:\s*"([\da-f-]{36})"/ig)].entries()){
    const spec=Array.isArray(specs)?specs[i]:e.args;
    // The built-in browser agent opens the Workstation itself, not a developer.
    if(uuid.test(m[1]))out.push({key:m[1],name:unpack(spec?.Role),browser:unpack(spec?.TypeName)==='browser'});
  }
  return out;
}
function actions(e){
  if(e.kind!=='tool')return [];
  if(e.name==='invoke_subagent'||e.name==='swarm'&&unpack(e.args.action)==='add')
    return children(e).map(x=>({...x,kind:x.browser?'browser':'spawn'}));
  if(e.name==='send_message'){
    const sent=e.result.match(/^Message sent to "([0-9a-f-]{36})"\.?$/i);
    if(sent)return [{kind:'message',to:sent[1]}];
  }
  if(e.name==='post_message'&&parse(e.result)?.status==='posted'){
    const out=[{kind:'broadcast'}];
    // The swarm board protocol distinguishes delivered work from worker
    // shutdown. Retain the evidence tag even if the worker remains on standby.
    const text=unpack(e.args.text);
    // Long serialized arguments can be truncated *after* the protocol prefix.
    if(typeof text==='string'&&/^"?@coordinator\s+\[done\](?:\s|$)/i.test(text.trim()))
      out.push({kind:'done',evidence:'declared'});
    return out;
  }
  if(e.name==='manage_subagents'||e.name==='swarm'){
    const data=parse(e.result.replace(/^You have \d+ active subagent\(s\):\s*/,''));
    const list=Array.isArray(data)?data:data?.members||data?.subagents;
    if(!Array.isArray(list))return [];
    return list.flatMap(row=>{
      const status=row?.killed===true?'stop':terminal(String(row?.state??row?.status).toLowerCase());
      return status?[{kind:'state',key:row.conversationId??row.conversation_id,name:row.name,status}]:[];
    });
  }
  return [];
}

export function createWatcher({root,id,start=Date.now(),emit,receipt,brain,now=Date.now,graceMs=45000}){
  const aliases=new Map(),seen=new Set(),ended=new Map(),touched=new Map();
  const brains=brain?[brain]:[defaults('antigravity'),defaults('antigravity-cli')];
  const browsers=new Set();
  let bound,anchor,closed=false,missing=0,failed=false,quietFrom,lastChild=0;
  async function bind(){
    if(!uuid.test(id))return;
    for(const dir of brains){
      await scan(dir);
      if(bound)return;
    }
  }
  async function scan(dir){
    const dirs=await readdir(dir,{withFileTypes:true}).catch(()=>[]);
    for(const entry of dirs){
      if(!entry.isDirectory()||!uuid.test(entry.name))continue;
      const file=await locate(dir,entry.name);
      if(!file)continue;
      const {size,mtimeMs}=file.stat;
      const token=size+':'+mtimeMs;
      if(touched.get(file.file)===token)continue;
      const first=!touched.has(file.file);
      touched.set(file.file,token);
      if(first&&mtimeMs<start-3000)continue; // still follow size changes while open
      const raw=await transcript(file,id);
      const rows=records(raw);
      const found=rows.find(e=>binding(e,id,root,receipt));
      if(found&&await foreground(file,raw[0])){
        brain=dir;
        bound=entry.name;
        anchor=found.index;
        aliases.set(bound,{id:'lead'});
        touched.clear();
        return;
      }
    }
  }
  function send(event){if(!closed)emit(event);}
  function finish(who,kind,evidence){
    if(!who||who==='lead'||!kind||ended.has(who))return;
    send({kind,id:who,...(evidence?{evidence}:{})});
    ended.set(who,kind);
  }
  function resume(who){
    if(ended.get(who)==='done'){
      send({kind:'resume',id:who});
      ended.delete(who);
    }
  }
  async function poll(){
    if(closed)return {bound:false};
    if(!bound)await bind();
    if(!bound)return {bound:false};
    const events=[];
    let final=false,interrupted=false,finalAt=0,cutoff=Infinity;
    // Only follow descendants whose UUIDs come from actual creation receipts.
    // The map iterator also visits newly added children in the same poll.
    for(const [key,owner] of aliases){
      const raw=await transcript(await locate(brain,key),key===bound?id:undefined);
      const rows=records(raw);
      if(key===bound&&!rows.some(e=>e.index===anchor&&binding(e,id,root)))
        return {bound:true,reason:'等待当前会话事件同步'};
      const usage=usageFor(raw,key===bound?anchor:-1,cutoff);
      if(usage&&usage.total>=(owner.usage?.total??0)&&JSON.stringify(usage)!==JSON.stringify(owner.usage)){
        owner.usage=usage;
        send({kind:'usage',id:owner.id,usage});
      }
      for(const e of rows){
        if(key===bound){
          if(e.index<=anchor)continue;
          if(e.kind==='input'){interrupted=true;cutoff=e.time;break;}
          final=e.kind==='turn';
          if(final)finalAt=e.time;
          if(e.kind==='failed')failed=true;
        }else if(e.kind==='input'||e.time>=cutoff)break;
        const token=key+':'+e.index;
        if(seen.has(token))continue;
        seen.add(token);
        if(owner.id!=='lead')lastChild=Math.max(lastChild,e.time);
        for(const a of actions(e)){
          if(a.kind==='browser')browsers.add(a.key);
          else if(a.kind==='spawn'){
            if(!aliases.has(a.key)){
              const who='M'+aliases.size;
              send({kind:'spawn',id:who,parent:owner.id});
              aliases.set(a.key,{id:who,name:a.name});
            }
          }else events.push({...a,who:owner.id,time:e.time});
        }
        if(e.kind==='receipt'&&e.key!==key){
          browsers.delete(e.key);
          events.push({...e,who:owner.id});
        }
        if(owner.id!=='lead'&&['turn','failed','active'].includes(e.kind))events.push({...e,who:owner.id});
      }
    }
    for(const e of events.sort((a,b)=>a.time-b.time)){
      if(e.kind==='active')resume(e.who);
      if(e.kind==='message'){
        const to=aliases.get(e.to)?.id;
        if(!to||to===e.who){missing++;continue;}
        resume(to);
        send({kind:'message',id:e.who,to});
      }
      if(e.kind==='broadcast')send({kind:'broadcast',id:e.who});
      if(e.kind==='turn'||e.kind==='done')finish(e.who,'done',e.evidence);
      if(e.kind==='failed')finish(e.who,'failed');
      if(e.kind==='state'||e.kind==='receipt'){
        const matches=e.name?[...aliases.values()].filter(a=>a.name===e.name):[];
        const who=aliases.get(e.key)?.id||(!e.key&&matches.length===1?matches[0].id:null);
        if(who&&who!=='lead'){
          if(e.kind==='receipt')send({kind:'message',id:who,to:e.who});
          finish(who,e.status);
        }
      }
    }
    const count=aliases.size-1;
    // A parent can yield to a browser or a worker before it resumes. Give its
    // feed time to advance, and never fabricate a completion for an idle child.
    if(!final||events.length)quietFrom=undefined;
    if(final)quietFrom??=now();
    const grace=!count&&browsers.size?Math.max(120000,graceMs):graceMs;
    const done=final&&(count>0&&ended.size===count&&finalAt>=lastChild||now()-quietFrom>=grace);
    return {bound:true,missing:missing+(done?count-ended.size:0),done,
      failed:failed||interrupted&&!done||done&&[...ended.values()].some(x=>x==='failed')};
  }
  return {poll,get nativeSessionId(){return bound;},
    async discover(){if(!bound&&!closed)await bind();return bound;},
    close(){closed=true;}};
}

// An isolated /swarm ACP transport already reports parent tools. Cross-check
// the exact session and creation order before adding child-only observations.
export async function reconcileSession({sessionId,emit,expectedCount,expectedNames,brain=defaults('antigravity-cli')}){
  const empty={matched:false,missing:0,failed:false};
  if(!uuid.test(sessionId)||!Number.isInteger(expectedCount)||expectedCount<1||expectedCount>8)return empty;
  const main=records(await transcript(await locate(brain,sessionId)));
  let members=main.flatMap(actions).filter(e=>e.kind==='spawn');
  if(members.length!==expectedCount||members.some(m=>m.key===sessionId)||new Set(members.map(m=>m.key)).size!==expectedCount)return empty;
  // Concurrent tool callbacks may finish out of order. Require a bijection
  // between the ACP aliases and transcript identities before attributing work.
  if(expectedCount>1){
    if(!Array.isArray(expectedNames)||expectedNames.length!==expectedCount)return empty;
    const normalize=x=>typeof x==='string'?x.trim().replace(/^@/,'').toLowerCase():'';
    const names=expectedNames.map(normalize);
    if(names.includes('')||new Set(names).size!==expectedCount)return empty;
    const lookup=new Map(members.map(m=>[normalize(m.name),m]));
    if(names.some(name=>!lookup.has(name)))return empty;
    members=names.map(name=>lookup.get(name));
  }
  const ids=new Map([[sessionId,'lead'],...members.map((m,i)=>[m.key,'M'+(i+1)])]);
  let missing=0,failed=false;
  for(const member of members){
    const id=ids.get(member.key);
    const raw=await transcript(await locate(brain,member.key));
    const rows=records(raw);
    const usage=usageFor(raw);
    if(usage)emit({kind:'usage',id,usage});
    let status,evidence;
    for(const e of rows){
      if(e.kind==='active'){status=undefined;evidence=undefined;}
      for(const action of actions(e)){
        if(action.kind==='broadcast')emit({kind:'broadcast',id});
        if(action.kind==='message'){
          const to=ids.get(action.to);
          if(to&&to!==id)emit({kind:'message',id,to});else missing++;
        }
        if(action.kind==='done'){status='done';evidence=action.evidence;}
      }
      if(e.kind==='turn'){status='done';evidence=undefined;}
      if(e.kind==='failed')status='failed';
    }
    if(status){
      emit({kind:status,id,...(evidence?{evidence}:{})});
      if(status==='failed')failed=true;
    }
  }
  return {matched:true,missing,failed};
}
