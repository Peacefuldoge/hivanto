import {nativeUsage} from './resources.mjs';
import {randomUUID} from 'node:crypto';
import {store} from './store.mjs';
import {runNative} from './native-run.mjs';
import {startTeam} from './team.mjs';
import {watchNewBatch} from './watch/service.mjs';
import {labels,providerSpec} from './modes.mjs';
import {captureDelivery} from './spaces.mjs';
import {allocateNative} from './native-trees.mjs';

const path=id=>id==='lead'?'/root':'/root/'+id;
const steps={connected:'已连接原生会话',wait:'核对原生成员交付',analyze:'分析中',implement:'处理中',verify:'验证中',report:'汇总中'};
export const nativeActions={
  solo:'Work on the user task yourself in THIS conversation. No workers, models, delegation or polling. Report progress via swarm_observe if useful. End with swarm_observe (id, status done or failed), then reply to the user.',
  native:'Use this foreground conversation’s NATIVE agents now. Delegate the requested work using the built-in subagent tools here, exchange real messages and wait for their results. No extra harness, no swarm_observe or reporting. The panel observes this turn automatically and closes the batch after your final reply. Do not wait for Hivantoji to finish before replying.',
  reported:'Use the native tools here and submit confirmed event metadata via swarm_observe. Finish with status done or failed.'
};
export function actionFor(run){
  if(run.driver==='reported')return nativeActions.reported;
  const lead=run.agents['/root'].name;
  const tools={codex:'spawn_agent / send_message / wait_agent',deepseek:'subagent (omit provider and model to inherit defaults) / send_message / wait_agent',
    claude:'Agent (foreground, wait for every result) / SendMessage',kimi:'Agent (synchronous only, one at a time)',opencode:'subagent (wait for a final result for each task)',
    workbuddy:'the available native subagent tool',antigravity:'invoke_subagent for code work, send_message / manage_subagents'};
  const panel=lead==='deepseek'?' Keep the Hivantoji sidebar visible. Avoid task and timeline tools that cover the panel when possible.':'';
  const isolate=run.isolate?' Use assignments in spawn order, including nested workers. Give EACH agent its own exact cwd and branch in its initial instructions. Use absolute paths in that worktree for all edits, and run tests there. The coordinator must keep the source checkout read-only. If the native client cannot access a worktree, stop and report it, never write to the source instead. Preserve worktrees. Do not commit, merge or push without authorization.':'';
  return nativeActions[run.mode]+(run.mode==='native'?' Tools: '+tools[lead]+'. Maximum '+run.limit+' descendants. '+(run.nested?'Nested delegation requested.':'Do not delegate further.')+panel+isolate:'');
}

// Foreground conversations report structured metadata only. No prompt, reasoning,
// code, arbitrary URLs, or private vendor IDs are accepted on this channel.
export function applyEvent(state,event,source){
  const {run,mode,nested,maxMembers,lead}=state;
  const {id,kind,parent='lead',to,step}=event;
  const key=path(id);
  const append=(who,kind,text,to='')=>{
    const t=Date.now();
    run.events.push({t,seq:++run.sequence,who:path(who),to:to?path(to):'',kind,text,source});
    if(kind!=='message')run.stages.push({t,label:text,detail:who});
  };
  if(run.events.length>=1000)throw Error('事件过多，请结束本批次');
  if(kind==='spawn'){
    if(mode==='solo')throw Error('独立模式不接受成员');
    const next=Object.keys(run.agents).length;
    if(next>maxMembers||id!=='M'+next||!run.agents[path(parent)]||parent!=='lead'&&!nested)
      throw Error('成员编号、上级或人数不符合本次授权');
    run.agents[key]={name:lead,role:id+' · 原生成员',parent:path(parent),duty:'原生子智能体',native:true};
    run.sessions[id]=1;
    append(parent,'message','原生委派',id);
    append(id,'start','原生成员已启动');
  }else{
    if(!run.agents[key])throw Error('未知成员');
    if(kind==='broadcast'&&mode!=='solo'&&!to){
      append(id,'message','原生公告板发言');
      run.events.at(-1).board=true;
    }else if(kind==='message'){
      if(id===to||!to||!run.agents[path(to)])throw Error('消息目标无效');
      append(id,'message','原生定向消息',to);
    }else if(kind==='progress'&&Object.hasOwn(steps,step))append(id,'progress',steps[step]);
    else if(id!=='lead'&&['done','failed','stop','resume'].includes(kind)){
      const last=run.events.findLast(e=>e.who===key&&['start','resume','done','failed','stop'].includes(e.kind));
      const ended=['done','failed','stop'].includes(last?.kind);
      if(kind==='resume'){
        if(ended)append(id,kind,'原生成员继续执行');
      }else{
        if(ended){
          if(source==='native')return;
          throw Error('原生成员已结束');
        }
        append(id,kind,kind==='done'?'原生成员完成':kind==='failed'?'原生成员失败':'原生成员停止');
        if(event.evidence==='declared')run.events.at(-1).evidence='declared';
      }
    }else throw Error('无效观察事件');
  }
}

async function discussion(rt,lead,input,policy,save){
  const {workers,maxMembers,mode}=policy;
  const list=input.members??Array.from({length:Math.min(2,maxMembers)},(_,i)=>({provider:workers[i%workers.length],role:i?'核查':'分析'}));
  const allowed=mode==='federated'?[...new Set([lead,...workers])]:workers;
  if(!list.length||list.length>maxMembers||list.some(m=>!allowed.includes(m.provider))||(mode==='federated'&&list.every(m=>m.provider===lead)))throw Error('讨论人数或厂商不符合限制');
  const team=[];
  for(const entry of [{provider:lead,role:'主控'},...list]){
    const spec=providerSpec(entry.provider,entry);
    const info=await rt.probe(spec.id,spec.model||'');
    team.push({...spec,automatic:!entry.model&&!entry.effort&&!(spec.id==='deepseek'&&process.env.SWARM_DSH_MODEL),role:entry.role,model:info.model,effort:spec.effort||''});
  }
  return startTeam({goal:input.goal,team,mode,maxTurns:input.maxTurns,limits:input.limits,decisions:input.decisions,inheritedContext:input.inheritedContext},rt,save);
}

import {raise} from './guard.mjs';
export async function startObservation(config,rt,input,policy,notify,externalStore){
  const {file,root,lead}=config;
  const {mode,driver,nested,maxMembers}=policy;
  const db=externalStore||store(file);
  const persist=externalStore?db.save:watchNewBatch(file,db.save,input.watch);
  let state,job,closed=false,timer;
  const save=s=>{
    if(config.session)Object.assign(s.run,config.session.fields);
    const workspace=config.deliverySpace||config.free;
    if(workspace){
      try{captureDelivery(workspace,s,mode==='solo'?0:mode==='native'?maxMembers:Object.keys(s.run.agents).length-1);}
      catch(error){
        if(config.free)throw error;
        s.run.deliveryWarning='空间文件暂不可用，批次仍保留在历史中';
      }
    }
    state=s;persist(s);notify(s);
  };
  const closeDb=()=>{if(!closed){closed=true;clearTimeout(timer);if(!externalStore)db.close();}};
  try{
    if(input.isolate&&(mode!=='native'||driver!=='conversation'))throw Error('仅当前原生对话支持独立工作树');
    if(input.taskType==='discussion'){
      if(input.resumeId){
        const prior=db.read(input.resumeId);
        if(prior?.kind!=='discussion'||prior.root!==root||prior.lead!==lead||prior.run.status!=='paused')throw Error('讨论状态已改变');
        raise(prior.run,input.limits);
        for(const spec of prior.team)await rt.probe(spec.id,spec.model);
        job=startTeam(prior,rt,save,prior);
      }else job=await discussion(rt,lead,{...input,inheritedContext:config.session?.context},policy,s=>save(Object.assign(s,{kind:'discussion',mode,root,lead})));
      return {snapshot:()=>state,append:job.append,finished:job.finished,async close(){
        if(job.run.status==='running')job.cancel();
        try{await job.finished;}finally{closeDb();}
      }};
    }
    const run={id:randomUUID(),mode,driver,title:labels[mode]+' · '+(driver==='session'?'原生会话':'当前对话'),
      status:'running',start:Date.now(),sequence:1,agents:{'/root':{name:lead,role:'主控',parent:'',duty:labels[mode]}},
      events:[],sessions:{lead:1},stages:[],result:''};
    state={kind:'observation',mode,driver,root,lead,nested,maxMembers,goal:input.goal,phase:'observe',run};
    const automatic=driver==='conversation'&&mode==='native';
    if(automatic)Object.assign(run,{capture:'binding',limit:maxMembers,nested});
    const trees=input.isolate?await allocateNative(config,maxMembers):null;
    if(trees){
      state.isolation=trees.initial;
      run.isolate=true;
      run.start=Date.now();
    }
    const source=automatic||driver==='session'?'native':'reported';
    run.events.push({t:run.start,seq:1,who:'/root',to:'',kind:'start',text:run.title,source});
    save(state);
    const finish=(status,result)=>{
      if(state.run.status!=='running')return;
      const r=state.run;
      clearTimeout(timer);
      state.phase='done';
      r.end=Date.now();r.status=status;r.result=result;
      r.events.push({t:r.end,seq:++r.sequence,who:'/root',to:'',kind:status,
        text:status==='done'?'主控已结束':'主控未完成',source});
      save(state);
    };
    const ctrl=new AbortController();
    let finished,record;
    if(automatic){
      let watcher,pollTimer,settled=false,nextScan=0;
      const ready=Promise.withResolvers();
      finished=ready.promise;
      const end=(status,message)=>{
        if(settled)return;
        settled=true;
        clearTimeout(pollTimer);
        try{
          run.capture=run.capture==='live'?'closed':'unavailable';
          finish(status,message);
          ready.resolve();
        }catch(e){ready.reject(e);}
        finally{watcher?.close?.();}
      };
      let measured=false;
      const emit=event=>{
        if(settled)return;
        if(event.kind==='usage'){if(nativeUsage(state,event))measured=true;return;}
        applyEvent(state,event,'native');
      };
      const poll=async()=>{
        try{
          const previous=run.sequence;
          if(!watcher){
            const create=rt.createWatcher||(await import('./watch-'+lead+'.mjs')).createWatcher;
            if(settled)return;
            watcher=await create({receiptRoot:root,root:['deepseek','claude','kimi','opencode'].includes(lead)&&input.clientRoot||root,id:run.id,start:run.start,emit,
              expectedSession:config.session?.fields?.sessionId});
          }
          const info=await watcher.poll();
          if(settled)return;
          if(info.bound&&run.capture!=='live'){
            run.capture='live';
            emit({kind:'progress',id:'lead',step:'connected'});
          }
          if(!info.bound&&Date.now()-run.start>90000)
            return end('failed','未找到本次对话的启动回执，请检查客户端的本地记录支持。没有切换到隔离会话。');
          const missing=Number.isInteger(info.missing)?info.missing:0;
          let changed=run.unattributed!==missing;
          run.unattributed=missing;
          const final=info.bound&&(info.done||info.failed||info.stopped);
          if(trees&&info.bound&&(final||Date.now()>=nextScan)){
            const updated=await trees.refresh(final);
            if(settled)return;
            changed||=JSON.stringify(state.isolation)!==JSON.stringify(updated);
            state.isolation=updated;
            nextScan=Date.now()+2500;
            if(final&&updated.sourceChanged)return end('failed','原目录 Git 状态发生变化或无法核对，无法确认隔离效果。已保留工作树。');
            if(final&&updated.slots.some(slot=>slot.invalid))return end('failed','原生工作树位置、分支或状态无法核对。已保留工作树。');
          }
          if(final){
            if(info.stopped)return end('stop','当前对话已停止');
            if(info.failed)return end('failed','当前原生任务未完成');
            if(Object.keys(run.agents).length===1)return end('failed','本轮未观测到子成员，无法确认原生委派');
            if(nested&&!Object.values(run.agents).some(a=>a.parent&&a.parent!=='/root'))
              return end('failed','未观察到下级委派');
            const failed=Object.keys(run.agents).some(key=>run.events.findLast(e=>e.who===key&&['resume','done','failed','stop'].includes(e.kind))?.kind==='failed');
            return failed?end('failed','原生成员报告失败'):end('done','当前对话已结束，详见原生成员回执');
          }
          if(run.sequence!==previous||changed||measured)save(state);
          measured=false;
          pollTimer=setTimeout(poll,650);
          pollTimer.unref();
        }catch{
          end('failed','自动采集已停止，请检查原生会话、成员上限和嵌套授权。');
        }
      };
      timer=setTimeout(()=>end('stop','本次观察超过一小时'),3600000);
      timer.unref();
      ctrl.signal.addEventListener('abort',()=>end('stop','当前对话已断开'),{once:true});
      void poll();
    }else if(driver==='conversation'||driver==='reported'){
      const ready=Promise.withResolvers();
      finished=ready.promise;
      record=({id,events=[],status='running',sequence,summary})=>{
        if(id!==state.run.id||state.run.status!=='running')throw Error('当前对话没有匹配的观察任务');
        if(sequence!==undefined&&sequence!==state.run.sequence)throw Error('事件序号已变化，请先检查状态');
        if(!events.length&&status==='running')throw Error('缺少事件');
        const next=structuredClone(state);
        for(const event of events)applyEvent(next,event,source);
        if(status==='done'&&mode==='native'&&Object.keys(next.run.agents).length===1)
          throw Error('尚未观察到原生成员，不得标记成功');
        if(status==='done'&&nested&&!Object.values(next.run.agents).some(a=>a.parent&&a.parent!=='/root'))
          throw Error('尚未观察到下级委派，不得标记嵌套成功');
        if(summary&&status==='done')next.handover=summary;
        if(status==='running')save(next);
        else{
          state=next;
          finish(status,status==='done'?'当前对话已完成':'当前对话未完成');
          ready.resolve();
        }
      };
      timer=setTimeout(()=>{finish('stop','当前对话观察超时');ready.resolve();},3600000);
      timer.unref();
      ctrl.signal.addEventListener('abort',()=>{finish('stop','当前对话已断开');ready.resolve();},{once:true});
    }else{
      finished=(async()=>{
        try{
          const outcome=await (rt.native||runNative)(rt,{lead,goal:input.goal,inheritedContext:config.session?.context,limit:maxMembers,nested,
            model:policy.spec?.model,effort:policy.spec?.effort},ctrl.signal,e=>{
            if(e.kind==='usage')nativeUsage(state,e);
            else applyEvent(state,e,source);
            save(state);
          });
          run.unattributed=outcome.missing;
          if(nested&&!Object.values(run.agents).some(a=>a.parent&&a.parent!=='/root'))
            throw Error('原生会话未公开可核验的下级委派，不能确认嵌套完成');
          finish('done',outcome.result);
        }catch(e){finish(ctrl.signal.aborted?'stop':'failed',rt.scrub(e.message,320));}
      })();
    }
    return {snapshot:()=>{
      // Reported events replace state with a clone while discovery may still
      // be updating the original run. Reflect the verified link immediately.
      if(config.session)Object.assign(state.run,config.session.fields);
      return state;
    },append(update){
      if(driver==='session'||state.run.status!=='running'||state.goal.length+update.length+1>4000)return false;
      state.goal+='\n'+update;
      state.run.stages.push({t:Date.now(),label:'追加要求',detail:'lead'});
      save(state);
      return true;
    },record,finished,async close(){
      ctrl.abort();
      try{await finished;}finally{closeDb();}
    }};
  }catch(e){closeDb();throw e;}
}
