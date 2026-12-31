import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {parseArgs} from 'node:util';
import {installation,installRelease,lease,upstream} from './update-install.mjs';

const api='https://api.github.com/repos/Peacefuldoge/hivantoji';
const stable=/^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/;
function newer(latest,current){
  const a=latest.split('.').map(Number),b=current.split('.').map(Number);
  return (a[0]-b[0]||a[1]-b[1]||a[2]-b[2])>0;
}
async function request(path){
  try{
    const response=await fetch(api+path,{headers:{Accept:'application/vnd.github+json','User-Agent':'hivantoji-updater'},
      signal:AbortSignal.timeout(10000),redirect:'error'});
    if(response.ok)return await response.json();
    throw Error('HTTP '+response.status);
  }catch{
    throw Error('无法查询 GitHub 正式版，请检查网络或稍后重试');
  }
}

// Cache the display status only. Every installation resolves a fresh release
// and commit from GitHub, even when a cached update is available.
export function updater({root=installation,home=process.env.HIVANTOJI_HOME||join(homedir(),'.hivantoji'),
  get=request,now=Date.now,apply=installRelease}={}){
  const file=join(home,'update.json');
  function read(){
    try{return JSON.parse(readFileSync(file,'utf8'));}
    catch(e){
      if(e.code==='ENOENT')return {};
      throw Error('无法读取更新设置，请检查 update.json');
    }
  }
  function write(patch){
    mkdirSync(dirname(file),{recursive:true,mode:0o700});
    // Serialize read/merge/rename across checkers and a simultaneous opt-out.
    const mutex=new DatabaseSync(join(home,'update-preferences.sqlite'));
    try{
      mutex.exec('PRAGMA busy_timeout=2000; BEGIN EXCLUSIVE');
      const temp=file+'.'+randomUUID();
      writeFileSync(temp,JSON.stringify({...read(),...patch},null,2)+'\n',{flag:'wx',mode:0o600});
      renameSync(temp,file);
    }finally{mutex.close();}
  }
  function status(){
    const cache=read();
    const current=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
    if(!stable.test(current))throw Error('当前版本不是正式版，请手动管理此安装');
    const latest=typeof cache.latest==='string'&&stable.test(cache.latest)?cache.latest:null;
    return {current,latest,available:!!latest&&newer(latest,current),auto:cache.autoFor===root,
      checkedAt:Number.isSafeInteger(cache.checkedAt)?cache.checkedAt:null,
      url:latest?upstream+'/releases/tag/v'+latest:null};
  }
  function setAuto(enabled){
    if(typeof enabled!=='boolean')throw Error('自动更新需要布尔值');
    write({autoFor:enabled?root:null,lastAttempt:null});
    return status();
  }
  async function check(){
    const release=await get('/releases/latest');
    const tag=release?.tag_name;
    if(typeof tag!=='string'||!tag.startsWith('v')||!stable.test(tag.slice(1))||
      release.draft!==false||release.prerelease!==false)
      throw Error('未找到有效的正式版标签');
    write({latest:tag.slice(1),checkedAt:now()});
    return status();
  }
  async function update(automatic=false,onInstall){
    if(automatic===true){
      const state=read();
      const age=now()-state.lastAttempt;
      if(state.autoFor!==root||(Number.isSafeInteger(state.lastAttempt)&&age>=0&&age<86400000))return;
      write({lastAttempt:now()});
    }
    const info=await check();
    if(!info.available)return {...info,updated:false};
    // Never let a tag substitution or Git URL rewrite change the release.
    const commit=await get('/commits/v'+info.latest);
    if(typeof commit?.sha!=='string'||!/^[a-f0-9]{40}$/.test(commit.sha))throw Error('GitHub 返回了无效的版本提交');
    const guard=()=>{
      const unlock=lease(root,true);
      try{
        const fresh=status();
        if(automatic&&!fresh.auto)throw Error('已关闭自动更新');
        if(!newer(info.latest,fresh.current))throw Error('已安装该版本');
        return unlock;
      }catch(e){unlock();throw e;}
    };
    // Probe before downloading, then take the definitive lock immediately
    // before replacing files. Work may have started during preparation.
    guard()();
    onInstall?.();
    apply(root,{version:info.latest,sha:commit.sha,guard});
    return {...status(),updated:true};
  }
  return {status,setAuto,check,update};
}

const service=updater();
export const updateStatus=service.status;
export const desktopUpdate=onInstall=>service.update('desktop',onInstall);
export const checkUpdate=service.check;
export const setAutoUpdate=service.setAuto;
export const holdInstallation=()=>lease(installation);

export async function autoUpdate(){
  try{
    const before=updateStatus();
    if(!before.auto)return;
    const {cycle}=await import('./desktop-update.mjs');
    await cycle();
    const after=updateStatus();
    return {...after,updated:after.current!==before.current};
  }
  catch(e){console.error('Hivantoji · 本次未自动升级 · '+e.message);}
}

export async function updateCommand(command,args){
  const {values}=parseArgs({args,options:{json:{type:'boolean'},...(command==='update'?{auto:{type:'string'}}:{})}});
  let info;
  if(values.auto!==undefined){
    if(!['on','off'].includes(values.auto))throw Error('请使用 update --auto on 或 update --auto off');
    info=setAutoUpdate(values.auto==='on');
  }else info=await (command==='update'?service.update():checkUpdate());
  if(info.updated){
    try{(await import('./desktop-update.mjs')).rebind(installation);info.refreshed=true;}
    catch{info.refreshed=false;}
  }
  if(values.json)return console.log(JSON.stringify(info));
  console.log('Hivantoji '+info.current+' · 自动更新'+(info.auto?'已开启':'已关闭'));
  if(info.updated)console.log(info.refreshed?'升级完成，已刷新注册。':'升级完成，刷新注册失败。请运行 hivantoji init。');
  else if(values.auto!==undefined)console.log('开启后注册的桌面客户端启动时检查更新，空闲时自动安装。');
  else if(info.available)console.log('发现正式版 '+info.latest+' · '+info.url+'\n请退出运行中的客户端和工作台，再执行 hivantoji update。');
  else console.log('没有更高的正式版 · 最新发布 '+info.latest);
}
