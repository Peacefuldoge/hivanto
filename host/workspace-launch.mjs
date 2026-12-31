import {fork,spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdirSync,readFileSync,realpathSync,renameSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {projectId} from './sessions.mjs';
import {installation,lease} from './update-install.mjs';

const directory=()=>join(process.env.HIVANTOJI_HOME||join(homedir(),'.hivantoji'),'workspaces');
const prefix=root=>join(directory(),projectId([installation,root,process.env.SWARM_DB?resolve(process.env.SWARM_DB):''].join('\0')));
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const loopback=/^http:\/\/127\.0\.0\.1:\d{1,5}\/[a-f0-9]{48}\/$/;
const unavailable='无法启动项目协作空间，请检查本机安装和项目目录。';
const idle=5*60*1000;

export function workspaceUrl(base,{id,session,view}){
  if(!loopback.test(base)||id&&!uuid.test(id)||session&&!/^(codex|antigravity|deepseek):[a-f0-9]{24}$/.test(session)||
      id&&session||view&&!['overview','current','delivery'].includes(view))
    throw Error('项目协作空间的视图或批次无效');
  const url=new URL(base);
  if(id)url.searchParams.set('id',id);
  if(session)url.searchParams.set('session',session);
  if(view==='delivery')url.searchParams.set('tab','delivery');
  return url.href;
}

// The OS receives a validated loopback URL as a single argument. No shell,
// browser preference, arbitrary command or URL is accepted from a tool call.
function openBrowser(url){
  const [file,args]=process.platform==='win32'?
    [join(process.env.SystemRoot||'C:\\Windows','System32','rundll32.exe'),['url.dll,FileProtocolHandler',url]]:
    process.platform==='darwin'?['/usr/bin/open',[url]]:['xdg-open',[url]];
  return new Promise((resolve,reject)=>{
    const child=spawn(file,args,{stdio:'ignore',windowsHide:true,shell:false});
    // Some desktop handlers remain alive for the entire browser session.
    const timer=setTimeout(()=>{child.unref();resolve();},3000);
    const done=code=>{clearTimeout(timer);if(code===0)resolve();else reject(Error());};
    child.once('error',()=>done(1)).once('exit',done);
  });
}

// The owner publishes an admin credential to private user storage. Never
// return either the admin key or the browser capability in CLI/MCP output.
async function request(root,action){
  try{
    const {port,key}=JSON.parse(readFileSync(prefix(root)+'.json','utf8'));
    if(!Number.isInteger(port)||port<1||port>65535||!/^[a-f0-9]{64}$/.test(key))return;
    const origin='http://127.0.0.1:'+port;
    const response=await fetch(origin+'/admin/'+action,{method:'POST',redirect:'error',
      signal:AbortSignal.timeout(1800),headers:{Authorization:'Bearer '+key,'X-Hivantoji-Admin':'1'}});
    if(action==='stop'&&response.status===409)return {busy:true};
    if(!response.ok)return;
    const result=await response.json();
    if(action==='stop')return result.stopped===true?{stopped:true}:undefined;
    if(typeof result.url==='string'&&result.url.startsWith(origin+'/')&&loopback.test(result.url))
      return {url:result.url,active:result.active===true};
  }catch(error){
    // A stale owner can be replaced under the mutex. An unresponsive owner
    // must not be reported as successfully shut down.
    if(error.name==='TimeoutError')throw Error('项目协作空间暂未响应，请稍后重试');
    if(error.code==='EACCES'||error.code==='EPERM')throw Error('无法读取项目协作空间服务状态');
  }
}

async function start(root,lead){
  const proc=fork(fileURLToPath(import.meta.url),[root,lead||''],{
    detached:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],execArgv:[]});
  const state=await new Promise(resolve=>{
    const timer=setTimeout(()=>resolve('failed'),12000);
    const done=status=>{clearTimeout(timer);resolve(status);};
    proc.once('message',done).once('error',()=>done('failed')).once('exit',()=>done('failed'));
  });
  if(proc.connected)proc.disconnect();
  proc.unref();
  if(!['ready','busy'].includes(state))throw Error(unavailable);
  const until=Date.now()+10000;
  do{
    const current=await request(root,'status');
    if(current)return {...current,reused:state==='busy'};
    await sleep(125);
  }while(Date.now()<until);
  throw Error(unavailable);
}

export async function workspace(path,input,launch=openBrowser){
  const root=realpathSync.native(path);
  if(!statSync(root).isDirectory())throw Error('请指定项目目录');
  const {action,lead}=input;
  if(!['open','status','stop'].includes(action))throw Error('请选择项目协作空间操作');
  if(action==='stop'){
    const response=await request(root,'stop');
    if(response?.busy)throw Error('项目协作空间仍有任务运行，无法停止服务');
    return {running:false,stopped:!!response};
  }
  const existing=await request(root,'status');
  if(action==='status')return {running:!!existing,active:existing?.active??false};
  const live=existing||await start(root,lead);
  const url=workspaceUrl(live.url,input);
  try{await launch(url);}
  catch{throw Error('项目协作空间已运行，系统浏览器打开失败。请检查默认浏览器设置。');}
  return {running:true,reused:!!existing||live.reused,browserRequested:true,
    view:input.view||((input.id||input.session)?'current':'overview')};
}

export async function workspaceCommand(args){
  const {values:v,positionals}=parseArgs({args,allowPositionals:true,options:{
    root:{type:'string'},open:{type:'boolean'},lead:{type:'string'},run:{type:'string'},view:{type:'string'}}});
  const action=v.open?'open':positionals[0];
  if(v.open?positionals.length:positionals.length!==1||!['status','stop'].includes(action)||v.lead||v.run||v.view)
    throw Error('请使用 start --open 或 workspace status|stop');
  if(v.run!==undefined&&!uuid.test(v.run)||v.view!==undefined&&!['overview','current','delivery'].includes(v.view)||
      ['delivery','current'].includes(v.view)&&!v.run||v.run&&v.view==='overview')
    throw Error('使用 --run 指定批次，可选 --view delivery');
  const result=await workspace(v.root||process.cwd(),{action,lead:v.lead,id:v.run,view:v.view});
  console.log(JSON.stringify(result));
}

export const canRetire=(host,now=Date.now())=>!host.active&&!host.clients&&now-host.lastAccess>=idle;

// The mutex survives its parent chat but vanishes on process exit. A second
// simultaneous opener waits for the winning process to publish its address.
async function worker(root,lead){
  mkdirSync(directory(),{recursive:true,mode:0o700});
  const file=prefix(root),record=file+'.json';
  const lock=new DatabaseSync(file+'.sqlite');
  try{lock.exec('BEGIN EXCLUSIVE');}
  catch(e){lock.close();if(e.errcode===5)return 'busy';throw e;}
  const release=lease(installation);
  const {serveProject}=await import('./server.mjs');
  const adminKey=randomBytes(32).toString('hex');
  function onClose(){
    try{unlinkSync(record);}catch{}
    lock.close();
    release();
  }
  const host=await serveProject(root,lead||undefined,undefined,{adminKey,onClose});
  const temp=record+'.'+randomBytes(8).toString('hex');
  writeFileSync(temp,JSON.stringify({port:Number(new URL(host.url).port),key:adminKey}),{flag:'wx',mode:0o600});
  renameSync(temp,record);
  setInterval(()=>{if(canRetire(host))void host.close();},15000).unref();
  return 'ready';
}

if(process.send&&process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{process.send(await worker(process.argv[2],process.argv[3]));}
  catch{process.exit(1);}
}
