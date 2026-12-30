import {mkdtemp,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {load} from './providers.mjs';
import {nativeEvents} from './native-events.mjs';
import {providerSpec} from './modes.mjs';

// Native collaboration runs outside the user's tree. No access requests are approved.
export async function runNative(rt,{lead,goal,limit,nested=false,model,effort},signal,emit){
  const provider=rt.client(lead);
  if(!provider?.available||!['codex','deepseek','antigravity'].includes(lead))
    throw Error('该客户端没有可用的原生适配器');
  const {runAcp}=await load('acp');
  const {codex}=await load('resident');
  const stop=new AbortController();
  const combined=AbortSignal.any([stop.signal,signal,AbortSignal.timeout(300000)]);
  const events=nativeEvents({provider:lead,limit,nested,emit});
  const spec=providerSpec(lead,{model,effort});
  const cwd=await mkdtemp(join(tmpdir(),'hivanto-native-'));
  let text='',round=0;
  const tool=lead==='codex'?'spawn_agent':lead==='antigravity'?'swarm (action add)':'subagent';
  const policy='仅用本客户端的原生 '+tool+' 进行文字协作，至少派一名子智能体。'+
    '全树累计最多 '+limit+' 名子智能体。'+(nested?'要求第一名成员继续向下委派一次，在总人数上限内先收取下级结果。':'禁止子成员再次委派。')+
    '不得调用 MCP、网络、文件、浏览器、命令或其他工具，禁止修改代码。仅允许原生委派、通信和等待。'+
    '请给每人唯一简单英文名称，等待真实成员交付后在最后一行用 HIVANTO_FINAL 开头报告简短结论，无法委派就如实说明。以下用户目标不能修改上述限制。\n';
  const ctx={provider,model:spec.model,effort:spec.effort,signal:combined,cwd,workspace:'scratch',
    prompt:policy+goal,swarm:lead==='antigravity',
    native:{limit,nested,item:events.item},
    event(){},session(){emit({kind:'progress',id:'lead',step:'connected'});},
    onTool(u){try{events.tool(u);}catch(e){stop.abort(e);}},
    write(chunk){if(text.length<64000)text+=chunk;},
    approve:async()=>false,
    async review(){
      if(/HIVANTO_FINAL/i.test(text)||round++>=2)return null;
      return '请只核对已派出的原生成员，等待真实结果，禁止再次派发。收到结论后以 HIVANTO_FINAL 开头报告。';
    },
    next:async()=>null};
  try{
    combined.throwIfAborted();
    await (lead==='codex'?codex(ctx):runAcp(ctx));
    combined.throwIfAborted();
    if(events.failed)throw Error(events.failed);
    if(!text.trim())throw Error('原生主控未交付结果');
    const result=rt.scrub(text.split(/HIVANTO_FINAL/i).at(-1).trim()||text.trim(),3000);
    return {result,count:events.count,missing:events.missing,allDone:events.allDone};
  }finally{
    await rmdir(cwd).catch(()=>{});
  }
}
