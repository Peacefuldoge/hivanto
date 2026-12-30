import {planHandoff,stageUnit} from './handoff-plan.mjs';

// One branch, one commit. Intermediate files are kept in the private
// checkpoint until all units have passed their own scope checks.
export async function deliverHandoff(state,id,request,first,bridge,turn,ask,log){
  const work=state.transfers[id];
  const receipt=state.run.reassignments.find(r=>r.seq===work.seq);
  const handoff={from:work.from,head:receipt.head,draft:work.draft};
  const context={...request,handoff};
  const rules='handoff.draft 是未验证的旧会话草稿，可能截断。仅供参考，须自行核实。';
  if(!work.units){
    work.units=await turn(id,[],signal=>planHandoff(context,
      (instruction,data)=>ask(rules+instruction,data,signal),signal));
    work.staged={};
    receipt.units=work.units.length;
    receipt.completed=0;
    log(id,'progress','移交后拆分为 '+receipt.units+' 项');
  }
  while(receipt.completed<work.units.length){
    const unit=work.units[receipt.completed];
    const data={...context,unit,contents:{...request.contents,...work.staged},
      job:{...request.job,files:unit.files},step:receipt.completed+1,total:work.units.length};
    const instruction=rules+'作为 '+id+' 按原任务完成当前 unit。contents 包含已完成步骤的代码。'+
      '只交本步 job.files，返回 {"files":{"相对路径":"完整文件内容"}}。禁止弱化测试。'+
      (first?'必须交齐本步全部文件。':'返工仅交有变更的文件，本步无改动可返回 {"files":{}}。');
    const out=await turn(id,unit.files,signal=>ask(instruction,data,signal));
    Object.assign(work.staged,stageUnit(unit,out?.files,first,id,bridge));
    receipt.completed++;
    log(id,'progress','接手进度 '+receipt.completed+'/'+receipt.units);
  }
  if(!Object.keys(work.staged).length)receipt.completed=0;
  return work.staged;
}
