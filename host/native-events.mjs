import {load} from './providers.mjs';

const {codexUsage}=await load('usage');

// Raw tool inputs, private thread ids and untrusted provider text stay in the adapter.
// The public graph contains only per-run ordinals and observed event categories.
export function nativeEvents({provider,limit,nested,emit}){
  const ids=new Map(),paths=new Map(),seen=new Set(),calls=new Map(),ended=new Set();
  const root='lead',aliases=new Map(),names=[];
  const get=key=>key==null?undefined:ids.get(key);
  let missing=0,failed=false;
  function spawn(key,parent=root,path){
    if(!key||!parent){missing++;return;}
    if(ids.has(key))return get(key);
    if(ids.size>=limit)throw Error('原生客户端超过成员上限，已停止会话');
    if(parent!==root&&!nested)throw Error('原生客户端越过了已授权的委派层级');
    const id='M'+(ids.size+1);
    ids.set(key,id);
    if(path)paths.set(path,id);
    emit({kind:'spawn',id,parent});
    return id;
  }
  function message(from,to){
    if(!from||!to||from===to){missing++;return;}
    emit({kind:'message',id:from,to});
  }
  // ACP call ids distinguish separate workers even if their roles have the
  // same display name. Resolve mentions only when there is a unique match.
  const normalize=name=>typeof name==='string'?name.trim().replace(/^@/,'').toLowerCase():'';
  function recipient(name){
    const matches=aliases.get(normalize(name));
    if(matches?.length===1)return matches[0];
    const active=matches?.filter(id=>!ended.has(id));
    if(active?.length===1)return active[0];
  }
  function finish(id,status){
    if(!id||ended.has(id))return;
    ended.add(id);
    if(status==='failed')failed=true;
    emit({kind:status,id});
  }
  function item(e,thread,main){
    if(thread!==main&&!get(thread))return;
    const sender=thread===main?root:get(thread);
    if(e.id){
      const token=thread+':'+e.type+':'+e.id+':'+(e.kind||'');
      if(seen.has(token))return;
      seen.add(token);
    }
    if(e.type==='subAgentActivity'){
      const key=e.agentThreadId;
      const prefix=e.agentPath?.split('/').slice(0,-1).join('/');
      if(e.kind==='started'){
        if(prefix&&prefix!=='/root'&&!paths.has(prefix)&&sender===root){missing++;return;}
        spawn(key,paths.get(prefix)||sender,e.agentPath);
      }else if(e.kind==='interacted')message(sender,get(key));
      else if(e.kind==='completed')finish(get(key),'done');
      else if(['failed','errored','aborted','interrupted','cancelled'].includes(e.kind))finish(get(key),'failed');
    }
    if(e.type==='collabAgentToolCall'&&e.status==='completed'){
      const from=e.senderThreadId?(e.senderThreadId===main?root:get(e.senderThreadId)):sender;
      for(const dest of e.receiverThreadIds||[]){
        if(e.tool==='spawnAgent'&&from)spawn(dest,from);
        if(['sendInput','sendMessage','send_message','send_input'].includes(e.tool))
          message(from,dest===main?root:get(dest));
      }
    }
  }
  // Native Codex sends cumulative totals for separate threads. Resolve only
  // already-confirmed descendants and never project a private thread identifier.
  const meters=new Map();
  function usage(thread,data){
    const id=get(thread);
    if(id&&['claude','kimi'].includes(provider)&&Number.isSafeInteger(data?.total)&&data.total>(meters.get(id)??-1)){
      meters.set(id,data.total);
      emit({kind:'usage',id,usage:data});
      return;
    }
    if(!id||provider!=='codex')return;
    if(!meters.has(id))meters.set(id,codexUsage(thread,({sessionId,...usage})=>{
      emit({kind:'usage',id,usage});
    }));
    meters.get(id)(data);
  }
  // Kimi's Agent receipt has a structured prefix followed by untrusted
  // member text. OpenCode's completed tool can mean a *running* child.
  function delegate(u,key,prev){
    const type=prev?.type||String(u.name||u.title||'').toLowerCase();
    if(type!==(provider==='opencode'?'subagent':'agent'))return;
    if(!prev&&calls.size>=512)throw Error('原生事件超过观察上限');
    calls.set(key,{type});
    if(provider==='claude'){
      // The adapter reports the runtime's own task records, never tool text.
      const {agentId,status}=u.rawOutput||{};
      if(agentId){
        const id=spawn(agentId);
        if(u.status==='completed')finish(id,status==='completed'?'done':'failed');
      }else if(u.status==='failed')failed=true;
      if(u.status==='completed'||u.status==='failed')seen.add(key);
      return;
    }
    if(u.status!=='completed'&&u.status!=='failed')return;
    seen.add(key);
    if(u.status==='failed'){failed=true;return;}
    if(provider==='kimi'){
      const result=typeof u.rawOutput==='string'?u.rawOutput:u.content?.[0]?.content?.text;
      const header=result?.split(/\r?\n\r?\n/,1)[0]||'';
      const member=header.match(/^agent_id: (agent-[\w-]+)\r?\n/)?.[1];
      if(!member){missing++;failed=true;return;}
      const id=spawn(member);
      if(/^status: completed\r?$/m.test(header)&&/^stop_reason: completed\r?$/m.test(header))finish(id,'done');
      else if(!/^status: (?:running|pending)\r?$/m.test(header))finish(id,'failed');
    }else{
      const info=u.rawOutput?.metadata;
      if(!/^ses_[\w-]+$/.test(info?.sessionID||'')){missing++;failed=true;return;}
      const id=spawn(info.sessionID);
      if(['completed','succeeded'].includes(info.status))finish(id,'done');
      if(['failed','cancelled','aborted'].includes(info.status))finish(id,'failed');
    }
  }
  function tool(u){
    const key=u.toolCallId;
    if(!key||seen.has(key))return;
    const prev=calls.get(key);
    if(['claude','kimi','opencode'].includes(provider))return delegate(u,key,prev);
    const args=u.rawInput||u.args||{};
    const type=(u.name||u.title||prev?.type||'').replace(/^Run /i,'').toLowerCase();
    const action=args.action??prev?.action;
    const name=args.Recipient||args.recipient||args.agent||args.to||args.name||args.Role||prev?.name;
    if(!['swarm','subagent','invoke_subagent','send_message','post_message','wait_agent','read_board','swarm_wait'].includes(type))return;
    if(!prev&&calls.size>=512)throw Error('原生事件超过观察上限');
    calls.set(key,{type,name,action});
    if(u.status==='failed'){seen.add(key);return;}
    if(u.status!=='completed')return;
    seen.add(key);
    if(type==='subagent'||type==='invoke_subagent'||type==='swarm'&&action==='add'){
      if(type==='subagent'){
        const data=u.content?.find(x=>x.content?.type==='text')?.content?.text;
        if(data&&!/^started subagent /i.test(data)){missing++;return;}
      }
      const id=spawn(key);
      const alias=normalize(name);
      names.push(alias);
      if(alias)aliases.set(alias,[...(aliases.get(alias)||[]),id]);
      if(type==='swarm'){
        for(const item of u.content||[]){
          const raw=item.content?.text;
          if(typeof raw!=='string')continue;
          try{
            const result=JSON.parse(raw);
            if(result.status==='added'&&typeof result.conversation_id==='string')
              aliases.set(normalize(result.conversation_id),[id]);
          }catch{}
        }
      }
    }else if(type==='send_message'||type==='swarm'&&['send','message'].includes(action)){
      message(root,recipient(name));
    }else if(type==='post_message')emit({kind:'broadcast',id:root});
    else if(type==='swarm'&&action==='kill')finish(recipient(name),'stop');
    else if(['wait_agent','read_board','swarm_wait'].includes(type))emit({kind:'progress',id:root,step:'wait'});
  }
  return {item,tool,usage,get names(){return names.slice();},get count(){return ids.size;},get missing(){return missing;},
    get allDone(){return ids.size>0&&ids.size===ended.size;},
    get failed(){return ids.size===0?'没有收到 '+provider+' 原生子智能体的创建回执':
      failed?'原生子智能体执行失败，未确认完整交付':'';}};
}
