// Raw tool inputs, private thread ids and untrusted provider text stay in the adapter.
// The public graph contains only per-run ordinals and observed event categories.
export function nativeEvents({provider,limit,nested,emit}){
  const ids=new Map(),paths=new Map(),seen=new Set(),calls=new Map(),ended=new Set();
  const root='lead';
  const get=key=>key==null?undefined:ids.get(key);
  let missing=0;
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
  function finish(id,status){
    if(!id||ended.has(id))return;
    ended.add(id);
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
  function tool(u){
    const key=u.toolCallId;
    if(!key||seen.has(key))return;
    const prev=calls.get(key);
    const args=u.rawInput||u.args||{};
    const type=(u.name||u.title||prev?.type||'').replace(/^Run /i,'').toLowerCase();
    const action=args.action??prev?.action;
    const name=args.name||args.Role||args.agent||args.Recipient||args.recipient||args.to||prev?.name;
    if(!['swarm','subagent','invoke_subagent','send_message','wait_agent','read_board'].includes(type))return;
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
      spawn(name||key);
    }else if(type==='send_message'||type==='swarm'&&['send','message'].includes(action)){
      message(root,get(name));
    }else if(type==='swarm'&&action==='kill')finish(get(name),'stop');
    else if(type==='wait_agent'||type==='read_board')emit({kind:'progress',id:root,step:'wait'});
  }
  return {item,tool,get count(){return ids.size;},get missing(){return missing;},
    get allDone(){return ids.size>0&&ids.size===ended.size;},
    get failed(){return ids.size===0?'没有收到 '+provider+' 原生子智能体的创建回执':'';}};
}
