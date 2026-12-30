import {Worker} from 'node:worker_threads';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {lstatSync,readFileSync,writeFileSync,renameSync,mkdirSync,unlinkSync} from 'node:fs';
import {aggregate,projectId} from './sessions.mjs';

// Workspace-only projection. Never patch tasks, acquire a scheduler lock,
// invent predecessor links or copy Watch grants. Native names stay in memory.
const fingerprint=r=>[r.id,r.lead,r.mode,r.start].join('/');
const valid=(r,key)=>typeof key==='string'&&key.startsWith(r.lead+':')&&/^[a-z]+:[a-f0-9]{24}$/.test(key);
export function historyIndex(directory,root,notify,{homes}={}){
  const project=projectId(root),file=join(directory,'workspace-'+project+'.json');
  let titles=false,links={},aliases={},names={},cache={},last=0,worker,closed=false,error=false,progress=0;
  try{
    const stat=lstatSync(file);
    if(stat.isFile()&&stat.nlink===1&&stat.size<8*1024*1024){
      const saved=JSON.parse(readFileSync(file,'utf8'));
      if(saved?.version===1&&saved.project===project){
        titles=saved.titles===true;
        links=saved.links||{};
        aliases=saved.aliases||{};
      }
    }
  }catch{/* A first visit or a missing cache. */}
  function save(){
    const tmp=file+'.'+randomUUID();
    try{
      mkdirSync(directory,{recursive:true});
      writeFileSync(tmp,JSON.stringify({version:1,project,titles,links,aliases}),{flag:'wx',mode:0o600});
      renameSync(tmp,file);
    }catch{
      try{unlinkSync(tmp);}catch{}
      error=true;
    }
  }
  function status(){
    return {titles,busy:!!worker,error,progress};
  }
  function start(rows,rebuild=false){
    if(closed||worker)return;
    const candidates=[];
    for(const {lead,id,sessionId,mode,start,status} of rows){
      const r={lead,id,mode,start,sessionId};
      const cached=links[fingerprint(r)];
      if(!sessionId&&!rebuild&&valid(r,cached))r.sessionId=cached;
      // Do not compete with live discovery. A recent unbound row is retried later.
      if(!r.sessionId&&(!rebuild&&cached!==undefined||status==='running'&&Date.now()-start<95000))continue;
      candidates.push(r);
    }
    if(!candidates.length||!rebuild&&candidates.every(r=>r.sessionId)&&(!titles||Date.now()-last<30000))return;
    last=Date.now();
    error=false;
    progress=0;
    const task=worker=new Worker(new URL('./history-scan.mjs',import.meta.url),{
      execArgv:[],workerData:{historyScan:true,root,rows:candidates,titles,homes,previous:rebuild?{}:cache}
    });
    task.on('message',({lead,result})=>{
      if(closed||worker!==task)return;
      if(lead){progress++;return;}
      for(const r of candidates)if(!r.sessionId&&!result.failed.includes(r.lead)){
        const key=fingerprint(r),found=result.links[r.id];
        // Losing an old log must not destroy an already verified link.
        if(found||!valid(r,links[key]))links[key]=found||null;
      }
      if(titles){names=result.names;cache=result.cache;}
      error=result.failed.length>0;
      if(rebuild||candidates.some(r=>!r.sessionId))save();
      worker=undefined;
      notify();
    });
    task.on('error',()=>{if(task===worker)error=true;});
    task.once('exit',()=>{
      if(task===worker&&!closed){worker=undefined;error=true;notify();}
    });
  }
  function projectRows(rows){
    if(!error)start(rows);
    for(const r of rows){
      const identity=links[fingerprint(r)];
      if(!r.sessionId&&valid(r,identity)){
        r.sessionId=identity;
        r.recovered=true;
      }else if(!r.sessionId&&identity==='ambiguous')r.ambiguous=true;
      if(!valid(r,r.sessionId))continue;
      if(titles&&names[r.sessionId])r.nativeTitle=names[r.sessionId];
      if(typeof aliases[r.sessionId]==='string')r.alias=aliases[r.sessionId].slice(0,36);
    }
    return aggregate(rows);
  }
  function configure(data,rows){
    if(data.action==='alias'){
      const r=projectRows(rows).find(x=>x.id===data.id);
      if(!r||!valid(r,r.sessionId)||typeof data.value!=='string'||data.value.length>36)return;
      const value=data.value.replace(/[\p{C}\s]+/gu,' ').trim();
      if(value)aliases[r.sessionId]=value;else delete aliases[r.sessionId];
    }else if(data.action==='titles'&&typeof data.value==='boolean'){
      titles=data.value;
      names={};cache={};last=0;
      if(worker){void worker.terminate();worker=undefined;}
    }else if(data.action!=='rebuild'||worker)return;
    error=false;
    save();
    if(!error)start(rows,data.action==='rebuild');
    notify();
    return status();
  }
  return {projectRows,configure,status,close(){closed=true;return worker?.terminate();}};
}
