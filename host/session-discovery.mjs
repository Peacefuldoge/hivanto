import {isAbsolute,relative} from 'node:path';

const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const probes=new Map();

// Identity comes from a successful, provider-specific tool receipt, never the
// most recent file, an environment variable or a string in the user's prompt.
export function matchesReceipt(result,{root,lead,tool,id,mode}){
  if(result?.lead!==lead||typeof result.project!=='string'||!isAbsolute(result.project)||
     relative(root,result.project)!=='')return false;
  if(tool!=='swarm_start')return result.contextKey===id;
  return result.id===id&&(!mode||result.mode===mode);
}

// Keep per-request file cursors across short retries while logs are flushing.
// Do not poll for agent traffic or retain any transcript content here.
export async function discoverSession({root,id,lead,start,mode,home,brain,tool='swarm_start'}){
  if(!['codex','deepseek','antigravity','claude','kimi','opencode'].includes(lead)||!uuid.test(id)||
    !['swarm_start','swarm_context','swarm_explore'].includes(tool)||
    typeof root!=='string'||!isAbsolute(root))return;
  const key=JSON.stringify([root,id,lead,mode,home,brain,tool]);
  const now=Date.now();
  for(const [k,p] of probes)if(p.expires<=now)probes.delete(k);
  let probe=probes.get(key);
  if(!probe){
    if(probes.size>=32)probes.delete(probes.keys().next().value);
    probe={expires:now+60000};
    probes.set(key,probe);
  }
  if(probe.session)return probe.session;
  if(probe.pending)return probe.pending;
  probe.pending=(async()=>{
    const {createWatcher}=await import('./watch-'+lead+'.mjs');
    probe.watcher??=createWatcher({root,id,start:start??now,home,brain,receipt:{root,id,lead,tool,mode}});
    const session=await probe.watcher.discover();
    if(session){
      probe.session=session;
      delete probe.watcher;
    }
    return session;
  })();
  try{return await probe.pending;}
  finally{delete probe.pending;}
}
