// A disposable workspace worker. No client sessions, model calls or scheduler handles.
import {parentPort,workerData} from 'node:worker_threads';
import {lstatSync,readdirSync,readFileSync,openSync,readSync,closeSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {join,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
import {zstdDecompressSync} from 'node:zlib';
import {sessionKey} from './sessions.mjs';
import {matchesReceipt} from './session-discovery.mjs';
import {completedTool} from './watch-codex.mjs';
import {historicalReceipts} from './watch-antigravity.mjs';
import {journal} from './watch-deepseek.mjs';
import {clientSessions} from './client-history.mjs';
import {load} from './providers.mjs';

const {projectKey}=await load('usage');
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const limit=32*1024*1024;
function children(path,dir=true){
  try{
    if(!lstatSync(path).isDirectory())return [];
    return readdirSync(path,{withFileTypes:true}).filter(e=>dir?e.isDirectory():e.isFile()).map(e=>e.name);
  }catch{return [];}
}
function file(path){
  const stat=lstatSync(path,{throwIfNoEntry:false});
  if(stat?.isFile()&&stat.nlink===1)return stat;
}
function query(path,sql,visit){
  let db;
  try{
    if(!file(path))return;
    db=new DatabaseSync(path,{readOnly:true});
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
    for(const row of db.prepare(sql).iterate())visit(row);
  }catch{/* Optional, versioned client index. */}
  finally{db?.close();}
}
function parse(s){try{return JSON.parse(s);}catch{return null;}}

// Stream even long rollouts with a bounded line buffer. Parse only the header
// and candidate MCP events. A copied batch number in a prompt is not evidence.
function rollout(path,accept){
  if(!file(path))return;
  const fd=openSync(path,'r'),buf=Buffer.allocUnsafe(2*1024*1024);
  let rest=0,skip=false,thread;
  try{
    for(;;){
      const size=readSync(fd,buf,rest,buf.length-rest);
      if(!size)break;
      const bytes=buf.subarray(0,rest+size);
      let start=0,end;
      while((end=bytes.indexOf(10,start))>=0){
        const line=bytes.subarray(start,end);
        if(!thread){
          const first=parse(line.toString()),h=first?.payload;
          if(first?.type!=='session_meta'||!uuid.test(h?.id)||h.parent_thread_id||h.source?.subagent)return;
          thread=h.id;
        }else if(!skip&&line.includes('swarm_start')){
          const call=completedTool(parse(line.toString()),thread,'swarm_start');
          if(call)accept(thread,parse(call.result?.content?.[0]?.text));
        }
        skip=false;
        start=end+1;
      }
      rest=bytes.length-start;
      if(rest===buf.length){
        if(!thread)return;
        skip=true;
        rest=0;
      }else if(rest)bytes.copy(buf,0,start);
    }
  }finally{closeSync(fd);}
}
function codex(base,scan,accept,title){
  if(scan){
    const archived=join(base,'archived_sessions');
    for(const name of children(archived,false))if(/^rollout-.*\.jsonl$/.test(name)){
      try{rollout(join(archived,name),accept);}catch{/* unavailable archive */}
    }
    const sessions=join(base,'sessions');
    for(const year of children(sessions).filter(x=>/^\d{4}$/.test(x))){
      for(const month of children(join(sessions,year)).filter(x=>/^\d\d$/.test(x))){
        for(const day of children(join(sessions,year,month)).filter(x=>/^\d\d$/.test(x))){
          const dir=join(sessions,year,month,day);
          for(const name of children(dir,false))if(/^rollout-.*\.jsonl$/.test(name)){
            try{rollout(join(dir,name),accept);}catch{/* rotated or busy */}
          }
        }
      }
    }
  }
  if(!title)return;
  const index=join(base,'session_index.jsonl');
  if(file(index)?.size<=limit){
    for(const line of readFileSync(index,'utf8').split('\n')){
      const r=parse(line);
      if(uuid.test(r?.id))title(r.id,r.thread_name);
    }
  }
  // threads.title may contain the entire first user message.
  query(join(base,'state_5.sqlite'),'SELECT id,name FROM threads WHERE name IS NOT NULL',
    r=>{if(uuid.test(r.id)&&r.name?.trim())title(r.id,r.name);});
}
async function antigravity(base,root,scan,accept,title){
  const seen=new Map();
  for(const client of ['antigravity','antigravity-cli']){
    const dir=join(base,client),brain=join(dir,'brain');
    if(!lstatSync(dir,{throwIfNoEntry:false})?.isDirectory())continue;
    if(scan)for(const key of children(brain).filter(x=>uuid.test(x))){
      try{for(const result of await historicalReceipts(brain,key))accept(key,result);}catch{/* in progress */}
    }
    if(title)query(join(dir,'conversation_summaries.db'),
      'SELECT conversation_id,title,workspace_uris FROM conversation_summaries WHERE nesting_depth=0',r=>{
        const key=r.conversation_id,uris=parse(r.workspace_uris);
        if(!uuid.test(key)||!r.title?.trim()||!Array.isArray(uris)||!uris.some(uri=>{
          try{return relative(root,fileURLToPath(uri))==='';}catch{return false;}
        }))return;
        seen.set(key,seen.has(key)&&seen.get(key)!==r.title?null:r.title);
      });
  }
  for(const [key,name] of seen)title(key,name);
}
function deepseek(home,root,scan,accept,title,known,cache,previous){
  const base=join(home,'sessions'),slug=projectKey(root),prefix=slug.slice(0,-2).toLowerCase()+'-';
  for(const folder of children(base)){
    if(folder!==slug&&!folder.toLowerCase().startsWith(prefix))continue;
    const dir=join(base,folder);
    for(const key of children(dir)){
      if(!/^[a-zA-Z0-9_-]{1,128}$/.test(key))continue;
      const sid=sessionKey('deepseek',key);
      if(!scan&&!known.has(sid))continue;
      try{
        const p=join(dir,key,'session.v4.jsonl'),compressed=file(p+'.zstd'),stat=compressed||file(p);
        if(!stat||stat.size>limit)continue;
        const stamp=stat.mtimeMs+'/'+stat.size;
        if(!scan&&previous[sid]?.stamp===stamp){
          cache[sid]=previous[sid];
          title(key,previous[sid].name);
          continue;
        }
        const raw=compressed?zstdDecompressSync(readFileSync(p+'.zstd'),{maxOutputLength:limit}):readFileSync(p);
        const history={receipts:[],titles:!!title};
        const meta=journal(raw,key,root,'history',{tool:'swarm_start'},history);
        if(!meta||meta.origin==='subagent'||meta.parent)continue;
        if(scan)for(const result of history.receipts)accept(key,result);
        if(title&&known.has(sid))cache[sid]={stamp,name:title(key,history.title)};
      }catch{/* Corrupt, rotating or unsupported journal. */}
    }
  }
}
function safeName(value){
  if(typeof value!=='string')return;
  const name=value.replace(/[\p{C}\s]+/gu,' ').trim();
  if(!name||/bearer\s|token[=:]|password|secret|api[-_ ]?key|密钥|密码|口令|[A-Za-z0-9_-]{30,}|https?:\/\/|[A-Za-z]:\\|@/i.test(name))return;
  return [...name].slice(0,96).join('');
}
export async function scanHistory({root,rows,titles=false,previous={},homes={},progress=()=>{}}){
  if(!isAbsolute(root))throw Error('Project required');
  const links={},names={},cache={},failed=[];
  for(const lead of ['codex','antigravity','deepseek','claude','kimi','opencode']){
    const set=rows.filter(r=>r.lead===lead);
    const targets=new Map(set.filter(r=>!r.sessionId&&uuid.test(r.id)).map(r=>[r.id,r]));
    const known=new Set(set.map(r=>r.sessionId).filter(Boolean));
    const scan=targets.size>0;
    if(!scan&&(!titles||!known.size))continue;
    const accept=(native,out)=>{
      const row=targets.get(out?.id);
      if(!row||!matchesReceipt(out,{...row,root,tool:'swarm_start'}))return;
      const id=sessionKey(lead,native);
      known.add(id);
      links[row.id]=links[row.id]&&links[row.id]!==id?'ambiguous':id;
    };
    const title=titles?(key,value)=>{
      const id=sessionKey(lead,key);
      if(known.has(id))return names[id]=safeName(value);
    }:null;
    try{
      if(lead==='codex')codex(homes.codex||process.env.CODEX_HOME||join(homedir(),'.codex'),scan,accept,title);
      if(lead==='antigravity')await antigravity(homes.gemini||join(homedir(),'.gemini'),root,scan,accept,title);
      if(lead==='deepseek')deepseek(homes.deepseek||process.env.DSH_HOME||join(homedir(),'.dsh'),root,scan,accept,title,known,cache,previous);
      if(['claude','kimi','opencode'].includes(lead)){
        const filter=id=>scan||known.has(sessionKey(lead,id));
        for(const row of clientSessions({lead,root,home:homes[lead],scan,filter})){
          for(const r of row.receipts)if(r.tool==='swarm_start')accept(row.id,r.data);
          title?.(row.id,row.title);
        }
      }
    }catch{failed.push(lead);}
    progress(lead);
  }
  const valid=new Set(rows.map(r=>r.sessionId||links[r.id]));
  for(const map of [names,cache])for(const id of Object.keys(map))if(!valid.has(id))delete map[id];
  return {links,names,cache,failed};
}
if(parentPort&&workerData?.historyScan){
  const result=await scanHistory({...workerData,progress:lead=>parentPort.postMessage({lead})});
  parentPort.postMessage({result});
}
