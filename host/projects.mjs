// Only local, explicit user actions can create grants. MCP reads them on each call.
import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,mkdtempSync,realpathSync,statSync} from 'node:fs';
import {dirname,join,isAbsolute,resolve,relative,sep} from 'node:path';
import {homedir} from 'node:os';
import {execFile,execFileSync} from 'node:child_process';
import {parseArgs,promisify} from 'node:util';
// A detached workspace worker loads the server, which also reads this catalog.
export async function openWorkspace(...args){
  return (await import('./workspace-launch.mjs')).workspace(...args);
}

const home=()=>resolve(process.env.HIVANTOJI_HOME||join(homedir(),'.hivantoji'));
export function ensureProjectTables(db){
  db.exec(`CREATE TABLE IF NOT EXISTS projects(root TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS workspace_info(root TEXT PRIMARY KEY,alias TEXT,archived INTEGER DEFAULT 0,updated INTEGER DEFAULT 0);`);
}
function catalog(write,callback){
  const file=join(home(),'projects.sqlite');
  if(!write&&!existsSync(file))return [];
  if(write)mkdirSync(home(),{recursive:true,mode:0o700});
  const db=new DatabaseSync(file,{readOnly:!write});
  try{
    db.exec('PRAGMA busy_timeout=3000');
    if(write){
      ensureProjectTables(db);
      db.exec('BEGIN IMMEDIATE');
    }else if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='projects'").get()){
      // Older group-only catalogs can exist before the first folder grant.
      return [];
    }
    const result=callback(db);
    if(write)db.exec('COMMIT');
    return result;
  }finally{db.close();}
}

export function projectList(){
  return catalog(false,db=>db.prepare('SELECT root FROM projects ORDER BY rowid DESC').all().map(row=>row.root));
}

// Existing exact-path grants remain authoritative. Display metadata never creates access.
export function projectEntries(){
  return catalog(false,db=>{
    const hasInfo=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='workspace_info'").get();
    return db.prepare(hasInfo?`SELECT p.root,i.alias,coalesce(i.archived,0) archived,coalesce(i.updated,0) updated
      FROM projects p LEFT JOIN workspace_info i ON p.root=i.root ORDER BY p.rowid DESC`:
      'SELECT root,0 archived,0 updated FROM projects ORDER BY rowid DESC').all();
  });
}
export function editProjectEntry(root,action,name){
  const field={rename:'alias',archive:'archived',restore:'archived',touch:'updated'}[action];
  if(!['rename','archive','restore','touch'].includes(action))throw Error('未知的空间操作');
  const value=action==='rename'?name:action==='touch'?Date.now():Number(action==='archive');
  catalog(true,db=>{
    if(!db.prepare('SELECT 1 FROM projects WHERE root=?').get(root))throw Error('项目授权已移除');
    db.prepare(`INSERT INTO workspace_info(root,${field}) VALUES(?,?)
      ON CONFLICT(root) DO UPDATE SET ${field}=excluded.${field}`).run(root,value);
  });
}

// Legacy project folders are named Space-*. UUID folders belong to the free-space catalog.
export function privateSpacePath(path){
  const store=relative(join(home(),'artifacts'),path);
  if(!isAbsolute(store)&&store!=='..'&&!store.startsWith('..'+sep))return true;
  const file=join(home(),'spaces.sqlite');
  if(existsSync(file)){
    const db=new DatabaseSync(file,{readOnly:true});
    try{
      if(db.prepare("SELECT 1 FROM pragma_table_info('spaces') WHERE name='parent'").get()){
        for(const {id,parent} of db.prepare('SELECT id,parent FROM spaces WHERE parent IS NOT NULL').all()){
          const inside=relative(path,join(parent,id));
          if(!isAbsolute(inside)&&inside!=='..'&&!inside.startsWith('..'+sep))return true;
          const rel=relative(join(parent,id),path);
          if(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep))return true;
        }
      }
    }finally{db.close();}
  }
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
const gitEnv=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
function git(root,...args){
  const env=gitEnv();
  return execFileSync('git',['-c','core.hooksPath=','-c','core.fsmonitor=false',...args],
    {cwd:root,windowsHide:true,timeout:10000,env,stdio:'pipe',encoding:'utf8'}).trim();
}
// The desktop list needs display labels only. Query the repository root and
// resolved HEAD together, bounding the number of simultaneous Git processes.
// Actual actions still verify the selected root with repositoryKind.
const runGit=promisify(execFile);
export async function catalogKinds(entries){
  const env=gitEnv(),kinds=new Map();
  let next=0;
  async function scan(){
    while(next<entries.length){
      const {root}=entries[next++];
      kinds.set(root,'folder');
      if(!existsSync(join(root,'.git')))continue;
      try{
        const {stdout}=await runGit('git',['-c','core.hooksPath=','-c','core.fsmonitor=false',
          'rev-parse','--show-toplevel','--revs-only','HEAD^{commit}'],
          {cwd:root,windowsHide:true,timeout:5000,encoding:'utf8',env});
        const [top,head]=stdout.trimEnd().split(/\r?\n/);
        if(realpathSync.native(top)===root)kinds.set(root,head?'git':'unborn');
      }catch{/* A missing or unavailable repository remains visible as a folder. */}
    }
  }
  await Promise.all(Array.from({length:Math.min(4,entries.length)},scan));
  return kinds;
}

// Cheap for ordinary folders. Worktrees with .git files are supported too.
export function repositoryKind(root){
  if(!existsSync(join(root,'.git')))return 'folder';
  try{
    if(realpathSync.native(git(root,'rev-parse','--show-toplevel'))!==root)return 'folder';
  }catch{return 'folder';}
  try{git(root,'rev-parse','--verify','HEAD^{commit}');return 'git';}
  catch{return 'unborn';}
}
export function requireRepo(root){
  if(repositoryKind(root)==='git')return root;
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
    return {removed:!!catalog(true,db=>{
      db.prepare('DELETE FROM workspace_info WHERE root=?').run(path);
      return db.prepare('DELETE FROM projects WHERE root=?').run(path).changes;
    })};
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
    db.prepare('INSERT INTO workspace_info(root,updated) VALUES(?,?) ON CONFLICT(root) DO UPDATE SET updated=excluded.updated,archived=0').run(root,Date.now());
  });
  return {root,...await open(root,{action:'open'})};
}
