import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Worker} from 'node:worker_threads';
import {validate} from './settings.mjs';
import {createSearchIndex,hivantojiHome,redactSearchText} from './search-index.mjs';
import {queryExternalSources} from './external-sources.mjs';

// Serialize SQLite writers and keep directory walks off the HTTP/MCP thread.
// The worker closes the database after every request, so changing home or
// deleting an isolated workspace cannot leave a live Windows file handle.
let worker,idleTimer;
const queue=[];
function runLocalSearch(options){
  return new Promise((resolve,reject)=>{
    clearTimeout(idleTimer);
    if(!worker){
      const current=worker=new Worker(new URL('./search-worker.mjs',import.meta.url),{execArgv:[]});
      current.on('message',({result,error})=>{
        if(current!==worker)return;
        const job=queue.shift();
        if(error)job.reject(error);
        else job.resolve(result);
        if(!queue.length){
          current.unref();
          idleTimer=setTimeout(()=>{
            worker=undefined;
            void current.terminate();
          },5000);
          idleTimer.unref();
        }
      });
      function fail(error){
        if(current!==worker)return;
        clearTimeout(idleTimer);
        worker=undefined;
        for(const job of queue.splice(0))job.reject(error);
      }
      current.on('error',fail);
      current.on('exit',()=>fail(Error('搜索进程已退出')));
    }
    worker.ref();
    worker.postMessage(options);
    queue.push({resolve,reject});
  });
}

function loadConfiguredSources(homeOverride){
  const file=join(hivantojiHome(homeOverride),'config.json');
  if(!existsSync(file))return [];
  try{
    const parsed=validate(JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
    return Array.isArray(parsed.sources)?parsed.sources:[];
  }catch{
    return [];
  }
}

export async function search({
  query:rawQuery,
  scopes,
  sources:requestedSources,
  limit=20,
  authorizedProjects,
  allowedRoots,
  pinnedRoots,
  allowedSpaces,
  nativeMcp=false,
  configuredSources,
  index,
  home,
  dbPath,
  swarmLocalDir,
  tasksDbPath,
  autoSync=true
}={}){
  const started=Date.now();
  const cleanQuery=redactSearchText(rawQuery,500).trim();
  const boundedLimit=Math.max(1,Math.min(100,Math.trunc(Number(limit))||20));
  if(!cleanQuery){
    return {query:'',results:[],sourcesStatus:[],total:0,tookMs:Date.now()-started};
  }

  const allSources=Array.isArray(configuredSources)?configuredSources:loadConfiguredSources(home);
  const byId=new Map(allSources.map(s=>[s.id,s]));
  const includeExternal=!Array.isArray(scopes)||scopes.includes('external');
  const sourcesStatus=[];
  const permittedExternal=[];

  if(includeExternal){
    const candidateIds=Array.isArray(requestedSources)
      ? [...new Set(requestedSources)]
      : allSources.map(s=>s.id);
    for(const id of candidateIds){
      const src=byId.get(id);
      if(!src||src.enabled===false){
        if(Array.isArray(requestedSources)){
          sourcesStatus.push({sourceId:id,ok:false,count:0,error:'外部源不存在或已禁用'});
        }
        continue;
      }
      if(nativeMcp&&src.allowNativeMcp!==true){
        if(Array.isArray(requestedSources)){
          sourcesStatus.push({sourceId:id,ok:false,count:0,error:'外部源未开启 allowNativeMcp 授权'});
        }
        continue;
      }
      permittedExternal.push(src);
    }
  }

  const dirSources=permittedExternal.filter(s=>s.type==='directory');
  const liveSources=permittedExternal.filter(s=>s.type==='cli'||s.type==='mcp');

  const options={
    home:hivantojiHome(home),dbPath,swarmLocalDir,tasksDbPath:tasksDbPath||process.env.SWARM_DB||null,
    query:cleanQuery,scopes,allowedRoots,authorizedProjects,pinnedRoots,allowedSpaces,
    allowedSources:dirSources.map(s=>s.id),
    configuredDirectoryIds:allSources.filter(s=>s.type==='directory'&&s.enabled!==false).map(s=>s.id),
    limit:boundedLimit,autoSync,directorySources:dirSources
  };
  const directoryErrors=new Map();
  const [local,externalOut]=await Promise.all([
    index?{results:index.query({...options,directoryErrors}),directoryErrors}:runLocalSearch(options),
    queryExternalSources(liveSources,cleanQuery,{limit:boundedLimit})
  ]);
  for(const ds of dirSources){
    const count=local.results.filter(r=>r.anchor?.sourceId===ds.id).length;
    const error=local.directoryErrors.get(ds.id);
    sourcesStatus.push({sourceId:ds.id,ok:!error,count,...(error?{error}:{})});
  }
  sourcesStatus.push(...externalOut.sourcesStatus);
  const merged=[...local.results,...externalOut.results]
    .sort((a,b)=>(b.score-a.score)||((b.updatedAt||0)-(a.updatedAt||0)))
    .slice(0,boundedLimit);
  return {query:cleanQuery,results:merged,sourcesStatus,total:merged.length,tookMs:Date.now()-started};
}

export function createQueryEngine(baseOptions={}){
  const index=createSearchIndex(baseOptions);
  return {
    index,
    sync:(opts)=>index.sync(opts),
    search:(opts)=>search({...baseOptions,...opts,index}),
    close:()=>index.close()
  };
}
