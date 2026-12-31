import {randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,readdirSync,readFileSync,renameSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {projectId} from './sessions.mjs';

export const STORE_SCHEMA=2;
export const MAX_NOTES_PER_BATCH=200;
export const MAX_BATCHES_PER_PROJECT=100;
export const MAX_RETENTION_MS=90*24*60*60*1000;
const MAX_KEY_LEN=260,MAX_NOTE_LEN=2000,MAX_REWORKS=20;
const oid=x=>typeof x==='string'&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(x);
const uuid=x=>typeof x==='string'&&/^[0-9a-f-]{36}$/.test(x);

export const reviewsRoot=()=>join(process.env.HIVANTOJI_HOME||join(homedir(),'.hivantoji'),'reviews');
export const projectReviewDir=root=>join(reviewsRoot(),projectId(root));
export const batchesDir=root=>join(projectReviewDir(root),'batches');
export const manifestPath=root=>join(projectReviewDir(root),'manifest.json');
export const batchPath=(root,runId)=>{
  if(!uuid(runId))throw Error('无效的批次标识');
  return join(batchesDir(root),runId+'.json');
};

export function sanitizeNotes(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return {};
  const out={};
  let count=0;
  for(const [k,v] of Object.entries(raw)){
    if(count>=MAX_NOTES_PER_BATCH)break;
    if(typeof k!=='string'||typeof v!=='string')continue;
    const key=k.trim(),val=v.trim();
    if(!key||key.length>MAX_KEY_LEN||!val)continue;
    out[key]=val.slice(0,MAX_NOTE_LEN);
    count++;
  }
  return out;
}

function writeAtomic(file,data){
  const temp=file+'.tmp.'+randomBytes(6).toString('hex');
  writeFileSync(temp,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
  renameSync(temp,file);
}

function readJson(file){
  try{return JSON.parse(readFileSync(file,'utf8'));}
  catch{return null;}
}

function readBatchFile(root,runId){
  const data=readJson(batchPath(root,runId));
  if(!data||typeof data!=='object'||data.runId!==runId||!oid(data.head))return null;
  return {
    schema:STORE_SCHEMA,
    runId,
    head:data.head,
    base:oid(data.base)?data.base:undefined,
    target:typeof data.target==='string'?data.target:undefined,
    createdAt:Number.isFinite(data.createdAt)?data.createdAt:Date.now(),
    updatedAt:Number.isFinite(data.updatedAt)?data.updatedAt:Date.now(),
    notes:sanitizeNotes(data.notes),
    reworks:Array.isArray(data.reworks)?data.reworks.slice(-MAX_REWORKS):[]
  };
}

function readManifest(root){
  const data=readJson(manifestPath(root));
  if(data&&data.schema===STORE_SCHEMA&&data.batches&&typeof data.batches==='object')return data;
  return {schema:STORE_SCHEMA,projectId:projectId(root),updatedAt:Date.now(),batches:{}};
}

function cleanupEmptyDirs(root){
  try{
    const bDir=batchesDir(root);
    if(existsSync(bDir)&&!readdirSync(bDir).length)rmdirSync(bDir);
    const pDir=projectReviewDir(root);
    if(existsSync(pDir)){
      const rest=readdirSync(pDir);
      if(rest.length===1&&rest[0]==='manifest.json'){
        const m=readManifest(root);
        if(!Object.keys(m.batches).length)unlinkSync(manifestPath(root));
      }
      if(!readdirSync(pDir).length)rmdirSync(pDir);
    }
  }catch{/* Best-effort empty directory cleanup. */}
}

function writeManifest(root,manifest){
  const keys=Object.keys(manifest.batches);
  if(!keys.length){
    try{unlinkSync(manifestPath(root));}catch{}
    cleanupEmptyDirs(root);
    return;
  }
  mkdirSync(projectReviewDir(root),{recursive:true,mode:0o700});
  manifest.updatedAt=Date.now();
  writeAtomic(manifestPath(root),manifest);
}

export function loadNotes(root,runId,head){
  if(!root||!uuid(runId)||!oid(head))return {};
  const record=readBatchFile(root,runId);
  if(!record||record.head!==head)return {};
  return record.notes;
}

export function loadReviewRecord(root,runId){
  if(!root||!uuid(runId))return null;
  return readBatchFile(root,runId);
}

export function saveNotes(root,runId,head,raw,meta={}){
  if(!root||!uuid(runId)||!oid(head))throw Error('无效的审阅记录标识');
  const notes=sanitizeNotes(raw);
  const count=Object.keys(notes).length;
  const manifest=readManifest(root);
  const file=batchPath(root,runId);
  const now=Date.now();
  if(!count){
    try{unlinkSync(file);}catch{}
    delete manifest.batches[runId];
    writeManifest(root,manifest);
    return {head,notes:{},updatedAt:now};
  }
  const existing=readBatchFile(root,runId);
  const sameHead=existing&&existing.head===head;
  const record={
    schema:STORE_SCHEMA,
    runId,
    head,
    ...(oid(meta.base)?{base:meta.base}:sameHead&&existing.base?{base:existing.base}:{}),
    ...(typeof meta.target==='string'&&meta.target?{target:meta.target}:sameHead&&existing.target?{target:existing.target}:{}),
    createdAt:sameHead?existing.createdAt:now,
    updatedAt:now,
    notes,
    reworks:sameHead?existing.reworks:[]
  };
  mkdirSync(batchesDir(root),{recursive:true,mode:0o700});
  writeAtomic(file,record);
  manifest.batches[runId]={
    runId,
    head,
    count,
    updatedAt:now,
    ...(record.reworks.length?{lastReworkAt:record.reworks.at(-1).at}:{})
  };
  writeManifest(root,manifest);
  pruneReviews(root);
  return {head,notes,updatedAt:now};
}

export function recordRework(root,runId,head,{reworkId,mode,count}){
  if(!root||!uuid(runId)||!oid(head))return null;
  const existing=readBatchFile(root,runId);
  if(!existing||existing.head!==head)return null;
  const at=Date.now();
  existing.updatedAt=at;
  existing.reworks=[...existing.reworks,{at,reworkId,mode,count}].slice(-MAX_REWORKS);
  writeAtomic(batchPath(root,runId),existing);
  const manifest=readManifest(root);
  if(manifest.batches[runId]){
    manifest.batches[runId].updatedAt=at;
    manifest.batches[runId].lastReworkAt=at;
    writeManifest(root,manifest);
  }
  return existing;
}

export function listProjectReviews(root){
  if(!root)return [];
  const bDir=batchesDir(root);
  if(!existsSync(bDir))return [];
  const items=[];
  for(const name of readdirSync(bDir)){
    if(!name.endsWith('.json'))continue;
    const id=name.slice(0,-5);
    if(!uuid(id))continue;
    const rec=readBatchFile(root,id);
    if(!rec)continue;
    items.push({
      runId:rec.runId,
      head:rec.head,
      count:Object.keys(rec.notes).length,
      updatedAt:rec.updatedAt,
      reworks:rec.reworks.length
    });
  }
  return items.sort((a,b)=>b.updatedAt-a.updatedAt);
}

export function deleteReview(root,runId){
  if(!root||!uuid(runId))return false;
  let removed=false;
  try{unlinkSync(batchPath(root,runId));removed=true;}catch{}
  const manifest=readManifest(root);
  if(manifest.batches[runId]){
    delete manifest.batches[runId];
    removed=true;
  }
  writeManifest(root,manifest);
  return removed;
}

export function pruneReviews(root,{maxBatches=MAX_BATCHES_PER_PROJECT,maxAgeMs=MAX_RETENTION_MS,now=Date.now()}={}){
  if(!root)return {removed:0};
  const bDir=batchesDir(root);
  if(!existsSync(bDir))return {removed:0};
  // Clean up any stale temporary files left behind by interrupted writes.
  for(const name of readdirSync(bDir)){
    if(name.includes('.tmp.')){
      try{unlinkSync(join(bDir,name));}catch{}
    }
  }
  const items=listProjectReviews(root);
  const manifest=readManifest(root);
  let removed=0;
  const keep=new Set();
  for(let i=0;i<items.length;i++){
    const item=items[i];
    const expired=maxAgeMs>0&&now-item.updatedAt>maxAgeMs;
    const overflow=i>=maxBatches;
    if(expired||overflow){
      try{unlinkSync(batchPath(root,item.runId));}catch{}
      delete manifest.batches[item.runId];
      removed++;
    }else{
      keep.add(item.runId);
      manifest.batches[item.runId]={
        runId:item.runId,
        head:item.head,
        count:item.count,
        updatedAt:item.updatedAt
      };
    }
  }
  for(const id of Object.keys(manifest.batches)){
    if(!keep.has(id))delete manifest.batches[id];
  }
  writeManifest(root,manifest);
  return {removed};
}
