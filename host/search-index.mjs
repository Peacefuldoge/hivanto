import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename,extname,isAbsolute,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {projectId} from './sessions.mjs';

const DEFAULT_EXTS=new Set(['.md','.markdown','.txt','.json','.yaml','.yml','.csv','.log','.ts','.tsx','.js','.mjs','.cjs','.py','.go','.rs','.sql','.sh','.ps1']);
const MAX_FILE_BYTES=256*1024;
const MAX_FILES_PER_SOURCE=1000;
const CJK_RE=/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;
const PRIVATE_KEY_RE=/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const KV_SECRET_RE=/((?:bearer\s+)|(?:(?:api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|private[_-]?key|client[_-]?secret|password|passwd|secret|token|密钥|密码|口令)["']?\s*[:=]\s*["']?))[^\s"',}\]]+/gi;
const KNOWN_TOKEN_RE=/\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{14,}|ya29\.[\w.-]+|AIza[\w-]{25,}|gh[pousr]_[\w-]{20,}|github_pat_[\w-]{20,}|xox[baprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g;

export function hivantojiHome(override){
  return resolve(override||process.env.HIVANTOJI_HOME||join(homedir(),'.hivantoji'));
}

export function searchIndexPath(home){
  return join(hivantojiHome(home),'search-index.sqlite');
}

export function normalizeRoot(p){
  if(typeof p!=='string'||!p)return '';
  const cleaned=resolve(p);
  return process.platform==='win32'?cleaned.toLowerCase():cleaned;
}

export function redactSearchText(value,limit=4000){
  const raw=String(value??'');
  if(!raw)return '';
  return raw
    .replace(/\x1b\[[0-9;]*[a-z]/gi,'')
    .replace(PRIVATE_KEY_RE,'[hidden-key]')
    .replace(KV_SECRET_RE,'$1[hidden]')
    .replace(KNOWN_TOKEN_RE,'[hidden]')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')
    .slice(0,limit);
}

// Preserve ASCII/Latin tokens intact while emitting CJK unigrams and bigrams
// so SQLite FTS5 unicode61 matches both single characters and Chinese phrases.
export function tokenizeForFts(text){
  const clean=String(text||'');
  if(!clean)return '';
  const runs=clean.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g);
  if(!runs)return clean;
  const extra=[];
  for(const run of runs){
    for(let i=0;i<run.length;i++){
      extra.push(run[i]);
      if(i+1<run.length)extra.push(run.slice(i,i+2));
    }
  }
  // unicode61 otherwise sees e.g. 实现FTS索引 as one token.
  return clean.replace(CJK_RE,' ')+' '+extra.join(' ');
}

export function buildFtsQuery(rawQuery){
  const clean=redactSearchText(rawQuery,500).trim();
  if(!clean)return '';
  const tokens=[];
  const parts=clean.split(/[\s,;:!?()[\]{}"'`~@#$%^&*+=|\\/<>]+/).filter(Boolean);
  for(const part of parts){
    const cjkRuns=part.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g);
    const nonCjk=part.replace(CJK_RE,' ').trim();
    if(nonCjk){
      for(const w of nonCjk.split(/\s+/).filter(Boolean)){
        tokens.push('"'+w.replace(/"/g,'""')+'"*');
      }
    }
    if(cjkRuns){
      for(const run of cjkRuns){
        if(run.length===1){
          tokens.push('"'+run+'"');
        }else{
          for(let i=0;i<run.length-1;i++){
            tokens.push('"'+run.slice(i,i+2)+'"');
          }
        }
      }
    }
  }
  if(!tokens.length)return '';
  return [...new Set(tokens)].slice(0,24).join(' AND ');
}

function openReadOnlyDb(file){
  if(!file||!existsSync(file))return null;
  let stat;
  try{stat=lstatSync(file);}catch{return null;}
  if(!stat.isFile())return null;
  let db;
  try{
    db=new DatabaseSync(file,{readOnly:true});
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1500');
    return db;
  }catch{
    try{db?.close();}catch{}
    return null;
  }
}

function safeStat(file){
  try{
    const st=lstatSync(file);
    if(!st.isFile())return null;
    return st;
  }catch{return null;}
}

// A writer using WAL can commit many batches between main-file checkpoints.
function databaseStamp(file){
  const st=safeStat(file);
  if(!st)return null;
  const wal=safeStat(file+'-wal');
  return {mtimeMs:Math.trunc(Math.max(st.mtimeMs,wal?.mtimeMs||0)),size:st.size+(wal?.size||0)};
}

function walkTextFiles(rootDir,extensions=DEFAULT_EXTS,onError){
  const maxFiles=MAX_FILES_PER_SOURCE;
  const out=[];
  let realRoot;
  try{
    const st=lstatSync(rootDir);
    if(!st.isDirectory())throw Error('目录不可用');
    realRoot=realpathSync.native(rootDir);
  }catch{onError?.('目录不存在或无法读取');return out;}
  let visited=0;
  function walk(dir){
    let entries;
    try{entries=readdirSync(dir,{withFileTypes:true});}catch{onError?.('目录无法读取');return;}
    for(const ent of entries){
      if(out.length>=maxFiles||++visited>maxFiles*4)return;
      if(ent.name.startsWith('.')||ent.name==='node_modules')continue;
      const full=join(dir,ent.name);
      let st;
      try{st=lstatSync(full);}catch{continue;}
      if(st.isSymbolicLink())continue;
      if(st.isDirectory()){
        walk(full);
      }else if(st.isFile()){
        if(st.size>MAX_FILE_BYTES)continue;
        const ext=extname(ent.name).toLowerCase();
        if(extensions&&!extensions.has(ext))continue;
        const rel=relative(realRoot,full).replace(/\\/g,'/');
        if(rel.startsWith('..')||isAbsolute(rel))continue;
        out.push({full,rel,mtimeMs:Math.trunc(st.mtimeMs),size:st.size});
      }
    }
  }
  walk(realRoot);
  return out;
}

function sessionLead(id){
  return typeof id==='string'?/^(codex|deepseek|antigravity|workbuddy|kimi|opencode):/.exec(id)?.[1]||null:null;
}

function extractTaskText(state){
  const chunks=[];
  if(typeof state.goal==='string')chunks.push(state.goal);
  if(typeof state.handover==='string')chunks.push(state.handover);
  if(typeof state.run?.result==='string')chunks.push(state.run.result);
  if(typeof state.run?.title==='string')chunks.push(state.run.title);
  if(state.reports&&typeof state.reports==='object'){
    for(const [member,text] of Object.entries(state.reports)){
      if(typeof text==='string')chunks.push(member+': '+text.slice(0,1200));
    }
  }
  if(Array.isArray(state.checks)){
    for(const c of state.checks.slice(-4)){
      for(const issue of (c.review?.issues||[]).slice(0,8)){
        if(issue?.reason)chunks.push((issue.file?issue.file+': ':'')+issue.reason);
      }
    }
  }
  if(Array.isArray(state.deliverables)){
    chunks.push(state.deliverables.slice(0,24).join(' '));
  }
  if(Array.isArray(state.run?.graph)){
    for(const j of state.run.graph.slice(0,12)){
      if(j?.task)chunks.push(j.id+': '+j.task);
    }
  }
  return redactSearchText(chunks.filter(Boolean).join('\n'),8000);
}

function makeSnippet(body,rawQuery,maxLen=240){
  const clean=redactSearchText(body,8000).replace(/\s+/g,' ').trim();
  if(!clean)return '';
  const terms=String(rawQuery||'').trim().split(/\s+/).filter(Boolean);
  let pos=-1;
  const lower=clean.toLowerCase();
  for(const term of terms){
    const idx=lower.indexOf(term.toLowerCase());
    if(idx!==-1&&(pos===-1||idx<pos))pos=idx;
  }
  if(pos===-1)return clean.slice(0,maxLen)+(clean.length>maxLen?'…':'');
  const start=Math.max(0,pos-60);
  const end=Math.min(clean.length,start+maxLen);
  return (start>0?'…':'')+clean.slice(start,end)+(end<clean.length?'…':'');
}

// Additional roots come only from the Hub's verified discovery pass. A request
// filter (allowedRoots) may narrow this set, but can never grant a new root.
function readLiveProjects(home,authorizedProjects){
  const live=readCatalogProjects(home);
  for(const p of authorizedProjects||[]){
    if(!p?.root||p.source==='projects.sqlite'||!isAbsolute(p.root))continue;
    const norm=normalizeRoot(p.root);
    if(live.byNorm.has(norm))continue;
    const id=projectId(p.root);
    const entry={root:p.root,norm,id,alias:p.alias||basename(p.root),updated:Number(p.updated)||0};
    live.roots.push(entry);
    live.byNorm.set(norm,entry);
    live.byId.set(id,entry);
  }
  return live;
}

function readCatalogProjects(home){
  const file=join(home,'projects.sqlite');
  const db=openReadOnlyDb(file);
  if(!db)return {roots:[],byNorm:new Map(),byId:new Map(),groups:new Map()};
  try{
    const hasProjects=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='projects'").get();
    if(!hasProjects)return {roots:[],byNorm:new Map(),byId:new Map(),groups:new Map()};
    const hasInfo=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='workspace_info'").get();
    const rows=db.prepare(hasInfo
      ? 'SELECT p.root,i.alias,coalesce(i.archived,0) AS archived,coalesce(i.updated,0) AS updated FROM projects p LEFT JOIN workspace_info i ON p.root=i.root'
      : 'SELECT root,NULL AS alias,0 AS archived,0 AS updated FROM projects').all();
    const roots=[],byNorm=new Map(),byId=new Map();
    for(const r of rows){
      if(typeof r.root!=='string'||!r.root)continue;
      const norm=normalizeRoot(r.root);
      const id=projectId(r.root);
      const entry={root:r.root,norm,id,alias:r.alias||basename(r.root),archived:!!r.archived,updated:Number(r.updated)||0};
      roots.push(entry);
      byNorm.set(norm,entry);
      byId.set(id,entry);
    }
    const groups=new Map();
    const hasGroupMembers=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='project_group_members'").get();
    if(hasGroupMembers){
      try{
        const gm=db.prepare("SELECT group_id, member_key FROM project_group_members WHERE member_type='project'").all();
        for(const row of gm){
          if(!row.group_id||!row.member_key)continue;
          const norm=normalizeRoot(row.member_key);
          if(!byNorm.has(norm))continue;
          if(!groups.has(row.group_id))groups.set(row.group_id,new Set());
          groups.get(row.group_id).add(norm);
        }
      }catch{/* Ignore optional schema mismatch. */}
    }
    return {roots,byNorm,byId,groups};
  }finally{db.close();}
}

function readLiveSpaces(home){
  const file=join(home,'spaces.sqlite');
  const db=openReadOnlyDb(file);
  if(!db)return {list:[],byId:new Map()};
  try{
    const hasSpaces=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='spaces'").get();
    if(!hasSpaces)return {list:[],byId:new Map()};
    const rows=db.prepare('SELECT id,owner,name,policy,target,archived,updated FROM spaces').all();
    const list=[],byId=new Map();
    for(const r of rows){
      if(typeof r.id!=='string'||!r.id)continue;
      const entry={...r,archived:!!r.archived,updated:Number(r.updated)||0,root:join(home,'spaces',r.id)};
      list.push(entry);
      byId.set(r.id,entry);
    }
    return {list,byId};
  }finally{db.close();}
}

export function logicalGroupRoots(root,homeOverride){
  const home=hivantojiHome(homeOverride);
  const {byNorm,groups}=readLiveProjects(home);
  const targetNorm=normalizeRoot(root);
  const result=new Set([targetNorm]);
  for(const members of groups.values()){
    if(members.has(targetNorm)){
      for(const m of members)if(byNorm.has(m))result.add(m);
    }
  }
  return [...result].map(n=>byNorm.get(n)?.root||root);
}

export function createSearchIndex(options={}){
  const home=hivantojiHome(options.home);
  const dbFile=options.dbPath||searchIndexPath(home);
  const customDb=options.tasksDbPath===undefined?process.env.SWARM_DB:options.tasksDbPath;
  const swarmLocalDir=options.swarmLocalDir||(customDb?null:fileURLToPath(new URL('../.swarm-local',import.meta.url)));
  const tasksDbPath=customDb||join(swarmLocalDir,'tasks.sqlite');
  const defaultDirectorySources=options.directorySources||[];

  mkdirSync(resolve(dbFile,'..'),{recursive:true,mode:0o700});
  const db=new DatabaseSync(dbFile);
  db.exec(`
    PRAGMA busy_timeout=2500;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS source_cursors(
      source_key TEXT PRIMARY KEY,
      mtime_ms INTEGER NOT NULL,
      size INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS documents(
      doc_id TEXT PRIMARY KEY,
      source_key TEXT NOT NULL,
      scope TEXT NOT NULL,
      project_root TEXT,
      project_id TEXT,
      space_id TEXT,
      owner_session TEXT,
      source_id TEXT,
      run_id TEXT,
      session_id TEXT,
      lead TEXT,
      file_path TEXT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      search_text TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_docs_source_key ON documents(source_key);
    CREATE INDEX IF NOT EXISTS idx_docs_scope ON documents(scope);
    CREATE INDEX IF NOT EXISTS idx_docs_project_root ON documents(project_root);
    CREATE INDEX IF NOT EXISTS idx_docs_project_id ON documents(project_id);
    CREATE INDEX IF NOT EXISTS idx_docs_space_id ON documents(space_id);
    CREATE INDEX IF NOT EXISTS idx_docs_source_id ON documents(source_id);
    CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(
      title, body, search_text,
      content='documents',
      content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2'
    );
    CREATE TRIGGER IF NOT EXISTS documents_ai AFTER INSERT ON documents BEGIN
      INSERT INTO documents_fts(rowid, title, body, search_text) VALUES (new.rowid, new.title, new.body, new.search_text);
    END;
    CREATE TRIGGER IF NOT EXISTS documents_ad AFTER DELETE ON documents BEGIN
      INSERT INTO documents_fts(documents_fts, rowid, title, body, search_text) VALUES('delete', old.rowid, old.title, old.body, old.search_text);
    END;
    CREATE TRIGGER IF NOT EXISTS documents_au AFTER UPDATE ON documents BEGIN
      INSERT INTO documents_fts(documents_fts, rowid, title, body, search_text) VALUES('delete', old.rowid, old.title, old.body, old.search_text);
      INSERT INTO documents_fts(rowid, title, body, search_text) VALUES (new.rowid, new.title, new.body, new.search_text);
    END;
  `);

  // Re-tokenize older derived indexes on the next sync. Never touch original stores.
  if(db.prepare('PRAGMA user_version').get().user_version===0){
    db.exec('BEGIN IMMEDIATE; DELETE FROM documents; DELETE FROM source_cursors; PRAGMA user_version=1; COMMIT');
  }
  const getCursor=db.prepare('SELECT mtime_ms, size FROM source_cursors WHERE source_key=?');
  const setCursor=db.prepare('INSERT INTO source_cursors(source_key,mtime_ms,size,updated_at) VALUES(?,?,?,?) ON CONFLICT(source_key) DO UPDATE SET mtime_ms=excluded.mtime_ms,size=excluded.size,updated_at=excluded.updated_at');
  const deleteBySource=db.prepare('DELETE FROM documents WHERE source_key=?');
  const deleteCursor=db.prepare('DELETE FROM source_cursors WHERE source_key=?');
  const insertDoc=db.prepare(`
    INSERT INTO documents(
      doc_id, source_key, scope, project_root, project_id, space_id, owner_session,
      source_id, run_id, session_id, lead, file_path, title, body, search_text, updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(doc_id) DO UPDATE SET
      source_key=excluded.source_key, scope=excluded.scope, project_root=excluded.project_root,
      project_id=excluded.project_id, space_id=excluded.space_id, owner_session=excluded.owner_session,
      source_id=excluded.source_id, run_id=excluded.run_id, session_id=excluded.session_id,
      lead=excluded.lead, file_path=excluded.file_path, title=excluded.title,
      body=excluded.body, search_text=excluded.search_text, updated_at=excluded.updated_at
  `);

  function needsSync(sourceKey,mtimeMs,size,force){
    if(force)return true;
    const row=getCursor.get(sourceKey);
    if(!row)return true;
    return row.mtime_ms!==mtimeMs||row.size!==size;
  }

  function replaceSourceDocs(sourceKey,mtimeMs,size,docs){
    db.exec('BEGIN IMMEDIATE');
    try{
      deleteBySource.run(sourceKey);
      for(const doc of docs){
        const title=redactSearchText(doc.title||'',300);
        const body=redactSearchText(doc.body||'',8000);
        const searchText=tokenizeForFts(title+'\n'+body);
        insertDoc.run(
          doc.docId,
          sourceKey,
          doc.scope,
          doc.projectRoot?normalizeRoot(doc.projectRoot):null,
          doc.projectId||null,
          doc.spaceId||null,
          doc.ownerSession||null,
          doc.sourceId||null,
          doc.runId||null,
          doc.sessionId||null,
          doc.lead||null,
          doc.filePath||null,
          title,
          body,
          searchText,
          Number(doc.updatedAt)||Date.now()
        );
      }
      setCursor.run(sourceKey,mtimeMs,size,Date.now());
      db.exec('COMMIT');
    }catch(e){
      try{db.exec('ROLLBACK');}catch{}
      throw e;
    }
  }

  function indexTasksDb(file,sourceKey,force){
    const st=databaseStamp(file);
    if(!st)return false;
    const {mtimeMs,size}=st;
    if(!needsSync(sourceKey,mtimeMs,size,force))return true;
    const src=openReadOnlyDb(file);
    if(!src)return false;
    const docs=[];
    try{
      if(src.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='tasks'").get()){
        const rows=src.prepare('SELECT id, data FROM tasks WHERE json_valid(data)').iterate();
        for(const row of rows){
          let state;
          try{state=JSON.parse(row.data);}catch{continue;}
          const run=state?.run;
          if(typeof run?.id!=='string'||!run.id)continue;
          const root=typeof state.root==='string'&&state.root?state.root:null;
          const pid=run.projectId||(root?projectId(root):null);
          const lead=state.lead||state.plan?.team?.[0]?.id||state.team?.[0]?.id||sessionLead(run.sessionId);
          const title=redactSearchText(state.goal||run.title||('任务 '+run.id.slice(0,8)),200);
          const body=extractTaskText(state);
          const updated=Number(run.end||run.events?.at(-1)?.t||run.start)||mtimeMs;
          docs.push({
            docId:`task:${sourceKey}:${run.id}`,
            scope:'tasks',
            projectRoot:root,
            projectId:pid,
            runId:run.id,
            sessionId:run.sessionId||null,
            lead,
            title,
            body,
            updatedAt:updated
          });
        }
      }
      if(src.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bridge_runs'").get()){
        const rows=src.prepare('SELECT id, data FROM bridge_runs WHERE json_valid(data)').iterate();
        for(const row of rows){
          let run;
          try{run=JSON.parse(row.data);}catch{continue;}
          const title=redactSearchText(run.title||('Bridge '+row.id),200);
          const body=redactSearchText([run.title,run.status,run.result,run.summary].filter(Boolean).join('\n'),4000);
          docs.push({
            docId:`bridge:${sourceKey}:${row.id}`,
            scope:'tasks',
            projectId:run.projectId||null,
            runId:'bridge-'+row.id,
            title,
            body,
            updatedAt:Number(run.end||run.start)||mtimeMs
          });
        }
      }
    }finally{src.close();}
    replaceSourceDocs(sourceKey,mtimeMs,size,docs);
    return true;
  }

  function indexProjectsCatalog(force,liveProjects){
    const file=join(home,'projects.sqlite');
    const st=databaseStamp(file);
    if(!st&&!liveProjects.roots.length)return null;
    // Hub-discovered roots can change without projects.sqlite being touched.
    const fingerprint=createHash('sha256').update(JSON.stringify(liveProjects.roots.map(p=>[p.norm,p.alias]))).digest('hex');
    const sourceKey='catalog:projects:'+fingerprint;
    const mtimeMs=st?.mtimeMs||0,size=st?.size||0;
    if(!needsSync(sourceKey,mtimeMs,size,force))return sourceKey;
    const docs=liveProjects.roots.map(p=>({
      docId:`project:${p.id}`,
      scope:'projects',
      projectRoot:p.root,
      projectId:p.id,
      title:p.alias||basename(p.root),
      body:`${p.alias||''} ${basename(p.root)}`.trim(),
      updatedAt:p.updated||mtimeMs
    }));
    replaceSourceDocs(sourceKey,mtimeMs,size,docs);
    return sourceKey;
  }

  function indexSpacesCatalog(force,liveSpaces){
    const file=join(home,'spaces.sqlite');
    const sourceKey='catalog:spaces';
    const st=databaseStamp(file);
    if(!st)return false;
    const {mtimeMs,size}=st;
    if(!needsSync(sourceKey,mtimeMs,size,force))return true;
    const docs=liveSpaces.list.filter(s=>!s.archived).map(s=>({
      docId:`space:${s.id}`,
      scope:'spaces',
      spaceId:s.id,
      ownerSession:s.owner||null,
      projectRoot:s.target||null,
      projectId:s.target?projectId(s.target):null,
      title:s.name||s.id,
      body:`${s.name||''} ${s.policy||''}`.trim(),
      updatedAt:s.updated||mtimeMs
    }));
    replaceSourceDocs(sourceKey,mtimeMs,size,docs);
    return true;
  }

  function indexWorkspaceTitleCaches(force,activeKeys,liveProjects){
    let names;
    try{names=readdirSync(swarmLocalDir);}catch{return;}
    for(const name of names){
      const match=/^workspace-([a-f0-9]{24})\.json$/.exec(name);
      if(!match)continue;
      const pid=match[1];
      const file=join(swarmLocalDir,name);
      const sourceKey='cache:'+name;
      activeKeys.add(sourceKey);
      const st=safeStat(file);
      if(!st||st.size>8*1024*1024)continue;
      const mtimeMs=Math.trunc(st.mtimeMs),size=st.size;
      if(!needsSync(sourceKey,mtimeMs,size,force))continue;
      let parsed;
      try{parsed=JSON.parse(readFileSync(file,'utf8'));}catch{continue;}
      const proj=liveProjects.byId.get(pid);
      const docs=[];
      if(parsed?.project===pid&&parsed.aliases&&typeof parsed.aliases==='object'){
        for(const [sessionId,alias] of Object.entries(parsed.aliases)){
          if(typeof alias!=='string'||!alias.trim())continue;
          docs.push({
            docId:`chat-alias:${pid}:${sessionId}`,
            scope:'chats',
            projectRoot:proj?.root||null,
            projectId:pid,
            sessionId,
            lead:sessionLead(sessionId),
            title:alias,
            body:`${alias} ${sessionId}`,
            updatedAt:mtimeMs
          });
        }
      }
      replaceSourceDocs(sourceKey,mtimeMs,size,docs);
    }
  }

  function indexSpaceArtifacts(force,activeKeys,liveSpaces){
    for(const s of liveSpaces.list){
      if(s.archived)continue;
      for(const sub of ['outputs','shared']){
        const dir=join(s.root,sub);
        const files=walkTextFiles(dir);
        for(const f of files){
          const sourceKey=`space-file:${s.id}:${sub}/${f.rel}`;
          activeKeys.add(sourceKey);
          if(!needsSync(sourceKey,f.mtimeMs,f.size,force))continue;
          let text;
          try{text=readFileSync(f.full,'utf8');}catch{continue;}
          replaceSourceDocs(sourceKey,f.mtimeMs,f.size,[{
            docId:`artifact:${s.id}:${sub}/${f.rel}`,
            scope:'artifacts',
            spaceId:s.id,
            ownerSession:s.owner||null,
            filePath:`${sub}/${f.rel}`,
            title:basename(f.rel),
            body:text,
            updatedAt:f.mtimeMs
          }]);
        }
      }
    }
  }

  function indexProjectArtifacts(force,activeKeys,liveProjects){
    const artifactsBase=join(home,'artifacts');
    if(!existsSync(artifactsBase))return;
    for(const proj of liveProjects.roots){
      for(const sub of ['outputs','shared']){
        const dir=join(artifactsBase,proj.id,sub);
        const files=walkTextFiles(dir);
        for(const f of files){
          const sourceKey=`proj-artifact:${proj.id}:${sub}/${f.rel}`;
          activeKeys.add(sourceKey);
          if(!needsSync(sourceKey,f.mtimeMs,f.size,force))continue;
          let text;
          try{text=readFileSync(f.full,'utf8');}catch{continue;}
          replaceSourceDocs(sourceKey,f.mtimeMs,f.size,[{
            docId:`proj-artifact:${proj.id}:${sub}/${f.rel}`,
            scope:'artifacts',
            projectRoot:proj.root,
            projectId:proj.id,
            filePath:`${sub}/${f.rel}`,
            title:basename(f.rel),
            body:text,
            updatedAt:f.mtimeMs
          }]);
        }
      }
    }
  }

  function indexDirectorySources(force,activeKeys,dirSources,directoryErrors){
    for(const src of dirSources){
      if(!src||src.type!=='directory'||src.enabled===false||!src.path)continue;
      const exts=Array.isArray(src.extensions)&&src.extensions.length
        ? new Set(src.extensions.map(e=>e.toLowerCase()))
        : DEFAULT_EXTS;
      const report=message=>directoryErrors.set(src.id,message);
      const files=walkTextFiles(src.path,exts,report);
      const pathId=createHash('sha256').update(normalizeRoot(src.path)).digest('hex').slice(0,24);
      for(const f of files){
        const sourceKey=`ext-dir:${src.id}:${pathId}:${f.rel}`;
        if(!needsSync(sourceKey,f.mtimeMs,f.size,force)){activeKeys.add(sourceKey);continue;}
        let text;
        try{text=readFileSync(f.full,'utf8');}catch{report('目录中的部分文件无法读取');continue;}
        activeKeys.add(sourceKey);
        replaceSourceDocs(sourceKey,f.mtimeMs,f.size,[{
          docId:`ext-dir:${src.id}:${f.rel}`,
          scope:'external',
          sourceId:src.id,
          filePath:f.rel,
          title:basename(f.rel),
          body:text,
          updatedAt:f.mtimeMs
        }]);
      }
    }
  }

  function sync({force=false,directorySources=defaultDirectorySources,configuredDirectoryIds,scopes,
    authorizedProjects=options.authorizedProjects,directoryErrors=new Map()}={}){
    const activeKeys=new Set();
    const liveProjects=readLiveProjects(home,authorizedProjects);
    const liveSpaces=readLiveSpaces(home);
    const includes=scope=>!scopes?.length||scopes.includes(scope);
    const scanTasks=includes('tasks')||includes('chats');

    if(includes('projects')){
      const key=indexProjectsCatalog(force,liveProjects);
      if(key)activeKeys.add(key);
    }
    if(includes('spaces')&&indexSpacesCatalog(force,liveSpaces))activeKeys.add('catalog:spaces');
    if(scanTasks){
      if(indexTasksDb(tasksDbPath,'tasks:main',force))activeKeys.add('tasks:main');
      let names=[];
      if(swarmLocalDir)try{names=readdirSync(swarmLocalDir);}catch{/* Fresh installation. */}
      for(const name of names){
        if(!/^chat-[a-f0-9]{24}\.sqlite$/.test(name))continue;
        const key='chat:'+name;
        if(indexTasksDb(join(swarmLocalDir,name),key,force))activeKeys.add(key);
      }
    }
    if(includes('chats')&&swarmLocalDir)indexWorkspaceTitleCaches(force,activeKeys,liveProjects);
    if(includes('artifacts')){
      indexSpaceArtifacts(force,activeKeys,liveSpaces);
      indexProjectArtifacts(force,activeKeys,liveProjects);
    }
    const selectedDirectories=includes('external')?directorySources:[];
    indexDirectorySources(force,activeKeys,selectedDirectories,directoryErrors);

    // A query filter is not a deletion. Only prune scanned collections or
    // configured sources that were explicitly disabled/removed.
    const retained=new Set(configuredDirectoryIds??defaultDirectorySources.filter(src=>src.enabled!==false).map(src=>src.id));
    for(const src of selectedDirectories)retained.delete(src.id);
    const existing=db.prepare('SELECT source_key FROM source_cursors').all();
    for(const {source_key:key} of existing){
      if(activeKeys.has(key))continue;
      if(key.startsWith('ext-dir:')&&retained.has(key.split(':',2)[1]))continue;
      if(key.startsWith('catalog:projects')&&!includes('projects'))continue;
      if(key==='catalog:spaces'&&!includes('spaces'))continue;
      if((key==='tasks:main'||key.startsWith('chat:'))&&!scanTasks)continue;
      if(key.startsWith('cache:')&&!includes('chats'))continue;
      if((key.startsWith('space-file:')||key.startsWith('proj-artifact:'))&&!includes('artifacts'))continue;
      deleteBySource.run(key);
      deleteCursor.run(key);
    }
    return {indexedSources:activeKeys.size};
  }

  function query({
    query:rawQuery,
    scopes,
    allowedRoots,
    pinnedRoots,
    allowedSpaces,
    allowedSources,
    limit=20,
    autoSync=true,
    directorySources,
    directoryErrors,
    configuredDirectoryIds,
    authorizedProjects=options.authorizedProjects
  }={}){
    const ftsQuery=buildFtsQuery(rawQuery);
    if(!ftsQuery)return [];
    if(autoSync)sync({directorySources,directoryErrors,configuredDirectoryIds,scopes,authorizedProjects});

    const liveProjects=readLiveProjects(home,authorizedProjects);
    const liveSpaces=readLiveSpaces(home);

    // Compute real-time permitted roots & project IDs.
    let permittedRoots=[];
    let permittedProjectIds=[];
    if(Array.isArray(pinnedRoots)){
      // Fixed --root DIR mode: strictly pinned to caller's root(s).
      permittedRoots=[...new Set(pinnedRoots.map(normalizeRoot).filter(Boolean))];
      permittedProjectIds=[...new Set(pinnedRoots.map(r=>projectId(r)))];
    }else if(Array.isArray(allowedRoots)){
      const requested=new Set(allowedRoots.map(normalizeRoot).filter(Boolean));
      for(const p of liveProjects.roots){
        if(requested.has(p.norm)){
          permittedRoots.push(p.norm);
          permittedProjectIds.push(p.id);
        }
      }
    }else{
      for(const p of liveProjects.roots){
        permittedRoots.push(p.norm);
        permittedProjectIds.push(p.id);
      }
    }

    // Compute real-time permitted free spaces.
    let permittedSpaces=[];
    if(Array.isArray(allowedSpaces)){
      const requested=new Set(allowedSpaces.filter(Boolean));
      for(const s of liveSpaces.list){
        if(!s.archived&&requested.has(s.id))permittedSpaces.push(s.id);
      }
    }else{
      for(const s of liveSpaces.list){
        if(!s.archived)permittedSpaces.push(s.id);
      }
    }

    // Compute permitted external directory source IDs.
    const permittedSources=Array.isArray(allowedSources)?[...new Set(allowedSources.filter(Boolean))]:[];

    const aclClauses=[];
    const params=[ftsQuery];
    const spaceRoots=new Map(permittedSpaces.map(id=>[normalizeRoot(liveSpaces.byId.get(id).root),id]));

    if(permittedRoots.length||permittedProjectIds.length){
      const sub=[];
      if(permittedRoots.length){
        sub.push(`d.project_root IN (${permittedRoots.map(()=>'?').join(',')})`);
        params.push(...permittedRoots);
      }
      if(permittedProjectIds.length){
        sub.push(`(d.project_root IS NULL AND d.project_id IN (${permittedProjectIds.map(()=>'?').join(',')}))`);
        params.push(...permittedProjectIds);
      }
      aclClauses.push(`(d.space_id IS NULL AND d.scope != 'external' AND (${sub.join(' OR ')}))`);
    }
    if(permittedSpaces.length){
      aclClauses.push(`(d.space_id IS NOT NULL AND d.space_id IN (${permittedSpaces.map(()=>'?').join(',')}))`);
      params.push(...permittedSpaces);
      // A batch persisted inside a free space carries its execution root, not
      // the free-space UUID. Only currently permitted space roots qualify.
      aclClauses.push(`(d.scope='tasks' AND d.project_root IN (${[...spaceRoots.keys()].map(()=>'?').join(',')}))`);
      params.push(...spaceRoots.keys());
    }
    if(permittedSources.length){
      aclClauses.push(`(d.scope = 'external' AND d.source_id IN (${permittedSources.map(()=>'?').join(',')}))`);
      params.push(...permittedSources);
    }

    if(!aclClauses.length)return [];

    let scopeClause='';
    const asChats=Array.isArray(scopes)&&scopes.includes('chats')&&!scopes.includes('tasks');
    if(Array.isArray(scopes)&&scopes.length){
      const validScopes=scopes.filter(s=>['tasks','chats','projects','spaces','artifacts','external'].includes(s));
      if(!validScopes.length)return [];
      // Existing batches carry the goals shown as unaliased chat titles. Reuse
      // them without duplicating every batch in unfiltered results.
      const chatClause=asChats?" OR (d.scope='tasks' AND d.session_id IS NOT NULL)":'';
      scopeClause=` AND (d.scope IN (${validScopes.map(()=>'?').join(',')})${chatClause})`;
      params.push(...validScopes);
    }

    const boundedLimit=Math.max(1,Math.min(100,Math.trunc(Number(limit))||20));
    if(!asChats)params.push(boundedLimit);

    const sql=`
      SELECT
        d.doc_id, d.scope, d.project_root, d.project_id, d.space_id, d.source_id,
        d.run_id, d.session_id, d.lead, d.file_path, d.title, d.body, d.updated_at,
        bm25(documents_fts, 4.0, 1.0, 0.5) AS rank
      FROM documents_fts
      JOIN documents d ON d.rowid = documents_fts.rowid
      WHERE documents_fts MATCH ?
        AND (${aclClauses.join(' OR ')})
        ${scopeClause}
      ORDER BY rank ASC, d.updated_at DESC
      ${asChats?'':'LIMIT ?'}
    `;
    const hits=[],seenChats=new Set();
    for(const row of db.prepare(sql).iterate(...params)){
      const spaceId=row.space_id||(row.scope==='tasks'&&spaceRoots.get(row.project_root));
      const scope=asChats&&row.scope==='tasks'?'chats':row.scope;
      if(asChats&&scope==='chats'){
        const key=(spaceId||row.project_id)+':'+row.session_id;
        if(seenChats.has(key))continue;
        seenChats.add(key);
      }
      const proj=row.project_root?liveProjects.byNorm.get(row.project_root):liveProjects.byId.get(row.project_id);
      const originalRoot=!spaceId&&(proj?.root||row.project_root);
      // SQLite BM25 is negative, with a more negative rank for a better hit.
      const relevance=Math.max(0,-Number(row.rank));
      hits.push({
        id:row.doc_id,
        scope,
        title:redactSearchText(row.title,200),
        snippet:makeSnippet(row.body,rawQuery,240),
        score:0.5+0.5*relevance/(1+relevance),
        updatedAt:row.updated_at,
        anchor:{
          kind:scope,
          ...(originalRoot?{projectRoot:originalRoot}:{}),
          ...(!spaceId&&row.project_id?{projectId:row.project_id}:{}),
          ...(spaceId?{spaceId}:{}),
          ...(row.run_id&&scope!=='chats'?{runId:row.run_id}:{}),
          ...(row.session_id?{sessionId:row.session_id}:{}),
          ...(row.lead?{lead:row.lead}:{}),
          ...(row.file_path?{file:row.file_path}:{}),
          ...(row.source_id?{sourceId:row.source_id}:{})
        }
      });
      if(hits.length>=boundedLimit)break;
    }
    return hits;
  }

  function close(){
    try{db.close();}catch{}
  }

  return {dbPath:dbFile,sync,query,close};
}
