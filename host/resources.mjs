// Each resident reports a cumulative snapshot for one fresh session. Keep the
// previous sessions' totals fixed while replacing (never adding) that snapshot.
const counters=['total','input','output','cached','reasoning'];
const count=n=>Number.isSafeInteger(n)&&n>=0;

export function meteredSession(state,id,open,save){
  const {run}=state;
  const usage=state.usage??={};
  const key=id+'@'+run.agents[path(id)].name;
  const model=modelName(state.models?.[id]?.model);
  const base=usage[key]??{};
  const incomplete=base.partial||(!count(base.total)&&!!run.sessions?.[id]&&!Object.keys(usage).some(k=>k.startsWith(id+'@')));
  let current,version=0,closed=false;
  function update(snapshot){
    if(closed||!snapshot||usage[key]!==current)return;
    const row={model};
    if(count(snapshot.total)){
      if(snapshot.total<(current.total??0)-(base.total??0))return;
      for(const key of counters){
        if(count(snapshot[key])&&(!base.total||count(base[key])))
          row[key]=(base[key]??0)+snapshot[key];
      }
    }else for(const key of counters)if(count(current[key]))row[key]=current[key];
    if(count(snapshot.size)&&snapshot.size&&count(snapshot.used)){
      Object.assign(row,{size:snapshot.size,used:snapshot.used,estimated:!!snapshot.estimated});
    }
    row.partial=!!(incomplete||snapshot.partial||!count(snapshot.total));
    version++;
    if(Object.keys(row).length===Object.keys(current).length&&
       Object.keys(row).every(k=>row[k]===current[k]))return;
    usage[key]=current=row;
    save();
  }
  // An old bridge or a failed request can produce no measurements. Never
  // carry over the context window of a closed conversation in that case.
  current=usage[key]={partial:true,model};
  for(const key of counters)if(count(base[key]))current[key]=base[key];
  const session=open(update);
  return {
    // Handoff reads the latest draft, which a running writer may replace.
    draft:files=>session.draft?.(files),
    async ask(...args){
      const before=version;
      try{return await session.ask(...args);}
      finally{
        if(before===version)current.partial=true;
      }
    },
    async close(){closed=true;await session.close();}
  };
}

export function modelName(id){
  if(typeof id!=='string')return '';
  if(!id.startsWith('['))return id;
  try{
    const pair=JSON.parse(id);
    if(Array.isArray(pair)&&typeof pair[1]==='string')return pair[1];
  }catch{/* Do not project malformed provider configuration. */}
  return '';
}

// Native watchers report snapshots scoped to the bound task. A native
// consultation may run alongside the supervising member's resident session.
const path=id=>id==='lead'?'/root':'/root/'+id;
const fields=[...counters,'used','size'];
function numeric(snapshot){
  const result={};
  for(const key of fields)if(count(snapshot?.[key]))result[key]=snapshot[key];
  if(snapshot?.estimated)result.estimated=true;
  if(snapshot?.partial||!count(result.total))result.partial=true;
  return result;
}

export function nativeUsage(state,{id,usage}){
  const provider=state.run.agents[path(id)]?.name;
  if(!provider||!usage)return false;
  const rows=state.nativeUsage??={};
  const key=id+'@'+provider;
  const next=numeric(usage);
  if(count(rows[key]?.total)&&!(next.total>=rows[key].total))return false;
  if(JSON.stringify(next)===JSON.stringify(rows[key]))return false;
  rows[key]=next;
  return true;
}

// Only expose numbers and public model labels. Keep previous providers'
// contributions visible after a handoff or a change to the job graph.
export function resources({run,usage={},nativeUsage={},models,team}){
  const agents={},active=new Map();
  let total=null,partial=false;
  for(const [key,a] of Object.entries(run.agents)){
    const id=key==='/root'?'lead':key.split('/').pop();
    active.set(id+'@'+a.name,key);
  }
  for(const key of new Set([...active.keys(),...Object.keys(usage),...Object.keys(nativeUsage)])){
    const at=key.indexOf('@'),id=key.slice(0,at),provider=key.slice(at+1);
    const current=active.get(key);
    const spec=current&&(models?.[id]??team?.[id==='lead'?0:Number(id.slice(1))]);
    const resident=usage[key],native=nativeUsage[key];
    const row=numeric(resident??native);
    if(resident&&native){
      // The consultation is an additional session; show the writer's context.
      for(const k of counters){
        if(count(row[k])&&count(native[k]))row[k]+=native[k];
        else if(k==='total'&&count(native[k]))row[k]=native[k];
        else if(k!=='total')delete row[k];
      }
      if(native.partial)row.partial=true;
    }
    const effort=spec?.effort||run.routing?.[id]?.effort||'';
    const agent=agents[current||key]={provider,model:modelName(spec?.model||resident?.model),...(effort?{effort}:{}),total:null,...row};
    if(!current)Object.assign(agent,{path:path(id),label:(id==='lead'?'主控':id)+' · 历史'});
    if(agent.total!==null)total=(total??0)+agent.total;
    if(agent.partial)partial=true;
  }
  return {total,partial,agents};
}

export function quotasFor(run,readQuota,force){
  if(!readQuota||!run.resources)return {};
  const providers=new Set(Object.values(run.resources.agents).map(a=>a.provider));
  return readQuota(['codex','deepseek','antigravity','workbuddy','claude','kimi','opencode'].filter(id=>providers.has(id)),force);
}
