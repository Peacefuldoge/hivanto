// A project owns its writer only for the lifetime of the job. Hub commands use
// the same scheduler and approval checks as a standalone project window.
import {randomBytes} from 'node:crypto';
import {realpathSync} from 'node:fs';
import {projectId,isWorkspaceSession} from './sessions.mjs';
import {workspaceFor,activeSpace,captureDelivery} from './spaces.mjs';
import {watchNewBatch} from './watch/service.mjs';
import {postDecision,respond,raise} from './guard.mjs';
import {reviewable,loadNotes,saveNotes,recordRework,buildReworkPrompt} from './review.mjs';
import {store,schedulerIdle} from './store.mjs';
import {develop} from './code.mjs';
import {applyReassignment} from './reassign.mjs';
import {startTeam} from './team.mjs';
import {startObservation} from './observation.mjs';

export function projectRunner({runtime,file,inventoryRoot,db,desktop,scoped,code,onSave}){
  let current,busy=false,closing=false;
  let writer;
  function acquire(recover){
    if(!scoped)return;
    if(writer)throw Error('请先结束当前批次');
    try{writer=store(file,{root:inventoryRoot,recover});}
    catch(error){
      if(error.errcode===5)throw Error('已有其他调度器正在使用此任务库，请稍后再试');
      throw error;
    }
  }
  function release(){
    writer?.close();
    writer=undefined;
  }
  function track(job){
    current=job;
    if(scoped)job.finished.then(release,release);
  }
  const active=()=>!!(busy||writer||current?.run.status==='running');
  const compatible=state=>!!code&&state?.schema===4&&state.root===realpathSync.native(code.root)
    &&JSON.stringify(state.plan)===JSON.stringify(code.plan);
  const initial=inventoryRoot&&workspaceFor(inventoryRoot);
  let workspaceKind=initial?.kind,recheck=Date.now()+5000;
  function currentSpace(){
    if(initial.kind==='free')activeSpace(initial.id);
    if(Date.now()>=recheck){workspaceKind=undefined;recheck=Date.now()+5000;}
    const s=workspaceFor(inventoryRoot,undefined,workspaceKind);
    if(initial.registered&&!s.registered)throw Error('项目授权已移除');
    workspaceKind=s.kind;
    return s;
  }
  function persist(state){
    if(initial&&state.kind!=='code'&&(initial.registered||scoped&&state.run.sessionId)){
      try{captureDelivery(initial,state,state.maxMembers??Math.max(0,Object.keys(state.run.agents).length-1));}
      catch{state.run.deliveryWarning='空间文件暂不可用，批次仍保留在历史中';}
    }
    if(inventoryRoot&&!state.root)state.root=inventoryRoot;
    if(scoped){
      if(state.root!==inventoryRoot||!writer)throw Error('批次与当前项目不匹配');
      state.run.projectId=projectId(inventoryRoot);
    }
    (scoped?writer:db).save(state);
    if(onSave)onSave(state);
  }
  if(!scoped){
    const latest=db.list().find(t=>t.status!=='archive');
    if(latest)current={run:db.read(latest.id).run};
  }
  const lookup=(id,{includeArchive=false}={})=>{
    if(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))return;
    if(inventoryRoot){
      const entry=db.read(id)||desktop?.read(id);
      if(entry?.root===inventoryRoot&&entry.run.id===id&&(includeArchive||!entry.archive))return entry;
      return;
    }
  };
  function decide(id,data){
    if(initial)currentSpace();
    if(current?.run.id===id&&current.run.status==='running')return respond(current.run,data);
    const entry=lookup(id);
    if(!entry)throw Error('批次不存在');
    const source=db.read(id)?file:desktop?.source(id);
    if(!source||source===':memory:')throw Error('批次已结束');
    postDecision(source,entry.run,data);
  }
  async function dispatch(route,data,json){
    if(closing)throw Error('服务正在关闭');
    if(inventoryRoot&&route==='review-rework'){
      if(currentSpace().kind!=='git')throw Error('当前空间不是 Git 项目');
      const entry=lookup(data.id);
      if(!reviewable(entry,inventoryRoot))throw Error('没有已验收的交付');
      const head=entry.checks.at(-1).sha;
      if(data.head!==head)throw Error('提交已改变，请刷新');
      const savedNotes=data.notes!==undefined?saveNotes(inventoryRoot,entry.run.id,head,data.notes,{base:entry.base,target:entry.target}).notes:loadNotes(inventoryRoot,entry.run.id,head);
      const reworkGoal=buildReworkPrompt(head,savedNotes,entry.goal);
      if(active()||closing)return json({error:'已有任务运行，请先结束当前批次'},409);
      const available=new Set(runtime.list.map(p=>p.id));
      const origPlan=entry.plan||{};
      const origTeam=Array.isArray(origPlan.team)?origPlan.team:[];
      const canCode=origTeam.length>=2&&origTeam.every(p=>available.has(p.id))&&(origPlan.scope||origTeam.length===3);
      const saveRework=watchNewBatch(file,state=>{
        state.run.reworkOf=entry.run.id;
        if(entry.run.sessionId)state.run.sessionId=entry.run.sessionId;
        persist(state);
      },data.watch);
      acquire();
      busy=true;
      try{
        if(canCode){
          const change=Object.entries(savedNotes).map(([k,v])=>k+'：'+v).join('\n').slice(0,1200);
          const reworkPlan={...origPlan,goal:reworkGoal,change};
          const ctrl=new AbortController();
          const job={pause:()=>ctrl.abort(),cancel:()=>ctrl.abort(Error('cancel'))};
          const ready=Promise.withResolvers();
          job.finished=develop(reworkPlan,runtime,state=>{
            job.run=state.run;
            saveRework(state);
            ready.resolve();
          },ctrl.signal,inventoryRoot,null,undefined,job).catch(e=>{
            ready.reject(e);
            console.error(runtime.scrub(e.message,300));
          });
          await ready.promise;
          if(closing){job.pause();await job.finished;throw Error('服务正在关闭');}
          track(job);
          recordRework(inventoryRoot,entry.run.id,head,{reworkId:job.run.id,mode:'code',count:Object.keys(savedNotes).length});
          return json({id:job.run.id,mode:'code',count:Object.keys(savedNotes).length});
        }
        const nativeIds=['codex','antigravity','deepseek','workbuddy','claude','kimi','opencode'];
        const leadSpec=origTeam[0]&&available.has(origTeam[0].id)&&nativeIds.includes(origTeam[0].id)?origTeam[0]:null;
        if(!leadSpec)throw Error('当前没有可用的返工执行客户端');
        // A reopened review can be the first request of a fresh runtime.
        // Probe the recorded model before validating its reasoning level.
        const info=await runtime.probe(leadSpec.id,leadSpec.model||'');
        if(closing)throw Error('服务正在关闭');
        const spec={id:leadSpec.id,model:info.model,effort:leadSpec.effort||''};
        runtime.validate?.(spec);
        const observer=await startObservation({lead:spec.id,root:inventoryRoot},runtime,
          {goal:reworkGoal.slice(0,1200),mode:'native',team:[spec],maxMembers:2},
          {mode:'native',driver:'session',spec,maxMembers:2,nested:false},()=>{},{save:saveRework});
        track({run:observer.snapshot().run,finished:observer.finished,cancel:()=>observer.close()});
        recordRework(inventoryRoot,entry.run.id,head,{reworkId:current.run.id,mode:'native',count:Object.keys(savedNotes).length});
        return json({id:current.run.id,mode:'native',count:Object.keys(savedNotes).length});
      }catch(error){release();throw error;}finally{busy=false;}
    }
    if(scoped&&route==='recover'){
      const record=db.read(data.id);
      if(!record||record.archive||record.run.status!=='running'||active()||closing||!schedulerIdle(file))
        return json({error:'当前批次无法整理，请刷新后重试'},409);
      acquire(data.id);
      try{return json({id:data.id,status:db.read(data.id)?.run.status});}
      finally{release();}
    }
    const save=route==='start'||route==='code'?watchNewBatch(file,persist,data.watch):persist;
    let prior=route==='resume'?db.read(data.id):null;
    if(route==='resume'&&(!prior||prior.archive))throw Error('任务不可恢复');
    if(code&&(route==='code'||(route==='resume'&&prior?.kind==='code'))){
      if(active()||closing)return json({error:'已有任务运行'},409);
      acquire();
      busy=true;
      try {
        if(prior&&scoped)prior=db.read(data.id);
        if(route==='resume'&&!prior)throw Error('任务不可恢复');
        if(prior&&(!compatible(prior)||!['paused','failed'].includes(prior.run.status)))throw Error('原计划或仓库不匹配');
        if(prior)raise(prior.run,data.limits);
        if(prior&&code.reassign)applyReassignment(prior,code.reassign,runtime.list.map(p=>p.id));
        const ctrl=new AbortController();
        const job={pause:()=>ctrl.abort(),cancel:()=>ctrl.abort(Error('cancel'))};
        const ready=Promise.withResolvers();
        job.finished=develop(code.plan,runtime,state=>{
          if(prior)delete state.run.watchPendingUntil;
          else if(code.session)Object.assign(state.run,code.session.fields);
          job.run=state.run;
          save(state);
          ready.resolve();
        },ctrl.signal,code.root,prior,prior?undefined:code.pauseAfter,job).catch(e=>{
          ready.reject(e);
          console.error(runtime.scrub(e.message,300));
        });
        await ready.promise;
        if(closing){job.pause();await job.finished;throw Error('服务正在关闭');}
        track(job);
        return json({id:job.run.id});
      }catch(error){release();throw error;}finally{busy=false;}
    }
    if (route==='start'||route==='resume') {
      if(initial)currentSpace();
      let sessionId;
      if(route==='start'&&data.conversation!==undefined){
        if(!initial)throw Error('请先打开空间');
        if(data.conversation==='new')sessionId='workspace:'+randomBytes(12).toString('hex');
        else{
          if(!isWorkspaceSession(data.conversation)||!db.list().some(r=>r.sessionId===data.conversation))
            throw Error('请选择当前空间的工作台对话');
          sessionId=data.conversation;
        }
      }
      let saved=false;
      const record=state=>{
        if(sessionId)state.run.sessionId=sessionId;
        save(state);
        saved=true;
      };
      if (active()||closing) return json({error:'请先结束当前批次'},409);
      acquire();
      busy=true;
      try {
        let checkpoint;
        if(route==='resume'){
          checkpoint=db.read(data.id);
          if(['code','observation'].includes(checkpoint?.kind)||checkpoint?.archive||!['paused','failed'].includes(checkpoint?.run.status))throw Error('任务不可恢复');
          raise(checkpoint.run,data.limits);
          for(const spec of checkpoint.team)await runtime.probe(spec.id,spec.model);
        }
        if(closing)throw Error('服务正在关闭');
        if(!checkpoint&&data.mode==='native'){
          if(data.decisions||data.limits)throw Error('原生观察不支持执行护栏');
          if(!Array.isArray(data.team)||data.team.length!==1||typeof data.goal!=='string'||!data.goal.trim()||data.goal.length>1200)
            throw Error('原生模式请选择一名主控并说明目标');
          const spec=data.team[0],maxMembers=data.maxMembers??2;
          runtime.validate(spec);
          if(!['deepseek','codex','antigravity','workbuddy','claude','kimi','opencode'].includes(spec.id))throw Error('原生模式不支持此客户端');
          if(!Number.isInteger(maxMembers)||maxMembers<1||maxMembers>8||data.nested&&maxMembers<2)
            throw Error('成员上限应为 1–8，嵌套至少需要两名成员');
          const observer=await startObservation({lead:spec.id,root:inventoryRoot},runtime,data,
            {mode:'native',driver:'session',spec,maxMembers,nested:data.nested===true},()=>{},{save:record});
          track({run:observer.snapshot().run,finished:observer.finished,cancel:()=>observer.close()});
        }else track(startTeam(checkpoint||data,runtime,record,checkpoint));
        current.finished.catch(()=>console.error('未能保存任务，请检查数据库与磁盘空间'));
        // startTeam runs its first save synchronously, with errors on finished.
        if(!saved){await current.finished;throw Error('批次未能保存');}
        return json({id:current.run.id});
      }catch(error){release();throw error;}finally{busy=false;}
    }
    if (route==='cancel'||route==='pause') {
      if(current?.run.status!=='running'||data.id!==current.run.id)throw Error('当前批次已改变，请刷新');
      if(!current[route])throw Error('当前批次不支持此操作');
      current[route]();
      await current.finished;
      return json({});
    }
    json({},404);
  }

  async function close(){
    closing=true;
    if(current?.run.status==='running')(current.pause||current.cancel)();
    try{await current?.finished;}finally{release();db.close?.();}
  }
  return {currentSpace,initial,active,compatible,dispatch,decide,lookup,close,
    get current(){return current;},snapshot:()=>current?.run.id?db.read(current.run.id):null};
}
