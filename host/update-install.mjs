import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,mkdirSync,mkdtempSync,readdirSync,realpathSync,
  readFileSync,renameSync,rmSync,symlinkSync,unlinkSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';

export const installation=fileURLToPath(new URL('../',import.meta.url));
export const upstream='https://github.com/Peacefuldoge/hivantoji';
const remote=upstream+'.git';
const busy='安装目录正在使用，请先退出 Hivantoji 工作台、桌面客户端和运行中的任务';

// Shared transactions survive for exactly the lifetime of the process. SQLite
// automatically releases them on crashes, without a stale PID file to clear.
export function lease(root,exclusive=false,wait=0){
  const folder=join(root,'.swarm-local');
  mkdirSync(folder,{recursive:true,mode:0o700});
  const lock=new DatabaseSync(join(folder,'update-lock.sqlite'));
  try{
    if(wait)lock.exec('PRAGMA busy_timeout='+Number(wait));
    lock.exec(exclusive?'BEGIN EXCLUSIVE':'BEGIN; SELECT count(*) FROM sqlite_schema');
    if(exclusive){
      // Older schedulers did not take the installation lease.
      for(const file of readdirSync(folder).filter(f=>f.endsWith('.owner.sqlite'))){
        const owner=new DatabaseSync(join(folder,file),{readOnly:true});
        try{owner.prepare('SELECT count(*) FROM sqlite_schema').get();}finally{owner.close();}
      }
    }
    return ()=>lock.close();
  }catch(error){
    lock.close();
    if([5,6].includes(error.errcode))throw Object.assign(Error(busy),{code:'HIVANTOJI_BUSY'});
    throw error;
  }
}

function repository(root){
  // Never accept repository paths or index overrides from a caller's Git hook.
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^GIT_/i.test(key)));
  Object.assign(env,{GIT_TERMINAL_PROMPT:'0',GIT_NO_REPLACE_OBJECTS:'1',GCM_INTERACTIVE:'never'});
  return (...args)=>{
    try{
      return execFileSync('git',['-c','core.hooksPath=','-c','core.fsmonitor=false',
        '-c','submodule.recurse=false','-c','protocol.allow=never','-c','protocol.https.allow=always',
        ...args],{cwd:root,env,windowsHide:true,timeout:90000,stdio:'pipe',encoding:'utf8',
        maxBuffer:8*1024*1024}).trim();
    }catch{
      throw Error('更新时 Git '+args[0]+' 失败，请检查 Git 安装、网络和本地仓库状态');
    }
  };
}

function preflight(root,git){
  if(!existsSync(join(root,'.git'))||realpathSync.native(git('rev-parse','--show-toplevel'))!==realpathSync.native(root))
    throw Error('更新需要官方 Git 克隆，请用 git clone 安装 Hivantoji');
  if(git('branch','--show-current')!=='main')throw Error('仅支持在 main 分支更新');
  if(!/^(?:https:\/\/github\.com\/|git@github\.com:)Peacefuldoge\/hivantoji(?:\.git)?$/i.test(git('remote','get-url','origin'))||
    git('ls-remote','--get-url',remote)!==remote)throw Error('origin 必须指向 Hivantoji 官方仓库，且不能重定向更新地址');
  if(git('status','--porcelain','--untracked-files=normal','--ignore-submodules=none'))
    throw Error('安装仓库有本地改动或未跟踪文件，已保留并停止更新');
  return git('rev-parse','HEAD');
}

// Install into a private staging directory first. A failed npm invocation
// must leave the current installation (including node_modules) usable.
function prepare(root,stage,git,sha,version){
  const manifests=['package.json','bridge/package.json','package-lock.json'];
  mkdirSync(join(stage,'bridge'));
  for(const file of manifests){
    const data=git('show',sha+':'+file);
    const pkg=JSON.parse(data);
    if(pkg.version!==version||(file==='package.json'&&pkg.name!=='hivantoji'))
      throw Error('版本标签与发行包不匹配，已停止更新');
    if(file==='package-lock.json'){
      if(pkg.lockfileVersion!==3||!pkg.packages)throw Error('依赖锁文件无效');
      for(const [name,entry] of Object.entries(pkg.packages)){
        if(!name||name==='bridge'||(name==='node_modules/swarm-bridge'&&entry.link&&entry.resolved==='bridge'))continue;
        if(!/^https:\/\/registry\.npmjs\.org\//.test(entry.resolved)||!entry.integrity?.startsWith('sha512-'))
          throw Error('发现未固定的外部依赖，已停止更新');
      }
    }
    writeFileSync(join(stage,file),data);
  }
  const nodeDir=dirname(process.execPath);
  const npm=[join(nodeDir,'node_modules/npm/bin/npm-cli.js'),join(nodeDir,'../lib/node_modules/npm/bin/npm-cli.js'),
    join(nodeDir,'../share/nodejs/npm/bin/npm-cli.js')].find(file=>existsSync(file));
  if(!npm)throw Error('未在 Node.js 安装中找到 npm，请从源码手动升级');
  const dev=existsSync(join(root,'node_modules/playwright-core'));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(npm_config_|node_options$)/i.test(k)));
  try{
    execFileSync(process.execPath,[npm,'ci','--ignore-scripts','--engine-strict','--no-fund','--no-audit',
      '--prefer-offline',dev?'--include=dev':'--omit=dev'],{cwd:stage,env,windowsHide:true,timeout:120000,stdio:'pipe'});
  }catch{
    throw Error('安装更新依赖失败，旧版本保持不变。请检查 Node.js、npm 和网络');
  }
  // npm creates an absolute workspace junction on Windows. Repoint it before
  // swapping in the staging directory, or it would point at deleted files.
  const link=join(stage,'node_modules/swarm-bridge');
  if(!lstatSync(link).isSymbolicLink())throw Error('更新的 Bridge 工作区链接无效');
  unlinkSync(link);
  symlinkSync(join(root,'bridge'),link,process.platform==='win32'?'junction':'dir');
}

function fetchTag(git,tag){
  git('fetch','--no-tags','--no-recurse-submodules',remote,'refs/tags/'+tag);
  return git('rev-parse','--verify','FETCH_HEAD^{commit}');
}

export function installRelease(root,{version,sha,guard},download=fetchTag){
  if(!/^\d+\.\d+\.\d+$/.test(version)||!/^[0-9a-f]{40}$/.test(sha))throw Error('发行信息无效');
  const git=repository(root);
  const head=preflight(root,git);
  if(download(git,'v'+version)!==sha)throw Error('远端标签与 GitHub 提交不一致，已停止更新');
  if(git('merge-base',head,sha)!==head)throw Error('本地版本无法快进，已保留本地提交');
  return swap(root,version,git,sha,guard,()=>{
    if(preflight(root,git)!==head)throw Error('安装仓库已变化，已停止更新');
  },()=>git('merge','--ff-only','--no-overwrite-ignore','--no-autostash',sha));
}

export function repairDependencies(version){
  const root=installation;
  mkdirSync(join(root,'.swarm-local'),{recursive:true});
  const read=(_,path)=>readFileSync(join(root,path.slice(1)),'utf8');
  return swap(root,version,read,'',()=>lease(root,true),()=>{},()=>{});
}
function swap(root,version,git,sha,guard,verify,commit){
  const stage=mkdtempSync(join(root,'.swarm-local','upgrade-'));
  const changes=[];
  let cleanup=true,unlock;
  try{
    prepare(root,stage,git,sha,version);
    // Only the actual swap must block new tasks; git fetch and npm run outside it.
    unlock=guard?.();
    verify();
    for(const [id,folder] of [['main','node_modules'],['bridge','bridge/node_modules']]){
      const current=join(root,folder),next=join(stage,folder),previous=join(stage,'old-'+id);
      if(existsSync(current)){
        if(!lstatSync(current).isDirectory())throw Error('请手动更新带外部链接的依赖目录');
        renameSync(current,previous);
        changes.push(()=>renameSync(previous,current));
      }
      if(existsSync(next)){
        renameSync(next,current);
        changes.push(()=>renameSync(current,next));
      }
    }
    commit();
  }catch(error){
    try{for(const undo of changes.reverse())undo();}
    catch{
      cleanup=false;
      throw Error('还原依赖失败，请检查 .swarm-local 内的 upgrade- 备份并运行 npm ci --ignore-scripts');
    }
    throw error;
  }finally{
    unlock?.();
    if(cleanup)try{rmSync(stage,{recursive:true,force:true,maxRetries:3});}catch{/* Unlocked at next restart. */}
  }
}
