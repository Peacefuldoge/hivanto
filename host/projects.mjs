// Only local, explicit user actions can create grants. MCP reads them on each call.
import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,mkdtempSync,realpathSync,statSync} from 'node:fs';
import {dirname,join,isAbsolute,resolve,relative,sep} from 'node:path';
import {homedir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {parseArgs} from 'node:util';
// A detached workspace worker loads the server, which also reads this catalog.
export async function openWorkspace(...args){
  return (await import('./workspace-launch.mjs')).workspace(...args);
}

const home=()=>resolve(process.env.HIVANTO_HOME||join(homedir(),'.hivanto'));
function catalog(write,callback){
  const file=join(home(),'projects.sqlite');
  if(!write&&!existsSync(file))return [];
  if(write)mkdirSync(home(),{recursive:true,mode:0o700});
  const db=new DatabaseSync(file,{readOnly:!write});
  try{
    db.exec('PRAGMA busy_timeout=3000');
    if(write)db.exec('CREATE TABLE IF NOT EXISTS projects(root TEXT PRIMARY KEY)');
    return callback(db);
  }finally{db.close();}
}

export function projectList(){
  return catalog(false,db=>db.prepare('SELECT root FROM projects ORDER BY rowid DESC').all().map(row=>row.root));
}

// Legacy project folders are named Space-*. UUID folders belong to the free-space catalog.
export function privateSpacePath(path){
  const rel=relative(join(home(),'spaces'),path);
  return !rel||/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(rel.split(sep)[0]);
}

function directory(path){
  if(!path||!isAbsolute(path)||/^[/\\]{2}/.test(path))throw Error('请选择本机项目的绝对路径');
  const root=realpathSync.native(path);
  if(privateSpacePath(root))throw Error('请在首页使用「转为项目」，不要直接授权自由空间目录');
  if(!statSync(root).isDirectory()||root===dirname(root)||/^[/\\]{2}/.test(root)||
      root===home()||root===homedir())throw Error('请选择具体项目，不可授权整个磁盘或用户目录');
  return root;
}
function git(root,...args){
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
  return execFileSync('git',['-c','core.hooksPath=','-c','core.fsmonitor=false',...args],
    {cwd:root,windowsHide:true,timeout:10000,env,stdio:'pipe',encoding:'utf8'}).trim();
}
export function requireRepo(root){
  try{
    if(existsSync(join(root,'.git'))&&realpathSync.native(git(root,'rev-parse','--show-toplevel'))===root){
      git(root,'rev-parse','--verify','HEAD^{commit}');
      return root;
    }
  }catch{}
  throw Error('代码协作需要已有提交的 Git 根目录。可先在项目管理中启用 Git 并自行提交文件，或继续文字讨论。');
}

export async function manageProject(args,open=openWorkspace){
  const {positionals:[action,path,...extra],values:v}=parseArgs({args,allowPositionals:true,
    options:{confirm:{type:'boolean'}}});
  if(extra.length||!['list','new','open','reopen','import','remove','init-git'].includes(action)||
    (['list','new'].includes(action)?path!==undefined:!path)||v.confirm&&action!=='init-git')
    throw Error('请使用 project list | new | open DIR | import DIR | remove DIR | init-git DIR --confirm');
  if(action==='list')return projectList();
  if(action==='remove'){
    if(!isAbsolute(path))throw Error('请选择项目绝对路径');
    return {removed:!!catalog(true,db=>db.prepare('DELETE FROM projects WHERE root=?').run(path).changes)};
  }
  let root;
  if(action==='new'){
    const spaces=join(home(),'spaces');
    mkdirSync(spaces,{recursive:true,mode:0o700});
    root=directory(mkdtempSync(join(spaces,'Space-')));
  }else root=directory(path);
  if(action==='import')requireRepo(root);
  if(action==='init-git'){
    if(!v.confirm||!projectList().includes(root))throw Error('请先打开并授权文件夹，再确认启用 Git');
    for(let p=root;;p=dirname(p)){
      if(existsSync(join(p,'.git')))throw Error('此目录或上级目录已有 Git 仓库，请选择已有仓库根目录');
      if(p===dirname(p))break;
    }
    git(root,'init','-q','-b','main');
    return {initialized:true,root};
  }
  // A stale window must not silently restore a revoked grant or follow a replaced junction.
  catalog(true,db=>{
    if(action==='reopen'){
      if(root!==path||!db.prepare('UPDATE projects SET rowid=(SELECT max(rowid)+1 FROM projects) WHERE root=?').run(root).changes)
        throw Error('授权已移除或目录已变化，请重新选择项目');
    }else db.prepare('INSERT OR REPLACE INTO projects(root) VALUES (?)').run(root);
  });
  return {root,...await open(root,{action:'open'})};
}
