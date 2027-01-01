import {createHash} from 'node:crypto';
import {providerSpec} from './modes.mjs';
import {graphRows} from './adaptive.mjs';

// The preview never opens a scheduler, probes a model or forwards a prompt.
// Bind consent to the exact saved checkpoint, member and new provider.
export function previewReassignment(state,request,available){
  if(state?.kind!=='code'||state.schema!==4||!state.plan?.native||
    !['failed','paused'].includes(state.run.status)||state.phase!=='work')
    throw Error('仅可更换失败或暂停批次中待交付的成员');
  const {member,provider}=request??{};
  if(!/^M[1-8]$/.test(member)||typeof member!=='string'||!Object.hasOwn(state.pending??{},member)||
     !state.jobs?.[member])throw Error('只能更换一个仍待交付的成员');
  const {jobs,run,plan}=state;
  const job=jobs[member],lead=plan.team[0].id;
  if(job.nativeChildren||state.inflightNative?.[member])throw Error('原生咨询成员不可换人，请保留旧批次并另行规划');
  if(provider===job.provider)throw Error('成员已使用该厂商');
  if(!['codex','deepseek','antigravity','workbuddy','claude','kimi','opencode','local'].includes(provider)||!available.includes(provider)||
     !plan.team.some(s=>s.id===provider)||plan.mode!=='federated')
    throw Error('厂商不可用或超出原批次授权，未更改任何成员');
  const team=Object.entries(jobs).map(([id,j])=>({
    id,from:j.provider,to:id===member?provider:j.provider,pending:Object.hasOwn(state.pending,id),
    head:state.commits.findLast(c=>c.id===id)?.sha
  }));
  const confirm=createHash('sha256').update(JSON.stringify([state,member,providerSpec(provider)])).digest('hex').slice(0,24);
  return {id:run.id,resumed:false,lead,member,team,confirm,
    pending:team.filter(m=>m.pending).map(m=>m.id),adaptiveAfter:false,
    billing:'主控和待交付成员可能产生模型费用，层级确认及后续审查退回也可能产生费用。已确认提交将复用。',
    action:'仅在用户授权后用相同 id、member、provider 和 reassign.confirm 确认。同批次续作，替换成员使用新厂商默认模型，保留其余分工，后续固定当前团队。取消请勿提交确认码。'};
}

// Invoked under the scheduler's exclusive owner lock. develop() persists the
// revised checkpoint and the resume event together before opening a session.
export function applyReassignment(state,request,available){
  const preview=previewReassignment(state,request,available);
  if(request.confirm!==preview.confirm)throw Error('确认码不匹配或批次已变化，请重新预览换人');
  const {member:id,provider:to}=request;
  const {run,jobs,commits}=state;
  const from=jobs[id].provider,t=Date.now(),seq=++run.sequence;
  const head=commits.findLast(c=>c.id===id)?.sha;
  (run.reassignments??=[]).push({id,from,to,seq,t,afterCommits:commits.length,head});
  const text=id+' 换人 · '+from+' → '+to;
  run.events.push({t,seq,kind:'reassign',who:'/root',to:'/root/'+id,text,source:'summary'});
  run.stages.push({t,label:text,detail:'lead'});
  // Preserve the authorized plan and all previous receipts. Only this ID can
  // use the lead's provider as a worker. Never pass the former model or effort.
  jobs[id]={...jobs[id],provider:to};
  delete jobs[id].model;
  delete jobs[id].effort;
  delete state.models[id];
  // A confirmed offline replacement starts a new delivery. Never advance
  // the former provider's unfinished live receipt with the new session.
  if(state.transfers)delete state.transfers[id];
  (state.replacements??={})[id]=providerSpec(to);
  Object.assign(run.agents['/root/'+id],{name:to,role:id+' · '+to,duty:'检测模型'});
  run.graph=graphRows(jobs);
  run.adaptive=false;
  delete state.reconsider;
}
