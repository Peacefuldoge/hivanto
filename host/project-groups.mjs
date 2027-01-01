// Logical project grouping (3-tier) stored in ~/.hivantoji/projects.sqlite.
// Grouping is strictly for view aggregation and read-only retrieval.
// It NEVER creates, modifies, or expands file write grants in `projects`.
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {projectEntries,projectList,privateSpacePath,ensureProjectTables} from './projects.mjs';
import {findSpace,spaces} from './spaces.mjs';
import {projectId} from './sessions.mjs';

const home=()=>resolve(process.env.HIVANTOJI_HOME||join(homedir(),'.hivantoji'));
const validUuid=id=>typeof id==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);
const maxWorkspaceBytes=256*1024;
const maxWorkspaceFiles=50;

export function canonicalPath(target){
  if(typeof target!=='string'||!target.trim())return '';
  try{return existsSync(target)?realpathSync.native(target):resolve(target);}
  catch{return resolve(target);}
}

export function pathKey(target){
  const resolved=canonicalPath(target);
  return process.platform==='win32'?resolved.toLowerCase():resolved;
}

function cleanGroupName(name){
  if(typeof name!=='string'||!name.trim()||name.length>80||/[\x00-\x1f]/.test(name))
    throw Error('请输入 1–80 字项目组名称');
  return name.trim();
}

function groupCatalog(write,callback){
  const file=join(home(),'projects.sqlite');
  if(!write&&!existsSync(file))return null;
  if(write)mkdirSync(home(),{recursive:true,mode:0o700});
  const db=new DatabaseSync(file,{readOnly:!write});
  try{
    db.exec('PRAGMA busy_timeout=3000');
    if(write){
      ensureProjectTables(db);
      db.exec(`CREATE TABLE IF NOT EXISTS project_groups(
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS project_group_members(
          group_id TEXT NOT NULL,
          member_type TEXT NOT NULL CHECK(member_type IN ('project','space')),
          member_key TEXT NOT NULL,
          added_at INTEGER NOT NULL,
          PRIMARY KEY(group_id, member_type, member_key)
        );
        CREATE TABLE IF NOT EXISTS space_imports(
          space_id TEXT NOT NULL,
          target_root TEXT NOT NULL,
          imported_at INTEGER NOT NULL,
          PRIMARY KEY(space_id, target_root)
        );
        BEGIN IMMEDIATE`);
    }
    const result=callback(db);
    if(write)db.exec('COMMIT');
    return result;
  }catch(error){
    if(write)try{db.exec('ROLLBACK');}catch{}
    throw error;
  }finally{db.close();}
}

function hasTable(db,name){
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

const gitEnv=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
function runGit(root,...args){
  const env=gitEnv();
  return execFileSync('git',['-c','core.hooksPath=','-c','core.fsmonitor=false',...args],
    {cwd:root,windowsHide:true,timeout:10000,env,stdio:'pipe',encoding:'utf8'}).trim();
}

export function gitCommonDir(root){
  if(!root||!existsSync(join(root,'.git')))return null;
  try{
    // Conventional repositories need no subprocess. Only linked worktrees
    // and submodules have a .git indirection to resolve.
    const gitDir=join(root,'.git');
    if(lstatSync(gitDir).isDirectory())return pathKey(gitDir);
    const raw=runGit(root,'rev-parse','--git-common-dir');
    if(!raw)return null;
    return pathKey(resolve(root,raw));
  }catch{return null;}
}

export function normalizeGitRemote(rawUrl){
  if(typeof rawUrl!=='string')return null;
  const trimmed=rawUrl.trim();
  if(!trimmed)return null;
  // SCP-style SSH: git@github.com:org/repo.git
  const scp=/^(?:[^@/\s]+@)?([a-z0-9.-]+):([^/].*)$/i.exec(trimmed);
  if(scp&&!/^[a-z]:[/\\]/i.test(trimmed)){
    const host=scp[1].toLowerCase();
    const repoPath=scp[2].replace(/\/+$/,'').replace(/\.git$/i,'').toLowerCase();
    return repoPath?`${host}/${repoPath}`:null;
  }
  // Standard URL: https://, http://, ssh://, git://, file://
  if(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)){
    try{
      const url=new URL(trimmed);
      if(url.protocol==='file:'){
        const local=decodeURIComponent(url.pathname).replace(/^\/([a-z]:)/i,'$1');
        return 'file:'+pathKey(local).replace(/\.git$/i,'');
      }
      const host=url.hostname.toLowerCase();
      const repoPath=url.pathname.replace(/^\/+|\/+$/g,'').replace(/\.git$/i,'').toLowerCase();
      return host&&repoPath?`${host}/${repoPath}`:null;
    }catch{return null;}
  }
  // Local filesystem path remote (e.g. bare repo on disk)
  if(existsSync(trimmed))return 'file:'+pathKey(trimmed).replace(/\.git$/i,'');
  return null;
}

// Suggestions must not serialize git processes on the HTTP event loop.
const execAsync=promisify(execFile);
export function remoteSuggestionsReader(){
  const cache=new Map();
  async function read(root){
    if(!existsSync(join(root,'.git')))return [];
    const hit=cache.get(root);
    if(hit&&Date.now()<hit.until)return hit.value;
    const value=execAsync('git',['-c','core.hooksPath=','-c','core.fsmonitor=false','config','--get-regexp','^remote\\..*\\.url$'],
      {cwd:root,windowsHide:true,timeout:4000,env:gitEnv(),encoding:'utf8'})
      .then(({stdout})=>parseRemotes(stdout)).catch(()=>[]);
    cache.set(root,{until:Date.now()+30000,value});
    return value;
  }
  return async projects=>{
    const roots=[...new Set(projects.map(p=>canonicalPath(p.root)))];
    for(const root of cache.keys())if(!roots.includes(root))cache.delete(root);
    const remotes=new Map();
    let i=0;
    async function scan(){
      while(i<roots.length){
        const root=roots[i++];
        remotes.set(root,await read(root));
      }
    }
    await Promise.all(Array.from({length:Math.min(4,roots.length)},scan));
    return root=>remotes.get(root)||[];
  };
}

function parseRemotes(out){
  const urls=new Set();
  for(const line of out.split(/\r?\n/)){
    const idx=line.indexOf(' ');
    if(idx<0)continue;
    const norm=normalizeGitRemote(line.slice(idx+1));
    if(norm)urls.add(norm);
  }
  return [...urls].sort();
}

export function gitRemoteUrls(root){
  if(!root||!existsSync(join(root,'.git')))return [];
  try{
    const out=runGit(root,'config','--get-regexp','^remote\\..*\\.url$');
    return parseRemotes(out);
  }catch{return [];}
}

// Resolve a directory path to its canonical Tier-1 identity (same realpath across leads).
export function resolveProjectIdentity(target){
  const canonical=canonicalPath(target);
  if(!canonical)return null;
  const key=pathKey(canonical);
  return {canonicalRoot:canonical,pathKey:key,projectId:projectId(canonical)};
}

function authorizedProjectMap(entries){
  const byKey=new Map();
  for(const entry of entries){
    const canonical=canonicalPath(entry.root);
    const key=pathKey(canonical);
    if(!byKey.has(key)){
      byKey.set(key,{
        root:entry.root,
        canonicalRoot:canonical,
        pathKey:key,
        id:projectId(canonical),
        name:entry.alias||basename(canonical),
        alias:entry.alias||null,
        archived:!!entry.archived,
        updated:entry.updated||0,
      });
    }
  }
  return byKey;
}

function isMainWorktree(root){
  try{return lstatSync(join(root,'.git')).isDirectory();}
  catch{return false;}
}

// ---------------------------------------------------------------------------
// Tier 1: Deterministic Auto-Merge (100% deterministic, zero ambiguity)
//   1) Same physical directory (realpath, case-insensitive on Windows)
//   2) Same Git repository across worktrees (git rev-parse --git-common-dir)
//   3) Free spaces explicitly bound via spaces.sqlite target
// ---------------------------------------------------------------------------
export function buildAutoMergedProjects(options={}){
  const entries=options.projects??projectEntries();
  const freeSpaces=options.spaces??spaces();
  const commonDirFn=options.gitCommonDir??gitCommonDir;

  const projectsByKey=authorizedProjectMap(entries);
  const clusters=new Map();
  const rootKeyToClusterId=new Map();

  for(const proj of projectsByKey.values()){
    const common=commonDirFn(proj.canonicalRoot);
    const clusterKey=common?'git:'+common:'path:'+proj.pathKey;
    if(!clusters.has(clusterKey)){
      const id='t1-'+createHash('sha256').update(clusterKey).digest('hex').slice(0,16);
      clusters.set(clusterKey,{
        id,
        tier:1,
        clusterKey,
        gitCommonDir:common||null,
        primaryRoot:proj.root,
        primaryId:proj.id,
        name:proj.name,
        roots:[],
        projects:[],
        boundSpaces:[],
        mergeReasons:new Set(['realpath']),
      });
    }
    const cluster=clusters.get(clusterKey);
    cluster.roots.push(proj.root);
    cluster.projects.push(proj);
    rootKeyToClusterId.set(proj.pathKey,clusterKey);
    if(cluster.projects.length>1){
      cluster.mergeReasons.add('git-common-dir');
      // Prefer the main worktree (.git directory) as primary root when present.
      if(isMainWorktree(proj.canonicalRoot)&&!isMainWorktree(canonicalPath(cluster.primaryRoot))){
        cluster.primaryRoot=proj.root;
        cluster.primaryId=proj.id;
        cluster.name=proj.name;
      }
    }
  }

  for(const space of freeSpaces){
    if(!space?.target)continue;
    const targetKey=pathKey(space.target);
    const clusterKey=rootKeyToClusterId.get(targetKey);
    if(!clusterKey)continue; // Never attach to an unauthorized or revoked project.
    const cluster=clusters.get(clusterKey);
    cluster.boundSpaces.push({
      id:space.id,
      name:space.name,
      root:space.root,
      policy:space.policy,
      target:space.target,
      archived:!!space.archived,
    });
    cluster.mergeReasons.add('bound-space');
  }

  return [...clusters.values()].map(c=>({
    id:c.id,
    tier:1,
    name:c.name,
    primaryRoot:c.primaryRoot,
    primaryId:c.primaryId,
    gitCommonDir:c.gitCommonDir,
    roots:c.roots,
    projects:c.projects,
    boundSpaces:c.boundSpaces,
    mergeReasons:[...c.mergeReasons],
  }));
}

// ---------------------------------------------------------------------------
// Tier 3: Manual Project Group CRUD (stored in ~/.hivantoji/projects.sqlite)
// ---------------------------------------------------------------------------
function normalizeMemberInput(member){
  if(typeof member==='string'){
    if(validUuid(member))return {type:'space',key:member};
    return {type:'project',key:canonicalPath(member)};
  }
  if(!member||typeof member!=='object')throw Error('无效的项目组成员');
  if(member.type==='space'){
    if(!validUuid(member.key))throw Error('无效的自由空间 ID');
    return {type:'space',key:member.key};
  }
  if(member.type==='project'){
    if(typeof member.key!=='string'||!member.key.trim())throw Error('无效的项目路径');
    return {type:'project',key:canonicalPath(member.key)};
  }
  throw Error('成员类型必须为 project 或 space');
}

function assertAuthorizedMember(member,authorizedRootsByKey){
  if(member.type==='project'){
    const key=pathKey(member.key);
    const authorized=authorizedRootsByKey.get(key);
    if(!authorized||privateSpacePath(authorized))
      throw Error('只能将已授权项目加入逻辑项目组，分组不会自动授权未登记目录');
    return {type:'project',key:authorized};
  }
  const space=findSpace(member.key);
  if(!space||space.archived)throw Error('只能将已存在的自由空间加入逻辑项目组');
  return {type:'space',key:space.id};
}

function authorizedRootLookup(projects){
  const map=new Map();
  for(const root of projects?projects.map(p=>p.root):projectList())map.set(pathKey(root),root);
  return map;
}

function hydrateGroupRow(row,memberRows,authorizedByKey,spacesById){
  const members=[];
  for(const m of memberRows){
    if(m.member_type==='project'){
      const activeRoot=authorizedByKey.get(pathKey(m.member_key));
      if(!activeRoot)continue; // Revoked project grants are never exposed or re-authorized.
      members.push({
        type:'project',
        key:activeRoot,
        id:projectId(canonicalPath(activeRoot)),
        name:basename(activeRoot),
        addedAt:m.added_at,
      });
    }else if(m.member_type==='space'){
      const space=spacesById.get(m.member_key);
      if(!space||space.archived)continue;
      members.push({
        type:'space',
        key:space.id,
        id:space.id,
        name:space.name,
        root:space.root,
        addedAt:m.added_at,
      });
    }
  }
  return {
    id:row.id,
    tier:3,
    name:row.name,
    createdAt:row.created_at,
    updatedAt:row.updated_at,
    members,
  };
}

// The local client sidebar may see labels for its own project, never the
// list of other members. Missing or busy catalogs do not block the panel.
export function sidebarGroups(root,spaceId){
  try{
    return groupCatalog(false,db=>{
      db.exec('PRAGMA busy_timeout=40');
      if(!hasTable(db,'project_group_members'))return [];
      return db.prepare(`SELECT g.id,g.name FROM project_groups g
        JOIN project_group_members m ON g.id=m.group_id
        WHERE m.member_type=? AND m.member_key=? ${process.platform==='win32'?'COLLATE NOCASE':''}
        ORDER BY g.updated_at DESC`).all(spaceId?'space':'project',spaceId||canonicalPath(root));
    })||[];
  }catch{return [];}
}

export function listGroups(projects){
  const rows=groupCatalog(false,db=>{
    if(!hasTable(db,'project_groups'))return [];
    const groups=db.prepare('SELECT id,name,created_at,updated_at FROM project_groups ORDER BY updated_at DESC').all();
    const members=hasTable(db,'project_group_members')
      ?db.prepare('SELECT group_id,member_type,member_key,added_at FROM project_group_members ORDER BY added_at ASC').all()
      :[];
    return {groups,members};
  });
  if(!rows||!rows.groups?.length)return [];
  const authorizedByKey=authorizedRootLookup(projects);
  const spacesById=new Map(spaces().map(s=>[s.id,s]));
  const byGroup=new Map();
  for(const m of rows.members){
    if(!byGroup.has(m.group_id))byGroup.set(m.group_id,[]);
    byGroup.get(m.group_id).push(m);
  }
  return rows.groups.map(g=>hydrateGroupRow(g,byGroup.get(g.id)||[],authorizedByKey,spacesById));
}

export function getGroup(id,projects){
  if(!validUuid(id))return null;
  const data=groupCatalog(false,db=>{
    if(!hasTable(db,'project_groups'))return null;
    const row=db.prepare('SELECT id,name,created_at,updated_at FROM project_groups WHERE id=?').get(id);
    if(!row)return null;
    const members=hasTable(db,'project_group_members')
      ?db.prepare('SELECT group_id,member_type,member_key,added_at FROM project_group_members WHERE group_id=? ORDER BY added_at ASC').all(id)
      :[];
    return {row,members};
  });
  if(!data)return null;
  const authorizedByKey=authorizedRootLookup(projects);
  const spacesById=new Map(spaces().map(s=>[s.id,s]));
  return hydrateGroupRow(data.row,data.members,authorizedByKey,spacesById);
}

export function createGroup(name,members=[],projects){
  const label=cleanGroupName(name);
  const authorizedByKey=authorizedRootLookup(projects);
  const validated=members.map(m=>assertAuthorizedMember(normalizeMemberInput(m),authorizedByKey));
  const id=randomUUID();
  const now=Date.now();
  groupCatalog(true,db=>{
    db.prepare('INSERT INTO project_groups(id,name,created_at,updated_at) VALUES(?,?,?,?)').run(id,label,now,now);
    const insertMember=db.prepare('INSERT OR IGNORE INTO project_group_members(group_id,member_type,member_key,added_at) VALUES(?,?,?,?)');
    for(const m of validated)insertMember.run(id,m.type,m.key,now);
  });
  return getGroup(id,projects);
}

export function renameGroup(id,name,projects){
  if(!validUuid(id))throw Error('无效的项目组 ID');
  const label=cleanGroupName(name);
  const now=Date.now();
  const changes=groupCatalog(true,db=>
    db.prepare('UPDATE project_groups SET name=?,updated_at=? WHERE id=?').run(label,now,id).changes);
  if(!changes)throw Error('逻辑项目组不存在');
  return getGroup(id,projects);
}

export function addGroupMember(groupId,member,projects){
  if(!validUuid(groupId))throw Error('无效的项目组 ID');
  const authorizedByKey=authorizedRootLookup(projects);
  const validated=assertAuthorizedMember(normalizeMemberInput(member),authorizedByKey);
  const now=Date.now();
  groupCatalog(true,db=>{
    if(!db.prepare('SELECT 1 FROM project_groups WHERE id=?').get(groupId))throw Error('逻辑项目组不存在');
    db.prepare('INSERT OR IGNORE INTO project_group_members(group_id,member_type,member_key,added_at) VALUES(?,?,?,?)')
      .run(groupId,validated.type,validated.key,now);
    db.prepare('UPDATE project_groups SET updated_at=? WHERE id=?').run(now,groupId);
  });
  return getGroup(groupId,projects);
}

export function removeGroupMember(groupId,member,projects){
  if(!validUuid(groupId))throw Error('无效的项目组 ID');
  const normalized=normalizeMemberInput(member);
  const now=Date.now();
  groupCatalog(true,db=>{
    if(!db.prepare('SELECT 1 FROM project_groups WHERE id=?').get(groupId))throw Error('逻辑项目组不存在');
    if(normalized.type==='project'){
      const targetKey=pathKey(normalized.key);
      const rows=db.prepare("SELECT member_key FROM project_group_members WHERE group_id=? AND member_type='project'").all(groupId);
      for(const row of rows){
        if(pathKey(row.member_key)===targetKey){
          db.prepare("DELETE FROM project_group_members WHERE group_id=? AND member_type='project' AND member_key=?")
            .run(groupId,row.member_key);
        }
      }
    }else{
      db.prepare("DELETE FROM project_group_members WHERE group_id=? AND member_type='space' AND member_key=?")
        .run(groupId,normalized.key);
    }
    db.prepare('UPDATE project_groups SET updated_at=? WHERE id=?').run(now,groupId);
  });
  return getGroup(groupId,projects);
}

export function deleteGroup(id){
  if(!validUuid(id))return {deleted:false};
  const changes=groupCatalog(true,db=>{
    db.prepare('DELETE FROM project_group_members WHERE group_id=?').run(id);
    return db.prepare('DELETE FROM project_groups WHERE id=?').run(id).changes;
  });
  return {deleted:changes>0};
}

// Record a space-to-project import event (weak signal for Tier 2 suggestions).
export function recordSpaceImport(spaceId,targetRoot){
  if(!validUuid(spaceId)||!findSpace(spaceId))throw Error('自由空间不存在');
  const authorizedByKey=authorizedRootLookup();
  const activeRoot=authorizedByKey.get(pathKey(targetRoot));
  if(!activeRoot)throw Error('目标项目未授权');
  groupCatalog(true,db=>{
    db.prepare('INSERT OR REPLACE INTO space_imports(space_id,target_root,imported_at) VALUES(?,?,?)')
      .run(spaceId,activeRoot,Date.now());
  });
  return {spaceId,targetRoot:activeRoot};
}

// ---------------------------------------------------------------------------
// Tier 2: Weak-Signal Suggestions (suggest only; explicit user confirmation)
//   1) Same Git remote URL (multiple clones)
//   2) Space import history (space_imports + spaces.sqlite activity across projects)
//   3) Shared .code-workspace file or common sibling directory prefix
// ---------------------------------------------------------------------------
function readSpaceImportPairs(){
  const pairs=[];
  const stored=groupCatalog(false,db=>{
    if(!hasTable(db,'space_imports'))return [];
    return db.prepare('SELECT space_id,target_root FROM space_imports').all();
  })||[];
  for(const row of stored)pairs.push({spaceId:row.space_id,targetRoot:row.target_root});

  // Also inspect spaces.sqlite activity table (read-only) for cross-project space usage.
  const spacesFile=join(home(),'spaces.sqlite');
  if(existsSync(spacesFile)){
    let db;
    try{
      db=new DatabaseSync(spacesFile,{readOnly:true});
      db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=1500');
      if(hasTable(db,'activity')){
        const rows=db.prepare('SELECT DISTINCT space,root FROM activity WHERE root IS NOT NULL').all();
        for(const row of rows){
          if(validUuid(row.space)&&typeof row.root==='string')pairs.push({spaceId:row.space,targetRoot:row.root});
        }
      }
    }catch{/* Read-only hint; never fail grouping if spaces.sqlite is busy. */}
    finally{db?.close();}
  }
  return pairs;
}

function parseJsonc(text){
  // Strip block comments, line comments outside strings, and trailing commas.
  let out='',inString=false,escape=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i],next=text[i+1];
    if(inString){
      out+=ch;
      if(escape)escape=false;
      else if(ch==='\\')escape=true;
      else if(ch==='"')inString=false;
      continue;
    }
    if(ch==='"'){inString=true;out+=ch;continue;}
    if(ch==='/'&&next==='/'){while(i<text.length&&text[i]!=='\n')i++;out+='\n';continue;}
    if(ch==='/'&&next==='*'){i+=2;while(i<text.length&&!(text[i]==='*'&&text[i+1]==='/'))i++;i++;continue;}
    out+=ch;
  }
  return JSON.parse(out.replace(/,\s*([}\]])/g,'$1'));
}

function discoverCodeWorkspaceFiles(projects,extraFiles=[]){
  const files=new Set(extraFiles.map(f=>canonicalPath(f)).filter(Boolean));
  const parents=new Set(projects.map(p=>dirname(p.canonicalRoot)));
  for(const parent of parents){
    let entries;
    try{entries=readdirSync(parent,{withFileTypes:true});}catch{continue;}
    let count=0;
    for(const ent of entries){
      if(!ent.name.endsWith('.code-workspace'))continue;
      if(++count>maxWorkspaceFiles)break;
      const full=join(parent,ent.name);
      try{
        const info=lstatSync(full);
        if(info.isFile()&&info.size<=maxWorkspaceBytes)files.add(full);
      }catch{}
    }
  }
  return [...files];
}

function memberCanonicalId(m){
  return m.type==='project'?'project:'+pathKey(m.key):'space:'+m.key;
}

function alreadyGroupedTogether(memberIds,tier1Clusters,manualGroups){
  const target=new Set(memberIds);
  for(const cluster of tier1Clusters){
    const set=new Set([
      ...cluster.projects.map(p=>'project:'+p.pathKey),
      ...cluster.boundSpaces.map(s=>'space:'+s.id),
    ]);
    if([...target].every(id=>set.has(id)))return true;
  }
  for(const group of manualGroups){
    const set=new Set(group.members.map(memberCanonicalId));
    if([...target].every(id=>set.has(id)))return true;
  }
  return false;
}

export function detectGroupSuggestions(options={}){
  const entries=options.projects??projectEntries();
  const freeSpaces=options.spaces??spaces();
  const tier1=options.tier1??buildAutoMergedProjects({projects:entries,spaces:freeSpaces,gitCommonDir:options.gitCommonDir});
  const manualGroups=options.groups??listGroups();
  const remoteFn=options.gitRemoteUrls??gitRemoteUrls;

  const projectsByKey=authorizedProjectMap(entries);
  const spacesById=new Map(freeSpaces.map(s=>[s.id,s]));
  const clusterOfProjectKey=new Map();
  for(const c of tier1){
    for(const p of c.projects)clusterOfProjectKey.set(p.pathKey,c.id);
  }

  const bySignature=new Map();
  function addCandidate(signal,members,suggestedName,evidence){
    // Deduplicate members and sort deterministically.
    const unique=new Map();
    for(const m of members)unique.set(memberCanonicalId(m),m);
    const list=[...unique.values()].sort((a,b)=>memberCanonicalId(a).localeCompare(memberCanonicalId(b)));
    if(list.length<2)return;
    const ids=list.map(memberCanonicalId);
    if(alreadyGroupedTogether(ids,tier1,manualGroups))return;
    const signature=ids.join('|');
    if(!bySignature.has(signature)){
      const id='sug-'+createHash('sha256').update(signature).digest('hex').slice(0,16);
      bySignature.set(signature,{
        id,
        tier:2,
        confirmed:false,
        requiresConfirmation:true,
        suggestedName:suggestedName||list[0].name,
        members:list,
        signals:[],
      });
    }
    const entry=bySignature.get(signature);
    if(!entry.signals.some(s=>s.type===signal&&s.evidence===evidence)){
      entry.signals.push({type:signal,evidence});
    }
  }

  const projectMember=p=>({type:'project',key:p.root,id:p.id,name:p.name});
  const spaceMember=s=>({type:'space',key:s.id,id:s.id,name:s.name});

  // 1) Same Git remote URL across distinct Tier-1 clusters
  const byRemote=new Map();
  for(const proj of projectsByKey.values()){
    for(const remote of remoteFn(proj.canonicalRoot)){
      if(!byRemote.has(remote))byRemote.set(remote,[]);
      byRemote.get(remote).push(proj);
    }
  }
  for(const [remote,list] of byRemote){
    const distinctClusters=new Set(list.map(p=>clusterOfProjectKey.get(p.pathKey)));
    if(distinctClusters.size<2)continue;
    const repoName=remote.split('/').at(-1)||list[0].name;
    addCandidate('git-remote',list.map(projectMember),repoName,remote);
  }

  // 2) Space import history across projects
  const importPairs=[...readSpaceImportPairs(),...(options.imports||[])];
  const bySpace=new Map();
  for(const pair of importPairs){
    if(!pair?.spaceId||!pair?.targetRoot)continue;
    const space=spacesById.get(pair.spaceId);
    const proj=projectsByKey.get(pathKey(pair.targetRoot));
    if(!space||!proj)continue;
    if(pathKey(space.root)===proj.pathKey)continue;
    if(!bySpace.has(space.id))bySpace.set(space.id,new Map());
    bySpace.get(space.id).set(proj.pathKey,proj);
  }
  for(const [spaceId,projMap] of bySpace){
    const space=spacesById.get(spaceId);
    const projs=[...projMap.values()];
    const distinctClusters=new Set(projs.map(p=>clusterOfProjectKey.get(p.pathKey)));
    if(distinctClusters.size>=2){
      addCandidate('space-import',[...projs.map(projectMember),spaceMember(space)],space.name,`space:${space.id}`);
    }else if(projs.length===1){
      // Single-project import from an unbound space is also a weak suggestion (skipped if already Tier-1 bound).
      addCandidate('space-import',[projectMember(projs[0]),spaceMember(space)],projs[0].name,`space:${space.id}`);
    }
  }

  // 3a) Shared .code-workspace file
  const wsFiles=discoverCodeWorkspaceFiles([...projectsByKey.values()],options.workspaceFiles||[]);
  for(const file of wsFiles){
    let parsed;
    try{parsed=parseJsonc(readFileSync(file,'utf8'));}catch{continue;}
    if(!Array.isArray(parsed?.folders))continue;
    const matched=[];
    const baseDir=dirname(file);
    for(const folder of parsed.folders){
      if(typeof folder?.path!=='string'||!folder.path.trim())continue;
      const key=pathKey(resolve(baseDir,folder.path));
      const proj=projectsByKey.get(key);
      if(proj)matched.push(proj);
    }
    const distinctClusters=new Set(matched.map(p=>clusterOfProjectKey.get(p.pathKey)));
    if(distinctClusters.size>=2){
      const wsName=basename(file,'.code-workspace');
      addCandidate('code-workspace',matched.map(projectMember),wsName,basename(file));
    }
  }

  // 3b) Sibling directory common prefix (e.g. app-web / app-api)
  const legacySpacesDir=pathKey(join(home(),'spaces'));
  const byParentPrefix=new Map();
  for(const proj of projectsByKey.values()){
    const parent=pathKey(dirname(proj.canonicalRoot));
    if(parent===legacySpacesDir)continue;
    const folderName=basename(proj.canonicalRoot);
    const match=/^([a-z0-9]{2,})[-_.].+/i.exec(folderName);
    if(!match)continue;
    const prefix=match[1].toLowerCase();
    const bucketKey=parent+'::'+prefix;
    if(!byParentPrefix.has(bucketKey))byParentPrefix.set(bucketKey,{prefix,projects:[]});
    byParentPrefix.get(bucketKey).projects.push(proj);
  }
  for(const {prefix,projects} of byParentPrefix.values()){
    const distinctClusters=new Set(projects.map(p=>clusterOfProjectKey.get(p.pathKey)));
    if(distinctClusters.size<2)continue;
    addCandidate('sibling-prefix',projects.map(projectMember),prefix,`${prefix}-*`);
  }

  return [...bySignature.values()];
}

export function confirmSuggestion(suggestion,customName,projects){
  if(!suggestion||!Array.isArray(suggestion.members)||suggestion.members.length<2)
    throw Error('无效的分组建议');
  const name=customName??suggestion.suggestedName;
  return createGroup(name,suggestion.members.map(m=>({type:m.type,key:m.key})),projects);
}

// Unified 3-tier view: deterministic Tier-1 clusters, unconfirmed Tier-2 suggestions,
// and user-managed Tier-3 manual groups.
export function resolveProjectGroups(options={}){
  const entries=options.projects??projectEntries();
  const freeSpaces=options.spaces??spaces();
  const tier1=buildAutoMergedProjects({projects:entries,spaces:freeSpaces,gitCommonDir:options.gitCommonDir});
  const tier3=listGroups();
  const tier2=detectGroupSuggestions({...options,projects:entries,spaces:freeSpaces,tier1,groups:tier3});
  return {tier1,tier2,tier3};
}
