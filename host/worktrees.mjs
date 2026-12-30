// Project only this run's Git checkpoints. Never enumerate other checkouts or
// forward paths, user branch names, prompts, diffs or Git diagnostics to a tab.
const oid=value=>typeof value==='string'&&/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value)
  ?value.slice(0,8):undefined;
const branch=value=>typeof value==='string'&&/^swarm\/[0-9a-f]{12}$/.test(value)?value:undefined;
const member=id=>typeof id==='string'&&/^M[1-8]$/.test(id);
const ref=value=>branch('swarm/'+value?.id);

export function worktrees(state){
  if(state?.kind==='observation'&&state.isolation){
    const {base,slots,sourceChanged}=state.isolation;
    const rows=[{kind:'base',native:true,id:'base',head:oid(base),status:sourceChanged?'failed':'ready',after:[],files:0,commits:0}];
    for(const slot of slots){
      const {id,dirty=0,files=0,commits=0}=slot;
      if(!member(id))continue;
      const last=state.run.events.findLast(e=>e.who==='/root/'+id&&['start','resume','done','stop','failed'].includes(e.kind));
      const status=slot.invalid||last?.kind==='failed'?'failed':last?.kind==='stop'?'stopped':
        dirty?'dirty':commits?'submitted':!last?'ready':last.kind==='done'?'unchanged':state.run.end?'stopped':'working';
      rows.push({kind:'worker',native:true,id,status,branch:branch(slot.branch),head:oid(slot.head),
        files,commits,dirty,after:[]});
    }
    return rows;
  }
  if(state?.kind!=='code')return;
  const {run,git,checks=[],commits=[],pending={},candidate}=state;
  const base=oid(state.base||git?.base||state.plan?.native?.base);
  const interruption=run.status==='stop'?'stopped':
    ['paused','failed'].includes(run.status)?run.status:undefined;
  const rows=[{kind:'base',id:'base',head:base,status:base?'ready':'pending',after:[],files:0,commits:0}];
  const jobs=(run.graph||[]).filter(job=>member(job.id));
  const members=jobs.map(job=>job.id);
  const files=jobs.reduce((n,j)=>n+j.files.length,0);
  for(const job of jobs){
    const {id}=job,tree=git?.workers?.[id];
    const count=commits.filter(c=>c.id===id).length;
    let status='pending';
    if(tree){
      const last=run.events.findLast(e=>e.who==='/root/'+id);
      if(last?.kind==='failed'&&Object.hasOwn(pending,id))status='failed';
      else if(!Object.hasOwn(pending,id)&&count)status='submitted';
      else if(interruption)status=interruption;
      else if(count)status='rework';
      else if(last?.kind==='start'||last?.kind==='resume')status='working';
      else if(!job.dependsOn.some(dep=>Object.hasOwn(pending,dep)))status='ready';
    }
    rows.push({kind:'worker',id,branch:ref(tree),head:oid(tree?.head),
      status,after:job.dependsOn.filter(member),files:job.files.length,commits:count});
  }
  // The in-flight candidate is display-only. Only the completed checks can
  // authorize review or integration, including after an interrupted test.
  const attempts=candidate?[...checks,candidate]:checks;
  for(const [i,check] of attempts.entries()){
    const status=check===candidate?(interruption||'testing'):
      check.review?.approved?'approved':
      check.review||!check.test?.passed?'rejected':interruption||'review';
    const group=check.members?.filter(member)??members;
    rows.push({kind:'candidate',id:'C'+(i+1),branch:branch(check.branch),head:oid(check.sha),
      after:group,status,files:check.fileCount??files,commits:check===candidate&&!check.integrated?0:group.length});
  }
  const merged=run.status==='done'&&checks.at(-1)?.review?.approved===true;
  rows.push({kind:'target',id:'target',branch:ref(git?.target)||branch(state.target),
    head:oid(merged?checks.at(-1).sha:git?.target?.head),files,commits:merged?members.length:0,
    status:merged?'merged':interruption||(git?.target?'ready':'pending'),
    after:attempts.length?['C'+attempts.length]:[]});
  return rows;
}
