import {isDeepStrictEqual as same} from 'node:util';
import {bounds,graph} from './planner.mjs';

export const graphRows=jobs=>Object.entries(jobs).map(([id,j])=>({id,provider:j.provider,
  ...(j.parent?{parent:j.parent}:{}),dependsOn:j.dependsOn,files:j.files,task:j.task}));

const assigned=(state,id)=>state.git?.workers[id]||state.jobs[id].nativeChildren||state.briefs?.[id]||
  state.run.events.some(e=>e.who==='/root/'+id||e.to==='/root/'+id);
const edges=jobs=>Object.entries(jobs).map(([id,j])=>({id,dependsOn:j.dependsOn}));

// A revision is a complete replacement plan. Validate it before closing a
// session, touching the live graph or changing a checkpoint. Committed
// ownership and the user's original acceptance tests are never negotiable.
export function revision(state,raw,bridge){
  const {jobs,plan,files,tests,commits,pending}=state;
  const frozen=new Set(commits.map(c=>c.id));
  const next=graph(raw,plan,bridge,{revision:true,replacements:state.replacements});
  const ids=Object.keys(next.jobs);
  const reserved=Object.values(state.run.agents||{}).filter(a=>a.handoffChild).length;
  if(reserved+Object.values(next.jobs).reduce((n,j)=>n+1+(j.nativeChildren||0),0)>bounds(plan).max)
    throw Error('成员数量超过移交后可用名额');
  if(files.some(f=>!next.files.includes(f))||tests.some(f=>!next.tests.includes(f))||
    (plan.native?.jobs&&(next.files.length!==files.length||next.tests.length!==tests.length)))
    throw Error('不得丢失已计划文件、减少测试或扩展显式分工范围');
  const added=ids.filter(id=>!jobs[id]);
  const removed=Object.keys(jobs).filter(id=>!next.jobs[id]);
  const changed=ids.filter(id=>jobs[id]&&!same(jobs[id],next.jobs[id]));
  if(!added.length&&!removed.length&&!changed.length&&tests.length===next.tests.length)return;
  for(const id of removed){
    if(frozen.has(id)||assigned(state,id))throw Error('不能撤销已派发的成员');
  }
  for(const id of [...added,...changed]){
    const before=jobs[id],after=next.jobs[id];
    if(before?.model!==after.model||before?.effort!==after.effort||
       before?.nativeChildren!==after.nativeChildren||before?.nativeChildren||
       (before?.model||before?.effort)&&before.provider!==after.provider)
      throw Error('不能修改原生咨询或模型授权');
    if(frozen.has(id)&&(!Object.hasOwn(pending,id)||!same({...before,task:after.task,dependsOn:after.dependsOn},after)))
      throw Error('已提交的分工只能在返工时细化任务和调整依赖');
    if(before&&!frozen.has(id)&&assigned(state,id))throw Error('已派发的工作树或委派不可重新分配');
  }
  if(Object.values(jobs).some(j=>j.nativeChildren)&&(added.length||removed.length))
    throw Error('原生子成员占用保留编号，不可增减工作树成员');
  const remaining=Object.fromEntries(ids.filter(id=>!frozen.has(id)||Object.hasOwn(pending,id))
    .map(id=>[id,pending[id]||'首次交付']));
  return {...next,pending:remaining,delta:{t:Date.now(),afterCommits:commits.length,added,removed,changed,
    previousEdges:edges(jobs),edges:edges(next.jobs)}};
}

const instructions='你是执行中的主控。根据目标、已提交文件和审查意见，判断是否需要重构剩余任务。'+
  '默认只返回 {"action":"keep"}。若目标要求动态调整或确有必要，返回 {"action":"revise","jobs":[完整的新任务图，包含原样保留的已交付节点],"tests":["全部测试路径"]}。'+
  '仅简单低风险的新任务可附加 simple:true。每个任务按当前 jobs 结构给出 id、provider、task、files、dependsOn。可以合并未派发成员、拆分出新成员、重新分工或修改依赖。'+
  '编号沿用原值，新增编号限空余的 M1 至 M8。总人数在 min 和 max 之间，单文件只能归一人，测试与开发分开。'+
  'locked 成员必须保留，只有返工中的成员可调整 task 与 dependsOn。禁止改变模型或原生子成员数，不得减少已有文件和测试。'+
  '仅 allowNewFiles=true 时可在 scope 内追加必要文件。禁止用调整计划规避审查、测试或权限。';

export async function consider(state,bridge,ask,contents,goal){
  const {plan,jobs,tests,pending,checks,commits}=state;
  const locked=Object.keys(jobs).filter(id=>assigned(state,id));
  const limits=bounds(plan);
  limits.max-=Object.values(state.run.agents||{}).filter(a=>a.handoffChild).length;
  const req={checkpoint:state.reconsider,goal,...limits,scope:plan.scope,
    providers:plan.team.slice(1).map(s=>s.id),allowNewFiles:!plan.files&&!plan.native?.jobs,
    locked,rework:locked.filter(id=>Object.hasOwn(pending,id)&&commits.some(c=>c.id===id)),
    jobs:Object.entries(jobs).map(([id,j])=>({id,...j})),tests,
    issues:checks.at(-1)?.review?.issues,commits:commits.map(({id,sha})=>({id,sha:sha.slice(0,8)})),
    delivered:Object.fromEntries([...new Set(commits.map(c=>c.id))].flatMap(id=>
      jobs[id].files.map(f=>[f,contents[f]?.slice(0,1200)])))};
  const out=await ask('lead',instructions,req);
  if(out?.action==='keep')return;
  if(out?.action!=='revise')throw Error('无效的重规划决定');
  return revision(state,out,bridge);
}
