import {clientEnvironment} from './local-model.mjs';
import {execFile,spawn} from 'node:child_process';
import {lstatSync,readdirSync,readFileSync,realpathSync} from 'node:fs';
import {basename,extname,isAbsolute,join,relative} from 'node:path';
import {createInterface} from 'node:readline';
import {redactSearchText} from './search-index.mjs';

const DEFAULT_TIMEOUT_MS=4000;
const DEFAULT_MAX_BYTES=65536;
const DEFAULT_EXTS=new Set(['.md','.markdown','.txt','.json','.yaml','.yml','.csv','.log']);
const MAX_DIR_FILES=500;
const MAX_DIR_FILE_BYTES=256*1024;

export function renderTemplate(template,query){
  const q=String(query??'');
  if(typeof template==='string')return template.replace(/\{\{query\}\}/g,()=>q);
  if(Array.isArray(template))return template.map(item=>renderTemplate(item,q));
  if(template&&typeof template==='object'){
    const out={};
    for(const [k,v] of Object.entries(template))out[k]=renderTemplate(v,q);
    return out;
  }
  return template;
}

function truncateUtf8(text,maxBytes){
  const str=String(text??'');
  const buf=Buffer.from(str,'utf8');
  if(buf.length<=maxBytes)return {text:str,truncated:false};
  return {text:buf.subarray(0,maxBytes).toString('utf8'),truncated:true};
}

function parseCliOutput(source,rawText,limit){
  const cleaned=redactSearchText(rawText,source.maxBytes||DEFAULT_MAX_BYTES).trim();
  if(!cleaned)return [];
  try{
    const parsed=JSON.parse(cleaned);
    const items=Array.isArray(parsed)?parsed:Array.isArray(parsed?.results)?parsed.results:Array.isArray(parsed?.items)?parsed.items:null;
    if(items){
      return items.slice(0,limit).map((item,i)=>({
        id:`ext-cli:${source.id}:${i}`,
        scope:'external',
        title:redactSearchText(item?.title||item?.name||item?.path||source.name||source.id,200),
        snippet:redactSearchText(item?.snippet||item?.text||item?.content||JSON.stringify(item),400),
        score:0.65-i*0.01,
        updatedAt:Number(item?.updatedAt)||Date.now(),
        anchor:{
          kind:'external',
          sourceId:source.id,
          sourceType:'cli',
          ...(item?.file||item?.path?{file:String(item.file||item.path)}:{})
        }
      }));
    }
  }catch{/* Plain text output */}
  const lines=cleaned.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  if(lines.length<=limit){
    return lines.map((line,i)=>({
      id:`ext-cli:${source.id}:${i}`,
      scope:'external',
      title:redactSearchText(source.name||source.id,200),
      snippet:redactSearchText(line,400),
      score:0.6-i*0.01,
      updatedAt:Date.now(),
      anchor:{kind:'external',sourceId:source.id,sourceType:'cli'}
    }));
  }
  return [{
    id:`ext-cli:${source.id}:0`,
    scope:'external',
    title:redactSearchText(source.name||source.id,200),
    snippet:redactSearchText(lines.slice(0,limit).join('\n'),1200),
    score:0.6,
    updatedAt:Date.now(),
    anchor:{kind:'external',sourceId:source.id,sourceType:'cli'}
  }];
}

export async function queryDirectorySource(source,query,{limit=10}={}){
  const q=String(query||'').trim();
  if(!q||!source?.path)return {sourceId:source?.id||'unknown',ok:true,results:[]};
  const terms=q.toLowerCase().split(/\s+/).filter(Boolean);
  const exts=Array.isArray(source.extensions)&&source.extensions.length
    ? new Set(source.extensions.map(e=>e.toLowerCase()))
    : DEFAULT_EXTS;
  let realRoot;
  try{
    const st=lstatSync(source.path);
    if(!st.isDirectory())throw Error('目录不存在');
    realRoot=realpathSync.native(source.path);
  }catch(e){
    return {sourceId:source.id,ok:false,error:redactSearchText(e.message||'目录不可读',200),results:[]};
  }
  const results=[];
  let visited=0;
  function walk(dir){
    if(results.length>=limit||visited>MAX_DIR_FILES*4)return;
    let entries;
    try{entries=readdirSync(dir,{withFileTypes:true});}catch{return;}
    for(const ent of entries){
      if(results.length>=limit||++visited>MAX_DIR_FILES*4)return;
      if(ent.name.startsWith('.')||ent.name==='node_modules')continue;
      const full=join(dir,ent.name);
      let st;
      try{st=lstatSync(full);}catch{continue;}
      if(st.isSymbolicLink())continue;
      if(st.isDirectory()){walk(full);continue;}
      if(!st.isFile()||st.size>MAX_DIR_FILE_BYTES)continue;
      if(!exts.has(extname(ent.name).toLowerCase()))continue;
      const rel=relative(realRoot,full).replace(/\\/g,'/');
      if(rel.startsWith('..')||isAbsolute(rel))continue;
      let text;
      try{text=readFileSync(full,'utf8');}catch{continue;}
      const hay=(rel+'\n'+text).toLowerCase();
      if(!terms.every(t=>hay.includes(t)))continue;
      const redacted=redactSearchText(text,4000);
      const idx=redacted.toLowerCase().indexOf(terms[0]);
      const start=idx>60?idx-60:0;
      const snippet=redacted.slice(start,start+240).replace(/\s+/g,' ').trim();
      results.push({
        id:`ext-dir:${source.id}:${rel}`,
        scope:'external',
        title:redactSearchText(basename(rel),200),
        snippet:(start>0?'…':'')+snippet+(start+240<redacted.length?'…':''),
        score:0.7,
        updatedAt:Math.trunc(st.mtimeMs),
        anchor:{kind:'external',sourceId:source.id,sourceType:'directory',file:rel}
      });
    }
  }
  walk(realRoot);
  return {sourceId:source.id,ok:true,results};
}

export async function queryCliSource(source,query,{limit=10}={}){
  const timeoutMs=source.timeoutMs||DEFAULT_TIMEOUT_MS;
  const maxBytes=source.maxBytes||DEFAULT_MAX_BYTES;
  const args=renderTemplate(source.args||[],query).map(String);
  return new Promise(resolve=>{
    execFile(source.command,args,{
      env:clientEnvironment(),cwd:source.cwd||undefined,
      shell:false,
      windowsHide:true,
      timeout:timeoutMs,
      maxBuffer:Math.max(maxBytes*2,131072),
      encoding:'utf8'
    },(err,stdout,stderr)=>{
      if(err){
        const timedOut=err.killed||err.code==='ETIMEDOUT'||err.signal==='SIGTERM';
        resolve({
          sourceId:source.id,
          ok:false,
          timedOut:!!timedOut,
          error:redactSearchText(timedOut?`超时 (${timeoutMs}ms)`:(stderr||err.message||'CLI 执行失败'),240),
          results:[]
        });
        return;
      }
      const {text,truncated}=truncateUtf8(stdout,maxBytes);
      const results=parseCliOutput(source,text,limit);
      resolve({sourceId:source.id,ok:true,truncated,results});
    });
  });
}

export async function queryMcpSource(source,query,{limit=10}={}){
  const timeoutMs=source.timeoutMs||DEFAULT_TIMEOUT_MS;
  const maxBytes=source.maxBytes||DEFAULT_MAX_BYTES;
  const allowlisted=Array.isArray(source.tools)?source.tools:[];
  if(!allowlisted.length){
    return {sourceId:source.id,ok:false,error:'未配置只读工具白名单',results:[]};
  }
  let child;
  try{
    child=spawn(source.command,source.args||[],{
      env:clientEnvironment(),cwd:source.cwd||undefined,
      shell:false,
      windowsHide:true,
      stdio:['pipe','pipe','pipe']
    });
  }catch(e){
    return {sourceId:source.id,ok:false,error:redactSearchText(e.message||'MCP 启动失败',240),results:[]};
  }

  let stderrBuf='';
  child.stderr.setEncoding('utf8').on('data',d=>{stderrBuf=(stderrBuf+d).slice(-2048);});
  // A missing executable/cwd is reported asynchronously on ChildProcess.
  // Reject in-flight RPCs immediately, including premature exits before initialize.
  child.once('error',e=>cleanup('MCP 启动失败 '+(e.code||'')));
  child.once('close',()=>cleanup('MCP 进程已退出'));
  child.stdin.on('error',()=>cleanup('MCP 输入管道已关闭'));

  const pending=new Map();
  let seq=0;
  let finished=false;
  let timedOut=false;
  const rl=createInterface({input:child.stdout});
  rl.on('line',line=>{
    let msg;
    try{msg=JSON.parse(line);}catch{return;}
    if(msg&&msg.id!==undefined&&pending.has(msg.id)){
      const entry=pending.get(msg.id);
      pending.delete(msg.id);
      if(msg.error)entry.reject(Error(msg.error.message||'MCP 工具错误'));
      else entry.resolve(msg.result);
    }
  });

  function cleanup(reason){
    if(finished)return;
    finished=true;
    for(const entry of pending.values())entry.reject(Error(reason||'MCP 连接已关闭'));
    pending.clear();
    try{rl.close();}catch{}
    try{child.stdin.end();}catch{}
    try{if(child.exitCode===null&&!child.killed)child.kill();}catch{}
  }

  const deadline=Date.now()+timeoutMs;
  const timer=setTimeout(()=>{
    timedOut=true;
    cleanup(`超时 (${timeoutMs}ms)`);
  },timeoutMs);
  timer.unref?.();

  function rpc(method,params){
    return new Promise((resolve,reject)=>{
      if(finished)return reject(Error('MCP 已超时或关闭'));
      const remaining=deadline-Date.now();
      if(remaining<=0)return reject(Error(`超时 (${timeoutMs}ms)`));
      const id=++seq;
      const t=setTimeout(()=>{
        pending.delete(id);
        reject(Error(`超时 (${timeoutMs}ms)`));
      },remaining);
      t.unref?.();
      pending.set(id,{
        resolve:v=>{clearTimeout(t);resolve(v);},
        reject:e=>{clearTimeout(t);reject(e);}
      });
      try{
        child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
      }catch(e){
        clearTimeout(t);
        pending.delete(id);
        reject(e);
      }
    });
  }

  try{
    await rpc('initialize',{
      protocolVersion:'2025-06-18',
      capabilities:{},
      clientInfo:{name:'hivantoji-query',version:'1.0.0'}
    });
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');

    const results=[];
    let truncated=false;
    for(const tool of allowlisted){
      if(results.length>=limit||Date.now()>=deadline)break;
      const args=renderTemplate(tool.argsTemplate||{query:'{{query}}'},query);
      const res=await rpc('tools/call',{name:tool.name,arguments:args});
      if(res?.isError)continue;
      const textParts=Array.isArray(res?.content)
        ? res.content.filter(c=>c?.type==='text'&&typeof c.text==='string').map(c=>c.text)
        : [];
      const joined=textParts.join('\n').trim();
      if(!joined)continue;
      const cut=truncateUtf8(joined,maxBytes);
      if(cut.truncated)truncated=true;
      const redacted=redactSearchText(cut.text,Math.min(maxBytes,2000));
      results.push({
        id:`ext-mcp:${source.id}:${tool.name}:${results.length}`,
        scope:'external',
        title:redactSearchText(`${source.name||source.id} · ${tool.name}`,200),
        snippet:redacted.slice(0,500),
        score:0.68-results.length*0.01,
        updatedAt:Date.now(),
        anchor:{
          kind:'external',
          sourceId:source.id,
          sourceType:'mcp',
          tool:tool.name
        }
      });
    }
    return {sourceId:source.id,ok:true,truncated,results};
  }catch(e){
    const msg=e?.message||stderrBuf||'MCP 查询失败';
    return {
      sourceId:source.id,
      ok:false,
      timedOut:timedOut||/超时/.test(msg),
      error:redactSearchText(msg,240),
      results:[]
    };
  }finally{
    clearTimeout(timer);
    cleanup();
  }
}

export async function queryExternalSource(source,query,options={}){
  if(!source||source.enabled===false)return {sourceId:source?.id||'unknown',ok:false,error:'源已禁用',results:[]};
  if(source.type==='directory')return queryDirectorySource(source,query,options);
  if(source.type==='cli')return queryCliSource(source,query,options);
  if(source.type==='mcp')return queryMcpSource(source,query,options);
  return {sourceId:source.id||'unknown',ok:false,error:'未知源类型',results:[]};
}

export async function queryExternalSources(sources,query,options={}){
  const list=Array.isArray(sources)?sources.filter(s=>s&&s.enabled!==false):[];
  if(!list.length)return {results:[],sourcesStatus:[]};
  const settled=await Promise.all(list.map(src=>queryExternalSource(src,query,options)
    .catch(e=>({sourceId:src.id,ok:false,results:[],error:redactSearchText(e.message||'外部源查询失败',240)}))));
  const results=[];
  const sourcesStatus=[];
  for(const s of settled){
    sourcesStatus.push({
      sourceId:s.sourceId,
      ok:!!s.ok,
      count:s.results?.length||0,
      ...(s.truncated?{truncated:true}:{}),
      ...(s.timedOut?{timedOut:true}:{}),
      ...(s.error?{error:s.error}:{})
    });
    if(Array.isArray(s.results))results.push(...s.results);
  }
  return {results,sourcesStatus};
}
