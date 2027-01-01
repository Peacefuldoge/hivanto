import {clientEnvironment} from './local-model.mjs';
import {fork,spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,realpathSync,renameSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {projectId} from './sessions.mjs';
import {installation,lease} from './update-install.mjs';

const preview=/^v\d+\.\d+\.\d+$/.test(process.env.HIVANTOJI_PREVIEW)?'-'+process.env.HIVANTOJI_PREVIEW:'';
const directory=()=>join(process.env.HIVANTOJI_HOME||join(homedir(),'.hivantoji'),'workspaces');
const prefix=root=>join(directory(),projectId([installation+preview,root,process.env.SWARM_DB?resolve(process.env.SWARM_DB):''].join('\0')));
const hubPrefix=()=>join(directory(),'hub-'+projectId([installation+preview,'__hub__',process.env.SWARM_DB?resolve(process.env.SWARM_DB):''].join('\0')));
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const projectKeyRe=/^[a-f0-9]{24}$/;
const loopback=/^http:\/\/127\.0\.0\.1:\d{1,5}\/[a-f0-9]{48}\/$/;
const unavailable='无法启动项目协作空间，请检查本机安装和项目目录。';
const hubUnavailable='无法启动统一工作台，请检查本机安装。';
const idle=5*60*1000;

export function workspaceUrl(base,{id,session,view}){
  if(!loopback.test(base)||id&&!uuid.test(id)||session&&!/^(codex|antigravity|deepseek|workbuddy|claude|kimi|opencode):[a-f0-9]{24}$/.test(session)||
      id&&session||view&&!['overview','current','delivery'].includes(view))
    throw Error('项目协作空间的视图或批次无效');
  const url=new URL(base);
  if(id)url.searchParams.set('id',id);
  if(session)url.searchParams.set('session',session);
  if(view==='delivery')url.searchParams.set('tab','delivery');
  return url.href;
}

export function hubUrl(base,{project,view}={}){
  if(!loopback.test(base))throw Error('统一工作台地址无效');
  if(project!==undefined&&!projectKeyRe.test(project)&&!uuid.test(project))
    throw Error('统一工作台的项目标识无效');
  if(view!==undefined&&!['workspace','project'].includes(view))
    throw Error('统一工作台的视图参数无效');
  const url=new URL(base);
  if(view)url.searchParams.set('view',view);
  if(project)url.searchParams.set('project',project);
  return url.href;
}

export function findAppBrowser(env=process.env,platform=process.platform,exists=existsSync){
  const candidates=[];
  if(platform==='win32'){
    const pf=env.ProgramFiles||'C:\\Program Files';
    const pf86=env['ProgramFiles(x86)']||'C:\\Program Files (x86)';
    const local=env.LOCALAPPDATA||'';
    candidates.push(
      join(pf86,'Microsoft','Edge','Application','msedge.exe'),
      join(pf,'Microsoft','Edge','Application','msedge.exe'),
      ...(local?[join(local,'Microsoft','Edge','Application','msedge.exe')]:[]),
      join(pf,'Google','Chrome','Application','chrome.exe'),
      join(pf86,'Google','Chrome','Application','chrome.exe'),
      ...(local?[join(local,'Google','Chrome','Application','chrome.exe')]:[])
    );
  }else if(platform==='darwin'){
    candidates.push(
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    );
  }else{
    candidates.push(
      '/usr/bin/microsoft-edge',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser'
    );
  }
  return candidates.find(p=>p&&exists(p))||null;
}

// Only the background worker should run hidden. Windows also applies the
// startup show flag to GUI programs, including a cold Edge/Chrome process.
function launchProcess(file,args,detached=false){
  return new Promise((resolve,reject)=>{
    const child=spawn(file,args,{env:clientEnvironment(),stdio:'ignore',windowsHide:false,shell:false,detached});
    // Some handlers remain alive for the entire browser session. Settle once
    // so a later browser exit cannot trigger a second window.
    const timer=setTimeout(()=>{child.unref();resolve();},detached?1500:3000);
    const done=code=>{clearTimeout(timer);if(code===0)resolve();else reject(Error());};
    child.once('error',()=>done(1)).once('exit',done);
  });
}

export async function openAppWindow(url,fallback=openBrowser,browserPath=findAppBrowser(),confirm=()=>true){
  if(browserPath){
    const started=await launchProcess(browserPath,['--app='+url],true).then(()=>true,()=>false);
    if(started&&await confirm())return true;
  }
  await fallback(url);
  return false;
}

// The OS receives a validated loopback URL as a single argument. No shell,
// browser preference, arbitrary command or URL is accepted from a tool call.
function openBrowser(url){
  const [file,args]=process.platform==='win32'?
    [join(process.env.SystemRoot||'C:\\Windows','System32','rundll32.exe'),['url.dll,FileProtocolHandler',url]]:
    process.platform==='darwin'?['/usr/bin/open',[url]]:['xdg-open',[url]];
  return launchProcess(file,args);
}

// The owner publishes an admin credential to private user storage. Never
// return either the admin key or the browser capability in CLI/MCP output.
async function requestFile(filePrefix,action){
  try{
    const {port,key}=JSON.parse(readFileSync(filePrefix+'.json','utf8'));
    if(!Number.isInteger(port)||port<1||port>65535||!/^[a-f0-9]{64}$/.test(key))return;
    const origin='http://127.0.0.1:'+port;
    const response=await fetch(origin+'/admin/'+action,{method:'POST',redirect:'error',
      signal:AbortSignal.timeout(1800),headers:{Authorization:'Bearer '+key,'X-Hivantoji-Admin':'1'}});
    if(action==='stop'&&response.status===409)return {busy:true};
    if(!response.ok)return;
    const result=await response.json();
    if(action==='stop')return result.stopped===true?{stopped:true}:undefined;
    if(typeof result.url==='string'&&result.url.startsWith(origin+'/')&&loopback.test(result.url))
      return {url:result.url,active:result.active===true,pageLoads:result.pageLoads};
  }catch(error){
    // A stale owner can be replaced under the mutex. An unresponsive owner
    // must not be reported as successfully shut down.
    if(error.name==='TimeoutError')throw Error('项目协作空间暂未响应，请稍后重试');
    if(error.code==='EACCES'||error.code==='EPERM')throw Error('无法读取项目协作空间服务状态');
  }
}

// A successful exit may mean the URL was passed to an existing instance, or
// that nothing happened. Check for a new page request, not just a live server
// or SSE connection left over from the previous launch.
async function showPage(url,file,live,preferApp=false){
  async function confirm(){
    if(!Number.isSafeInteger(live.pageLoads))return true; // Older running host.
    const deadline=Date.now()+5000;
    do{
      const status=await requestFile(file,'status');
      if(status?.url!==live.url)throw Error();
      if(status.pageLoads>live.pageLoads)return true;
      await sleep(175);
    }while(Date.now()<deadline);
    return false;
  }
  async function system(){
    const started=await openBrowser(url).then(()=>true,()=>false);
    return started&&await confirm();
  }
  const failed=()=>{throw Error();};
  if(preferApp)return openAppWindow(url,async()=>{if(!await system())failed();},findAppBrowser(),confirm);
  if(await system())return false;
  return openAppWindow(url,failed,findAppBrowser(),confirm);
}

async function request(root,action){
  return requestFile(prefix(root),action);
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

export async function workspace(path,input,launch){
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
  try{if(launch)await launch(url);else await showPage(url,prefix(root),live);}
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

async function startHub(){
  const proc=fork(fileURLToPath(import.meta.url),['--hub-worker'],{
    detached:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],execArgv:[]});
  const state=await new Promise(resolve=>{
    const timer=setTimeout(()=>resolve('failed'),12000);
    const done=status=>{clearTimeout(timer);resolve(status);};
    proc.once('message',done).once('error',()=>done('failed')).once('exit',()=>done('failed'));
  });
  if(proc.connected)proc.disconnect();
  proc.unref();
  if(!['ready','busy'].includes(state))throw Error(hubUnavailable);
  const until=Date.now()+10000;
  do{
    const current=await requestFile(hubPrefix(),'status');
    if(current)return {...current,reused:state==='busy'};
    await sleep(125);
  }while(Date.now()<until);
  throw Error(hubUnavailable);
}

export async function hub(input={},launch){
  const action=input.action||'open';
  if(!['open','status','stop'].includes(action))throw Error('请选择统一工作台操作');
  if(action==='stop'){
    const response=await requestFile(hubPrefix(),'stop');
    if(response?.busy)throw Error('统一工作台仍有活跃连接，无法停止服务');
    return {running:false,stopped:!!response};
  }
  const existing=await requestFile(hubPrefix(),'status');
  if(action==='status')return {running:!!existing,active:existing?.active??false};
  const live=existing||await startHub();
  const url=hubUrl(live.url,{project:input.project,view:input.view||(input.project?'project':'workspace')});
  let appMode=Boolean(input.app);
  try{if(launch)await launch(url);else appMode=await showPage(url,hubPrefix(),live,appMode);}
  catch{throw Error('统一工作台已运行，系统浏览器打开失败。请检查默认浏览器设置。');}
  return {running:true,reused:!!existing||live.reused,browserRequested:true,appMode,
    view:input.view||(input.project?'project':'workspace')};
}

export async function hubCommand(args){
  const {values:v,positionals}=parseArgs({args,allowPositionals:true,options:{
    open:{type:'boolean'},app:{type:'boolean'},project:{type:'string'},view:{type:'string'}}});
  const pos=positionals[0];
  if(positionals.length>1||(pos&&!['status','stop'].includes(pos)))
    throw Error('请使用 hub [--open] [--app] [--project ID] 或 hub status|stop');
  if(pos==='status'||pos==='stop'){
    if(v.open||v.app||v.project||v.view)throw Error('hub status|stop 不接受 --open/--app 参数');
    const result=await hub({action:pos});
    console.log(JSON.stringify(result));
    return;
  }
  if(v.open||v.app){
    const result=await hub({action:'open',app:Boolean(v.app),project:v.project,view:v.view});
    console.log(JSON.stringify(result));
    return;
  }
  // Foreground Hub mode
  const {serveHub}=await import('./server.mjs');
  const host=await serveHub();
  console.log('Hivantoji 统一工作台（私有地址，请勿分享）\n'+host.url+'\nCtrl+C 停止');
  process.once('SIGINT',host.close);
  process.once('SIGTERM',host.close);
}

export const canRetire=(host,now=Date.now())=>!host.active&&!host.clients&&now-host.lastAccess>=idle;

// The mutex survives its parent chat but vanishes on process exit. A second
// simultaneous opener waits for the winning process to publish its address.
async function worker(root,lead){
  mkdirSync(directory(),{recursive:true,mode:0o700});
  const isHub=root==='--hub-worker';
  const file=isHub?hubPrefix():prefix(root),record=file+'.json';
  const lock=new DatabaseSync(file+'.sqlite');
  try{lock.exec('BEGIN EXCLUSIVE');}
  catch(e){lock.close();if(e.errcode===5)return 'busy';throw e;}
  const release=lease(installation);
  const {serveProject,serveHub}=await import('./server.mjs');
  const adminKey=randomBytes(32).toString('hex');
  function onClose(){
    try{unlinkSync(record);}catch{}
    lock.close();
    release();
  }
  const host=isHub
    ? await serveHub({adminKey,onClose})
    : await serveProject(root,lead||undefined,undefined,{adminKey,onClose});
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
