import {planHandoff,stageUnit} from './handoff-plan.mjs';
import {bounds} from './planner.mjs';

export function childSlots(state){
  if(state.plan.handoffChildren===false)return 0;
  const reserved=Object.values(state.jobs).reduce((n,j)=>n+1+(j.nativeChildren||0),0);
  const children=Object.values(state.run.agents).filter(a=>a.handoffChild).length;
  return Math.max(0,bounds(state.plan).max-reserved-children);
}

// Reserve only at dispatch, not while waiting for a planner. A concurrent
// handoff may have claimed the last available seat in the meantime.
function assign(state,id,unit,receipt,log){
  if(unit.child)return unit.child;
  if(!unit.delegate||!childSlots(state))return;
  const agents=state.run.agents;
  const child='H'+(Object.values(agents).filter(a=>a.handoffChild).length+1);
  agents['/root/'+child]={name:state.jobs[id].provider,role:child+' · 移交子成员',
    parent:'/root/'+id,duty:'分步交付',handoffChild:true};
  unit.child=child;
  receipt.decisions[receipt.completed].child=child;
  log(id,'message','委派接手步骤',child);
  return child;
}

// Keep a single Git writer. Children get independent model sessions, never
// an additional checkout, a larger file grant or recursive tool access.
export async function deliverHandoff(state,id,request,first,bridge,turn,ask,log,askChild,closeChild){
  const work=state.transfers[id];
  const receipt=state.run.reassignments.find(r=>r.seq===work.seq);
  const handoff={from:work.from,head:receipt.head,draft:work.draft};
  const context={...request,handoff};
  const rules='handoff.draft 是未验证的旧会话草稿，可能截断。仅供参考，须自行核实。';
  if(!work.units){
    const issues=state.checks.at(-1)?.review?.issues||[];
    const mustChange=issues.map(i=>i.file).filter(f=>request.job.files.includes(f));
    const input={...context,childSlots:childSlots(state),mustChange};
    work.units=await turn(id,[],signal=>planHandoff(input,
      (instruction,data)=>ask(rules+instruction,data,signal),signal));
    work.staged={};
    receipt.units=work.units.length;
    receipt.completed=0;
    receipt.decisions=work.units.map(u=>({action:u.action||'edit',count:u.files.length}));
    log(id,'progress','移交后拆分为 '+receipt.units+' 项');
  }
  while(receipt.completed<work.units.length){
    const unit=work.units[receipt.completed];
    if(unit.action!=='keep'){
      const child=assign(state,id,unit,receipt,log);
      const data={...context,unit,contents:{...request.contents,...work.staged},
        job:{...request.job,files:unit.files},step:receipt.completed+1,total:work.units.length,
        ...(child?{supervisor:id,child}:{})};
      const instruction=rules+'作为 '+(child?child+'（上级 '+id+'）':id)+' 按原任务完成当前 unit。contents 包含已完成步骤的代码。'+
        (unit.action==='rewrite'?'重新实现本步文件，保留要求的接口与行为。':'尽量保留已有正确实现，仅修改必要部分。')+
        '只交本步 job.files，返回 {"files":{"相对路径":"完整文件内容"}}。禁止弱化测试。'+
        (first?'必须交齐本步全部文件。':'返工仅交有变更的文件，本步无改动可返回 {"files":{}}。');
      try{
        if(child)log(child,'start','执行接手步骤');
        const out=await turn(id,unit.files,signal=>child
          ?askChild(child,instruction,data,signal):ask(instruction,data,signal),child||id);
        Object.assign(work.staged,stageUnit(unit,out?.files,first,id,bridge));
        if(child){
          log(child,'message','交回接手步骤',id);
          log(child,'done','子成员交付完成');
        }
      }catch(error){
        if(child)log(child,state.transfers[id]===work?'failed':'stop','子成员已停止');
        throw error;
      }finally{
        if(child)await closeChild(child);
      }
    }
    receipt.completed++;
    log(id,'progress','接手进度 '+receipt.completed+'/'+receipt.units);
  }
  if(!first&&!Object.keys(work.staged).length)receipt.completed=0;
  return work.staged;
}
