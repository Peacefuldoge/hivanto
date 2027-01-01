// Free roots are private to one verified conversation. They are never project grants.
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {homedir} from 'node:os';
import {basename,dirname,join,resolve,isAbsolute,relative,sep} from 'node:path';
import {unlinkSync,linkSync,existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {execFileSync} from 'node:child_process';
import {projectList,manageProject,openWorkspace,privateSpacePath,projectEntries,editProjectEntry,repositoryKind,catalogKinds} from './projects.mjs';
import {projectId} from './sessions.mjs';

const home=()=>resolve(process.env.HIVANTOJI_HOME||join(homedir(),'.hivantoji'));
const real=realpathSync.native;
const validId=id=>typeof id==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(id);
const folders=['inputs','shared','members','outputs','runs'];
function catalog(fn,write=false){
  const base=home(),file=join(base,'spaces.sqlite');
  if(!write&&!existsSync(file))return;
  if(write)mkdirSync(base,{recursive:true,mode:0o700});
  const db=new DatabaseSync(file,{readOnly:!write});
  try{
    db.exec('PRAGMA busy_timeout=3000');
    if(write)db.exec("CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY,owner TEXT,name TEXT,policy TEXT,target TEXT,archived INTEGER,updated INTEGER);"+
      "CREATE UNIQUE INDEX IF NOT EXISTS live_space ON spaces(owner) WHERE archived=0 AND owner IS NOT NULL;"+
      "CREATE TABLE IF NOT EXISTS run_owner(run TEXT PRIMARY KEY,session TEXT NOT NULL);"+
      "CREATE TABLE IF NOT EXISTS activity(space TEXT,run TEXT,root TEXT,started INTEGER,mode TEXT,PRIMARY KEY(space,run)); BEGIN IMMEDIATE");
    if(write){
      db.exec('CREATE TABLE IF NOT EXISTS space_defaults(key TEXT PRIMARY KEY,value TEXT)');
      if(!db.prepare("SELECT 1 FROM pragma_table_info('spaces') WHERE name='parent'").get())
        db.exec('ALTER TABLE spaces ADD COLUMN parent TEXT');
    }
    // One batch can appear both in its execution workspace and in the source chat's history.
    if(write&&db.prepare("SELECT pk FROM pragma_table_info('activity') WHERE name='space'").get()?.pk===0){
      db.exec(`ALTER TABLE activity RENAME TO legacy_activity;
        CREATE TABLE activity(space TEXT,run TEXT,root TEXT,started INTEGER,mode TEXT,PRIMARY KEY(space,run));
        INSERT INTO activity SELECT space,run,root,started,mode FROM legacy_activity;
        DROP TABLE legacy_activity`);
    }
    const value=fn(db);
    if(write)db.exec('COMMIT');
    return value;
  }finally{db.close();}
}
function rowSpace(row){
  if(!row||!validId(row.id))return;
  const {parent,...space}=row;
  return {...space,root:join(parent||join(home(),'spaces'),row.id)};
}
export function spaces(){
  return catalog(db=>db.prepare('SELECT * FROM spaces ORDER BY updated DESC').all().map(rowSpace))||[];
}
export function findSpace(key){
  if(!key)return;
  return catalog(db=>rowSpace(db.prepare('SELECT * FROM spaces WHERE id=? OR owner=? AND archived=0').get(key,key)));
}
export function spaceAt(root){
  if(!root||!validId(basename(root)))return;
  const s=findSpace(basename(root));
  if(s&&s.root===root)return s;
}
function cleanName(name){
  if(typeof name!=='string'||!name.trim()||name.length>80||/[\x00-\x1f]/.test(name))throw Error('请输入 1–80 字空间名称');
  return name.trim();
}
function checked(dir){
  if(!lstatSync(dir).isDirectory()||relative(real(dir),dir))throw Error('空间路径已变化或包含链接');
  return dir;
}
function folder(parent,name,create=false){
  const dir=join(parent,name);
  if(create&&!existsSync(dir))mkdirSync(dir,{mode:0o700});
  return checked(dir);
}
export function activeSpace(id){
  const s=findSpace(id);
  if(!s||s.archived)throw Error('自由空间不存在或已归档');
  checked(s.root);
  return s;
}
function location(db){
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE name='space_defaults'").get())
    return db.prepare("SELECT value FROM space_defaults WHERE key='parent'").get()?.value;
}
function validateParent(path){
  if(typeof path!=='string'||!isAbsolute(path)||path.startsWith('\\')||path.startsWith('//'))
    throw Error('请选择本机已有文件夹的绝对路径');
  const dir=resolve(path);
  if(dir===dirname(dir)||dir===homedir()||dir===home()||privateSpacePath(dir))
    throw Error('请选择独立的资料目录');
  if(projectList().some(root=>{
    const rel=relative(root,dir);
    return !isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep);
  }))throw Error('请在已授权项目之外选择独立的空间目录');
  if(!existsSync(dir))throw Error('目录不存在，请先创建文件夹');
  return checked(dir);
}
export function spaceLocation(value){
  const fallback=join(home(),'spaces');
  if(value!==undefined){
    const parent=value===''||value===fallback?null:validateParent(value);
    catalog(db=>db.prepare("INSERT OR REPLACE INTO space_defaults VALUES('parent',?)").run(parent),true);
  }
  return {path:catalog(location)||fallback,fallback};
}
export function ensureSpace(owner=null,name){
  return catalog(db=>{
    const prior=owner&&db.prepare('SELECT * FROM spaces WHERE owner=? AND archived=0').get(owner);
    if(prior){const s=rowSpace(prior);checked(s.root);return s;}
    const label=cleanName(name===undefined?'空间 '+db.prepare('SELECT count(*)+1 AS n FROM spaces').get().n:name);
    const parent=location(db)||null;
    const id=randomUUID(),dir=join(parent?validateParent(parent):folder(checked(home()),'spaces',true),id);
    mkdirSync(dir,{mode:0o700});
    for(const f of folders)folder(dir,f,true);
    db.prepare("INSERT INTO spaces VALUES(?,?,?,'auto',NULL,0,?,?)").run(id,owner,label,Date.now(),parent);
    return rowSpace(db.prepare('SELECT * FROM spaces WHERE id=?').get(id));
  },true);
}
export function changeSpace(id,action,value){
  const s=findSpace(id);
  if(!s||s.archived&&action!=='restore')throw Error('空间不存在或已归档');
  checked(s.root);
  let {policy,target,archived,name}=s;
  if(action==='rename')name=cleanName(value);
  else if(action==='archive')archived=1;
  else if(action==='restore'){
    if(s.owner&&findSpace(s.owner))throw Error('该对话已有活动空间，请先归档');
    archived=0;
  }else if(action==='auto'||action==='free'){policy=action;target=null;}
  else if(action==='bind'){
    if(!projectList().includes(value)||spaceAt(value))throw Error('请先在首页授权目标项目');
    target=checked(value);policy='pinned';
  }else throw Error('不支持的空间操作');
  catalog(db=>db.prepare('UPDATE spaces SET policy=?,target=?,archived=?,name=?,updated=? WHERE id=?')
    .run(policy,target,archived,name,Date.now(),s.id),true);
  return findSpace(s.id);
}
// A workspace has a stable identity, an execution directory and a delivery directory.
// Project deliveries stay outside user checkouts, including for legacy project grants.
const projectKey=id=>typeof id==='string'&&/^[a-f0-9]{24}$/.test(id);
export function workspaceFor(root,entry,kind){
  const local=spaceAt(root);
  if(local)return {...local,kind:'free',executionRoot:root,registered:true};
  entry??=projectEntries().find(p=>p.root===root);
  const id=projectId(root);
  return {id,root:join(home(),'artifacts',id),executionRoot:root,kind:kind||repositoryKind(root),
    registered:!!entry,archived:entry?.archived||0,updated:entry?.updated||0,name:entry?.alias||basename(root)};
}
export function workspaceInfo(s){
  const managed=s.kind==='free',git=s.kind==='git';
  return {id:s.id,name:s.name,kind:s.kind,archived:!!s.archived,
    capabilities:{files:true,rename:s.registered,bind:managed,worktrees:git,code:git,
      initialize:s.registered&&s.kind==='folder',promote:managed}};
}
export function listWorkspaces(entries=projectEntries(),kinds){
  return [...spaces().map(s=>({...s,kind:'free',executionRoot:s.root,registered:true})),
    ...entries.map(p=>workspaceFor(p.root,p,kinds?.get(p.root)))]
    .sort((a,b)=>a.archived-b.archived||b.updated-a.updated);
}
export function workspaceById(id){
  if(!projectKey(id)){
    if(!validId(id))throw Error('无效的空间 ID');
    return workspaceFor(activeSpace(id).root);
  }
  const entry=projectEntries().find(p=>projectId(p.root)===id);
  if(!entry)throw Error('项目授权已移除');
  return workspaceFor(entry.root,entry);
}
export function changeWorkspace(id,action,value){
  if(!projectKey(id))return changeSpace(id,action,value);
  const s=workspaceById(id);
  editProjectEntry(s.executionRoot,action,action==='rename'?cleanName(value):undefined);
  return workspaceInfo(workspaceById(id));
}
export function deliverySpace(s,create=false){
  if(!projectKey(s.id))return s;
  if(s.registered&&!projectList().includes(s.executionRoot))throw Error('项目授权已移除');
  checked(s.executionRoot);
  if(create){
    mkdirSync(home(),{recursive:true,mode:0o700});
    const base=folder(checked(home()),'artifacts',true);
    const dir=folder(base,s.id,true);
    for(const name of folders)folder(dir,name,true);
  }
  return s;
}
export function touchWorkspace(s){
  if(projectKey(s.id)){
    if(s.registered)editProjectEntry(s.executionRoot,'touch');
  }else catalog(db=>db.prepare('UPDATE spaces SET updated=? WHERE id=?').run(Date.now(),s.id),true);
}

export function recordRun(s,run,root){
  if(!validId(run.id))throw Error('无效批次');
  catalog(db=>{
    db.prepare('INSERT OR IGNORE INTO activity VALUES(?,?,?,?,?)').run(s.id,run.id,root,run.start,run.mode||'discussion');
    if(run.sessionId)db.prepare('INSERT OR IGNORE INTO run_owner VALUES(?,?)').run(run.id,run.sessionId);
    db.prepare('UPDATE spaces SET updated=? WHERE id=?').run(Date.now(),s.id);
  },true);
  if(s.registered&&projectKey(s.id))touchWorkspace(s);
}
// The workbench is user-controlled. A conversation receipt never delegates access
// to other conversations, even when the user sees them together on the workbench.
export function conversationRuns(s,session){
  return catalog(db=>{
    const owned=!!db.prepare("SELECT 1 FROM sqlite_master WHERE name='run_owner'").get();
    if(!owned&&projectKey(s.id))return [];
    const filter=!owned?'':projectKey(s.id)?' AND o.session=?':' AND (o.session=? OR o.session IS NULL)';
    return db.prepare('SELECT a.run FROM activity a '+(owned?'LEFT JOIN run_owner o ON o.run=a.run ':'')+
      'WHERE a.space=?'+filter).all(s.id,...(owned?[session||null]:[])).map(r=>r.run);
  })||[];
}
export function timeline(s,session){
  return catalog(db=>{
    if(session&&!db.prepare("SELECT 1 FROM sqlite_master WHERE name='run_owner'").get())return [];
    const filter=session?' AND run IN (SELECT run FROM run_owner WHERE session=?)':'';
    return db.prepare('SELECT run,root,started,mode FROM activity WHERE space=?'+filter+' ORDER BY started DESC LIMIT 80')
      .all(s.id,...(session?[session]:[])).map(({root,...row})=>({...row,origin:root===s.root?'free':'project',projectId:projectId(root)}));
  })||[];
}

// Portable relative paths. Reject junctions, links, ADS, device names and hidden metadata.
function parts(file){
  if(typeof file!=='string'||file.length>220||file.split('/').length>12||file.split('/').some(p=>
    !p||/^[. ]|[. ]$|[<>:"\\|?*\x00-\x1f]/.test(p)||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p)))
    throw Error('文件名必须是安全的相对路径');
  return file.split('/');
}
function leaf(root,file,create=false){
  const list=parts(file),name=list.pop();
  let dir=checked(root);
  for(const segment of list)dir=folder(dir,segment,create);
  return join(dir,name);
}
function readable(root,file){
  const path=leaf(root,file),info=lstatSync(path);
  if(!info.isFile()||info.nlink!==1||info.size>(file.startsWith('inputs/')?100:8)*1024*1024)throw Error('仅支持普通文件，资料上限 100 MiB，其他文件上限 8 MiB');
  return path;
}
function put(root,file,data){
  const path=leaf(root,file,true);
  writeFileSync(path,data,{flag:'wx',mode:0o600});
  return file;
}
export function layouts(s,run,count){
  if(!validId(run)||!Number.isInteger(count)||count<0||count>8)throw Error('批次或成员数量无效');
  const root=checked(s.root),dir=folder(folder(root,'runs'),run,true);
  const members=Array.from({length:count},(_,i)=>{
    const id='M'+(i+1);
    return {id,cwd:folder(folder(folder(root,'members'),id,true),run,true)};
  });
  return {inputs:folder(root,'inputs'),shared:folder(root,'shared'),outputs:folder(folder(root,'outputs'),run,true),run:dir,members};
}
export function captureDelivery(s,state,count){
  const {run,reports}=state;
  if(!run.layout){
    run.layout=layouts(deliverySpace(s,true),run.id,count);
    recordRun(s,run,s.executionRoot||s.root);
  }
  if(run.status!=='done'||run.delivered)return;
  // Only public member reports and the final answer. Never copy prompts or private traces.
  const deliver=(file,text,member)=>{
    try{saveArtifact(s,{run:run.id,member,file,text});}
    catch{run.deliveryWarning='成果未完整写入，请检查同名文件和磁盘空间';}
  };
  for(const [member,text] of Object.entries(reports||{})){
    if(/^M[1-8]$/.test(member))deliver('report.md',text,member);
  }
  const text=state.kind==='observation'&&run.driver!=='session'?state.handover:run.result;
  if(text)deliver('summary.md',text);
  run.delivered=true;
}
export function saveArtifact(s,{run,member='lead',file,text,publish=false}){
  if(!validId(run)||!/^M[1-8]$|^lead$/.test(member))throw Error('无效批次或成员');
  parts(file);
  deliverySpace(s,true);
  const base=member==='lead'?'outputs/'+run:'members/'+member+'/'+run;
  const src=base+'/'+file;
  if(publish){
    if(member==='lead')throw Error('请选择成员候选文件');
    return put(s.root,'outputs/'+run+'/'+file,readFileSync(readable(s.root,src)));
  }
  if(typeof text!=='string'||Buffer.byteLength(text)>256*1024)throw Error('文本上限为 256 KiB');
  return put(s.root,src,text);
}
export function filesOf(s,allOutputs=false){
  const result=[];
  if(projectKey(s.id)&&!existsSync(s.root))return result;
  let seen=0;
  function walk(dir,prefix){
    for(const ent of readdirSync(dir,{withFileTypes:true})){
      if(++seen>1500||result.length>=300){
        if(allOutputs)throw Error('交付文件过多，请按批次选择后再导入');
        return;
      }
      const file=prefix+'/'+ent.name;
      try{
        parts(file);
        if(ent.isDirectory())walk(folder(dir,ent.name),file);
        else if(ent.isFile())result.push({file,bytes:lstatSync(readable(s.root,file)).size});
        else if(allOutputs)throw Error('交付目录中包含链接或无效文件');
      }catch(error){if(allOutputs)throw error;}
    }
  }
  for(const f of (allOutputs?['outputs']:folders))walk(folder(checked(s.root),f),f);
  return result;
}
export function previewFile(s,file){
  const path=readable(s.root,file);
  if(lstatSync(path).size>256*1024)throw Error('预览上限为 256 KiB');
  return readFileSync(path,'utf8');
}
function selected(s,files){
  if(!Array.isArray(files)||!files.length||files.length>200)throw Error('请选择 1–200 个交付文件');
  const names=new Set();
  let total=0;
  return files.map(file=>{
    const [area,batch,...rest]=parts(file);
    if(area!=='outputs'||!validId(batch)||!rest.length)throw Error('只能导入已发布成果');
    const path=readable(s.root,file),name=rest.join('/');
    total+=lstatSync(path).size;
    if(total>64*1024*1024||names.has(name.toLowerCase()))throw Error('总量超限或存在同名成果，请分批导入');
    names.add(name.toLowerCase());
    return {path,name};
  });
}
export function importFiles(s,target,files){
  if(!projectList().includes(target)||spaceAt(target))throw Error('目标项目未授权');
  checked(target);
  const rows=selected(s,files);
  // A fresh staging directory keeps the checkout intact even on partial disk failure.
  const destination=folder(target,'Hivantoji-'+randomUUID(),true);
  for(const {name,path} of rows)put(destination,name,readFileSync(path));
  return {destination,count:rows.length};
}
function newFolder(target){
  if(!target||!isAbsolute(target)||/^[/\\]{2}/.test(target)||resolve(target)!==target||existsSync(target))throw Error('请选择不存在的本地绝对路径');
  if(privateSpacePath(target))throw Error('请在自由空间外选择新目录');
  parts(basename(target));
  checked(dirname(target));
  mkdirSync(target,{mode:0o700});
  return checked(target);
}
export async function promote(s,target,files,{git=false,commit=false,exportOnly=false}={}){
  const rows=files.length?selected(s,files):[];
  if(commit&&(!git||!rows.length)||exportOnly&&(git||commit))throw Error('首次提交需要启用 Git 并选择成果');
  if(!target||!isAbsolute(target))throw Error('请提供目标绝对路径');
  for(let p=dirname(target);;p=dirname(p)){
    if(!exportOnly&&(existsSync(join(p,'.git'))||p===s.root))throw Error('不能在已有仓库或原空间内创建项目');
    if(dirname(p)===p)break;
  }
  const root=newFolder(target);
  for(const {name,path} of rows)put(root,name,readFileSync(path));
  if(!exportOnly){
    if(git){
      const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
      const run=(...args)=>execFileSync('git',['-c','core.hooksPath=','-c','core.fsmonitor=false','--literal-pathspecs',...args],
        {cwd:root,env,windowsHide:true,timeout:20000,stdio:'pipe'});
      run('init','-q');
      if(commit){run('add','--',...rows.map(r=>r.name));run('commit','-qm','Initial Hivantoji delivery');}
    }
    await manageProject(['open',root],async()=>({}));
    changeSpace(s.id,'bind',root);
  }
  return {root,count:rows.length,git,commit};
}

export function spaceView(s){
  const meta=s.kind?s:workspaceFor(s.root);
  return {...workspaceInfo(meta),executionRoot:meta.executionRoot,storageRoot:meta.root,policy:s.policy,target:s.target&&projectId(s.target),
    files:filesOf(deliverySpace(meta)),history:timeline(s),
    projects:meta.registered?projectEntries().filter(p=>!p.archived&&!privateSpacePath(p.root))
      .map(p=>({id:projectId(p.root),name:p.alias||basename(p.root)})):[]};
}
export function addInput(s,name,bytes){
  if(parts(name).length!==1||!Buffer.isBuffer(bytes)||bytes.length>100*1024*1024)throw Error('请提供不超过 100 MiB 的单个文件');
  return put(deliverySpace(s,true).root,'inputs/'+name,bytes);
}
export function readSharedInput(s,file){
  deliverySpace(s);
  if(!/^inputs\/[^/]+$/.test(file))throw Error('仅支持资料副本');
  return readFileSync(readable(s.root,file));
}
export function spaceCommand(s,data){
  deliverySpace(s);
  const target=projectList().find(p=>projectId(p)===data.target);
  if(projectKey(s.id)&&(!s.registered&&['import','rename'].includes(data.action)||['bind','free','auto'].includes(data.action)))throw Error('此空间不支持该操作');
  if(['rename-input','remove-input','download'].includes(data.action)){
    const [area,...rest]=parts(data.file);
    if(!folders.includes(area)||!rest.length)throw Error('请选择空间文件');
    const source=readable(s.root,data.file);
    if(data.action==='download')return {base64:readFileSync(source).toString('base64')};
    if(area!=='inputs'||rest.length!==1)throw Error('只能管理已添加的资料副本');
    if(data.action==='remove-input'){
      unlinkSync(source);
      return {ok:true};
    }
    if(parts(data.name).length!==1)throw Error('请输入文件名');
    const file='inputs/'+data.name;
    if(file===data.file)return {file};
    const dest=leaf(s.root,file);
    if(existsSync(dest))throw Error('同名文件已存在');
    // Link exclusively before unlinking so a concurrent upload cannot be overwritten.
    linkSync(source,dest);
    try{unlinkSync(source);}catch(e){unlinkSync(dest);throw e;}
    return {file};
  }
  if(data.action==='publish'){
    const [area,member,run,...rest]=parts(data.file);
    if(area!=='members'||!/^M[1-8]$/.test(member)||!rest.length)throw Error('请指定成员候选文件');
    return {file:saveArtifact(s,{run,member,file:rest.join('/'),publish:true})};
  }
  if(data.action==='preview')return {text:previewFile(s,data.file)};
  if(data.action==='import')return {count:importFiles(s,target,data.files).count};
  if(!['bind','free','auto','rename'].includes(data.action))throw Error('未知的空间操作');
  changeWorkspace(s.id,data.action,data.action==='rename'?data.name:target);
  return {ok:true};
}
export async function manageSpace(args,open=openWorkspace){
  const {positionals:[action,id,target,...files],values:v}=parseArgs({args,allowPositionals:true,
    options:{confirm:{type:'boolean'},git:{type:'boolean'},commit:{type:'boolean'},all:{type:'boolean'}}});
  if(action==='location')return spaceLocation(id==='reset'?'':id);
  if(action==='catalog'){
    const entries=projectEntries();
    return listWorkspaces(entries,await catalogKinds(entries))
      .map(s=>[s.id,s.name,s.executionRoot,s.kind,s.archived?'archived':'active']);
  }
  if(action==='home')return [...projectList().map(root=>['',basename(root),root,'project']),
    ...spaces().map(s=>[s.id,s.name,s.root,s.archived?'archived':'free'])];
  if(action==='create'){
    const s=ensureSpace(null,id);
    return {id:s.id,...await open(s.root,{action:'open'})};
  }
  if(action==='list')return listWorkspaces().map(({owner,executionRoot,...s})=>({...s,root:executionRoot}));
  if(action==='new')return ensureSpace(null,id);
  if(action==='restore')return changeWorkspace(id,action);
  const s=workspaceById(id);
  if(action==='open'){
    if(s.archived)throw Error('请先恢复已归档的空间');
    if(projectKey(id))return manageProject(['reopen',s.executionRoot],open);
    touchWorkspace(s);
    return open(s.root,{action:'open'});
  }
  if(action==='show')return spaceView(s);
  if(action==='outputs')return filesOf(s,true).map(item=>item.file);
  if(['free','auto','bind','rename','archive'].includes(action))return changeWorkspace(id,action,target);
  if(action==='promote'&&projectKey(id))throw Error('此空间已经关联了文件夹');
  if(!v.confirm||!target)throw Error('请选择目标并使用 --confirm');
  if(v.all&&files.length)throw Error('请选择全部成果或指定文件');
  const picks=v.all?filesOf(s,true).map(f=>f.file):files;
  if(action==='import')return importFiles(s,target,picks);
  if(action==='promote'||action==='export')return promote(s,target,picks,{...v,exportOnly:action==='export'});
  throw Error('未知的空间操作');
}
