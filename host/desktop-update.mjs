// One background checker per installation. The polling MCP processes never
// fetch releases, install dependencies or run client CLIs on their stdio loop.
import {spawn,execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {installation,lease} from './update-install.mjs';
import {updateStatus,desktopUpdate} from './update.mjs';

const self=fileURLToPath(import.meta.url);
const directory=root=>join(root,'.swarm-local');
const record=root=>join(directory(root),'desktop-update.json');
const minute=60000;
const phases=['checking','installing','waiting','registering','registration','failed','updated','current'];

function read(root){
  try{return JSON.parse(readFileSync(record(root),'utf8'))||{};}
  catch{return {};}
}

export function desktopStatus(root=installation,status=updateStatus,now=Date.now()){
  try{
    const info=status(),state=read(root);
    const age=now-state.at;
    const phase=phases.includes(state.phase)&&state.version===info.current&&
      (info.auto||state.phase==='registration')&&age>=0&&age<state.delay ? state.phase : null;
    const labels={checking:'正在检查',installing:'正在升级',waiting:'等待空闲',registering:'刷新注册中',
      registration:'注册待重试',failed:'更新检查或安装失败',updated:'已升级',current:'已是最新'};
    const label=info.available&&(!phase||phase==='current'||phase==='updated')?'可升级至 v'+info.latest:
      info.latest&&info.current!==info.latest&&(!phase||phase==='current')?'本机版本较新':
      labels[phase]||(info.latest?'已是最新':'尚未检查');
    return {...info,phase,label};
  }catch{return {phase:'failed',label:'无法读取版本信息'};}
}

export function due(state,now,start){
  const age=now-state.at;
  // Coalesce simultaneous starts, but check again on a later desktop launch.
  // A desktop may briefly probe MCP and tear down the process tree mid-fetch.
  // The SQLite mutex still prevents overlapping live checks.
  const ttl=state.phase==='checking'?30000:
    start&&['current','updated'].includes(state.phase)?minute:state.delay;
  return !(age>=0&&age<ttl);
}

// Only call the installed CLI, never an executable or path from the release response.
// Use the new code and preserve the saved selection and authorization boundaries.
export function rebind(root){
  execFileSync(process.execPath,[join(root,'host','rebind.mjs')],{
    cwd:root,windowsHide:true,stdio:'ignore',timeout:90000,
    env:{...process.env,SWARM_BRIDGE_HOME:join(root,'bridge')}
  });
}

export async function cycle({root=installation,status=updateStatus,upgrade=desktopUpdate,register=rebind,
  now=Date.now,start=false}={}){
  if(!status().auto)return;
  mkdirSync(directory(root),{recursive:true});
  const mutex=new DatabaseSync(join(directory(root),'desktop-worker.sqlite'));
  try{
    try{mutex.exec('BEGIN EXCLUSIVE');}catch(e){if(e.errcode===5)return;throw e;}
    const prior=read(root);
    if((prior.version===status().current&&!due(prior,now(),start))||!status().auto)return;
    const set=(phase,delay=5*minute)=>{
      const temp=record(root)+'.'+process.pid;
      writeFileSync(temp,JSON.stringify({version:status().current,phase,at:now(),delay}),{mode:0o600});
      renameSync(temp,record(root));
    };
    try{
      if(!['registration','registering'].includes(prior.phase)||prior.version!==status().current){
        // Don't make a GitHub request on every retry while a long task is busy.
        if(prior.phase==='waiting')lease(root,true)();
        set('checking',30000);
        const result=await upgrade(()=>set('installing'));
        if(!result?.updated){set('current',24*60*minute);return;}
      }
      set('registering');
      try{await register(root);}
      catch{set('registration',10*minute);return;}
      set('updated',24*60*minute);
    }catch(e){
      if(e.code==='HIVANTOJI_BUSY')set('waiting',30000);
      else set('failed',10*minute);
    }
  }finally{mutex.close();}
}

export function watchUpdates(checkTools){
  let child;
  function tick(start=false){
    try{
      const state=read(installation),info=updateStatus();
      if(child||!info.auto||(state.version===info.current&&!due(state,Date.now(),start)))return;
      child=spawn(process.execPath,[self,...(start?['--startup']:[])],
        {cwd:installation,windowsHide:true,stdio:'ignore'});
      child.once('error',()=>{}).once('close',()=>{child=null;});
      child.unref();
    }catch{/* A malformed local preference must not break MCP. */}
  }
  tick(true);
  const timer=setInterval(()=>{
    tick();
    checkTools?.().catch(()=>{/* An upgrade may hold the lease. Retry when idle. */});
  },15000);
  timer.unref();
  return ()=>clearInterval(timer);
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  await cycle({start:process.argv.includes('--startup')});
