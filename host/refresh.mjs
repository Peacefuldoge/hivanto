import {registerHooks} from 'node:module';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';

const base=new URL('./',import.meta.url);
const panel=new URL('../native-swarm/assets/panel/',base);
export function revision(dirs){
  const hash=createHash('sha256');
  for(const dir of dirs){
    for(const file of readdirSync(dir).sort()){
      if(/\.(m?js|css|html)$/.test(file))hash.update(file).update(readFileSync(new URL(file,dir)));
    }
  }
  return hash.digest('hex');
}

// Keep stdio and its negotiated MCP session alive. Reload the host and local
// provider implementations as one generation, leaving npm dependencies alone.
export function refreshable(initial,bridge,config){
  const src=pathToFileURL(join(bridge,'src')+'/');
  const dirs=[base,new URL('watch/',base),panel,src];
  const hooks=registerHooks({resolve(specifier,ctx,next){
    const result=next(specifier,ctx);
    if(!ctx.parentURL?.includes('?generation=')||!dirs.some(d=>result.url.startsWith(d.href)))return result;
    const url=new URL(result.url);
    url.search=new URL(ctx.parentURL).search;
    return {...result,url:url.href};
  }});
  const marker=()=>['native.js','mcp.js','../package.json'].map(f=>statSync(new URL(f,src)).mtimeMs).join('/');
  let stamp=marker();
  const api=manage(initial,()=>revision(dirs),async version=>{
    const fresh=await import('./native.mjs?generation='+version);
    const catalog=await import(new URL('native.js?generation='+version,src));
    const next=await fresh.makeRouter(config);
    next.catalog=catalog;
    return next;
  },()=>hooks.deregister());
  api.checkTools=async()=>{
    const next=marker();
    if(stamp!==next&&await api.refresh())stamp=next;
  };
  return api;
}

export function manage(initial,fingerprint,load,dispose=()=>{}){
  let current=initial,version=fingerprint(),inFlight=0,refresh;
  let install;
  async function reload(){
    if(refresh)return refresh;
    if(inFlight)return false;
    const next=fingerprint();
    if(next===version)return true;
    refresh=(async()=>{
      if(await current.active())return false;
      const replacement=await load(next);
      if(replacement.catalog&&install){
        try{install(replacement.catalog.toolCatalog,replacement.catalog.version);}
        catch(e){await replacement.close();throw e;}
      }
      await current.close();
      current=replacement;
      version=next;
      return true;
    })().finally(()=>{refresh=null;});
    return refresh;
  }
  return {
    refresh:reload,
    onTools:fn=>{install=fn;},
    registered:initial.registered,dynamic:initial.dynamic,plainResults:initial.plainResults,
    active:()=>current.active(),
    get cardPage(){return current.cardPage;},
    cardData:s=>current.cardData(s),
    error:e=>current.error(e),
    async invoke(name,input,roots){
      // A completed run can be reopened directly without explore or resume.
      const reopenSide=name==='panel'||name==='workspace';
      if(!refresh&&!inFlight&&(name==='context'||name==='explore'||name==='start'||name==='resume'||reopenSide)){
        await reload();
      }
      if(refresh)await refresh;
      inFlight++;
      try{return await current.invoke(name,input,roots);}
      finally{inFlight--;}
    },
    async close(){try{await refresh;}finally{dispose();await current.close();}}
  };
}
