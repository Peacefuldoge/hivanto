import {clientSessions} from './client-history.mjs';
import {matchesReceipt} from './session-discovery.mjs';
import {sessionKey} from './sessions.mjs';

function outcome(value){
  if(['completed','succeeded'].includes(value))return 'done';
  if(['cancelled','canceled','aborted','interrupted'].includes(value))return 'stop';
  if(['failed','error','blocked'].includes(value))return 'failed';
}
function idle(record){
  if(record?.time_idle!=null&&record.time_idle>=(record.time_busy||0))return outcome(record.idle_outcome);
}
function counters(lead,raw){
  if(!raw)return;
  const [other,cached,write,output]=lead==='opencode'?
    [raw.tokens_input,raw.tokens_cache_read,raw.tokens_cache_write,raw.tokens_output]:
    lead==='claude'?[raw.input_tokens,raw.cache_read_input_tokens??0,raw.cache_creation_input_tokens??0,raw.output_tokens]:
    [raw.inputOther,raw.inputCacheRead,raw.inputCacheCreation,raw.output];
  if(![other,cached,write,output].every(n=>Number.isSafeInteger(n)&&n>=0))return;
  const input=other+cached+write;
  const reasoning=raw.tokens_reasoning;
  return {input,output,cached,total:input+output,...(Number.isSafeInteger(reasoning)&&reasoning>=0&&{reasoning})};
}

// A managed ACP launch supplies its freshly created session ID. Foreground
// conversations instead prove ownership with an actual successful MCP call.
export function clientWatcher(lead,{root,receiptRoot=root,id,sessionId,expectedSession,emit,receipt,home,start=Date.now()}){
  const members=new Map(),ended=new Map(),counts=new Map(),cache=new Map();
  let current=sessionId,closed=false;
  const request=receipt||{root:receiptRoot,id,lead,tool:'swarm_start'};
  function find(observe){
    if(closed)return;
    const filter=key=>(!current||key===current)&&(!expectedSession||sessionKey(lead,key)===expectedSession);
    for(const row of clientSessions({lead,root,home,filter,request,managed:!!sessionId,sessionId:current,observe,since:Math.max(0,start-5000),
      cache:observe?cache:undefined})){
      const match=row.receipts.find(r=>r.tool===request.tool&&matchesReceipt(r.data,request));
      if(!sessionId&&!match)continue;
      current=row.id;
      return {row,match};
    }
  }
  function discover(){return closed?undefined:current||find(false)?.row.id;}
  function usage(id,value){
    if(!value||counts.get(id)===value.total)return;
    counts.set(id,value.total);
    emit({kind:'usage',id,usage:value});
  }
  function finish(id,result){
    if(!id||!result||ended.has(id))return;
    ended.set(id,result);
    emit({kind:result,id});
  }
  function poll(){
    const found=find(true);
    if(!found)return {bound:false};
    const {row,match}=found;
    members.set(lead==='opencode'?current:'main','lead');
    let terminal,missing=0,leadUsage;
    if(lead==='opencode'&&row.record.time_idle>=(sessionId?start:match.time))terminal=idle(row.record);
    for(const event of row.events.slice(match?.index||0)){
      if(event.kind==='end'){terminal=outcome(event.outcome);break;}
      if(event.kind==='usage'){
        if(sessionId||lead==='opencode'&&event.time<match.time)continue;
        const value=counters(lead,event.raw);
        if(value){
          if(!leadUsage)leadUsage=value;
          else for(const key of Object.keys(value))leadUsage[key]=(leadUsage[key]||0)+value[key];
        }
        continue;
      }
      if(event.kind==='spawn'){
        if(lead==='opencode'&&event.time<(sessionId?start:match.time))continue;
        const parent=members.get(event.parent);
        if(!parent){missing++;continue;}
        if(!members.has(event.child)){
          if(members.size>8)throw Error('原生成员超过八名');
          const alias='M'+members.size;
          members.set(event.child,alias);
          emit({kind:'spawn',id:alias,parent});
        }
      }
      const alias=members.get(event.child);
      if(!alias||alias==='lead')continue;
      if(event.record){
        usage(alias,counters(lead,event.record));
        const result=idle(event.record);
        if(!result&&ended.delete(alias))emit({kind:'resume',id:alias});
        finish(alias,result);
      }else if(event.kind==='finish'){
        usage(alias,counters(lead,event.raw));
        finish(alias,outcome(event.outcome));
      }
    }
    if(leadUsage)usage('lead',leadUsage);
    const stopped=terminal==='stop';
    const failed=terminal==='failed'||[...ended.values()].some(state=>state!=='done')||
      terminal==='done'&&members.size===1;
    const done=terminal==='done'&&!failed&&ended.size===members.size-1;
    return {bound:true,done,failed,stopped,missing,...(failed&&{reason:members.size===1?
      '未检测到本批的原生委派':'原生回合或成员未完成'})};
  }
  return {poll,discover,get nativeSessionId(){return sessionId?undefined:current;},
    close(){closed=true;cache.clear();members.clear();ended.clear();counts.clear();}};
}
