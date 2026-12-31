// A pure reduction of one already-authorized snapshot. Keep the checkpoint
// small: no task text, error strings, file names, credentials, or prompts.
const minute=60_000;
const member=id=>typeof id==='string'&&/^M[1-8]$/.test(id);
const pathId=path=>typeof path==='string'?/^\/root\/(M[1-8])$/.exec(path)?.[1]:undefined;
const time=t=>Number.isSafeInteger(t)&&t>=0;
const list=value=>Array.isArray(value)?value:[];
const phases=['plan','work','observe','summary','test','review','decision','done'];
const key=({code,member})=>code+':'+(member||'');

// A test followed by a negative review is a single problem. Only escalate
// consecutive failures. Unlike review issues, suite error codes are public.
function repeatedCheck(checks){
  const [a,b]=list(checks).slice(-2);
  if(a?.test?.passed===false&&b?.test?.passed===false){
    const failures=test=>list(test.suites).flatMap(s=>list(s?.failures)
      .filter(f=>typeof f?.code==='string').map(f=>f.code));
    const first=new Set(failures(a.test)),last=failures(b.test);
    if(!first.size||!last.length||last.some(code=>first.has(code)))return 'W07';
  }
  if(a?.review?.approved===false&&b?.review?.approved===false&&b?.test?.passed===true)return 'W08';
}

function activity(state,events,baseline){
  const active=new Map(),failed=new Map();
  let progress=baseline;
  for(const e of events){
    if(!time(e?.t))continue;
    const id=pathId(e.who);
    if(['start','resume','done','reassign'].includes(e.kind)||e.rejection?.retrying===true)
      progress=Math.max(progress,e.t);
    if(e.kind==='reassign'){
      const target=pathId(e.to);
      active.delete(target);
      failed.delete(target);
    }
    if(!id)continue;
    if(['done','failed','stop'].includes(e.kind)){
      active.delete(id);
      if(e.kind==='failed')failed.set(id,e.t);
      else failed.delete(id);
    }else if(e.kind==='start'||e.kind==='resume'||active.has(id)){
      failed.delete(id);
      active.set(id,e.t);
    }
  }
  // Unassigned slots and pending dependents have no running turn to time out.
  if(state.kind==='code'){
    const pending=id=>Object.hasOwn(state.pending||{},id);
    for(const id of active.keys())if(!pending(id))active.delete(id);
    const upstream=new Set();
    for(const job of list(state.run.graph)){
      if(!member(job?.id)||!pending(job.id))continue;
      for(const dep of list(job.dependsOn))if(pending(dep)){
        upstream.add(dep);
        active.delete(job.id);
      }
    }
    for(const id of failed.keys())if(!upstream.has(id))failed.delete(id);
  }else failed.clear();
  return {progress,active,failed};
}

export function evaluate(state,previous=null,now=Date.now(),options={}){
  const {run}=state;
  const events=list(run.events);
  // A resumed code run keeps its run id, but its old turns are no longer live.
  const restart=events.findLastIndex(e=>e?.who==='/root'&&e.kind==='resume');
  const from=events[restart]?.t??run.start;
  const phase=phases.includes(state.phase)?state.phase:null;
  const baseline=time(from)?from:now;
  const current=activity(state,events.slice(Math.max(0,restart)),baseline);
  const resumed=previous&&previous.restart!==restart;
  const changed=previous&&(resumed||previous.phase!==phase);
  const progressAt=Math.max(current.progress,changed?now:(previous?.progressAt??0));
  const open=[],alerts=[];
  let health='normal';
  const add=(code,member)=>open.push({code,...(member?{member}:{})});
  const heartbeat=options.heartbeatAt;
  if(run.status==='done'){
    health='done';
    if(previous?.health!=='done'||resumed)add('W01');
  }else if(run.capture==='unavailable'){
    health='offline';
    add('W12');
  }else if(run.status==='failed'){
    health='attention';
    add('W02');
  }else if(run.status==='paused'&&run.guard?.reason){
    health='decision';
    add('W03');
  }else if(run.status!=='running'){
    health='paused';
  }else if(time(heartbeat)&&now-heartbeat>=(options.heartbeatTimeoutMs??90_000)){
    health='offline';
    add('W11');
  }else if(run.needsInput===true){
    health='decision';
    add('W03');
  }else if(run.quotaExhausted===true){
    health='attention';
    add('W09');
  }else{
    const check=repeatedCheck(state.checks);
    if(check)add(check);
    if(phase==='work'||phase==='observe'){
      const revisions=list(run.revisions).slice(-2);
      if(revisions.length===2&&revisions.every(r=>r?.afterCommits===list(state.commits).length))add('W10');
      // Wait through the scheduler's normal failure/abort path; only sustained
      // blockage is reported, once for the upstream cause rather than per child.
      for(const [id,since] of current.failed)if(now-since>=30_000)add('W06',id);
      for(const [id,since] of current.active)if(now-since>=15*minute)add('W04',id);
    }
    // Chat chatter isn't evidence of a handoff, a delivery or a phase change.
    // Quiet tests and explicitly waiting runs are never inferred to have failed.
    if(!open.length&&phase!=='test'&&now-progressAt>=30*minute)add('W05');
    if(open.length)health='attention';
  }
  const history=list(previous?.incidents).map(i=>({...i,open:false}));
  for(const issue of open){
    const index=resumed?-1:list(previous?.incidents).findIndex(i=>i.open&&key(i)===key(issue));
    if(index>=0)history[index].open=true;
    else{
      const alert={...issue,at:now};
      alerts.push(alert);
      // Preserve indexes of existing incidents until every match is checked.
      history.push({...alert,open:issue.code!=='W01'});
    }
  }
  // Keep unresolved incidents even when a noisy member repeatedly recovers.
  history.sort((a,b)=>Number(b.open)-Number(a.open)||b.at-a.at);
  return {health,incidents:history.slice(0,32),alerts,phase,restart,progressAt};
}
