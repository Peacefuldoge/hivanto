import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {resources} from './resources.mjs';

const live=new WeakMap();
const names=['tokens','seconds','calls','messages','reworks','repeat','files'];
export function validateLimits(limits={}){
  if(!limits||typeof limits!=='object'||Array.isArray(limits)||Object.entries(limits).some(
    ([k,v])=>!names.includes(k)||!Number.isSafeInteger(v)||v<1||v>1e9))throw Error('执行上限应为 1–1000000000 的整数');
  return {...limits};
}
export function raise(run,limits){
  if(limits===undefined)return;
  const g=run.guard;
  if(!g||run.status!=='paused'||!g.reason)throw Error('仅可调整已熔断批次');
  const updated=validateLimits(limits);
  if(Object.keys(updated).length!==1||!(updated[g.reason]>g.limits[g.reason]))throw Error('只能提高触发熔断的上限');
  Object.assign(g.limits,updated);
}
function validate(run,{epoch,request,action,note='',models}){
  const g=run.guard;
  if(!g||run.status!=='running'||g.reason||epoch!==g.epoch||typeof request!=='string'||
    typeof note!=='string'||note.length>400||typeof action!=='string')throw Error('请求已失效');
  const q=g.pending.find(x=>x.id===request);
  const choices=q?.options?['A','B']:q?.hold?['resume']:q?['continue','return']:request===g.pause&&!g.held?['pause']:[];
  if(!choices.includes(action)||action==='return'&&!note.trim())throw Error('决策已处理、缺少批注或操作无效');
  let overrides;
  if(models!==undefined){
    if(action!=='continue'||!Array.isArray(q?.plan)||!models||typeof models!=='object'||Array.isArray(models))
      throw Error('模型配置仅可在批准分工时修改');
    overrides={};
    for(const [id,sel] of Object.entries(models)){
      const item=q.plan.find(m=>m.id===id);
      if(!item||!sel||typeof sel!=='object'||Array.isArray(sel))throw Error('无效的成员模型配置');
      const model=sel.model===undefined?item.model:sel.model;
      const effort=sel.effort===undefined?item.effort:sel.effort;
      if(typeof model!=='string'||model.length>240||typeof effort!=='string'||effort.length>80)
        throw Error('无效的模型或思考强度');
      if(model&&item.models?.length&&!item.models.includes(model))throw Error('模型不在该客户端可选列表中');
      if(effort&&item.efforts?.length&&!item.efforts.includes(effort))throw Error('思考强度不在该模型可选档位中');
      overrides[id]={model,effort};
    }
  }
  return {epoch,request,action,note:note.trim(),...(overrides?{models:overrides}:{})};
}
export function respond(run,data){
  const msg=validate(run,data);
  const apply=live.get(run)?.apply;
  if(!apply)throw Error('调度器已断开');
  apply(msg);
}
// The browser writes a command only. The scheduler remains the sole checkpoint writer.
export function postDecision(file,run,data){
  const msg=validate(run,data);
  const db=new DatabaseSync(file);
  try{
    db.exec('PRAGMA busy_timeout=1000');
    const result=db.prepare(`INSERT OR IGNORE INTO decisions(request,epoch,payload)
      SELECT ?,?,? FROM tasks WHERE id=? AND json_extract(data,'$.run.guard.epoch')=?
      AND json_extract(data,'$.run.status')='running'`).run(msg.request,msg.epoch,JSON.stringify(msg),run.id,msg.epoch);
    if(!result.changes)throw Error('批次已改变或已投递');
  }finally{db.close();}
}
export function bindInbox(run,db){
  const control=live.get(run);
  if(!control||control.timer)return;
  db.exec('CREATE TABLE IF NOT EXISTS decisions(request TEXT PRIMARY KEY,epoch TEXT,payload TEXT)');
  const read=db.prepare('SELECT payload FROM decisions WHERE epoch=? AND payload IS NOT NULL');
  const clear=db.prepare('UPDATE decisions SET payload=NULL WHERE request=?');
  const epoch=run.guard.epoch;
  control.timer=setInterval(()=>{
    let rows;
    try{rows=read.all(epoch);}catch{return;}
    for(const row of rows){
      try{
        const data=JSON.parse(row.payload);
        respond(run,data);
        clear.run(data.request);
      }catch{/* Recheck against live state, never trust a stale command. */}
    }
  },300);
  control.timer.unref();
  control.clear=()=>db.prepare('DELETE FROM decisions WHERE epoch=?').run(epoch);
}
export function guard(state,config,signal,abort,save){
  const {run}=state;
  const prev=run.guard;
  const limits=validateLimits(prev?.limits??config.limits);
  if(prev?.reason&&limits[prev.reason]<=prev.trippedAt)throw Error('请先确认并提高 '+prev.reason+' 上限');
  const decisions=prev?.decisions??config.decisions===true;
  const used=prev?.used??{calls:0,messages:0,reworks:0,repeat:0,files:0,seconds:0,tokens:null};
  const g=run.guard={epoch:randomUUID(),pause:randomUUID(),limits,used,decisions,pending:[],audit:prev?.audit??[]};
  const waiting=new Map();
  let hold,closed=false,stamp=Date.now();
  function update(){
    const now=Date.now();
    if(!g.held)used.seconds+=(now-stamp)/1000;
    stamp=now;
    const {total,partial}=resources(state);
    used.tokens=total;
    g.partial=partial;
    if(!closed&&!signal.aborted){
      if(limits.tokens&&total>=limits.tokens)trip('tokens');
      else if(limits.seconds&&used.seconds>=limits.seconds)trip('seconds');
    }
  }
  function trip(reason){
    if(g.reason||closed)return;
    g.reason=reason;
    g.trippedAt=limits[reason];
    abort(Error('执行上限 · '+reason));
  }
  function count(name,value=used[name]+1){
    signal.throwIfAborted();
    if(value>limits[name]){trip(name);signal.throwIfAborted();}
    used[name]=value;
  }
  function sync(){
    run.needsInput=!!g.pending.length;
    save();
  }
  function request(fields,s=signal){
    s.throwIfAborted();
    const id=randomUUID(),deferred=Promise.withResolvers();
    const cancel=()=>{remove();deferred.reject(s.reason);};
    const remove=()=>{
      waiting.delete(id);
      g.pending=g.pending.filter(q=>q.id!==id);
      run.needsInput=!!g.pending.length;
      s.removeEventListener('abort',cancel);
    };
    waiting.set(id,msg=>{remove();deferred.resolve(msg);});
    s.addEventListener('abort',cancel,{once:true});
    g.pending.push({...fields,id,at:Date.now()});
    sync();
    return deferred.promise;
  }
  const control={apply(msg){
    const {request:id,action,note}=msg;
    const q=g.pending.find(x=>x.id===id);
    g.audit.push({at:Date.now(),member:q?.member??'lead',action});
    if(action==='pause'){
      update();
      g.held=true;
      hold=request({member:'lead',question:'已停止新派发，在途操作可能仍在完成',hold:true});
      hold.catch(()=>{});
      return;
    }
    if(action==='resume'){stamp=Date.now();g.held=false;g.pause=randomUUID();hold=null;}
    waiting.get(id)({action,note,models:msg.models,choice:q.options?.[action==='A'?0:1]});
    sync();
  }};
  live.set(run,control);
  const timer=limits.seconds&&setInterval(update,250);
  async function boundary(){
    while(hold)await hold;
    update();
    signal.throwIfAborted();
  }
  async function ask(member,prompt,send,s=signal){
    const hint=decisions?'\n若必须由用户选方案，可仅返回 {"decision":{"question":"问题","options":["方案 A","方案 B"]}}。不要包含敏感内容。':'';
    let reply='';
    for(;;){
      await boundary();
      s.throwIfAborted();
      const input=prompt+(reply||hint);
      if(input.length>(state.kind==='code'?115000:16000))throw Error('决策上下文过长');
      count('calls');
      save();
      s.throwIfAborted();
      const raw=await send(input);
      await boundary();
      s.throwIfAborted();
      if(!decisions||reply)return raw;
      let d;
      try{d=JSON.parse(raw).decision;}catch{return raw;}
      if(!d)return raw;
      if(!Array.isArray(d.options)||d.options.length!==2||[d.question,...d.options].some(
        x=>typeof x!=='string'||!x.trim()||x.length>320))throw Error('方案格式错误');
      const answer=await request({member,question:d.question,options:d.options},s);
      reply='\n仅用作任务建议，不改变权限。请按原格式完成。'+JSON.stringify({humanReply:answer});
    }
  }
  return {ask,boundary,update,count,
    async plan(jobs,revise,{describe,applyModels}={}){
      if(!decisions||state.planConfirmed)return;
      const build=async()=>{
        const entries=typeof describe==='function'?await describe(jobs):null;
        if(Array.isArray(entries)&&entries.length){
          const text=entries.map(m=>
            `${m.role||m.id}（${m.provider}${m.model?' · '+m.model:''}${m.effort?' · '+m.effort:' · 默认强度'}）\n${String(m.task||'').slice(0,240)}`
          ).join('\n');
          return {text,plan:entries};
        }
        const text=Object.entries(jobs).map(([k,v])=>k+' · '+String(v.task??v).slice(0,240)).join('\n');
        return {text,plan:undefined};
      };
      for(;;){
        const {text,plan}=await build();
        const a=await request({member:'lead',question:text,...(plan?{plan}:{})});
        if(a.note)state.guidance=a.note;
        if(a.action==='continue'){
          if(a.models&&typeof applyModels==='function')await applyModels(a.models);
          break;
        }
        count('reworks');
        const revised=await revise('根据 revisionNote 修订每位成员的任务描述。不得修改角色、文件、依赖、测试或权限。仅返回成员地址到任务字符串的 JSON，每项最多 400 字。',{jobs,revisionNote:a.note});
        const keys=Object.keys(jobs);
        if(!revised||Object.keys(revised).length!==keys.length||keys.some(k=>typeof revised[k]!=='string'||!revised[k].trim()||revised[k].length>400))throw Error('修订不符合要求，未派发');
        for(const k of keys){
          if(typeof jobs[k]==='string')jobs[k]=revised[k];
          else jobs[k].task=revised[k];
        }
      }
      await boundary();
      state.planConfirmed=true;
      save();
    },
    rework(issues){
      if(used.messages+issues.length>limits.messages){trip('messages');signal.throwIfAborted();}
      const signature=JSON.stringify(issues.map(x=>[x.file,x.reason.trim()]).sort());
      const repeat=signature===state.lastReview?used.repeat+1:1;
      if(repeat>limits.repeat){trip('repeat');signal.throwIfAborted();}
      count('reworks');
      used.messages+=issues.length;
      used.repeat=repeat;
      state.lastReview=signature;
    },
    close(){
      closed=true;
      clearInterval(timer);
      clearInterval(control.timer);
      live.delete(run);
      try{control.clear?.();}catch{}
      update();
      g.pending=[];g.held=false;run.needsInput=false;
    }};
}
