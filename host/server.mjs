import {extractDocument} from './document-reader.mjs';
import {directoryDocuments,manageChatGrants,assignProjects,addDocument,manageDocument,chatFiles,fileTool,skillsForChat,skillContext} from './chat-files.mjs';
import {localOnly} from './modes.mjs';
import {clientEnvironment} from './local-model.mjs';
import {wakeGoal} from './wake.mjs';
import {projectRunner} from './project-runner.mjs';
import {postDecision} from './guard.mjs';
import {sharing} from './mobile.mjs';
import {review,reviewable} from './review.mjs';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readdirSync,readFileSync,realpathSync,renameSync,statSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {disabledWorkspaceChats} from './watch/conversations.mjs';
import {control,watchForRun,list as watchList} from './watch/service.mjs';
import {bunnySvg,bunnyCss,companionTint} from './watch/bunny.mjs';
import {deliveryHtml,deliveryClient,deliveryStyle,workspaceDelivery} from './delivery.mjs';
import {buildOutcome} from './outcome.mjs';
import {store,schedulerIdle} from './store.mjs';
import {summarize} from './metrics.mjs';
import {worktrees} from './worktrees.mjs';
import {repositorySnapshot} from './inventory.mjs';
import {taskMaps} from './graph-stats.mjs';
import {historyIndex} from './history-index.mjs';
import {desktopHistory,workspaceHistory} from './desktop-history.mjs';
import {projectId,aggregate,isWorkspaceSession,sessionFields} from './sessions.mjs';
import {filesOf,workspaceFor,workspaceInfo,spaceView,spaceCommand,readSharedInput,spaceLocation,addInput,spaces,ensureSpace,findSpace} from './spaces.mjs';
import {projectEntries,manageProject,repositoryKind,privateSpacePath} from './projects.mjs';
import {remoteSuggestionsReader,buildAutoMergedProjects,listGroups,getGroup,createGroup,renameGroup,addGroupMember,removeGroupMember,deleteGroup,detectGroupSuggestions,confirmSuggestion} from './project-groups.mjs';
import {aggregateWatchStatus,withWatchFlowers,watchNoticeCounts,getProjectBriefing,generateNarrativeSummary} from './project-bunny.mjs';
import {normalizeLead,normalizeProjectChats,readChatStream,prepareChatReply,appendCliChatMessage} from './chat-stream.mjs';
import {search as runGlobalSearch} from './query-engine.mjs';
import {hivantojiHome} from './search-index.mjs';
import {validate as validateSettings,validateSource} from './settings.mjs';
import {quotaClients as QUOTA_CLIENTS} from './quota.mjs';
import {resources,quotasFor} from './resources.mjs';
import {progress,safeSuites} from './progress.mjs';
import {options,bounds} from './planner.mjs';
import {providers,runTextTurn} from './providers.mjs';
import {checkUpdate,setAutoUpdate} from './update.mjs';
import {desktopStatus} from './desktop-update.mjs';

const asset = path => readFileSync(new URL(path,import.meta.url),'utf8');
const panel = '../native-swarm/assets/panel/';
const pages = new Map([
  ...['labels.js','language.js'].flatMap(file=>[[file,asset(panel+file)],['panel/'+file,asset(panel+file)]]),
  ['',asset('index.html').replace('</html>',()=>'<template id="watchBunny">'+bunnySvg+'</template></html>')],
  ['host.css',asset('host.css')+'\n'+asset('history-view.css')+'\n'+bunnyCss],
  ['actions.js',asset('actions.js')],['workspace.js',asset('workspace.js')+'\n'+companionTint.toString()+'\n'+wakeGoal.toString()+'\n'+localOnly.toString()],['workspace.css',asset('workspace.css')+'\n'+asset('studio.css')+'\n'+asset('bunny.css')],
  ['host.js',asset('decisions.js')+'\n'+asset('space-view.js')+'\n'+asset('host.js')+'\n'+asset('history-view.js')],
  ['panel/',deliveryHtml(asset(panel+'index.html')).replace('<html ','<html data-federated ').replace(' · Codex',' · 联合协作')
    .replace(/<section id="about"[^>]*>[\s\S]*?<\/section>/,
      '<section id="about" hidden class="info">本机联合协作 · 仅显示本次分工、定向消息和交付。<span id="checked"></span><button id="closeAbout">收起</button><button hidden id="shutdown"></button></section>')],
  ['panel/panel.js',deliveryClient+'\n'+asset(panel+'panel.js').replace('等待本对话启动蜂群','等待派发任务')
    .replace('每 2 秒检查本机记录 · 可见性受事件落盘时间影响','实时同步 · 断线后定时刷新')],
  ['panel/panel.css',asset(panel+'panel.css')+'\n'+deliveryStyle]
]);

const QUOTA_TTL_MS=5*60*1000;
const DISCOVERY_TTL_MS=30*1000;
const QUOTA_LABELS=Object.freeze({codex:'Codex',antigravity:'Antigravity',deepseek:'DeepSeek',workbuddy:'WorkBuddy',claude:'Claude Code',kimi:'Kimi Code',opencode:'OpenCode',local:'本机模型'});

function normPathKey(p){
  if(typeof p!=='string'||!p.trim())return '';
  let resolved;
  try{resolved=existsSync(p)?realpathSync.native(p):resolve(p);}
  catch{resolved=resolve(p);}
  return process.platform==='win32'?resolved.toLowerCase():resolved;
}

function isWithinDir(candidate,parent){
  if(!candidate||!parent)return false;
  const c=normPathKey(candidate),p=normPathKey(parent);
  if(!c||!p)return false;
  if(c===p)return true;
  const rel=relative(p,c);
  return Boolean(rel)&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep);
}

function isAllowedByConfig(root,allowDirs){
  if(!Array.isArray(allowDirs)||!allowDirs.length)return false;
  return allowDirs.some(dir=>isWithinDir(root,dir));
}

function scanHistoricalRootsReadOnly(tasksFile,desktopDir){
  const found=new Map(); // normKey -> {root, updated}
  const files=[];
  if(tasksFile&&existsSync(tasksFile))files.push(tasksFile);
  if(desktopDir&&existsSync(desktopDir)){
    try{
      for(const name of readdirSync(desktopDir)){
        if(/^chat-[a-f0-9]{24}\.sqlite$/.test(name))files.push(join(desktopDir,name));
      }
    }catch{}
  }
  for(const dbFile of files){
    let db;
    try{
      db=new DatabaseSync(dbFile,{readOnly:true});
      db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1000');
      if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='tasks'").get())continue;
      const rows=db.prepare(`
        SELECT json_extract(data,'$.root') AS root,
               max(coalesce(json_extract(data,'$.run.end'),json_extract(data,'$.run.start'),0)) AS updated
        FROM tasks
        WHERE json_valid(data) AND json_extract(data,'$.root') IS NOT NULL
        GROUP BY json_extract(data,'$.root')
      `).all();
      for(const r of rows){
        if(typeof r.root!=='string'||!r.root.trim())continue;
        if(/[\\/]\.swarm-local(?:[\\/]|$)/i.test(r.root))continue;
        let real;
        try{
          if(!existsSync(r.root)||!statSync(r.root).isDirectory())continue;
          real=realpathSync.native(r.root);
        }catch{continue;}
        if(privateSpacePath(real))continue;
        const key=normPathKey(real);
        const prev=found.get(key);
        const updated=Number(r.updated)||0;
        if(!prev||updated>prev.updated)found.set(key,{root:real,updated});
      }
    }catch{/* Strictly read-only best-effort; never fail Hub skeleton. */}
    finally{try{db?.close();}catch{}}
  }
  return found;
}

const UUID_RE=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function rowMatchesProject(dataObj,targetKey,targetPid){
  if(!dataObj||typeof dataObj!=='object')return false;
  if(typeof dataObj.root==='string'&&dataObj.root.trim()){
    return normPathKey(dataObj.root)===targetKey;
  }
  const pid=dataObj.run?.projectId||dataObj.projectId;
  if(typeof pid==='string'&&pid===targetPid)return true;
  return false;
}

// Read only a project summary, never message bodies, full event logs, or
// approval payloads. Data files can also be updated by other local processes.
const CHAT_ROWS=`SELECT id, json_extract(data,'$.run.executionId') AS executionId,
    json_extract(data,'$.run.sessionId') AS sessionId,
    coalesce(nullif(json_extract(data,'$.lead'),''),json_extract(data,'$.plan.team[0].id'),json_extract(data,'$.team[0].id')) AS lead,
    coalesce(json_extract(data,'$.run.mode'),json_extract(data,'$.mode')) AS mode,
    substr(coalesce(json_extract(data,'$.models.lead.model'),json_extract(data,'$.team[0].model')),1,240) AS model,
    substr(coalesce(json_extract(data,'$.models.lead.effort'),json_extract(data,'$.team[0].effort')),1,80) AS effort,
    json_extract(data,'$.run.status') AS status,
    json_extract(data,'$.run.start') AS start,
    json_extract(data,'$.run.end') AS end,
    json_extract(data,'$.run.events[#-1].t') AS activity,
    substr(coalesce(nullif(json_extract(data,'$.goal'),''),json_extract(data,'$.run.title')),1,512) AS title,
    substr(json_extract(data,'$.handover'),1,1024) AS handover,
    substr(json_extract(data,'$.run.result'),1,1024) AS result,
    json_array_length(data,'$.commits') AS commits,
    json_extract(data,'$.target') AS target,
    json_extract(data,'$.checks[#-1].test.passed') AS passed,
    json_extract(data,'$.checks[#-1].review.approved') AS approved,
    json_extract(data,'$.run.sessionUsage.total') AS tokens,
    json_extract(data,'$.run.sessionUsage.partial') AS partial,
    json_extract(data,'$.run.needsInput') AS needsInput,
    json_array_length(data,'$.run.guard.pending') AS pending,
    json_extract(data,'$.run.inheritedFrom') AS inheritedFrom,
    json_extract(data,'$.run.previousRunId') AS previousRunId
  FROM tasks WHERE json_valid(data)
    AND CASE WHEN trim(coalesce(json_extract(data,'$.root'),''))!=''
      THEN matches_root(json_extract(data,'$.root'))
      ELSE coalesce(nullif(json_extract(data,'$.run.projectId'),''),json_extract(data,'$.projectId'))=? END
    AND json_extract(data,'$.run.id')=id`;

function taskStamp(files){
  try{
    return files.map(file=>[file,...[file,file+'-wal'].map(path=>{
      const st=statSync(path,{bigint:true,throwIfNoEntry:false});
      return st?[st.ino,st.size,st.mtimeNs,st.ctimeNs].join(':'):'-';
    })].join('|')).join('\n');
  }catch{return null;}
}

// Never cache authorizations, open handles, mutable task state or failed reads.
function hubChatReader(tasksFile,desktopDir,scrub=String){
  const cache=new Map();
  return function readProject(projRoot){
    const files=tasksFile?[tasksFile]:[];
    if(desktopDir){
      try{
        for(const name of readdirSync(desktopDir)){
          if(/^chat-[a-f0-9]{24}\.sqlite$/.test(name))files.push(join(desktopDir,name));
        }
      }catch{/* No desktop history available. */}
    }
    const key=normPathKey(projRoot),pid=projectId(projRoot);
    const stamp=taskStamp(files),prev=cache.get(key);
    if(stamp!==null&&prev?.pid===pid&&prev.stamp===stamp&&Date.now()-prev.at<5000)return prev;
    const matches=new Map(),rows=[],seenIds=new Set();
    let complete=true;
    for(const file of files){
      if(!existsSync(file))continue;
      let db;
      const isDesktop=file!==tasksFile;
      try{
        db=new DatabaseSync(file,{readOnly:true});
        db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=500');
        db.function('matches_root',raw=>{
          if(!matches.has(raw))matches.set(raw,Number(normPathKey(raw)===key));
          return matches.get(raw);
        });
        const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t=>t.name));
        if(tables.has('tasks'))for(const r of db.prepare(CHAT_ROWS).iterate(pid)){
          if(!UUID_RE.test(r.id)||seenIds.has(r.id))continue;
          seenIds.add(r.id);
          const lead=r.lead||'codex',sessionId=r.sessionId||null;
          const origin=isDesktop||/^(codex|antigravity|deepseek|workbuddy|claude|kimi|opencode):[a-f0-9]{24}$/.test(sessionId)?'native':'cli';
          const rawTitle=scrub(String(r.title||''),96).replace(/[\p{C}\s]+/gu,' ').trim();
          const safeTitle=!rawTitle||/[\\/@=<>]|bearer|token|password|secret|api[-_ ]?key|密钥|密码|口令|[A-Za-z0-9_-]{22,}/i.test(rawTitle)
            ? (origin==='native'?`桌面 · ${lead} · ${r.id.slice(0,8)}`:`任务 ${r.id.slice(0,8)}`)
            : rawTitle;
          rows.push({
            id:r.id,executionId:r.executionId,sessionId,origin,desktop:origin==='native',lead,
            mode:r.mode||'solo',status:r.status||'idle',
            ...(origin==='cli'&&typeof r.model==='string'&&{model:r.model}),
            ...(origin==='cli'&&typeof r.effort==='string'&&r.effort&&{effort:r.effort}),
            start:Number(r.start)||0,end:Number.isFinite(r.end)?r.end:null,
            activity:Number(r.activity||r.end||r.start)||0,
            title:safeTitle,goal:rawTitle||safeTitle,
            handover:typeof r.handover==='string'?scrub(r.handover,400):undefined,
            result:typeof r.result==='string'?scrub(r.result,400):undefined,
            delivery:r.commits!=null||r.target||r.passed!=null||r.approved!=null?{
              hasDiff:Boolean(r.commits||r.target),branch:r.target||null,commitCount:r.commits||0,
              passed:r.passed==null?null:Boolean(r.passed),approved:r.approved==null?null:Boolean(r.approved)
            }:undefined,
            tokens:r.tokens,partial:!!r.partial,needsInput:Boolean(r.needsInput||r.pending),
            pendingDecisions:r.pending||0,inheritedFrom:r.inheritedFrom,previousRunId:r.previousRunId
          });
        }
        if(!isDesktop&&tables.has('bridge_runs')){
          const bridge=db.prepare(`SELECT id,json_extract(data,'$.provider') AS provider,
            json_extract(data,'$.mode') AS mode,json_extract(data,'$.start') AS start,
            json_extract(data,'$.end') AS end,substr(json_extract(data,'$.title'),1,128) AS title
            FROM bridge_runs WHERE json_valid(data) AND json_extract(data,'$.projectId')=?`);
          for(const r of bridge.iterate(pid)){
            rows.push({id:'bridge-'+r.id,origin:'cli',desktop:false,lead:r.provider||'codex',
              mode:r.mode||'federated',status:'archive',start:Number(r.start)||0,
              end:Number.isFinite(r.end)?r.end:null,activity:Number(r.end||r.start)||0,
              title:'Bridge · '+(r.title||r.id.slice(0,8))});
          }
        }
      }catch{complete=false;}
      finally{try{db?.close();}catch{}}
    }
    rows.sort((a,b)=>b.activity-a.activity||b.start-a.start);
    const result={rows,pid,stamp,at:Date.now()};
    if(complete&&rows.length<=5000&&stamp!==null&&stamp===taskStamp(files)){
      cache.delete(key);
      if(cache.size>=6)cache.delete(cache.keys().next().value);
      cache.set(key,result);
    }
    return result;
  };
}

function readHubProjectEntry(projRoot,id,tasksFile,desktopDir){
  if(!projRoot||typeof id!=='string'||!id)return null;
  const targetKey=normPathKey(projRoot);
  const targetPid=projectId(projRoot);

  function findInDb(dbFile,isDesktop){
    if(!dbFile||!existsSync(dbFile))return null;
    let db;
    try{
      db=new DatabaseSync(dbFile,{readOnly:true});
      db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1000');
      if(id.startsWith('bridge-')&&!isDesktop){
        if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bridge_runs'").get())return null;
        const row=db.prepare('SELECT data FROM bridge_runs WHERE json_valid(data) AND id=?').get(id.slice(7));
        if(!row)return null;
        const run=JSON.parse(row.data);
        if(run?.projectId!==targetPid)return null;
        return {entry:{archive:true,run:{...run,id,result:'Bridge 只读快照 · '+run.title+' · '+run.status}},remote:false};
      }
      if(!UUID_RE.test(id))return null;
      if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='tasks'").get())return null;
      const row=db.prepare('SELECT data FROM tasks WHERE json_valid(data) AND id=?').get(id);
      if(!row)return null;
      const obj=JSON.parse(row.data);
      if(obj?.run?.id!==id||!rowMatchesProject(obj,targetKey,targetPid))return null;
      return {entry:obj,remote:isDesktop,sourceFile:dbFile};
    }catch{return null;}
    finally{try{db?.close();}catch{}}
  }

  const fromMain=findInDb(tasksFile,false);
  if(fromMain)return fromMain;
  if(desktopDir&&existsSync(desktopDir)){
    try{
      for(const name of readdirSync(desktopDir)){
        if(!/^chat-[a-f0-9]{24}\.sqlite$/.test(name))continue;
        const hit=findInDb(join(desktopDir,name),true);
        if(hit)return hit;
      }
    }catch{}
  }
  return null;
}

function formatQuotaSummary(entry){
  if(!entry||typeof entry!=='object')return '额度暂不可用，请检查客户端登录状态';
  if(Array.isArray(entry.balances)&&entry.balances.length){
    return entry.balances.map(b=>`${b.currency} ${Number(b.total??0).toFixed(2).replace(/\.00$/,'')}`).join(' · ');
  }
  if(Array.isArray(entry.windows)&&entry.windows.length){
    return entry.windows.slice(0,3).map(w=>{
      if(w.detail)return `${w.label?w.label+' ':''}${w.detail}`;
      const pct=Number.isFinite(w.remaining)?`${Math.round(w.remaining)}%`:'—';
      return `${w.label||w.group||'额度'} ${pct}`;
    }).join(' · ');
  }
  if(entry.noLimits)return '已连接，账户未返回套餐额度。';
  if(entry.stats)return '近 7 天本机用量 · '+entry.stats.sessions+' 个会话';
  if(entry.error)return String(entry.error);
  return '额度暂不可用，请检查客户端登录状态';
}

function hubConfigPath(){
  return join(hivantojiHome(),'config.json');
}

function readHubConfig(){
  const file=hubConfigPath();
  if(!existsSync(file))return {};
  try{
    return validateSettings(JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
  }catch{
    return {};
  }
}

function writeHubConfig(next){
  const validated=validateSettings(next);
  const file=hubConfigPath();
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const tmp=file+'.'+randomUUID();
  writeFileSync(tmp,JSON.stringify(validated,null,2)+'\n',{flag:'wx',mode:0o600});
  renameSync(tmp,file);
  return validated;
}

function collectAuthorizedProjects(inventoryRoot,tasksFile,desktopDir,cache){
  const byKey=new Map();
  for(const p of projectEntries()){
    const key=normPathKey(p.root);
    if(!key||byKey.has(key))continue;
    byKey.set(key,{
      root:p.root,
      alias:p.alias||null,
      archived:!!p.archived,
      updated:Number(p.updated)||0,
      source:'projects.sqlite'
    });
  }
  if(inventoryRoot){
    const key=normPathKey(inventoryRoot);
    if(key&&!byKey.has(key)){
      byKey.set(key,{
        root:inventoryRoot,
        alias:null,
        archived:false,
        updated:Date.now(),
        source:'current'
      });
    }
  }
  const cfg=readHubConfig();
  const allowDirs=Array.isArray(cfg.allowDirs)?cfg.allowDirs:[];
  if(allowDirs.length){
    // 1) Any allowDir that is itself an existing Git repository
    for(const dir of allowDirs){
      try{
        if(!existsSync(dir)||!statSync(dir).isDirectory())continue;
        const real=realpathSync.native(dir);
        if(privateSpacePath(real)||!existsSync(join(real,'.git')))continue;
        const key=normPathKey(real);
        if(!byKey.has(key)){
          byKey.set(key,{root:real,alias:null,archived:false,updated:0,source:'allowDirs'});
        }
      }catch{}
    }
    // 2) Active/historical project roots from tasks.sqlite & chat-*.sqlite within allowDirs
    const now=Date.now();
    let hist=cache?.roots;
    if(!hist||now-(cache.at||0)>=DISCOVERY_TTL_MS){
      hist=scanHistoricalRootsReadOnly(tasksFile,desktopDir);
      if(cache){cache.roots=hist;cache.at=now;}
    }
    for(const [key,info] of hist){
      if(byKey.has(key))continue;
      if(!isAllowedByConfig(info.root,allowDirs))continue;
      byKey.set(key,{root:info.root,alias:null,archived:false,updated:info.updated||0,source:'history'});
    }
  }
  return [...byKey.values()].sort((a,b)=>Number(a.archived)-Number(b.archived)||(b.updated-a.updated));
}

// Only the label shown next to a chat needs this. Write paths validate Git again.
function displayKind(root,cache){
  const kinds=cache.kinds??=new Map(),prev=kinds.get(root);
  if(prev&&Date.now()-prev.at<5000)return prev.kind;
  const kind=repositoryKind(root);
  if(kinds.size>=100)kinds.delete(kinds.keys().next().value);
  kinds.set(root,{kind,at:Date.now()});
  return kind;
}

function resolveAuthorizedProject(pid,inventoryRoot,tasksFile,desktopDir,cache){
  const all=collectAuthorizedProjects(inventoryRoot,tasksFile,desktopDir,cache);
  if(!pid&&inventoryRoot){
    const key=normPathKey(inventoryRoot);
    const entry=all.find(p=>normPathKey(p.root)===key);
    return {
      id:projectId(inventoryRoot),
      root:inventoryRoot,
      name:entry?.alias||basename(inventoryRoot),
      get kind(){return displayKind(inventoryRoot,cache);},
      isSpace:false
    };
  }
  if(!pid)return null;
  const entry=all.find(p=>projectId(p.root)===pid);
  if(entry){
    return {
      id:pid,
      root:entry.root,
      name:entry.alias||basename(entry.root),
      get kind(){return displayKind(entry.root,cache);},
      isSpace:false
    };
  }
  const space=findSpace(pid);
  if(space&&!space.archived){
    return {
      id:space.id,
      root:space.root,
      name:space.name,
      kind:'free',
      isSpace:true,
      space
    };
  }
  return null;
}

function lightweightWatchSummary(root){
  let watches=[];
  try{watches=watchList(root);}catch{}
  const items=watches.map(w=>({
    id:w.id,
    runId:w.id,
    chatId:w.id,
    root,
    lead:w.digest?.lead||'workspace',
    mode:w.digest?.mode||null,
    status:w.active?'running':w.health==='done'?'done':'idle',
    checkedAt:w.checkedAt,
    watch:w
  }));
  const agg=aggregateWatchStatus(items);
  return {
    items,
    status:agg.status,
    mood:agg.mood,
    label:agg.label,
    severity:agg.severity,
    badgeCount:agg.badgeCount,
    counts:agg.counts,
    noticeCounts:watchNoticeCounts(watches),
    leads:agg.leads,
    pendingDecisions:agg.items.filter(i=>i.status==='needs-decision').map(i=>({
      runId:i.runId,
      chatId:i.chatId,
      lead:i.lead,
      root,
      updatedAt:i.updatedAt,
      summary:i.guardReason||i.title||'等待决策'
    })),
    tokenCost:0
  };
}

const OPEN_CLIENT_LEADS=new Set(['codex','antigravity','deepseek','workbuddy','claude','kimi','opencode']);

function findDesktopClientExecutable(lead,runtime){
  const local=process.env.LOCALAPPDATA||join(homedir(),'AppData','Local');
  const pf=process.env.ProgramFiles||'C:\\Program Files';
  const pf86=process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)';
  const clientInfo=runtime?.client?.(lead);
  const candidates=[];
  if(lead==='claude'||lead==='kimi'||lead==='opencode'){
    const claude=lead==='claude'&&clientInfo?.kind==='claude';
    if(!clientInfo?.available||!clientInfo.command||!claude&&clientInfo.args?.at(-1)!=='acp')return;
    const cli=[clientInfo.command,...(claude?clientInfo.args:clientInfo.args.slice(0,-1))];
    if(process.platform==='win32'){
      const terminal=join(local,'Microsoft','WindowsApps','wt.exe');
      if(!existsSync(terminal)||cli.some(s=>/[;\r\n]/.test(s)))return;
      return {command:terminal,args:['-w','new','new-tab','-d','.',...cli]};
    }
    if(process.platform==='linux'&&existsSync('/usr/bin/x-terminal-emulator'))return {command:'/usr/bin/x-terminal-emulator',args:['-e',...cli]};
    return;
  }
  if(process.platform==='win32'){
    if(lead==='deepseek'){
      if(clientInfo?.electronNode&&clientInfo.command)candidates.push(clientInfo.command);
      candidates.push(
        join(local,'Programs','DeepSeek Harness','DeepSeek Harness.exe'),
        join(pf,'DeepSeek Harness','DeepSeek Harness.exe')
      );
    }else if(lead==='antigravity'){
      candidates.push(
        join(local,'Programs','Antigravity','Antigravity.exe'),
        join(local,'Programs','Google Antigravity','Antigravity.exe'),
        join(pf,'Antigravity','Antigravity.exe'),
        join(pf86,'Antigravity','Antigravity.exe')
      );
    }else if(lead==='codex'){
      candidates.push(
        join(local,'Programs','Codex','Codex.exe'),
        join(local,'Microsoft','WindowsApps','Codex.exe'),
        join(pf,'Codex','Codex.exe')
      );
    }else if(lead==='workbuddy'){
      candidates.push(
        join(local,'Programs','WorkBuddy','WorkBuddy.exe'),
        join(local,'Programs','Tencent','WorkBuddy','WorkBuddy.exe'),
        join(pf,'WorkBuddy','WorkBuddy.exe')
      );
    }
    const exe=candidates.find(p=>p&&existsSync(p));
    if(!exe)return null;
    const args=(lead==='antigravity'||lead==='workbuddy')?['__ROOT__']:[];
    return {command:exe,args};
  }
  if(process.platform==='darwin'){
    const appNames={codex:'Codex',antigravity:'Antigravity',deepseek:'DeepSeek Harness',workbuddy:'WorkBuddy'};
    const appPath=`/Applications/${appNames[lead]}.app`;
    if(existsSync(appPath))return {command:'/usr/bin/open',args:['-a',appPath,'__ROOT__']};
  }
  return null;
}

function launchDesktopClient(lead,root,runtime){
  const spec=findDesktopClientExecutable(lead,runtime);
  if(!spec)return {launched:false,reason:'not_installed'};
  const args=spec.args.map(a=>a==='__ROOT__'?root:a).filter(Boolean);
  return new Promise((resolve,reject)=>{
    const child=spawn(spec.command,args,{env:clientEnvironment(),cwd:root,shell:false,detached:true,stdio:'ignore',windowsHide:false});
    const timer=setTimeout(()=>{child.unref();resolve({launched:true});},400);
    child.once('error',err=>{clearTimeout(timer);reject(err);});
    child.once('exit',code=>{
      clearTimeout(timer);
      if(code===0||code===null)resolve({launched:true});
      else reject(Error(`客户端退出码 ${code}`));
    });
  });
}

export async function serve(runtime,file=':memory:',code,lead,onSave,inventoryRoot,desktopDir,{adminKey,onClose,phoneOptions,hubMode=false,tasksFile:hubTasksFileOpt,narrativeGenerator,replyRunner,openClient}={}) {
  if(lead&&!runtime.list.some(p=>p.id===lead))throw Error('指定的主控不可用 · '+lead);
  // Internal schedulers keep the original exclusive owner lifecycle. A project
  // browser only leases the local scheduler for a job it actually starts.
  // Hub browsing is read-only. Only explicit project actions lease a writer.
  const scoped=!hubMode&&!!inventoryRoot&&file!==':memory:';
  const db=hubMode?{list:()=>[],read:()=>null,close(){}}:(scoped?workspaceHistory(file,inventoryRoot,runtime.scrub):store(file));
  const readOnlyTasksFile=hubTasksFileOpt||(file!==':memory:'?file:(process.env.SWARM_DB||fileURLToPath(new URL('../.swarm-local/tasks.sqlite',import.meta.url))));
  const readOnlyDesktopDir=desktopDir||(hubTasksFileOpt||process.env.SWARM_DB?null:fileURLToPath(new URL('../.swarm-local/',import.meta.url)));
  const projectHistory=hubChatReader(readOnlyTasksFile,readOnlyDesktopDir,runtime.scrub);
  const sseSubs=new Map();
  const discoveryCache={at:0,roots:null};
  const remoteUrls=remoteSuggestionsReader();
  const authorizedProjects=()=>collectAuthorizedProjects(inventoryRoot,readOnlyTasksFile,readOnlyDesktopDir,discoveryCache);
  const resolveHubProj=pid=>resolveAuthorizedProject(pid,inventoryRoot,readOnlyTasksFile,readOnlyDesktopDir,discoveryCache);
  async function searchHub({query,scopes,sources,limit,projectId:pid},json){
    const proj=pid?resolveHubProj(pid):null;
    if(pid&&!proj)return json({error:'项目不存在或未授权'},404);
    const result=await runGlobalSearch({
      query:query||'',scopes:Array.isArray(scopes)&&scopes.length?scopes:undefined,
      sources:proj?[]:Array.isArray(sources)?sources:undefined,limit,
      authorizedProjects:authorizedProjects(),
      ...(proj?{allowedRoots:proj.isSpace?[]:[proj.root],allowedSpaces:proj.isSpace?[proj.id]:[]}:{}),
      nativeMcp:false,swarmLocalDir:readOnlyDesktopDir,tasksDbPath:readOnlyTasksFile
    });
    return json(result);
  }
  let quotaCache=null;
  async function readHubQuotas(force=false){
    const now=Date.now();
    if(!force&&quotaCache&&(now-quotaCache.updatedAt)<QUOTA_TTL_MS){
      return {cached:true,updatedAt:quotaCache.updatedAt,ttlMs:QUOTA_TTL_MS,items:quotaCache.items};
    }
    const items=[];
    if(typeof runtime.readQuota==='function'){
      let map={};
      try{
        const res=await runtime.readQuota(QUOTA_CLIENTS,force);
        if(res&&typeof res==='object')map=res;
      }catch(e){
        const msg=runtime.scrub(e?.message||'额度暂不可用，请检查客户端登录状态',120);
        for(const id of QUOTA_CLIENTS){
          items.push({client:id,label:QUOTA_LABELS[id]||id,ok:false,stale:false,plan:null,windows:[],balances:[],updatedAt:null,error:msg,summary:msg});
        }
        quotaCache={updatedAt:now,items};
        return {cached:false,updatedAt:now,ttlMs:QUOTA_TTL_MS,items};
      }
      for(const id of QUOTA_CLIENTS){
        const entry=map[id];
        const windows=Array.isArray(entry?.windows)?entry.windows:[];
        const balances=Array.isArray(entry?.balances)?entry.balances:[];
        const stats=id==='opencode'?entry?.stats:null;
        const hasData=windows.length>0||balances.length>0||Boolean(entry?.plan||stats||entry?.noLimits);
        const error=typeof entry?.error==='string'&&entry.error?runtime.scrub(entry.error,120):(!hasData?'额度暂不可用，请检查客户端登录状态':null);
        items.push({
          client:id,
          label:QUOTA_LABELS[id]||id,
          ok:hasData&&!entry?.error,
          stale:Boolean(entry?.stale),
          plan:typeof entry?.plan==='string'&&entry.plan?entry.plan:null,
          windows,
          balances,
          ...(stats&&{stats}),
          ...(entry?.noLimits&&{noLimits:true}),
          updatedAt:Number.isFinite(entry?.updatedAt)?entry.updatedAt:null,
          error,
          summary:formatQuotaSummary(entry||{error})
        });
      }
    }else{
      for(const id of QUOTA_CLIENTS){
        const avail=runtime.list.some(p=>p.id===id);
        const msg=avail?'额度查询未启用':'未检测到客户端';
        items.push({client:id,label:QUOTA_LABELS[id]||id,ok:false,stale:false,plan:null,windows:[],balances:[],updatedAt:null,error:msg,summary:msg});
      }
    }
    quotaCache={updatedAt:now,items};
    return {cached:false,updatedAt:now,ttlMs:QUOTA_TTL_MS,items};
  }
  const desktop=desktopHistory(desktopDir,inventoryRoot);
  const index=scoped&&desktop?historyIndex(desktopDir,inventoryRoot,()=>{
    for(const res of clients)res.write('data: history\n\n');
  }):null;
  const repository=repositorySnapshot(inventoryRoot||code?.root);
  let selectedRepository;
  function repositoryFor(root){
    if(!root||root===inventoryRoot)return repository;
    if(selectedRepository?.root!==root)selectedRepository={root,view:repositorySnapshot(root)};
    return selectedRepository.view;
  }
  function history(root=inventoryRoot){
    const remote=!!root&&(hubMode||root!==inventoryRoot);
    const scopedHistory=remote||scoped;
    const source=remote?workspaceHistory(readOnlyTasksFile,root,runtime.scrub):db;
    const native=remote?desktopHistory(readOnlyDesktopDir,root):desktop;
    const local=source.list();
    if(root){
      const titles=new Map();
      for(const row of local){
        if(!scopedHistory){
          const sessionId=source.read(row.id)?.run?.sessionId;
          if(isWorkspaceSession(sessionId))row.sessionId=sessionId;
        }
        if(isWorkspaceSession(row.sessionId))titles.set(row.sessionId,row.title);
      }
      if(titles.size){
        for(const row of local)if(titles.has(row.sessionId))row.workspaceTitle=titles.get(row.sessionId);
        aggregate(local);
      }
    }
    const ids=new Set(local.map(t=>t.id));
    const rows=native?local.concat((!remote&&index?index.projectRows(native.list()):native.list()).filter(t=>!ids.has(t.id))):local;
    if(scopedHistory||native)rows.sort((a,b)=>(b.activity||b.end||b.start)-(a.activity||a.end||a.start));
    if(!root||!rows.length)return rows;
    const executions=new Map(rows.map(t=>[t.id,t.executionId]));
    for(const row of rows)delete row.executionId;
    try{
      const watches=new Map(watchList(root,executions).map(({id,...watch})=>[id,watch]));
      for(const row of rows)if(watches.has(row.id))row.watch=watches.get(row.id);
      if(scopedHistory){
        const disabled=disabledWorkspaceChats();
        for(const row of local)if(isWorkspaceSession(row.sessionId))row.autoWatch=!disabled.has(row.sessionId);
      }
    }catch{/* An unavailable Watch database must not hide project history. */}
    return rows;
  }
  let origin,closing=false,lastAccess=Date.now(),pageLoads=0;
  const clients=new Set();
  const emit=(pid,message)=>{
    for(const sub of sseSubs.values()){
      if(sub.scope==='workspace'||!sub.projectId||sub.projectId===pid)sub.res.write('data: '+message+'\n\n');
    }
  };
  const localRunner=hubMode?null:projectRunner({runtime,file,inventoryRoot,db,desktop,scoped,code,
    onSave(state){onSave?.(state);emit(inventoryRoot?projectId(inventoryRoot):null,state.run.sequence);}});
  const initial=localRunner?.initial;
  const currentSpace=()=>localRunner.currentSpace();
  // All projects share the installation's scheduler lock. Retain at most
  // one delegated runner, and never create a writer on a read-only visit.
  let delegated=null;
  const active=()=>!!(localRunner?.active()||delegated?.runner.active());
  const runnerFor=root=>root===inventoryRoot?localRunner:(delegated?.root===root?delegated.runner:null);
  function delegate(proj){
    if(delegated?.root===proj.root&&delegated.runner.active())return delegated.runner;
    if(active())throw Error('已有任务运行，请先结束当前批次');
    const root=proj.root;
    const runner=projectRunner({runtime,file:readOnlyTasksFile,inventoryRoot:root,scoped:true,
      db:workspaceHistory(readOnlyTasksFile,root,runtime.scrub),desktop:desktopHistory(readOnlyDesktopDir,root),
      onSave(state){onSave?.(state);emit(proj.id,state.run.sequence);}});
    delegated={root,runner};
    return runner;
  }
  const allRoots=()=>[...authorizedProjects().map(p=>p.root),...spaces().filter(s=>!s.archived).map(s=>s.root)];
  function batchSource(id,pid,{includeArchive=false}={}){
    if(!UUID_RE.test(id))return;
    const roots=pid?[resolveHubProj(pid)?.root].filter(Boolean):allRoots();
    for(const root of roots){
      const hit=readHubProjectEntry(root,id,readOnlyTasksFile,readOnlyDesktopDir);
      if(hit?.sourceFile&&(includeArchive||!hit.entry.archive))return {...hit,root};
    }
  }
  const lookup=id=>hubMode?batchSource(id)?.entry:localRunner.lookup(id);
  const mobileLookup=id=>{
    if(id){
      if(!hubMode){
        const localHit=localRunner.lookup(id,{includeArchive:true});
        if(localHit)return localHit;
      }
      return batchSource(id,null,{includeArchive:true})?.entry;
    }
    return localRunner?.snapshot?.()||delegated?.runner.snapshot?.()||null;
  };
  function decide(id,data,pid){
    if(!hubMode&&(!pid||pid===projectId(inventoryRoot||'')))return localRunner.decide(id,data);
    const hit=batchSource(id,pid);
    if(!hit)throw Error('批次不存在或未授权');
    const runner=runnerFor(hit.root);
    if(runner?.current?.run.id===id)return runner.decide(id,data);
    postDecision(hit.sourceFile,hit.entry.run,data);
  }
  const mobile=sharing(mobileLookup,runtime.scrub,{...phoneOptions,decide});
  let publishing=false;
  const prefix='/'+randomBytes(24).toString('hex')+'/';
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
    let streaming=false;
    const json=(data,status=200)=>{
      if(streaming)return res.end(JSON.stringify({result:data,status})+'\n');
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    if('http://'+req.headers.host!==origin)return json({},403);
    // Separate process capability for the local launcher. Never exposed to
    // the browser, never accepted with an Origin, never part of the page URL.
    if(adminKey&&req.method==='POST'&&req.url.startsWith('/admin/')){
      if(req.headers.origin!==undefined||req.headers['x-hivantoji-admin']!=='1'||
        req.headers.authorization!=='Bearer '+adminKey)return json({},403);
      if(req.url==='/admin/status')return json({active:active()||publishing||mobile.enabled,clients:clients.size,pageLoads,url:origin+prefix});
      if(req.url==='/admin/stop'){
        if(active()||publishing||mobile.enabled)return json({active:true},409);
        res.once('finish',()=>void close());
        return json({stopped:true});
      }
      return json({},404);
    }
    if (closing||!req.url.startsWith(prefix) ||
        (req.headers.origin && req.headers.origin!==origin)) return json({},403);
    lastAccess=Date.now();
    const [route,query]=req.url.slice(prefix.length).split('?');
    const selected=new URLSearchParams(query).get('id');
    try {
      if (req.method==='GET') {
        if (pages.has(route)) {
          if(route===''&&req.method==='GET')pageLoads++;
          const type=route.endsWith('.js')?'text/javascript':route.endsWith('.css')?'text/css':'text/html';
          res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});
          return res.end(pages.get(route));
        }
        if(route==='worktrees'){
          const wtParams=new URLSearchParams(query);
          const targetRoot=wtParams.get('projectId')?resolveHubProj(wtParams.get('projectId'))?.root:inventoryRoot;
          if(targetRoot&&workspaceFor(targetRoot).kind==='git'){
            const {inventory}=await import('./inventory.mjs');
            try{return json(await inventory(targetRoot,{compact:true}));}
            catch{return json({error:'无法读取 Git 工作树，请检查启动目录和 Git 版本。'},422);}
          }
          if(hubMode)return json({error:'项目不存在或不是 Git 仓库'},404);
        }
        if(route==='mobile'&&(inventoryRoot||hubMode))return json(mobile.info());
        if(route==='panel/mobile'&&(inventoryRoot||hubMode)&&req.headers['x-swarm-view']==='1')return json(mobile.info());
        if(route==='inventory-enabled'){
          const ieParams=new URLSearchParams(query);
          const targetRoot=ieParams.get('projectId')?resolveHubProj(ieParams.get('projectId'))?.root:inventoryRoot;
          return json(!!(targetRoot&&workspaceFor(targetRoot).kind==='git'));
        }
        if(route==='space'){
          const spParams=new URLSearchParams(query);
          const spId=spParams.get('projectId')||spParams.get('spaceId');
          if(spId){
            const proj=resolveHubProj(spId);
            if(!proj)return json({error:'空间或项目不存在或未授权'},404);
            return json(spaceView(workspaceFor(proj.root,undefined,proj.kind)));
          }
          if(initial)return json(spaceView(currentSpace()));
        }
        if(route==='workspace'){
          const wsParams=new URLSearchParams(query);
          const wsPid=wsParams.get('projectId');
          if(wsPid){
            const proj=resolveHubProj(wsPid);
            if(!proj)return json({error:'项目不存在或未授权'},404);
            const ws=workspaceFor(proj.root,undefined,proj.kind);
            return json({...workspaceInfo(ws),mode:'project',hub:true,watchAvailable:true,
              free:proj.isSpace?proj.id:undefined,projectId:proj.id,sharing:mobile.enabled});
          }
          return json(initial?{...workspaceInfo(currentSpace()),mode:'project',hub:true,watchAvailable:scoped,
            free:initial.kind==='free'?initial.id:undefined,projectId:projectId(inventoryRoot),sharing:mobile.enabled,index:index?.status()}:
            (hubMode?{mode:'hub',hub:true,name:'Workspace',kind:'hub',watchAvailable:false,sharing:mobile.enabled}:{}));
        }
        if(route==='update'&&(inventoryRoot||hubMode))return json({...desktopStatus(),
          ...(/^v\d+\.\d+\.\d+$/.test(process.env.HIVANTOJI_PREVIEW)&&{preview:process.env.HIVANTOJI_PREVIEW})});
        if(route==='hub/settings'){
          const cfg=readHubConfig();
          return json({
            config:{
              clients:Array.isArray(cfg.clients)?cfg.clients:[],
              allowDirs:Array.isArray(cfg.allowDirs)?cfg.allowDirs:[],
              scope:Array.isArray(cfg.scope)?cfg.scope:[],
              maxMembers:cfg.maxMembers??4,
              autoOpen:cfg.autoOpen??true
            },
            sources:Array.isArray(cfg.sources)?cfg.sources:[],
            update:desktopStatus()
          });
        }
        if (route==='providers') return json(runtime.list);
        if(route==='lead')return json(lead||code?.plan.team[0].id||null);
        if (route==='code-plan') return json(code?{
          root:code.root,goal:code.plan.goal,files:code.plan.scope||code.plan.files,change:code.plan.change,
          limits:code.plan.scope?bounds(code.plan):{min:2,max:2},
          providers:code.plan.team.map(p=>p.id)
        }:null);
        if (route==='events') {
          const params=new URLSearchParams(query);
          const clientId=randomBytes(12).toString('hex');
          const subScope=params.get('scope')===(hubMode?'workspace':'project')?params.get('scope'):(params.get('scope')||(hubMode?'workspace':'project'));
          const subProjectId=params.get('projectId')||(inventoryRoot?projectId(inventoryRoot):null);
          res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'});
          res.write(': connected\n\n');
          res.write('event: ready\ndata: '+JSON.stringify({clientId,scope:subScope,projectId:subProjectId})+'\n\n');
          clients.add(res);
          sseSubs.set(clientId,{res,scope:subScope,projectId:subProjectId});
          res.on('close',()=>{clients.delete(res);sseSubs.delete(clientId);});
          return;
        }
        // --- Hub Read-Only Endpoints (zero .owner.sqlite lock acquisition) ---
        if(route==='hub/skeleton'){
          const started=Date.now();
          const entries=authorizedProjects();
          const freeSpaces=spaces();
          const tier1=buildAutoMergedProjects({projects:entries,spaces:freeSpaces});
          const groups=listGroups(entries);
          const pendingDecisions=[];
          const watches=new Map();
          function cardWatch(root,pid,name){
            const bunny=lightweightWatchSummary(root);
            watches.set(root,bunny.items);
            for(const d of bunny.pendingDecisions)pendingDecisions.push({...d,projectId:pid,projectName:name});
            return bunny;
          }
          const projectCards=entries.map(p=>{
            const pid=projectId(p.root);
            const bunny=cardWatch(p.root,pid,p.alias||basename(p.root));
            return {
              id:pid,
              root:p.root,
              name:p.alias||basename(p.root),
              kind:existsSync(join(p.root,'.git'))?'git':'folder',
              archived:!!p.archived,
              updated:Number(p.updated)||0,
              bunny:{
                status:bunny.status,
                mood:bunny.mood,
                label:bunny.label,
                severity:bunny.severity,
                badgeCount:bunny.badgeCount,
                counts:bunny.counts,
                noticeCounts:bunny.noticeCounts,
                leads:Object.keys(bunny.leads),
                tokenCost:0
              }
            };
          });
          const spaceCards=freeSpaces.filter(s=>!s.archived).map(s=>{
            const b=cardWatch(s.root,s.id,s.name);
            return {id:s.id,spaceId:s.id,root:s.root,name:s.name,kind:'free',policy:s.policy,target:s.target,
              archived:false,updated:Number(s.updated)||0,
              bunny:{status:b.status,mood:b.mood,label:b.label,severity:b.severity,badgeCount:b.badgeCount,counts:b.counts,noticeCounts:b.noticeCounts,leads:Object.keys(b.leads),tokenCost:0}};
          });
          const groupCards=groups.map(g=>{
            const watchItems=g.members.flatMap(m=>watches.get(m.type==='project'?m.key:m.root)||[]);
            const agg=aggregateWatchStatus(watchItems);
            return {
              ...g,
              bunny:{status:agg.status,mood:agg.mood,label:agg.label,severity:agg.severity,badgeCount:agg.badgeCount,counts:agg.counts,leads:Object.keys(agg.leads),tokenCost:0}
            };
          });
          const cfg=readHubConfig();
          const enabledSources=(cfg.sources||[]).filter(s=>s.enabled!==false).length;
          return json({
            mode:hubMode?'hub':'project',
            currentProjectId:inventoryRoot?projectId(inventoryRoot):null,
            projects:projectCards,
            tier1,
            groups:groupCards,
            spaces:spaceCards,
            pendingDecisions,
            quotas:quotaCache?{cached:true,updatedAt:quotaCache.updatedAt,ttlMs:QUOTA_TTL_MS,items:quotaCache.items}:{cached:false,updatedAt:null,ttlMs:QUOTA_TTL_MS,items:[]},
            sourcesCount:enabledSources,
            tookMs:Date.now()-started
          });
        }
        if(route==='hub/suggestions'){
          const entries=authorizedProjects();
          const gitRemoteUrls=await remoteUrls(entries);
          return json({suggestions:detectGroupSuggestions({projects:entries,groups:listGroups(entries),gitRemoteUrls})});
        }
        if(route==='hub/quotas'){
          const force=new URLSearchParams(query).get('force')==='1';
          return json(await readHubQuotas(force));
        }
        if(route==='hub/sources'){
          const cfg=readHubConfig();
          return json({sources:Array.isArray(cfg.sources)?cfg.sources:[]});
        }
        if(route==='hub/search'){
          const params=new URLSearchParams(query);
          return await searchHub({query:params.get('q'),scopes:params.get('scopes')?.split(',').filter(Boolean),
            sources:params.get('sources')?.split(',').filter(Boolean),limit:params.get('limit'),projectId:params.get('projectId')},json);
        }
        if(route==='hub/project-chats'){
          const params=new URLSearchParams(query);
          const proj=resolveHubProj(params.get('projectId'));
          if(!proj)return json({error:'项目不存在或未授权'},404);
          const leadFilter=params.get('lead')||'all';
          const originFilter=params.get('origin')||'all';
          const offset=Math.max(0,Number.parseInt(params.get('offset')||'0',10)||0);
          const limit=Math.max(1,Math.min(100,Number.parseInt(params.get('limit')||'20',10)||20));
          const q=(params.get('q')||'').trim().toLowerCase();
          const history=projectHistory(proj.root);
          let allChats=history.chats??=normalizeProjectChats(history.rows);
          if(leadFilter&&leadFilter!=='all')allChats=allChats.filter(c=>c.lead===normalizeLead(leadFilter));
          if(originFilter&&originFilter!=='all')allChats=allChats.filter(c=>c.origin===originFilter);
          const runId=params.get('runId'),chatId=params.get('chatId');
          if(runId)allChats=allChats.filter(c=>c.batches.some(b=>b.id===runId));
          if(chatId)allChats=allChats.filter(c=>c.chatId===chatId);
          if(q){
            allChats=allChats.filter(c=>[c.chatId,c.title,c.lead,c.leadLabel,c.originLabel,...c.batches.flatMap(b=>[b.title,b.id])].join(' ').toLowerCase().includes(q));
          }
          const total=allChats.length;
          const pageChats=withWatchFlowers(proj.root,allChats.slice(offset,offset+limit),history.rows);
          return json({
            projectId:proj.id,
            projectName:proj.name,
            root:proj.root,
            kind:proj.kind,
            isSpace:proj.isSpace,
            total,
            offset,
            limit,
            hasMore:offset+pageChats.length<total,
            chats:pageChats
          });
        }
        if(route==='hub/project-bunny'){
          const params=new URLSearchParams(query);
          const groupId=params.get('groupId');
          let target;
          if(groupId){
            target=getGroup(groupId,authorizedProjects());
            if(!target)return json({error:'逻辑项目组不存在'},404);
          }else{
            const proj=resolveHubProj(params.get('projectId'));
            if(!proj)return json({error:'项目不存在或未授权'},404);
            target={id:proj.id,name:proj.name,roots:[proj.root],spaceIds:proj.isSpace?[proj.id]:[]};
          }
          const opts={tasksFile:readOnlyTasksFile,desktopDir:readOnlyDesktopDir};
          const briefing=getProjectBriefing(target,opts);
          const bunny={project:briefing.project,...briefing.bunny};
          return json({bunny,briefing});
        }
        if(route==='hub/chat-stream'){
          const params=new URLSearchParams(query);
          const proj=resolveHubProj(params.get('projectId'));
          if(!proj)return json({error:'项目不存在或未授权'},404);
          const chatId=params.get('chatId');
          if(!chatId)return json({error:'缺少 chatId'},400);
          const originParam=params.get('origin')||undefined;
          const leadParam=params.get('lead')||undefined;
          const nativeSessionId=params.get('nativeSessionId')||undefined;
          const limit=Math.max(1,Math.min(500,Number.parseInt(params.get('limit')||'200',10)||200));
          const projRows=projectHistory(proj.root).rows;
          const chatBatches=projRows.filter(r=>r.sessionId===chatId||`${r.origin}:${r.lead}:${r.id}`===chatId||r.id===chatId);
          const stream=await readChatStream({
            root:proj.root,
            chatId,
            origin:originParam,
            lead:leadParam,
            nativeSessionId,
            limit,
            batches:chatBatches
          });
          return json(stream);
        }
        if(route==='history'){
          const pid=new URLSearchParams(query).get('projectId');
          if(!pid)return json(history());
          const proj=resolveHubProj(pid);
          return proj?json(history(proj.root)):json({error:'项目不存在或未授权'},404);
        }
        const queryParams=new URLSearchParams(query);
        const queryProjectId=queryParams.get('projectId');
        let local=null,remote=null,entryRoot=inventoryRoot;
        if(queryProjectId&&(hubMode||queryProjectId!==(inventoryRoot?projectId(inventoryRoot):null))){
          const hubProj=resolveHubProj(queryProjectId);
          if(hubProj&&selected){
            const hit=readHubProjectEntry(hubProj.root,selected,readOnlyTasksFile,readOnlyDesktopDir);
            if(hit){
              entryRoot=hubProj.root;
              if(hit.remote)remote=hit.entry;
              else local=hit.entry;
            }
          }
        }else if(hubMode&&selected){
          // Embedded panel iframe calls panel/outcome?id=<batchId> without projectId:
          // resolve strictly across authorized projects & active free spaces (read-only, zero lock).
          const authRoots=[
            ...collectAuthorizedProjects(inventoryRoot,readOnlyTasksFile,readOnlyDesktopDir,discoveryCache).map(p=>p.root),
            ...spaces().filter(s=>!s.archived).map(s=>s.root)
          ];
          for(const r of authRoots){
            const hit=readHubProjectEntry(r,selected,readOnlyTasksFile,readOnlyDesktopDir);
            if(hit){
              entryRoot=r;
              if(hit.remote)remote=hit.entry;
              else local=hit.entry;
              break;
            }
          }
        }else{
          const localId=selected||localRunner?.current?.run.id||db.latest?.();
          local=localId?db.read(localId):null;
          remote=selected&&!local?desktop?.read(selected):null;
        }
        const entry=local||remote;
        const view=entry?.run;
        const watch=watchForRun(entryRoot,view,route==='status');
        if(route==='metrics')return view?json(summarize(view)):json({error:'没有可导出的批次'},404);
        if(route==='panel/quota'&&req.headers['x-swarm-view']==='1'){
          if(!entry||entry.archive)return json({});
          return json(await quotasFor({resources:resources(entry)},runtime.readQuota,
            new URLSearchParams(query).get('force')==='1'));
        }
        if (route==='panel/decision' && req.headers['x-swarm-view']==='1') {
          const g=entry?.run?.guard;
          if (!entry||!g||entry.run.status!=='running') return json({pending:[]});
          return json({id:entry.run.id,epoch:g.epoch,pause:g.held?null:g.pause,held:!!g.held,pending:g.pending||[]});
        }
        if (route==='panel/outcome' && req.headers['x-swarm-view']==='1') {
          if (!entry) return json({error:'没有匹配的批次'},404);
          return json(buildOutcome(entry,{raw:new URLSearchParams(query).get('raw')==='1',scrub:runtime.scrub}));
        }
        if (route==='panel/state' && req.headers['x-swarm-view']==='1') {
          if (!view) return json({runs:[]});
          const {result,...run}=remote?progress(remote):view;
          if(watch)run.watch=watch;
          run.repository=await repositoryFor(entryRoot).refresh();
          if(!remote&&!entry.archive&&run.kind!=='code')run.resources=resources(entry);
          if(!remote&&run.kind==='code'){
            const safe=progress(entry);
            const scrubSha=text=>typeof text==='string'?text
              .replace(/^(集成分支 swarm\/[a-f0-9]{12}) · [a-f0-9]{40,64}$/,'$1')
              .replace(/^((?:依赖)?交付) [a-f0-9]{40,64}$/,'$1')
              .replace(/^(测试(?:通过|失败)) · [a-f0-9]{40,64}$/,'$1')
              .replace(/ @ [a-f0-9]{40,64}\b/g,'')
              .replace(/\b[a-f0-9]{40,64}\b/g,'')
              .replace(/\s+·\s*$/,'')
              .trim():text;
            Object.assign(run,{resources:safe.resources,worktrees:safe.worktrees,acceptance:safe.acceptance,pendingJobs:safe.pendingJobs,
              rejections:safe.rejections,reassignments:safe.reassignments,
              events:run.events.map((e,i)=>safe.events[i]?.rejection||safe.events[i]?.text==='复用原集成分支'?safe.events[i]:{...e,text:scrubSha(e.text)}),
              stages:(run.stages||[]).map(s=>({...s,label:scrubSha(s.label)}))});
            run.plans=taskMaps(run);
          }
          if(run.status==='paused')run.status='stop';
          run.delivery=workspaceDelivery(entry);
          return json({runs:[run]});
        }
        if (route==='status') {
          const {id,status='idle',result='',sessions={}}=view||{};
          const record=entry;
          const isCode=record?.kind==='code';
          const safe=isCode?progress(record):null;
          const statusRoot=entryRoot||inventoryRoot;
          const runner=runnerFor(statusRoot);
          const current=runner?.current;
          const delegatedProject=!!statusRoot&&(hubMode||statusRoot!==inventoryRoot);
          const watchAvailable=!!(statusRoot&&record&&!record.archive&&(delegatedProject||(record.root===inventoryRoot&&(remote||file!==':memory:')))&&(status==='running'||watch));
          const conversationWatch=!!(view&&(isWorkspaceSession(view.sessionId)||sessionFields(view).sessionId));
          const diagnostics=isCode&&statusRoot?{reviewable:reviewable(record,statusRoot),acceptance:safe.acceptance,rejections:safe.rejections,reassignments:safe.reassignments}:{};
          const checks=isCode?record.checks.map(({sha,test,review})=>({
            sha,passed:test.passed,contractPassed:test.acceptance?.passed,approved:review?.approved,suites:safeSuites(test.suites)
          })):[];
          if(remote)return json({id,status,guard:view?.guard,routing:view?.routing,desktop:true,readOnly:true,...diagnostics,watch,watchAvailable,conversationWatch,checks,sessions,worktrees:worktrees(remote),
            result:'桌面对话记录 · 只读 · 请在原对话查看正文或继续任务',running:current?.run.status==='running'});
          const foreignOwner=status==='running'&&(current?.run.status!=='running'||current.run.id!==id);
          const recoverable=(delegatedProject||scoped)&&foreignOwner&&!entry.archive&&!active()&&schedulerIdle(delegatedProject?readOnlyTasksFile:file);
          return json({id,guard:view?.guard,routing:view?.routing,status:entry?.archive?'archive':status,result,sessions,foreignOwner,recoverable,readOnly:!!entry?.archive||foreignOwner||record?.kind==='observation'||isCode&&!runner?.compatible(record),
            graph:view?.graph,pending:isCode?Object.keys(record.pending||{}):[],phase:record?.phase,
            ...diagnostics,watch,watchAvailable,conversationWatch,checks,worktrees:worktrees(record),running:current?.run.status==='running'});
        }
      }
      if(route==='space-input'&&req.method==='POST'&&req.headers.origin===origin&&
         req.headers['content-type']==='application/octet-stream'){
        const spParams=new URLSearchParams(query);
        const spId=spParams.get('projectId')||spParams.get('spaceId');
        let targetSpace=initial?currentSpace():null;
        if(spId){
          const proj=resolveHubProj(spId);
          if(!proj)return json({error:'空间或项目不存在或未授权'},404);
          targetSpace=workspaceFor(proj.root);
        }
        if(!targetSpace)return json({error:'请先选择空间'},400);
        const length=Number(req.headers['content-length']);
        if(length>100*1024*1024)return json({error:'文件超过 100 MiB'},413);
        const payload=length?Buffer.allocUnsafe(length):null;
        const chunks=[];
        let size=0;
        for await (const chunk of req){
          size+=chunk.length;
          if(size>100*1024*1024)return json({error:'文件超过 100 MiB'},413);
          if(payload)chunk.copy(payload,size-chunk.length);
          else chunks.push(chunk);
        }
        if(payload&&size!==length)throw Error('上传未完成');
        const bytes=payload||Buffer.concat(chunks);
        const name=spParams.get('name');
        if(spParams.has('chat')){
          const chat=spParams.get('chat'),root=targetSpace.executionRoot;
          if(!normalizeProjectChats(projectHistory(root).rows).some(c=>c.chatId===chat&&c.origin==='cli'))
            return json({error:'请选择有效对话'},403);
          const {body,mime}=await extractDocument(name,bytes);
          return json(addDocument(projectId(root),chat,name,body,bytes,mime));
        }
        try{return json({file:addInput(targetSpace,name,bytes),storageRoot:targetSpace.root});}
        catch(e){if(e.code==='EEXIST')return json({error:'同名文件已存在'},409);throw e;}
      }
      if (req.method!=='POST' || req.headers.origin!==origin ||
          req.headers['content-type']!=='application/json') return json({},403);
      let body='';
      req.setEncoding('utf8');
      for await (const part of req) {
        body+=part;
        if (body.length>65536) return json({},413);
      }
      const data=JSON.parse(body);
      if(closing)return json({},409);
      if(route==='events/subscribe'){
        const sub=typeof data.clientId==='string'?sseSubs.get(data.clientId):null;
        if(!sub)return json({error:'SSE 连接不存在'},404);
        sub.scope=data.scope==='project'?'project':'workspace';
        sub.projectId=typeof data.projectId==='string'&&data.projectId?data.projectId:null;
        return json({ok:true,clientId:data.clientId,scope:sub.scope,projectId:sub.projectId});
      }
      if(route==='hub/search')return await searchHub(data,json);
      if(route==='hub/groups'){
        const action=data.action;
        if(action==='create')return json({group:createGroup(data.name,Array.isArray(data.members)?data.members:[],authorizedProjects())});
        if(action==='rename')return json({group:renameGroup(data.id,data.name,authorizedProjects())});
        if(action==='add-member')return json({group:addGroupMember(data.id,data.member,authorizedProjects())});
        if(action==='remove-member')return json({group:removeGroupMember(data.id,data.member,authorizedProjects())});
        if(action==='delete')return json(deleteGroup(data.id));
        if(action==='confirm-suggestion')return json({group:confirmSuggestion(data.suggestion,data.name,authorizedProjects())});
        return json({error:'不支持的项目组操作'},400);
      }
      if(route==='hub/projects'){
        const action=data.action;
        if(action==='space-location')return json(spaceLocation(data.path));
        if(action==='create-space'){
          const created=ensureSpace(null,data.name||undefined);
          return json({space:created});
        }
        if(action==='open-folder'){
          if(typeof data.path!=='string'||!data.path.trim())throw Error('请输入本机项目目录绝对路径');
          const res=await manageProject(['open',data.path.trim()],async()=>({}));
          return json({project:{id:projectId(res.root),root:res.root,name:basename(res.root),kind:repositoryKind(res.root)}});
        }
        if(action==='import-git'){
          if(typeof data.path!=='string'||!data.path.trim())throw Error('请输入本机 Git 仓库绝对路径');
          const res=await manageProject(['import',data.path.trim()],async()=>({}));
          return json({project:{id:projectId(res.root),root:res.root,name:basename(res.root),kind:repositoryKind(res.root)}});
        }
        if(action==='create-group'){
          return json({group:createGroup(data.name,Array.isArray(data.members)?data.members:[],authorizedProjects())});
        }
        return json({error:'不支持的项目操作'},400);
      }
      if(route==='hub/sources'){
        const cfg=readHubConfig();
        const currentSources=Array.isArray(cfg.sources)?[...cfg.sources]:[];
        const action=data.action;
        if(action==='upsert'){
          const validated=validateSource(data.source);
          const idx=currentSources.findIndex(s=>s.id===validated.id);
          if(idx>=0)currentSources[idx]=validated;
          else currentSources.push(validated);
          const saved=writeHubConfig({...cfg,sources:currentSources});
          return json({sources:saved.sources||[]});
        }
        if(action==='toggle'){
          const idx=currentSources.findIndex(s=>s.id===data.id);
          if(idx<0)return json({error:'外部源不存在'},404);
          currentSources[idx]={...currentSources[idx],enabled:data.enabled!==false};
          const saved=writeHubConfig({...cfg,sources:currentSources});
          return json({sources:saved.sources||[]});
        }
        if(action==='delete'){
          const next=currentSources.filter(s=>s.id!==data.id);
          const saved=writeHubConfig({...cfg,sources:next});
          return json({sources:saved.sources||[]});
        }
        return json({error:'不支持的外部源操作'},400);
      }
      if(route==='hub/project-bunny/narrative'){
        if(data.explicit!==true&&data.confirmed!==true){
          return json({error:'阶段汇报总结必须由用户显式触发，禁止后台自动调用模型'},400);
        }
        let target;
        if(data.groupId){
          target=getGroup(data.groupId,authorizedProjects());
          if(!target)return json({error:'逻辑项目组不存在'},404);
        }else{
          const proj=resolveHubProj(data.projectId);
          if(!proj)return json({error:'项目不存在或未授权'},404);
          target={id:proj.id,name:proj.name,roots:[proj.root],spaceIds:proj.isSpace?[proj.id]:[]};
        }
        const briefing=getProjectBriefing(target,{tasksFile:readOnlyTasksFile,desktopDir:readOnlyDesktopDir});
        const client=typeof data.client==='string'&&data.client?data.client:
          (runtime.list.length===1?runtime.list[0].id:'local');
        if(!narrativeGenerator&&typeof runtime.turn!=='function'&&
           (typeof runtime.open!=='function'||typeof runtime.probe!=='function'||!runtime.list.some(p=>p.id===client))){
          return json({error:'当前没有可用的本机客户端来生成自然语言阶段总结'},503);
        }
        const generator=narrativeGenerator||(prompt=>runTextTurn(runtime,{id:client},prompt.system+'\n\n'+prompt.user,45000));
        try{
          const summary=await generateNarrativeSummary(briefing,{explicit:true,client,language:data.language||'zh-CN',generate:generator});
          return json(summary);
        }catch(err){
          return json({error:runtime.scrub(err?.message||'生成阶段汇报失败',240)},502);
        }
      }
      // Require a real conversation from this project's server-side history.
      // Never accept a root, file path or a grant from the reply payload.
      if(route==='hub/file-library'){
        const active=spaces().filter(s=>!s.archived);
        const roots=new Map([...authorizedProjects(),...active].map(p=>[projectId(p.root),p]));
        const projects=[...roots].map(([key,p])=>({key,id:active.includes(p)?p.id:key,name:p.alias||p.name||basename(p.root)}));
        if(data.action==='list'){
          const files=[],unavailable=[];
          for(const p of projects){
            try{
              const ws=workspaceFor(roots.get(p.key).root,roots.get(p.key),'folder');
              for(const f of filesOf(ws))files.push({...f,owner:p.key,projects:[p.key]});
            }catch{unavailable.push(p.name);}
          }
          return json({projects,files,documents:directoryDocuments(),unavailable});
        }
        if(data.action==='assign'){
          if(!Array.isArray(data.keys)||data.keys.some(k=>!roots.has(k)))return json({error:'项目已失效'},403);
          return json(assignProjects(data.id,data.keys));
        }
        if(data.action==='delete'){
          const doc=directoryDocuments().find(d=>d.id===data.id);
          if(!doc)throw Error('文件已移除');
          return json(manageDocument(doc.owner,'delete',doc.id));
        }
        if(data.action!=='convert')throw Error('未知文件操作');
      }
      if(route==='hub/file-access'||route==='hub/file-library'){
        const owner=resolveHubProj(data.projectId);
        if(!data.projectId||!owner)return json({error:'无效项目'},403);
        const key=projectId(owner.root);
        const globalFiles=route==='hub/file-library';
        if(data.action==='targets')return json({projects:[{id:data.projectId,key,name:owner.name}]});
        if(data.action==='owned')return json({files:directoryDocuments(key)});
        let grants;
        if(['save','convert'].includes(data.action)){
          if(!Array.isArray(data.grants)||data.grants.length>200)throw Error('授权列表无效');
          grants=data.grants.map(({project,chat})=>{
            if(!globalFiles&&project!==data.projectId)throw Error('只能修改本项目的对话权限');
            if(globalFiles&&chat!=='')throw Error('总控仅分配项目');
            const dest=project&&resolveHubProj(project);
            if(!dest||typeof chat!=='string'||(chat&&!normalizeProjectChats(projectHistory(dest.root).rows).some(c=>c.chatId===chat)))
              throw Error('项目或对话已失效');
            return {project:projectId(dest.root),chat};
          });
        }
        if(data.action==='convert'){
          const ws=workspaceFor(owner.root),file=data.file;
          if(!/^inputs\/[^/]+$/.test(file))throw Error('仅支持资料副本');
          const bytes=readSharedInput(ws,file);
          const name=file.slice(7);
          const {body,mime}=await extractDocument(name,bytes);
          if(!readSharedInput(ws,file).equals(bytes))throw Error('资料已更改，请重新操作');
          const result=addDocument(key,'',name,body,bytes,mime,grants,!globalFiles);
          try{spaceCommand(ws,{action:'remove-input',file});}
          catch(err){manageDocument(key,'delete',result.id);throw err;}
          return json(result);
        }
        return json(manageChatGrants(key,data.action,data.id,grants));
      }
      if(route==='hub/chat-files'){
        const project=resolveHubProj(data.projectId);
        if(!project||!data.projectId||!data.chatId)return json({error:'请先选择对话'},403);
        const history=projectHistory(project.root);
        const chat=(history.chats??=normalizeProjectChats(history.rows)).find(c=>c.chatId===data.chatId);
        if(!chat)return json({error:'此项目没有该对话'},403);
        try{
          if(chat.origin==='native'&&!['skills','skill-names','list','read','download'].includes(data.action))
            return json({error:'桌面原生对话只读'},403);
          if(['skills','skill-names','skill-preview','skill-bind','skill-remove'].includes(data.action)){
            const info=skillsForChat(project.root,projectId(project.root),chat.chatId,data);
            if(chat.origin==='native'&&['skills','skill-names'].includes(data.action)){
              const stream=await readChatStream({root:project.root,chatId:chat.chatId,origin:chat.origin,
                lead:chat.lead,nativeSessionId:chat.nativeSessionId,batches:chat.batches,limit:1});
              info.nativeSkills=stream.nativeSkills||[];
            }
            return json(info);
          }
          return json(chatFiles(projectId(project.root),chat.chatId,data));
        }catch(e){return json({error:e.message},403);}
      }
      if(route==='hub/chat-reply'){
        const proj=resolveHubProj(data.projectId);
        if(!proj)return json({error:'项目不存在或未授权'},404);
        const projRows=projectHistory(proj.root).rows;
        const source=normalizeProjectChats(projRows).find(c=>c.chatId===data.chatId);
        if(!source||source.origin!=='cli'||data.origin==='native'||data.nativeSessionId||data.continuedFromNative)
          return json({error:'桌面原生对话只读，请在原客户端继续'},403);
        const batches=projRows.filter(r=>r.sessionId===data.chatId||`${r.origin}:${r.lead}:${r.id}`===data.chatId||r.id===data.chatId)
          .sort((a,b)=>b.activity-a.activity||b.start-a.start);
        const stream=await readChatStream({
          root:proj.root,
          chatId:data.chatId,
          origin:data.origin,
          lead:data.lead||batches[0]?.lead,
          nativeSessionId:data.nativeSessionId,
          limit:30,
          batches
        });
        const chat={
          chatId:data.chatId,
          sessionId:data.chatId,
          origin:stream.origin,
          lead:stream.lead,
          nativeSessionId:stream.nativeSessionId,
          root:proj.root,
          title:data.title,
          continuedFromNative:data.continuedFromNative,
          batches
        };
        const prepared=prepareChatReply({chat,prompt:data.prompt,stream});
        if(localOnly(prepared.prompt)&&prepared.lead!=='local')return json({error:'仅使用本机模型时，请在工作台选择本机模型作为主控'},400);
        const skills=skillContext(projectId(proj.root),prepared.chatId);
        if(skills.length){
          const original=normalizeProjectChats(projRows).find(c=>c.chatId===prepared.chatId);
          if(!original||original.lead!==prepared.lead)return json({error:'对话与 Skill 绑定不匹配'},403);
        }
        const instructions=skills.map(s=>'[本对话指定的 Skill：'+s.name+']\n'+s.body+'\n[Skill 结束]\n').join('');
        const sourceChat=source;
        let tool;
        try{
          if(sourceChat&&sourceChat.lead===prepared.lead){
            tool=fileTool(projectId(proj.root),prepared.chatId,data.fileIds,prepared.lead==='local');
          }else if(data.fileIds!==undefined)throw Error('此对话无权读取该文件');
        }catch(e){return json({error:e.message},403);}
        const basePrompt=instructions+prepared.effectivePrompt+(tool?.instruction||'');
        let dispatchPrompt=basePrompt,images=[];
        const userRecord=appendCliChatMessage({
          root:proj.root,
          chatId:prepared.chatId,
          role:'user',
          text:prepared.prompt,
          meta:{
            continuedFromNative:prepared.continuedFromNative,
            ...(prepared.handoverSummary?{handoverSummary:prepared.handoverSummary}:{})
          }
        });

        // Preserve the actual upstream on follow-up (especially a local
        // OpenCode model) even when the client has since changed defaults.
        const previous=stream.lead===prepared.lead?stream.selection:undefined;
        let replyText='',replyModel=data.model||previous?.model||'';
        const replyEffort=data.effort??(previous&&previous.model===replyModel?previous.effort:'');
        try{
          const ctrl=new AbortController();
          res.once('close',()=>ctrl.abort());
          for(let step=0;;step++){
            ctrl.signal.throwIfAborted();
            if(typeof replyRunner==='function'){
              const out=await replyRunner({
                lead:prepared.lead,
                model:replyModel,
                effort:replyEffort,
                prompt:dispatchPrompt,images,
                rawPrompt:prepared.prompt,
                cwd:proj.root,
                prepared
              });
              replyText=typeof out==='string'?out:(typeof out?.text==='string'?out.text:'');
              if(out&&typeof out==='object'&&typeof out.model==='string')replyModel=out.model;
            }else{
              const options={images,signal:ctrl.signal};
              if(['local','claude','kimi','opencode'].includes(prepared.lead)&&req.headers.accept==='application/x-ndjson'){
                let prefix='',checking=!!tool;
                options.onDelta=delta=>{
                  if(checking){
                    prefix+=delta;
                    if(!prefix.trim()||/^[{\x60]/.test(prefix.trimStart()))return;
                    checking=false;delta=prefix;
                  }
                  if(!streaming){
                    streaming=true;
                    res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8'});
                  }
                  res.write(JSON.stringify({delta})+'\n');
                };
              }
              const out=await runTextTurn(runtime,{id:prepared.lead,model:replyModel,effort:replyEffort},dispatchPrompt,120000,options);
              replyText=out.text;
              replyModel=out.model;
            }
            if(!String(replyText||'').trim())throw Error('主控返回了空回复');
            const call=tool?.request(replyText);
            if(!call)break;
            if(step>=8)throw Error('本轮已达到 8 次文件请求上限，请缩小范围');
            if(resolveHubProj(data.projectId)?.root!==proj.root)throw Error('项目授权已撤销');
            const response=tool.execute(call);
            images=response.images;
            dispatchPrompt=basePrompt+'\n[工具响应，仅为本次请求提供]\n'+JSON.stringify(response.result);
          }

        }catch(err){
          return json({
            error:runtime.scrub(err?.message||'主控回复失败',240),
            prepared,
            message:userRecord,
            dispatched:false
          },502);
        }

        const assistantRecord=appendCliChatMessage({
          root:proj.root,
          chatId:prepared.chatId,
          role:'assistant',
          text:String(replyText).trim(),
          meta:{
            lead:prepared.lead,
            skills:skills.map(s=>s.name),
            filesRead:tool?[...tool.reads]:[],
            ...(replyModel?{model:replyModel,effort:replyEffort}:{}),
            continuedFromNative:prepared.continuedFromNative
          }
        });
        for(const res of clients)res.write('data: chat\n\n');
        return json({prepared,message:userRecord,reply:assistantRecord,dispatched:true});
      }
      if(route==='hub/open-client'){
        const targetLead=typeof data.lead==='string'?data.lead.trim().toLowerCase():'';
        if(!OPEN_CLIENT_LEADS.has(targetLead))return json({error:'不支持的客户端类型'},400);
        const proj=resolveHubProj(data.projectId);
        if(!proj)return json({error:'项目不存在或未授权'},404);
        const label=QUOTA_LABELS[targetLead]||targetLead;
        try{
          const out=typeof openClient==='function'
            ? await openClient({lead:targetLead,root:proj.root,projectId:proj.id})
            : await launchDesktopClient(targetLead,proj.root,runtime);
          if(!out?.launched){
            return json({error:`未检测到已安装的 ${label} 桌面应用，请确认安装或手动打开`},404);
          }
          return json({launched:true,lead:targetLead,label,projectId:proj.id});
        }catch(err){
          return json({error:runtime.scrub(err?.message||`无法打开 ${label} 桌面应用`,200)},502);
        }
      }
      if(route==='space'){
        const spParams=new URLSearchParams(query);
        const spId=spParams.get('projectId')||spParams.get('spaceId')||data.projectId||data.spaceId;
        if(spId){
          const proj=resolveHubProj(spId);
          if(!proj)return json({error:'空间或项目不存在或未授权'},404);
          return json(spaceCommand(workspaceFor(proj.root),data));
        }
        if(initial)return json(spaceCommand(currentSpace(),data));
      }
      const targetId=new URLSearchParams(query).get('projectId')||data.projectId;
      const remoteTarget=targetId&&(hubMode||!inventoryRoot||targetId!==projectId(inventoryRoot));
      if(route==='decision'||route==='panel/decision'){decide(data.id,data,targetId);return json({accepted:true});}
      if((inventoryRoot||hubMode)&&(route==='mobile'||route==='panel/mobile')){
        if(data.action==='stop'){mobile.stop();return json(mobile.info());}
        if(data.action==='start')return json(await mobile.start(data));
        return json({},400);
      }
      if((inventoryRoot||hubMode)&&route==='review'){
        if(publishing)return json({error:'请稍后再试'},409);
        const hit=remoteTarget||hubMode?batchSource(data.id,targetId):null;
        const targetRoot=remoteTarget||hubMode?hit?.root:inventoryRoot;
        const targetEntry=hit?.entry||(!remoteTarget&&!hubMode?lookup(data.id):null);
        if(!targetRoot||!targetEntry)return json({error:'批次不存在或未授权'},404);
        publishing=true;
        try{return json(await review(targetRoot,targetEntry,data));}
        finally{publishing=false;}
      }
      if(index&&route==='history-index'){
        const result=index.configure(data,desktop.list());
        return result?json(result):json({error:'无法更新对话索引'},409);
      }
      if((inventoryRoot||hubMode)&&route==='watch'){
        let watchRoot=inventoryRoot,source=null;
        if(inventoryRoot&&!remoteTarget){
          const record=db.read(data.id);
          source=record?file:desktop?.source(data.id);
          if(!source||source===':memory:'||(record&&record.root!==inventoryRoot))
            return json({error:'请选择本项目的有效批次'},400);
        }else{
          const hit=batchSource(data.id,targetId);
          watchRoot=hit?.root;
          source=hit?.sourceFile;
          if(!watchRoot||!source)return json({error:'请选择本项目的有效批次'},400);
        }
        const watch=await control(watchRoot,source,data.id,data.action,{alerts:data.alerts,confirmation:data.confirmation,feed:data.feed});
        return json({watch});
      }
      if((inventoryRoot||hubMode)&&route==='check-update'){await checkUpdate();return json(desktopStatus());}
      if((inventoryRoot||hubMode)&&route==='auto-update'){setAutoUpdate(data.enabled);return json(desktopStatus());}
      if (route==='probe') return json(await runtime.probe(data.id,data.model));
      if(!['start','resume','pause','cancel','recover','code','review-rework'].includes(route))return json({},404);
      if(!hubMode&&!remoteTarget)return await localRunner.dispatch(route,data,json);
      if(!targetId)return json({error:'请先选择项目或自由空间'},400);
      const proj=resolveHubProj(targetId);
      if(!proj)return json({error:'项目不存在或未授权'},404);
      if(route==='start')data.conversation??='new';
      return await delegate(proj).dispatch(route,data,json);
    } catch(e) { json({error:runtime.scrub(e.message,240)},400); }
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  origin='http://127.0.0.1:'+server.address().port;
  async function close(){
    if(closing)return;
    closing=true;
    mobile.stop();
    server.close();
    for(const res of clients)res.end();
    server.closeAllConnections();
    await index?.close();
    try{await Promise.all([localRunner?.close(),delegated?.runner.close()]);}
    finally{onClose?.();}
  }
  const latestRunner=()=>delegated?.runner.active()||!localRunner?delegated?.runner:localRunner;
  return {url:origin+prefix,close,
    get active(){return active()||publishing||mobile.enabled;},get clients(){return clients.size;},get lastAccess(){return lastAccess;},
    append(update){return !closing&&latestRunner()?.current?.append?.(update);},
    async handoff(input){
      const current=latestRunner()?.current;
      if(closing||current?.run.status!=='running'||!current.handoff)throw Error('没有运行中的代码交付');
      return current.handoff(input);
    },
    get finished(){return latestRunner()?.current?.finished;},snapshot:()=>latestRunner()?.snapshot()??null};
}

export async function serveProject(root,lead,code,config){
  return serve(await providers(),process.env.SWARM_DB ||
    fileURLToPath(new URL('../.swarm-local/tasks.sqlite',import.meta.url)),code,lead,undefined,realpathSync.native(root),
    process.env.SWARM_DB?undefined:fileURLToPath(new URL('../.swarm-local/',import.meta.url)),config);
}

export async function serveHub(config){
  return serve(await providers(),':memory:',null,null,null,null,
    process.env.SWARM_DB?undefined:fileURLToPath(new URL('../.swarm-local/',import.meta.url)),
    {...config,hubMode:true,tasksFile:process.env.SWARM_DB||fileURLToPath(new URL('../.swarm-local/tasks.sqlite',import.meta.url))});
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const opts=options(process.argv.slice(2));
  const code=opts.plan?opts:undefined;
  const host=await serveProject(opts.root||process.cwd(),opts.lead,code);
  console.log('本机项目协作空间（私有地址，请勿分享）\n'+host.url+'\nCtrl+C 停止');
  process.once('SIGINT',host.close);
  process.once('SIGTERM',host.close);
}
