import './isolated-home.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {validate,validateSource} from '../host/settings.mjs';
import {createSearchIndex,redactSearchText} from '../host/search-index.mjs';
import {queryCliSource,queryDirectorySource,queryMcpSource,renderTemplate} from '../host/external-sources.mjs';
import {search} from '../host/query-engine.mjs';
import {binding,router} from '../host/native.mjs';
import {projectId} from '../host/sessions.mjs';
import {toolCatalog} from '../bridge/src/native.js';

function makeTempDir(prefix){
  return realpathSync.native(mkdtempSync(join(tmpdir(),prefix)));
}

function setupCatalogs(home,projectsList=[],spacesList=[]){
  mkdirSync(home,{recursive:true});
  const pdb=new DatabaseSync(join(home,'projects.sqlite'));
  pdb.exec(`
    CREATE TABLE IF NOT EXISTS projects(root TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS workspace_info(root TEXT PRIMARY KEY,alias TEXT,archived INTEGER DEFAULT 0,updated INTEGER DEFAULT 0);
  `);
  for(const p of projectsList){
    const root=typeof p==='string'?p:p.root;
    pdb.prepare('INSERT OR REPLACE INTO projects(root) VALUES(?)').run(root);
    if(typeof p==='object'&&p.alias){
      pdb.prepare('INSERT OR REPLACE INTO workspace_info(root,alias,archived,updated) VALUES(?,?,?,?)')
        .run(root,p.alias,p.archived?1:0,Date.now());
    }
  }
  pdb.close();

  const sdb=new DatabaseSync(join(home,'spaces.sqlite'));
  sdb.exec(`
    CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY,owner TEXT,name TEXT,policy TEXT,target TEXT,archived INTEGER,updated INTEGER);
    CREATE TABLE IF NOT EXISTS run_owner(run TEXT PRIMARY KEY,session TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS activity(space TEXT,run TEXT,root TEXT,started INTEGER,mode TEXT,PRIMARY KEY(space,run));
  `);
  for(const s of spacesList){
    const dir=join(home,'spaces',s.id);
    for(const sub of ['inputs','shared','members','outputs','runs'])mkdirSync(join(dir,sub),{recursive:true});
    sdb.prepare('INSERT OR REPLACE INTO spaces VALUES(?,?,?,?,?,?,?)')
      .run(s.id,s.owner||null,s.name||s.id,s.policy||'auto',s.target||null,s.archived?1:0,Date.now());
  }
  sdb.close();
}

function seedTasksDb(file,tasks=[],bridgeRuns=[]){
  const db=new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS bridge_runs(id TEXT PRIMARY KEY, data TEXT NOT NULL);
  `);
  for(const state of tasks){
    db.prepare('INSERT OR REPLACE INTO tasks VALUES(?,?)').run(state.run.id,JSON.stringify(state));
  }
  for(const br of bridgeRuns){
    db.prepare('INSERT OR REPLACE INTO bridge_runs VALUES(?,?)').run(br.id,JSON.stringify(br));
  }
  db.close();
}

test('settings.mjs validate() enforces strict sources schema and defaults allowNativeMcp to false',()=>{
  const dirPath=tmpdir();
  const cfg=validate({
    sources:[
      {id:'obsidian',type:'directory',path:dirPath,extensions:['.md','.txt']},
      {id:'rg-cli',type:'cli',command:'rg',args:['--json','{{query}}']},
      {id:'local-mcp',type:'mcp',command:process.execPath,args:['server.mjs'],allowNativeMcp:true,tools:[
        {name:'docs_search',argsTemplate:{query:'{{query}}',limit:5}}
      ]}
    ]
  });
  assert.equal(cfg.sources[0].allowNativeMcp,false);
  assert.equal(cfg.sources[0].enabled,true);
  assert.equal(cfg.sources[1].allowNativeMcp,false);
  assert.equal(cfg.sources[2].allowNativeMcp,true);

  assert.throws(()=>validateSource({id:'bad type',type:'directory',path:dirPath}),/id/);
  assert.throws(()=>validateSource({id:'s1',type:'http',url:'http://example.com'}),/type/);
  assert.throws(()=>validateSource({id:'s1',type:'directory',path:'relative/path'}),/绝对路径/);
  assert.throws(()=>validateSource({id:'s1',type:'directory',path:dirPath,extra:1}),/只接受/);
  assert.throws(()=>validateSource({id:'s1',type:'cli',command:'rg',args:'not-array'}),/args/);
  assert.throws(()=>validateSource({id:'s1',type:'mcp',command:'node',tools:[]}),/tools/);
  assert.throws(()=>validateSource({id:'s1',type:'cli',command:'rg',args:[],allowNativeMcp:'yes'}),/allowNativeMcp/);
  assert.throws(()=>validate({
    sources:[
      {id:'dup',type:'cli',command:'echo',args:['{{query}}']},
      {id:'dup',type:'cli',command:'echo',args:['{{query}}']}
    ]
  }),/重复 id/);
});

test('FTS5 search-index indexes all sources incrementally without acquiring .owner.sqlite lock, redacts secrets, and enforces real-time ACLs',t=>{
  const tmp=makeTempDir('swarm-search-idx-');
  let ownerLock,idx;
  t.after(()=>{
    try{idx?.close();}catch{}
    try{ownerLock?.exec('ROLLBACK');}catch{}
    try{ownerLock?.close();}catch{}
    rmSync(tmp,{recursive:true,force:true,maxRetries:5});
  });

  const home=join(tmp,'home');
  const swarmLocal=join(tmp,'swarm-local');
  const projA=join(tmp,'proj-alpha');
  const projB=join(tmp,'proj-beta');
  const projUnauth=join(tmp,'proj-unauth');
  mkdirSync(swarmLocal,{recursive:true});
  mkdirSync(projA,{recursive:true});
  mkdirSync(projB,{recursive:true});
  mkdirSync(projUnauth,{recursive:true});

  const space1=randomUUID();
  const space2=randomUUID();
  setupCatalogs(home,[{root:projA,alias:'AlphaHub'},{root:projB,alias:'BetaCore'}],[
    {id:space1,owner:'codex:'+'a'.repeat(24),name:'空间一号'},
    {id:space2,owner:'codex:'+'b'.repeat(24),name:'机密空间二号'}
  ]);

  const tasksDb=join(swarmLocal,'tasks.sqlite');
  const secretToken='sk-proj-SuperSecretValue1234567890';
  const ghToken='ghp_1234567890abcdefghijklmnoPQRST';
  seedTasksDb(tasksDb,[
    {
      root:projA,
      lead:'codex',
      goal:'实现跨边界检索模块 api_key='+secretToken,
      run:{id:randomUUID(),projectId:projectId(projA),start:1000,end:2000,status:'done',result:'FTS5 索引已完成 Bearer '+ghToken}
    },
    {
      root:projUnauth,
      lead:'codex',
      goal:'UnauthorizedProjectSecretMarker 绝密任务',
      run:{id:randomUUID(),projectId:projectId(projUnauth),start:1000,end:2000,status:'done',result:'不应该被搜到'}
    }
  ],[
    {id:'br1',projectId:projectId(projB),title:'BetaBridgeSync',status:'done',start:1500,summary:'bridge snapshot for beta'}
  ]);

  const chatDb=join(swarmLocal,'chat-'+'1'.repeat(24)+'.sqlite');
  seedTasksDb(chatDb,[
    {
      root:projA,
      lead:'antigravity',
      goal:'Antigravity 协同评审 crossboundary',
      run:{id:randomUUID(),projectId:projectId(projA),start:3000,end:4000,status:'done',result:'Antigravity review approved'}
    }
  ]);

  // Workspace title cache
  writeFileSync(join(swarmLocal,`workspace-${projectId(projA)}.json`),JSON.stringify({
    version:1,
    project:projectId(projA),
    aliases:{['codex:'+'a'.repeat(24)]:'架构设计讨论串'}
  }));

  // Free-space outputs & shared text/md files
  writeFileSync(join(home,'spaces',space1,'outputs','report.md'),'# Space1 Delivery\nUniqueSpaceOneMarker password=my_top_secret_pw');
  writeFileSync(join(home,'spaces',space1,'shared','notes.txt'),'Shared notes for space one with CrossSpaceToken');
  writeFileSync(join(home,'spaces',space2,'outputs','private.md'),'# Space2 Private\nUniqueSpaceTwoPrivateMarker');

  // Hold an active EXCLUSIVE lock on tasks.sqlite.owner.sqlite to prove search-index NEVER touches .owner.sqlite!
  ownerLock=new DatabaseSync(tasksDb+'.owner.sqlite');
  ownerLock.exec('PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE');

  idx=createSearchIndex({home,swarmLocalDir:swarmLocal,tasksDbPath:tasksDb});

  const syncInfo=idx.sync();
  assert.ok(syncInfo.indexedSources>=5);

  // 1. Verify secret redaction BEFORE storing in search-index.sqlite
  const rawDb=new DatabaseSync(idx.dbPath,{readOnly:true});
  const allDocs=rawDb.prepare('SELECT title, body, search_text FROM documents').all();
  rawDb.close();
  const serialized=JSON.stringify(allDocs);
  assert.ok(!serialized.includes(secretToken),'raw sk- token must never be stored in search-index.sqlite');
  assert.ok(!serialized.includes(ghToken),'raw ghp_ token must never be stored in search-index.sqlite');
  assert.ok(!serialized.includes('my_top_secret_pw'),'raw password must never be stored in search-index.sqlite');
  assert.ok(serialized.includes('[hidden]'));

  // 2. CJK + English queries match across tasks, chats, bridge_runs, spaces, artifacts
  const cjkHits=idx.query({query:'跨边界检索',autoSync:false});
  assert.equal(cjkHits.length,1);
  assert.equal(cjkHits[0].scope,'tasks');
  assert.equal(cjkHits[0].anchor.lead,'codex');
  assert.ok(!cjkHits[0].snippet.includes(secretToken));

  const agyHits=idx.query({query:'crossboundary',autoSync:false});
  assert.equal(agyHits.length,1);
  assert.equal(agyHits[0].anchor.lead,'antigravity');

  const chatHits=idx.query({query:'架构设计讨论串',autoSync:false});
  assert.equal(chatHits.length,1);
  assert.equal(chatHits[0].scope,'chats');

  const bridgeHits=idx.query({query:'BetaBridgeSync',autoSync:false});
  assert.equal(bridgeHits.length,1);
  assert.equal(bridgeHits[0].anchor.runId,'bridge-br1');

  // 3. Unauthorized project is strictly filtered out
  const unauthHits=idx.query({query:'UnauthorizedProjectSecretMarker',autoSync:false});
  assert.equal(unauthHits.length,0);

  // 4. Private free-space ACL filtering
  const s1Only=idx.query({query:'UniqueSpaceOneMarker',allowedSpaces:[space1],autoSync:false});
  assert.equal(s1Only.length,1);
  assert.equal(s1Only[0].scope,'artifacts');
  assert.equal(s1Only[0].anchor.spaceId,space1);

  const s2Blocked=idx.query({query:'UniqueSpaceTwoPrivateMarker',allowedSpaces:[space1],autoSync:false});
  assert.equal(s2Blocked.length,0,'must never leak another conversation private space');

  // 5. Real-time ACL revocation: remove projB from projects.sqlite -> immediately filtered out without resync!
  const pdb=new DatabaseSync(join(home,'projects.sqlite'));
  pdb.prepare('DELETE FROM projects WHERE root=?').run(projB);
  pdb.close();
  const revokedHits=idx.query({query:'BetaBridgeSync',autoSync:false});
  assert.equal(revokedHits.length,0,'revoked project must be filtered in real time');
});

test('external-sources adapters: directory, parameterized cli (no shell interpolation, timeout, truncation), and mcp allowlist',async t=>{
  const tmp=makeTempDir('swarm-ext-src-');
  t.after(()=>rmSync(tmp,{recursive:true,force:true,maxRetries:5}));

  // 1. Directory adapter
  const vault=join(tmp,'vault');
  mkdirSync(vault,{recursive:true});
  writeFileSync(join(vault,'guide.md'),'Hivantoji VaultNote secret=vault_secret_xyz');
  writeFileSync(join(vault,'ignored.bin'),'VaultNote binary');
  const dirRes=await queryDirectorySource({id:'vault',type:'directory',path:vault,extensions:['.md']},'VaultNote');
  assert.equal(dirRes.ok,true);
  assert.equal(dirRes.results.length,1);
  assert.equal(dirRes.results[0].anchor.file,'guide.md');
  assert.ok(!dirRes.results[0].snippet.includes('vault_secret_xyz'));

  // 2. CLI adapter: no shell interpolation + truncation + timeout
  const cliScript=join(tmp,'mock-cli.mjs');
  writeFileSync(cliScript,`
    const q = process.argv[2] || '';
    if (q === '__SLEEP__') { setTimeout(() => console.log('late'), 5000); }
    else if (q === '__BIG__') { console.log('A'.repeat(20000)); }
    else { console.log(JSON.stringify([{ title: 'CLI Match', snippet: 'arg=' + q + ' token=sk-1234567890abcdef1234' }])); }
  `);

  const injectionPayload='hello; echo INJECTED && whoami $(id)';
  const cliOk=await queryCliSource({
    id:'mock-cli',type:'cli',command:process.execPath,args:[cliScript,'{{query}}'],timeoutMs:3000,maxBytes:4096
  },injectionPayload);
  assert.equal(cliOk.ok,true);
  assert.equal(cliOk.results.length,1);
  assert.ok(cliOk.results[0].snippet.includes('arg='+injectionPayload));
  assert.ok(!cliOk.results[0].snippet.includes('sk-1234567890abcdef1234'));

  const cliTrunc=await queryCliSource({
    id:'mock-cli',type:'cli',command:process.execPath,args:[cliScript,'{{query}}'],timeoutMs:3000,maxBytes:1024
  },'__BIG__');
  assert.equal(cliTrunc.ok,true);
  assert.equal(cliTrunc.truncated,true);

  const cliTimeout=await queryCliSource({
    id:'mock-cli',type:'cli',command:process.execPath,args:[cliScript,'{{query}}'],timeoutMs:500
  },'__SLEEP__');
  assert.equal(cliTimeout.ok,false);
  assert.equal(cliTimeout.timedOut,true);

  // 3. MCP adapter: allowlisted tools + {{query}} template + timeout
  const mcpScript=join(tmp,'mock-mcp.mjs');
  writeFileSync(mcpScript,`
    import { createInterface } from 'node:readline';
    const rl = createInterface({ input: process.stdin });
    rl.on('line', line => {
      const msg = JSON.parse(line);
      if (msg.method === 'initialize') {
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mock', version: '1.0' } } }) + '\\n');
      } else if (msg.method === 'tools/call') {
        const { name, arguments: args } = msg.params;
        if (args.q === '__SLEEP__') return;
        process.stdout.write(JSON.stringify({
          jsonrpc: '2.0',
          id: msg.id,
          result: { content: [{ type: 'text', text: 'tool=' + name + ' q=' + args.q + ' nested=' + args.nested.filter + ' Bearer secret_abc123' }] }
        }) + '\\n');
      }
    });
  `);

  assert.deepEqual(renderTemplate({q:'{{query}}',nested:{filter:'f:{{query}}'}},'test$&$1'),{q:'test$&$1',nested:{filter:'f:test$&$1'}});

  const mcpOk=await queryMcpSource({
    id:'mock-mcp',type:'mcp',command:process.execPath,args:[mcpScript],timeoutMs:3000,
    tools:[{name:'kb_search',argsTemplate:{q:'{{query}}',nested:{filter:'tag:{{query}}'}}}]
  },'roadmap');
  assert.equal(mcpOk.ok,true);
  assert.equal(mcpOk.results.length,1);
  assert.equal(mcpOk.results[0].anchor.tool,'kb_search');
  assert.ok(mcpOk.results[0].snippet.includes('tool=kb_search q=roadmap nested=tag:roadmap'));
  assert.ok(!mcpOk.results[0].snippet.includes('secret_abc123'));

  const mcpTimeout=await queryMcpSource({
    id:'mock-mcp',type:'mcp',command:process.execPath,args:[mcpScript],timeoutMs:500,
    tools:[{name:'kb_search',argsTemplate:{q:'{{query}}'}}]
  },'__SLEEP__');
  assert.equal(mcpTimeout.ok,false);
  assert.equal(mcpTimeout.timedOut,true);
});

test('query-engine search() merges FTS5 + external sources and enforces nativeMcp allowNativeMcp gating',async t=>{
  const tmp=makeTempDir('swarm-qengine-');
  t.after(()=>rmSync(tmp,{recursive:true,force:true,maxRetries:5}));

  const home=join(tmp,'home');
  const swarmLocal=join(tmp,'swarm-local');
  const proj=join(tmp,'proj');
  const extDirAllowed=join(tmp,'ext-allowed');
  const extDirBlocked=join(tmp,'ext-blocked');
  mkdirSync(swarmLocal,{recursive:true});
  mkdirSync(proj,{recursive:true});
  mkdirSync(extDirAllowed,{recursive:true});
  mkdirSync(extDirBlocked,{recursive:true});

  setupCatalogs(home,[{root:proj,alias:'MainProj'}]);
  const tasksDb=join(swarmLocal,'tasks.sqlite');
  seedTasksDb(tasksDb,[
    {root:proj,lead:'codex',goal:'UnifiedMergeKeyword task item',run:{id:randomUUID(),projectId:projectId(proj),start:1000,end:2000,status:'done',result:'done'}}
  ]);
  writeFileSync(join(extDirAllowed,'pub.md'),'UnifiedMergeKeyword from allowed external dir');
  writeFileSync(join(extDirBlocked,'priv.md'),'UnifiedMergeKeyword from blocked external dir');

  const configuredSources=[
    {id:'dir-allowed',type:'directory',path:extDirAllowed,enabled:true,allowNativeMcp:true},
    {id:'dir-blocked',type:'directory',path:extDirBlocked,enabled:true,allowNativeMcp:false}
  ];

  // Local Workspace UI (nativeMcp: false) sees both external sources + FTS5 task
  const localRes=await search({
    query:'UnifiedMergeKeyword',home,swarmLocalDir:swarmLocal,tasksDbPath:tasksDb,
    configuredSources,nativeMcp:false
  });
  assert.equal(localRes.total,3);

  // Native MCP (nativeMcp: true) sees FTS5 task + dir-allowed ONLY, never dir-blocked
  const mcpRes=await search({
    query:'UnifiedMergeKeyword',home,swarmLocalDir:swarmLocal,tasksDbPath:tasksDb,
    configuredSources,nativeMcp:true
  });
  assert.equal(mcpRes.total,2);
  assert.ok(mcpRes.results.some(r=>r.anchor.sourceId==='dir-allowed'));
  assert.ok(!mcpRes.results.some(r=>r.anchor.sourceId==='dir-blocked'));

  // Explicitly requesting blocked source in nativeMcp mode returns error status without leaking
  const explicitBlocked=await search({
    query:'UnifiedMergeKeyword',home,swarmLocalDir:swarmLocal,tasksDbPath:tasksDb,
    configuredSources,sources:['dir-blocked'],nativeMcp:true
  });
  assert.ok(!explicitBlocked.results.some(r=>r.anchor.sourceId==='dir-blocked'));
  assert.equal(explicitBlocked.sourcesStatus.find(s=>s.sourceId==='dir-blocked')?.ok,false);
});

test('swarm_query MCP tool registration and strict router ACLs (--root, --projects, allowNativeMcp)',async t=>{
  const tmp=makeTempDir('swarm-mcp-query-');
  t.after(()=>rmSync(tmp,{recursive:true,force:true,maxRetries:5}));

  const home=process.env.HIVANTOJI_HOME;
  const proj1=join(tmp,'repo-one');
  const proj2=join(tmp,'repo-two');
  const extDir=join(tmp,'ext-docs');
  mkdirSync(join(proj1,'.git'),{recursive:true});
  mkdirSync(join(proj2,'.git'),{recursive:true});
  mkdirSync(extDir,{recursive:true});

  const privSpace=randomUUID();
  setupCatalogs(home,[{root:proj1,alias:'RepoOne'},{root:proj2,alias:'RepoTwo'}],[
    {id:privSpace,owner:'codex:'+'c'.repeat(24),name:'OtherChatPrivateSpace'}
  ]);
  writeFileSync(join(home,'spaces',privSpace,'outputs','secret.md'),'McpAclMarker from other private space');
  writeFileSync(join(extDir,'doc.md'),'McpAclMarker from external directory');

  // Seed tasks in SWARM_DB (isolated per test)
  const prevSwarmDb=process.env.SWARM_DB;
  const tasksDb=join(tmp,'tasks.sqlite');
  process.env.SWARM_DB=tasksDb;
  t.after(()=>{
    if(prevSwarmDb===undefined)delete process.env.SWARM_DB;
    else process.env.SWARM_DB=prevSwarmDb;
  });

  seedTasksDb(tasksDb,[
    {root:proj1,lead:'codex',goal:'McpAclMarker in repo one codex',run:{id:randomUUID(),projectId:projectId(proj1),start:1000,end:2000,status:'done',result:'ok'}},
    {root:proj1,lead:'deepseek',goal:'McpAclMarker in repo one deepseek',run:{id:randomUUID(),projectId:projectId(proj1),start:2000,end:3000,status:'done',result:'ok'}},
    {root:proj2,lead:'antigravity',goal:'McpAclMarker in repo two antigravity',run:{id:randomUUID(),projectId:projectId(proj2),start:3000,end:4000,status:'done',result:'ok'}}
  ]);

  // Write config.json with external source allowNativeMcp: false first
  writeFileSync(join(home,'config.json'),JSON.stringify({
    sources:[{id:'ext-docs',type:'directory',path:extDir,allowNativeMcp:false}]
  }));

  // Verify toolCatalog exposes swarm_query as readOnlyHint: true
  const stubActions={registered:true,dynamic:true,cardPage:'',cardData:r=>r,error:e=>String(e),invoke:async()=>({})};
  const catalog=toolCatalog(stubActions,null,async()=>[]);
  assert.ok(catalog.has('swarm_query'),'swarm_query must be registered in toolCatalog');
  assert.equal(catalog.get('swarm_query').options.annotations.readOnlyHint,true);

  const fakeRt={list:[{id:'codex',name:'Codex'}],scrub:(s,n)=>redactSearchText(s,n),client:()=>null};

  // 1. Fixed --root DIR mode: strictly pinned to proj1, rejects proj2, never leaks proj2 or privSpace
  const fixedCfg=binding(['codex','--root',proj1,'--registered']);
  const fixedRouter=await router(fixedCfg,fakeRt);
  t.after(()=>fixedRouter.close());

  const fixedRes=await fixedRouter.invoke('query',{query:'McpAclMarker',project:proj1,scope:'authorized'});
  assert.equal(fixedRes.scope,'current');
  assert.equal(fixedRes.results.length,2,'should return both codex and deepseek runs for proj1');
  assert.ok(fixedRes.results.every(r=>r.anchor.projectId===projectId(proj1)));
  await assert.rejects(()=>fixedRouter.invoke('query',{query:'McpAclMarker',project:proj2}),/不匹配/);

  // 2. Multi-project --projects mode
  const multiCfg=binding(['codex','--projects','--registered']);
  const multiRouter=await router(multiCfg,fakeRt);
  t.after(()=>multiRouter.close());

  // scope=current -> only proj1
  const curRes=await multiRouter.invoke('query',{query:'McpAclMarker',project:proj1,scope:'current'});
  assert.equal(curRes.results.length,2);
  assert.ok(curRes.results.every(r=>r.anchor.projectId===projectId(proj1)));

  // scope=authorized -> proj1 + proj2, never privSpace, never ext-docs (allowNativeMcp: false)
  const authRes=await multiRouter.invoke('query',{query:'McpAclMarker',scope:'authorized'});
  assert.equal(authRes.results.length,3);
  assert.ok(!authRes.results.some(r=>r.anchor.spaceId===privSpace));
  assert.ok(!authRes.results.some(r=>r.anchor.sourceId==='ext-docs'));

  // scope=all with allowNativeMcp: false -> still blocks ext-docs
  const allBlocked=await multiRouter.invoke('query',{query:'McpAclMarker',scope:'all'});
  assert.ok(!allBlocked.results.some(r=>r.anchor.sourceId==='ext-docs'));

  // Flip allowNativeMcp: true in config.json -> scope=all now includes ext-docs!
  writeFileSync(join(home,'config.json'),JSON.stringify({
    sources:[{id:'ext-docs',type:'directory',path:extDir,allowNativeMcp:true}]
  }));
  const allAllowed=await multiRouter.invoke('query',{query:'McpAclMarker',scope:'all'});
  assert.ok(allAllowed.results.some(r=>r.anchor.sourceId==='ext-docs'));
  assert.ok(!allAllowed.results.some(r=>r.anchor.spaceId===privSpace),'still never leaks other private spaces');
  const fixedAll=await fixedRouter.invoke('query',{project:proj1,query:'McpAclMarker',scope:'all',sources:['ext-docs']});
  assert.ok(!fixedAll.results.some(r=>r.scope==='external'),'fixed root is never expanded by an external source');

  // 3. Logical project group integration: grouping repo-one + repo-two lets scope=current span both
  const pdb=new DatabaseSync(join(home,'projects.sqlite'));
  pdb.exec(`
    CREATE TABLE IF NOT EXISTS project_groups(id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS project_group_members(group_id TEXT NOT NULL, member_type TEXT NOT NULL, member_key TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY(group_id, member_type, member_key));
  `);
  pdb.prepare("INSERT OR REPLACE INTO project_groups VALUES('grp-1','Combined',1,1)").run();
  pdb.prepare("INSERT OR REPLACE INTO project_group_members VALUES('grp-1','project',?,1)").run(proj1);
  pdb.prepare("INSERT OR REPLACE INTO project_group_members VALUES('grp-1','project',?,1)").run(proj2);
  pdb.close();

  const groupedRes=await multiRouter.invoke('query',{query:'McpAclMarker',project:proj1,scope:'current'});
  assert.equal(groupedRes.results.length,3,'logical group expands scope=current to grouped authorized projects');
  assert.ok(groupedRes.results.some(r=>r.anchor.projectId===projectId(proj1)));
  assert.ok(groupedRes.results.some(r=>r.anchor.projectId===projectId(proj2)));
});

function searchFixture(t){
  const home=makeTempDir('hub-search-');
  t.after(()=>rmSync(home,{recursive:true,force:true,maxRetries:5}));
  const root=join(home,'TestProject');
  const swarmLocalDir=join(home,'desktop');
  const tasksDbPath=join(swarmLocalDir,'tasks.sqlite');
  mkdirSync(root);
  mkdirSync(swarmLocalDir);
  const find=(query,opts={})=>search({home,swarmLocalDir,tasksDbPath,query,...opts});
  return {home,root,tasksDbPath,find};
}

test('missing MCP executable degrades only that source and keeps local results',async t=>{
  const {home,root,find}=searchFixture(t);
  setupCatalogs(home,[root]);
  const missing=validateSource({id:'missing',type:'mcp',command:join(home,'removed-tool.exe'),tools:[{name:'lookup'}],timeoutMs:500});
  const result=await find('TestProject',{configuredSources:[missing]});
  assert.equal(result.results[0].title,'TestProject');
  assert.equal(result.sourcesStatus[0].ok,false);
  assert.match(result.sourcesStatus[0].error,/ENOENT|启动失败/);
});

test('better FTS title matches survive external merge ahead of an incidental mention',async t=>{
  const {home,root,tasksDbPath,find}=searchFixture(t);
  setupCatalogs(home,[root]);
  seedTasksDb(tasksDbPath,[
    {root,goal:'RankMarker',run:{id:'best',result:'RankMarker RankMarker'}},
    {root,goal:'Other',run:{id:'weak',result:'Some text '.repeat(240)+' RankMarker'}}
  ]);
  const {results}=await find('RankMarker');
  assert.deepEqual(results.map(r=>r.anchor.runId),['best','weak']);
  assert.ok(results[0].score>results[1].score);
});

test('FTS matches Latin fragments inside Chinese phrases and the entire mixed query',async t=>{
  const {home,root,tasksDbPath,find}=searchFixture(t);
  setupCatalogs(home,[root]);
  seedTasksDb(tasksDbPath,[{root,goal:'实现FTS索引',run:{id:'mixed'}}]);
  for(const q of ['FTS','实现FTS索引','实现','索引']){
    assert.deepEqual((await find(q)).results.map(r=>r.anchor.runId),['mixed'],q);
  }
});

test('trusted Hub discoveries augment live grants, never arbitrary requested roots',async t=>{
  const {home,root,tasksDbPath,find}=searchFixture(t);
  const other=join(home,'hidden');
  seedTasksDb(tasksDbPath,[root,other].map((dir,i)=>({root:dir,goal:'DiscoveryMarker',run:{id:'batch'+i}})));
  const opts={authorizedProjects:[{root,source:'allowDirs'}]};
  assert.equal((await find('TestProject',opts)).results[0]?.scope,'projects');
  assert.deepEqual((await find('DiscoveryMarker',opts)).results.map(r=>r.anchor.runId),['batch0']);
  assert.equal((await find('DiscoveryMarker',{...opts,allowedRoots:[other]})).total,0);
  assert.equal((await find('DiscoveryMarker',{allowedRoots:[root],autoSync:false})).total,0);
});

test('chat scope finds unaliased task titles once per session, retaining lead and project',async t=>{
  const {home,root,tasksDbPath,find}=searchFixture(t);
  setupCatalogs(home,[root]);
  const sessionId='deepseek:'+'c'.repeat(24);
  seedTasksDb(tasksDbPath,['first','next'].map(id=>({root,goal:'ChatTitleMarker '+id,lead:'deepseek',run:{id,sessionId}})));
  const {results}=await find('ChatTitleMarker',{scopes:['chats']});
  assert.equal(results.length,1);
  assert.equal(results[0].scope,'chats');
  assert.equal(results[0].anchor.lead,'deepseek');
  assert.equal(results[0].anchor.sessionId,sessionId);
  assert.equal(results[0].anchor.projectId,projectId(root));
  assert.equal((await find('ChatTitleMarker',{scopes:['tasks']})).total,2);
});

test('free-space batches participate only under the permitted space id',async t=>{
  const {home,tasksDbPath,find}=searchFixture(t);
  const first=randomUUID(),second=randomUUID();
  setupCatalogs(home,[],[{id:first},{id:second}]);
  seedTasksDb(tasksDbPath,[first,second].map(id=>({root:join(home,'spaces',id),goal:'SpaceBatchMarker',run:{id}})));
  const opts={allowedSpaces:[first],allowedRoots:[]};
  const {results}=await find('SpaceBatchMarker',opts);
  assert.deepEqual(results.map(r=>r.anchor.spaceId),[first]);
  assert.equal(results[0].anchor.projectId,undefined);
  assert.equal((await find('SpaceBatchMarker',{allowedSpaces:[]})).total,0);
});

test('filters preserve unrelated directory caches, while a removed file is pruned after rescan',async t=>{
  const {home,root,find}=searchFixture(t);
  const opts={configuredSources:[{id:'vault',type:'directory',path:root}]};
  const file=join(root,'notes.md');
  writeFileSync(file,'VaultMarker');
  assert.equal((await find('VaultMarker',opts)).total,1);
  assert.equal((await find('VaultMarker',{...opts,scopes:['tasks']})).total,0);
  assert.equal((await find('VaultMarker',{...opts,nativeMcp:true})).total,0);
  assert.equal((await find('VaultMarker',{...opts,autoSync:false})).total,1);
  rmSync(file);
  assert.equal((await find('VaultMarker',opts)).total,0);
  const broken=await find('VaultMarker',{configuredSources:[{id:'vault',type:'directory',path:join(home,'removed')}]});
  assert.equal(broken.sourcesStatus[0].ok,false);
  assert.ok(broken.sourcesStatus[0].error);
});

test('a working SQLite writer can commit new batches in WAL without a main file checkpoint',async t=>{
  const {home,root,tasksDbPath,find}=searchFixture(t);
  setupCatalogs(home,[root]);
  const writer=new DatabaseSync(tasksDbPath);
  try{
    writer.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; CREATE TABLE tasks(id TEXT PRIMARY KEY,data TEXT)');
    const put=writer.prepare('INSERT INTO tasks VALUES(?,?)');
    put.run('old',JSON.stringify({root,goal:'InitialMarker',run:{id:'old'}}));
    assert.equal((await find('InitialMarker')).total,1);
    put.run('new',JSON.stringify({root,goal:'NewMarker',run:{id:'new'}}));
    assert.equal((await find('NewMarker')).total,1);
  }finally{writer.close();}
});

test('overlapping searches keep project and directory permissions separate across worker requests',async t=>{
  const first=searchFixture(t),second=searchFixture(t);
  setupCatalogs(first.home,[first.root]);
  setupCatalogs(second.home,[second.root]);
  const opts={configuredSources:[{id:'vault',type:'directory',path:first.root}]};
  writeFileSync(join(first.root,'first.md'),'TestProject');
  const [a,b,c]=await Promise.all([
    first.find('TestProject',opts),second.find('TestProject'),first.find('TestProject',{...opts,nativeMcp:true})
  ]);
  assert.equal(a.total,2);
  assert.deepEqual(b.results.map(r=>r.anchor.projectRoot),[second.root]);
  assert.deepEqual(c.results.map(r=>r.anchor.projectRoot),[first.root]);
});
