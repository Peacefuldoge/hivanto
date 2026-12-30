const instructions='你是接手中的负责人。评估 contents 中已有成果、目标、依赖、草稿和返工证据，再按执行顺序拆分任务。'+
  '只返回 {"units":[{"action":"keep|edit|rewrite","delegate":false,"task":"判断依据、改动和核验要点","files":["原路径"]}]}，本轮不交代码。'+
  '只拆分 job.files，每个文件必须且只能出现一次。单文件一步，多文件分为 2–8 步，每步至少一个文件，task 不超过 1000 字符。'+
  'action 三选一：已满足要求的完整文件用 keep，原样保留且无需生成；局部修正用 edit；缺失或根本错误用 rewrite。禁止对审查要求修改的文件用 keep。'+
  '若存在独立、复杂或边界清楚的实现任务且 childSlots 有余量，主动设 delegate=true 交给独立子智能体，自己负责其余工作。'+
  '每步占用一个名额，keep 不委派，简单任务自行处理。由宿主按计划创建子会话，禁止调用工具。'+
  '先约定公共接口，再处理依赖它的实现与测试。保留已有成果和测试强度，返工优先解决审查指出的问题。'+
  '不得重派其他成员、变更范围或依赖。';

// Only the order and local instructions can change. Never forward additional
// model-supplied fields such as provider, dependencies or new test paths.
function partition(units,files,request){
  if(!Array.isArray(units)||units.length<Math.min(2,files.length)||units.length>8)return;
  const remaining=new Set(files);
  const plan=[];
  for(const unit of units){
    if(typeof unit?.task!=='string'||!unit.task.trim()||unit.task.length>1000||
       !Array.isArray(unit.files)||!unit.files.length||!unit.files.every(f=>remaining.delete(f)))return;
    const next={task:unit.task.trim(),files:[...unit.files]};
    if(unit.action!==undefined){
      if(!['keep','edit','rewrite'].includes(unit.action))return;
      next.action=unit.action;
      if(next.action==='keep'&&next.files.some(f=>typeof request.contents?.[f]!=='string'||
          request.mustChange?.includes(f)))next.action='edit';
      if(next.action!=='keep'&&unit.delegate===true&&request.childSlots>0)next.delegate=true;
    }
    plan.push(next);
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
  const plan=partition(response?.units,job.files,request);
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
