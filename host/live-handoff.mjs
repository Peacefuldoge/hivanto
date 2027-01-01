import {graphRows} from './adaptive.mjs';
import {providerSpec} from './modes.mjs';

// Only the owner of a live model turn can interrupt it. Git writes, the
// coordinator and other MCP sessions are deliberately outside this registry.
export function liveHandoffs(state,rt,sessions,specs,stop,log){
  const active=new Map();
  const {run}=state;
  async function turn(id,files,ask,writer=id){
    const controller=new AbortController();
    const signal=AbortSignal.any([stop,controller.signal]);
    const retired=Promise.withResolvers();
    const slot={controller,files,writer,retire:retired.resolve};
    active.set(id,slot);
    try{
      // Do not depend on a provider sending a final response after cancel.
      const result=await Promise.race([ask(signal),retired.promise]);
      signal.throwIfAborted();
      return result;
    }finally{
      active.delete(id);
      if(slot.change){
        await slot.closed;
        // Do not let a late answer or transport-specific cancellation error
        // from the retired session reach delivery validation or repo.apply.
        throw slot.change;
      }
    }
  }

  async function handoff({id,member,provider}){
    stop.throwIfAborted();
    if(id!==undefined&&id!==run.id)throw Error('当前批次已改变，请查询 swarm_status');
    if(!state.plan.native||state.phase!=='work'||run.status!=='running')
      throw Error('仅可移交运行中的桌面代码交付');
    if(!['codex','antigravity','claude','kimi','opencode','local'].includes(provider)||!rt.list.some(p=>p.id===provider))
      throw Error('接手厂商不可用，原成员继续执行');
    if(member===undefined){
      const choices=[...active.keys()].filter(k=>state.jobs[k].provider!==provider);
      if(choices.length>1)throw Error('请指定要移交的成员编号 · '+choices.join('、'));
      [member]=choices;
    }
    const slot=active.get(member);
    if(!slot)throw Error('没有匹配的交付会话，请在成员生成代码时移交');
    if(slot.busy)throw Error('该成员正在移交');
    const job=state.jobs[member],from=job.provider;
    if(from===provider)throw Error('成员已使用该厂商');
    slot.busy=true;
    try{
      // Preflight without disturbing the old writer. A slow ACP probe can
      // finish after this member has committed or started a different turn.
      const info=await rt.probe(provider,'');
      const spec={id:provider,model:info.model,effort:''};
      rt.validate(spec);
      stop.throwIfAborted();
      if(active.get(member)!==slot)throw Error('原交付回合已结束，未移交');
      const session=sessions.get(member);
      const prior=state.transfers?.[member];
      const writer=sessions.get(slot.writer);
      const partial=writer?.draft?.(slot.files)??{};
      const draft={...prior?.draft,...prior?.staged,...partial};
      const change=new WorkerChanged();
      const head=state.commits.findLast(c=>c.id===member)?.sha;
      const receipt={id:member,from,to:provider,t:Date.now(),seq:run.sequence+1,
        afterCommits:state.commits.length,head,live:true};
      (run.reassignments??=[]).push(receipt);
      (state.transfers??={})[member]={from,draft,seq:receipt.seq};
      (state.replacements??={})[member]=providerSpec(provider);
      delete job.model;
      delete job.effort;
      job.provider=provider;
      specs[member]=state.models[member]=spec;
      Object.assign(run.agents['/root/'+member],{name:provider,role:member+' · '+provider,duty:info.model});
      run.graph=graphRows(state.jobs);
      if(state.plan.mode==='homogeneous')run.mode='federated';
      sessions.delete(member);
      slot.change=change;
      slot.controller.abort(change);
      slot.retire();
      sessions.delete(slot.writer);
      slot.closed=Promise.all([...new Set([session,writer])].map(async s=>s?.close()));
      log('lead','reassign',member+' 移交 · '+from+' → '+provider,member);
      await slot.closed;
      stop.throwIfAborted();
      return {member,from,to:provider,seq:receipt.seq};
    }finally{
      if(!slot.change)slot.busy=false;
    }
  }
  return {turn,handoff};
}

export class WorkerChanged extends Error {}
