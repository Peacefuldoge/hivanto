const instructions='你是接手中的成员。根据原任务、已有代码、依赖和返工证据，将剩余工作按执行顺序重新划分。'+
  '只返回 {"units":[{"task":"本步要实现的改动和核验要点","files":["原路径"]}]}，本轮不交代码。'+
  '只拆分 job.files，每个文件必须且只能出现一次。单文件一步，多文件分为 2–8 步，每步至少一个文件，task 不超过 1000 字符。'+
  '先约定公共接口，再处理依赖它的实现与测试。保留已有成果和测试强度，返工优先解决审查指出的问题。'+
  '不得重派其他成员、变更范围或依赖。';

// Only the order and local instructions can change. Never forward additional
// model-supplied fields such as provider, dependencies or new test paths.
function partition(units,files){
  if(!Array.isArray(units)||units.length<Math.min(2,files.length)||units.length>8)return;
  const remaining=new Set(files);
  const plan=[];
  for(const unit of units){
    if(typeof unit?.task!=='string'||!unit.task.trim()||unit.task.length>1000||
       !Array.isArray(unit.files)||!unit.files.length||!unit.files.every(f=>remaining.delete(f)))return;
    plan.push({task:unit.task.trim(),files:[...unit.files]});
  }
  if(!remaining.size)return plan;
}

export async function planHandoff(request,ask,signal){
  signal.throwIfAborted();
  const {job,tests}=request;
  let response;
  try{response=await ask(instructions,request);}
  catch{/* Planning is advisory. Delivery still goes through the normal checks. */}
  signal.throwIfAborted();
  const plan=partition(response?.units,job.files);
  if(plan)return plan;

  // Keep the original order within each group and put tests after the code
  // they exercise, even for single-member jobs owning both kinds of file.
  const files=job.files.toSorted((a,b)=>tests.includes(a)-tests.includes(b));
  const size=Math.ceil(files.length/8);
  const fallback=[];
  for(let i=0;i<files.length;i+=size){
    const group=files.slice(i,i+size);
    const task=group.some(f=>tests.includes(f))
      ?'按原任务核实本步文件并补齐覆盖，保留已有断言，针对审查反馈修正。'
      :'依据原任务和审查反馈完成本步文件，与已有实现和后续步骤保持接口一致。';
    fallback.push({task,files:group});
  }
  return fallback;
}

export function stageUnit(unit,files,first,id,bridge){
  // During rework one unit may need no changes. The combined delivery must
  // still contain a real change and pass the repository's full validation.
  if(!first&&files&&typeof files==='object'&&!Array.isArray(files)&&!Object.keys(files).length)return {};
  const keys=bridge.validateDelivery(id,files,unit.files,first);
  return Object.fromEntries(keys.map(key=>[key,files[key]]));
}
