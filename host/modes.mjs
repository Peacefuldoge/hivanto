// CLI, MCP and policy checks share a single interpretation of the user's intent.
export const modes=['solo','native','homogeneous','federated'];
export const labels={solo:'独立',native:'原生',homogeneous:'同厂商',federated:'跨厂商'};
export function chooseMode({goal='',mode},lead){
  // Quoted example literals (e.g. "solo" in a unit test) are data, not a mode switch.
  const text=goal.toLowerCase().replace(/[`'“"‘](?:solo|native|homogeneous|federated)[`'”"’]/g,' ');
  const single=/单智能体|(?:不(?:用|要|需|启动|派|调用|使用|创建)|禁止(?:创建|使用|调用)?)(?:任何)?(?:子智能体|子代理|其他(?:的)?协作|多智能体|蜂群)|独自完成|独立模式|^(?:请)?独立完成|只用当前对话|no subagents|without (?:any )?(?:agents|delegation)|^\s*solo\b|\bsolo\s*(?:模式|mode)/.test(text);
  const federated=/跨厂商|\bfederated\b/.test(text);
  const native=/原生(?:的)?(?:蜂群|子智能体|多智能体|代理|群组)|\bnative (?:swarm|agents?|subagents?)\b|\/swarm\b/i.test(text);
  const same=/同厂商|单厂商|同构蜂群|同一客户端|\bhomogeneous\b/.test(text);
  const many=/子智能体|多个|多智能体|蜂群|团队|并行|[两二三四五六七八2-8]\s*(?:个|名)|\bagents\b/.test(text);
  const only=text.match(/(?:只(?:想)?(?:用|使用|允许|要)|仅(?:用|使用|限)?|纯|only use)\s*(?:(?:多|[两二三四五六七八2-8])[个名]\s*)?(codex|deepseek|antigravity)\b/i)
    ??text.match(/\b(codex|deepseek|antigravity)[ -]only\b/i);
  const locked=only?.[1].toLowerCase();
  if(locked&&locked!==lead)throw Error('指定的唯一客户端与当前主控不同，请在 '+locked+' 对话中启动');
  const restricted=locked||/不(?:使用|用|要|允许)其他厂商|禁止跨厂商|不(?:要|想|允许)?跨厂商/.test(text);
  if(mode&&!modes.includes(mode))throw Error('未知运行模式');
  if(single&&mode&&mode!=='solo')throw Error('用户明确要求单智能体，拒绝派发');
  if((restricted||same)&&mode==='federated')throw Error('用户限制了厂商，拒绝跨厂商派发');
  if(mode)return mode;
  if(single)return 'solo';
  if(same)return 'homogeneous';
  if(federated&&!restricted)return 'federated';
  if(native)return 'native';
  if(restricted&&many)return 'homogeneous';
  if(restricted)return 'solo';
  return 'federated';
}

export function policy(input,config,available){
  const {lead,max}=config;
  const mode=chooseMode(input,lead);
  if(input.isolate&&(mode!=='native'||input.driver&&input.driver!=='conversation'))
    throw Error('独立工作树隔离仅用于当前对话原生蜂群');
  if(input.adaptive&&(mode==='native'||mode==='solo'||input.taskType==='discussion'))
    throw Error('动态重规划适用于同厂商或跨厂商代码任务');
  const maxMembers=input.maxMembers??max;
  if(!Number.isInteger(maxMembers)||maxMembers<1||maxMembers>max)throw Error('超过本机人数上限');
  if(!input.goal?.trim()||input.goal.length>4000)throw Error('缺少目标或超过 4000 字符');
  const nested=input.nested??(input.jobs?.some(j=>j.parent||j.nativeChildren)||false);
  if(mode==='solo'||mode==='native'){
    if(input.jobs||input.tests||input.members||input.maxTurns!==undefined||input.taskType==='code'||input.taskType==='discussion')
      throw Error('独立与原生模式不接收编排任务或代码计划');
    if(mode==='solo'&&(nested||input.driver&&input.driver!=='conversation'))throw Error('独立模式只使用当前对话');
    if(nested&&maxMembers<2)throw Error('嵌套需要至少两名成员');
    return {mode,maxMembers,nested,driver:input.driver??'conversation'};
  }
  if(input.driver)throw Error('driver 仅用于原生与独立模式');
  if(!available.includes(lead))throw Error('当前主控不可用');
  const workers=mode==='homogeneous'?[lead]:available.filter(p=>p!==lead&&['deepseek','antigravity','codex','workbuddy'].includes(p));
  if(!workers.length)throw Error('需要可用的主控和至少一个其他客户端');
  if(input.taskType==='discussion'&&(input.jobs||input.tests||nested))
    throw Error('文字讨论不接受工作树或嵌套计划，请选代码模式或原生模式');
  if(input.members&&input.taskType!=='discussion')throw Error('members 只用于文字讨论');
  if(input.maxTurns!==undefined){
    if(input.taskType!=='discussion')throw Error('maxTurns 只用于文字讨论');
    if(!Number.isInteger(input.maxTurns)||input.maxTurns<1||input.maxTurns>6)throw Error('讨论轮次上限应为 1–6 的整数');
  }
  return {mode,maxMembers,nested,workers};
}

export function providerSpec(id,member={}){
  const spec={id};
  const model=member.model||(id==='deepseek'?(process.env.SWARM_DSH_MODEL||'["deepseek-account","deepseek-flash"]'):undefined);
  if(model)spec.model=model;
  if(member.effort)spec.effort=member.effort;
  return spec;
}

// The hierarchy is separate from the data flow. A supervisor assigns work,
// then consumes the child output through a dependency or a final handoff.
export function hierarchy(map,plan,max,replacements){
  const ids=Object.keys(map);
  let total=ids.length, nested=false;
  for(const [id,job] of Object.entries(map)){
    const {parent,nativeChildren}=job;
    const transferred=replacements?.[id]?.id===job.provider;
    if(!transferred&&plan.mode==='homogeneous' &&job.provider!==plan.team[0].id)throw Error('同厂商模式禁止其他客户端');
    if(!transferred&&plan.mode==='federated'&&job.provider===plan.team[0].id)throw Error('跨厂商任务应由非主控厂商执行');
    if(parent!==undefined){
      if(!ids.includes(parent)||parent===id)throw Error('无效的父成员 '+id);
      const chain=new Set([id]);
      for(let p=parent;p;p=map[p]?.parent){
        if(chain.has(p))throw Error('委派层级有环');
        chain.add(p);
      }
      nested=true;
    }
    if(nativeChildren!==undefined){
      if(!Number.isInteger(nativeChildren)||nativeChildren<1||nativeChildren>7)throw Error('原生子成员数无效');
      total+=nativeChildren;
      nested=true;
    }
    if(job.model!==undefined&&(typeof job.model!=='string'||!job.model.trim()||job.model.length>240))throw Error('模型无效');
    if(job.effort!==undefined&&!/^[\w.:-]{1,80}$/.test(job.effort))throw Error('思考强度无效');
  }
  if(total>max)throw Error('嵌套后成员数量超过限制');
  if(nested&&!plan.nested)throw Error('未启用嵌套委派');
  if(!nested&&plan.nested)throw Error('请指定至少一项父子委派或原生成员');
  if(!plan.native?.jobs&&plan.native&&Object.values(map).some(j=>j.nativeChildren||j.model||j.effort))
    throw Error('原生成员及模型覆盖需由对话显式指定');
  return map;
}
