import {nativeUsage} from './resources.mjs';
import {runNative} from './native-run.mjs';
import {applyEvent} from './observation.mjs';

export function delegation({state,rt,ask,log,save,gate,stop,ensure}){
  const {plan,run,jobs}=state;
  const members=Object.keys(jobs);
  const groups=members.filter(p=>members.some(id=>jobs[id].parent===p));
  const children=parent=>members.filter(id=>jobs[id].parent===parent);
  // A supervisor writes the brief, but may not change ownership, providers,
  // file scope or the user-approved dependency graph.
  async function assign(parent){
    for(const id of children(parent)){
      stop.throwIfAborted();
      if(!state.briefs?.[id]){
        await ensure(parent);
        const {task,files}=jobs[id];
        log(parent,'progress','向下委派 '+id);
        const out=await ask(parent,'你是上级成员，依据 goal、自己的任务和下级职责，补充一个可核验的交付要求。禁止改变文件范围或分工，仅简单低风险的任务标记 simple 为 true。只返回 {"brief":"最多 500 个字符","simple":false}。',
          {goal:state.goal,supervisor:jobs[parent].task,child:id,task,files});
        if(typeof out?.brief!=='string'||!out.brief.trim()||out.brief.length>500)throw Error('上级没有返回有效委派要求');
        (state.simpleChildren??={})[id]=out.simple===true;
        (state.briefs??={})[id]=out.brief;
        log(parent,'message','下级委派 · '+out.brief,id);
      }
      await assign(id);
    }
  }
  async function confirm(){
    for(const parent of groups){
      const handoffs=children(parent).map(id=>({id,files:jobs[id].files,sha:state.commits.findLast(c=>c.id===id)?.sha}));
      const marker=handoffs.map(h=>h.sha).join(',');
      if(state.handoffs?.[parent]===marker)continue;
      await ensure(parent);
      const receipt=await ask(parent,'核对下级提交清单，原样返回收到的成员编号 {"received":["M2"]}。无需修改文件或代替独立审查。',{handoffs});
      if(!Array.isArray(receipt?.received)||receipt.received.length!==handoffs.length||
        handoffs.some(({id})=>!receipt.received.includes(id)))throw Error('上级未确认下级提交清单');
      (state.handoffs??={})[parent]=marker;
      log(parent,'progress','已核对下级提交 · '+handoffs.length+' 名');
    }
  }
  async function helpers(id){
    const {nativeChildren:limit,provider:lead,task}=jobs[id];
    if(!limit||state.advice?.[id])return;
    // Never replay a partially observed native invocation on checkpoint recovery.
    if(state.inflightNative?.[id])throw Error('原生子会话已中断，无法安全重发，需重新规划');
    await gate?.boundary();
    if(gate)gate.count('calls');
    (state.inflightNative??={})[id]=true;
    save(state);
    const aliases=new Map([['lead',id]]);
    const spec=state.models[id];
    const outcome=await (rt.native||runNative)(rt,{lead,limit,model:spec.model,effort:spec.effort,
      goal:'为你的文件任务向原生成员收集边界条件建议。只给简明建议，不生成代码。任务：'+task},stop,event=>{
      if(event.kind==='spawn')aliases.set(event.id,'M'+Object.keys(run.agents).length);
      const mapped={...event,id:aliases.get(event.id),parent:aliases.get(event.parent),to:aliases.get(event.to)};
      if(mapped.kind==='usage'){if(nativeUsage(state,mapped)){gate?.update();save(state);}return;}
      applyEvent({...state,lead,nested:true,maxMembers:plan.maxMembers??4},mapped,'native');
      save(state);
    });
    if(aliases.size===1)throw Error('没有原生子成员回执');
    delete state.inflightNative[id];
    (state.advice??={})[id]=outcome.result;
    run.unattributed=(run.unattributed||0)+(outcome.missing||0);
    log(id,'progress','原生咨询结束 · '+outcome.count+' 名');
  }
  return {assign:async()=>{for(const id of groups)if(!jobs[id].parent)await assign(id);},confirm,helpers};
}
