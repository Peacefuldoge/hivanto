// Small read-only projection for Dot. No prompts, paths, model names, event
// text, addresses, task IDs or Git identifiers are part of the contract.
const list=value=>Array.isArray(value)?value:[];
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const modes=['solo','native','homogeneous','federated'];
const leads=['codex','antigravity','deepseek','workbuddy','claude','kimi','opencode','local'];
const phases=['plan','work','observe','summary','test','review','decision','done'];
const allowed=(value,choices)=>choices.includes(value)?value:'unknown';

export function digest(state){
  const run=state?.run??{};
  const mode=allowed(run.mode??state?.mode??state?.plan?.mode,modes);
  const lead=allowed(state?.lead??state?.plan?.team?.[0]?.id??state?.team?.[0]?.id??run.agents?.['/root']?.name,leads);
  const phase=allowed(state?.phase,phases);
  const code=state?.kind==='code';
  const agents=object(run.agents)?run.agents:{};
  const roster=new Set(Object.keys(agents).filter(k=>/^\/root\/[MH][1-8]$/.test(k)&&object(agents[k])));
  const active=new Set();
  const result={mode,lead,phase,members:roster.size,active:0};
  if(!object(agents['/root'])||!Array.isArray(run.events)||run.unattributed>0||
     ['binding','unavailable'].includes(run.capture))result.partial=true;

  // A roster entry is not a turn. A resume can supersede an unfinished
  // attempt after recovery, and a handoff retires its old writer immediately.
  for(const e of list(run.events)){
    if(e?.kind==='resume'&&e.who==='/root')active.clear();
    if(e?.kind==='reassign')active.delete(e.to);
    if(!roster.has(e?.who))continue;
    if(e.kind==='start'||e.kind==='resume')active.add(e.who);
    if(['done','failed','stop'].includes(e.kind))active.delete(e.who);
  }
  if(code){
    if(object(state.pending)){
      const pending=new Set(Object.keys(state.pending).filter(k=>roster.has('/root/'+k)));
      const waiting=new Set();
      for(const job of list(run.graph)){
        if(pending.has(job?.id)&&list(job.dependsOn).some(id=>pending.has(id)))waiting.add(job.id);
      }
      result.pending=pending.size;
      if(Array.isArray(run.graph))result.waiting=waiting.size;
      for(const path of active){
        if(agents[path].native||agents[path].handoffChild)continue;
        const id=path.slice(6);
        if(!pending.has(id)||waiting.has(id))active.delete(path);
      }
      // Count distinct current deliveries. Rework invalidates an older count.
      if(Array.isArray(state.commits)){
        const accepted=state.commits.filter(c=>typeof c?.id==='string'&&roster.has('/root/'+c.id)&&
          !pending.has(c.id)&&typeof c.sha==='string'&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(c.sha));
        result.committed=new Set(accepted.map(c=>c.id)).size;
      }
    }else if(phase!=='plan')result.partial=true;
    if(Array.isArray(state.checks)){
      result.checks=state.checks.length;
      // While retesting, the most recent stored check belongs to a previous candidate.
      const last=state.checks.at(-1);
      if(['review','decision','done'].includes(phase)&&typeof last?.test?.passed==='boolean'){
        result.testsPassed=last.test.passed;
        if(phase!=='review'&&typeof last.review?.approved==='boolean')result.approved=last.review.approved;
      }
    }
  }else if(mode!=='solo'&&Array.isArray(state?.pending)){
    // Team checkpoints keep unacknowledged messages, including in-flight ones.
    result.pendingMessages=state.pending.filter(m=>typeof m?.to==='string'&&roster.has('/root/'+m.to)).length;
  }
  if(run.status==='running'&&['work','observe'].includes(phase)&&
     !['binding','unavailable','closed'].includes(run.capture))result.active=active.size;
  return result;
}
