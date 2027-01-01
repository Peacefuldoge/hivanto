import {wakeGoal} from './wake.mjs';
// CLI, MCP and policy checks share a single interpretation of the user's intent.
export const modes=['solo','native','homogeneous','federated'];
export const labels={solo:'独立',native:'原生',homogeneous:'同厂商',federated:'跨厂商'};
function providerId(name){
  name=name?.toLowerCase();
  if(name==='kimi code')return 'kimi';
  if(name==='claude code')return 'claude';
  return /^(?:vllm|ollama|qwen4?|本机模型|本地模型)$/.test(name)?'local':name;
}

export function localOnly(text){
  return /(?:仅|只)(?:能|允许)?在本(?:机|地)(?:处理|推理|执行|运行)|(?:仅|只)(?:能|允许)?(?:使用|用|调用)(?:本地模型|本机模型|vllm|ollama|qwen4?)|\b(?:only (?:use )?local|local[- ]only|local models? only)\b/i.test(text);
}

function requestedWorkers(goal,lead){
  const wanted=new Set(),excluded=new Set();
  const mention=/(不要用|不使用|不用|禁止使用|排除|without |do not use |don't use |使用|调用|加入|交给|用|use )\s*(codex|deepseek|antigravity|workbuddy|claude(?: code)?|kimi(?: code)?|opencode|local\b|vllm|ollama|qwen4?|本机模型|本地模型)(?![a-z0-9_])/ig;
  for(const [,verb,name] of goal.matchAll(mention)){
    const provider=providerId(name);
    if(/^(?:不|禁止|排除|without|do)/i.test(verb))excluded.add(provider);
    else if(provider!==lead)wanted.add(provider);
  }
  for(const id of excluded)wanted.delete(id);
  return {wanted,excluded};
}

export function chooseMode({goal='',mode},lead){
  // Quoted example literals (e.g. "solo" in a unit test) are data, not a mode switch.
  const text=(wakeGoal(goal)??goal).toLowerCase().replace(/[`'“"‘](?:solo|native|homogeneous|federated)[`'”"’]/g,' ');
  const single=/单智能体|(?:不(?:用|要|需|启动|派|调用|使用|创建)|禁止(?:创建|使用|调用)?)(?:任何)?(?:子智能体|子代理|其他(?:的)?协作|多智能体|蜂群)|独自完成|独立模式|^(?:请)?独立完成|只用当前对话|no subagents|without (?:any )?(?:agents|delegation)|^\s*solo\b|\bsolo\s*(?:模式|mode)/.test(text);
  const federated=/跨厂商|\bfederated\b/.test(text);
  const native=/原生(?:的)?(?:蜂群|子智能体|多智能体|代理|群组)|\bnative (?:swarm|agents?|subagents?)\b|\/swarm\b/i.test(text);
  const same=/同厂商|单厂商|同构蜂群|同一客户端|\bhomogeneous\b/.test(text);
  const many=/子智能体|多个|多智能体|蜂群|团队|并行|[两二三四五六七八2-8]\s*(?:个|名)|\bagents\b/.test(text);
  const only=text.match(/(?:只(?:想)?(?:用|使用|允许|要)|仅(?:用|使用|限)?|纯|only use)\s*(?:(?:多|[两二三四五六七八2-8])[个名]\s*)?(codex|deepseek|antigravity|workbuddy|claude(?: code)?|kimi(?: code)?|opencode|local|vllm|ollama|qwen4?|本机模型|本地模型)(?=$|[^a-z0-9_])/i)
    ??text.match(/\b(codex|deepseek|antigravity|workbuddy|claude(?: code)?|kimi(?: code)?|opencode|vllm|ollama|qwen4?|本机模型|本地模型)[ -]only\b/i);
  const locked=providerId(only?.[1]);
  // A solo observation records the foreground conversation and never dispatches a worker.
  if(localOnly(text)&&lead!=='local'&&mode!=='solo')
    throw Error('仅使用本机模型时，请在工作台选择本机模型作为主控');
  if(localOnly(text)&&lead==='local'&&mode==='federated')throw Error('仅使用本机模型时不能跨厂商派发');
  if(localOnly(text)&&lead==='local'&&!mode)return many?'homogeneous':'solo';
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
  // A loopback endpoint is a potential provider even when it is offline.
  // Include it in a dispatch only for a local lead or an explicit request.
  const {wanted,excluded}=requestedWorkers(input.goal,lead);
  const localRequested=input.members?.some(m=>m.provider==='local')||
    Object.values(input.jobs||{}).some(j=>j?.provider==='local')||wanted.has('local');
  const eligible=['deepseek','antigravity','codex','workbuddy','claude','kimi','opencode',...(localRequested?['local']:[])];
  const ordered=available.filter(id=>!['claude','kimi','opencode','local'].includes(id)).concat(['claude','kimi','opencode','local']);
  const workers=mode==='homogeneous'?[lead]:[...new Set([...wanted,...ordered])]
    .filter(id=>id!==lead&&eligible.includes(id)&&available.includes(id)&&!excluded.has(id));
  if(mode==='federated'&&[...wanted].some(id=>!workers.includes(id)))throw Error('指定的协作客户端不可用');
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
      if(job.provider==='local')throw Error('本机模型不支持原生子成员，请使用独立编排的成员');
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
