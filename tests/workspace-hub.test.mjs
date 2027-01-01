import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {serve} from '../host/server.mjs';
import {store} from '../host/store.mjs';
import {manageProject} from '../host/projects.mjs';
import {ensureSpace} from '../host/spaces.mjs';
import {projectId} from '../host/sessions.mjs';
import {control} from '../host/watch/service.mjs';
import {findAppBrowser,hub,hubUrl,openAppWindow} from '../host/workspace-launch.mjs';

const cli=fileURLToPath(new URL('../bin/hivantoji.mjs',import.meta.url));

function setupFixture(t){
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-hub-')));
  const projA=join(dir,'app-web');
  const projB=join(dir,'app-api');
  const extDir=join(dir,'obsidian-vault');
  const tasksFile=join(dir,'tasks.sqlite');
  const desktopDir=join(dir,'desktop');
  for(const d of [projA,projB,extDir,desktopDir])mkdirSync(d,{recursive:true});

  const prevHome=process.env.HIVANTOJI_HOME;
  const prevDb=process.env.SWARM_DB;
  process.env.HIVANTOJI_HOME=dir;
  delete process.env.SWARM_DB;

  const hosts=[];
  t.after(async()=>{
    for(const h of hosts)await h.close();
    if(prevHome===undefined)delete process.env.HIVANTOJI_HOME;else process.env.HIVANTOJI_HOME=prevHome;
    if(prevDb===undefined)delete process.env.SWARM_DB;else process.env.SWARM_DB=prevDb;
    rmSync(dir,{recursive:true,force:true,maxRetries:5});
  });

  async function openHub(rt={},opts={}){
    const host=await serve(
      {list:[{id:'codex',name:'Codex'},{id:'deepseek',name:'DeepSeek'}],scrub:String,validate(){},...rt},
      ':memory:',null,null,null,null,desktopDir,
      {hubMode:true,tasksFile,...opts}
    );
    hosts.push(host);
    const origin=new URL(host.url).origin;
    const get=async route=>{
      const r=await fetch(host.url+route);
      return {status:r.status,body:await r.json()};
    };
    const post=async(route,data)=>{
      const r=await fetch(host.url+route,{
        method:'POST',
        headers:{origin,'Content-Type':'application/json'},
        body:JSON.stringify(data)
      });
      return {status:r.status,body:await r.json()};
    };
    return {host,get,post,origin};
  }

  return {dir,projA,projB,extDir,tasksFile,desktopDir,openHub};
}

test('hub skeleton is lightweight, never acquires .owner.sqlite lock, and serves unified UI assets',async t=>{
  const {projA,tasksFile,openHub}=setupFixture(t);
  await manageProject(['open',projA],async()=>({}));
  const {host,get}=await openHub();

  const skel=await get('hub/skeleton');
  assert.equal(skel.status,200);
  assert.equal(skel.body.mode,'hub');
  assert.equal(skel.body.projects.length,1);
  assert.equal(skel.body.projects[0].id,projectId(projA));
  assert.equal(skel.body.projects[0].bunny.tokenCost,0);
  assert.equal(skel.body.quotas.cached,false);
  assert.ok(!existsSync(tasksFile)&&!existsSync(tasksFile+'.owner.sqlite'));

  // Verify UI assets contain Phase 4 unified Hub elements
  const html=await (await fetch(host.url)).text();
  for(const marker of ['hubBreadcrumb','globalSearchModal','projectBunnyDrawer','chatStreamPane','chatReplyForm','projectCreateDrawer','sourcesDrawer']){
    assert.ok(html.includes(marker),'HTML missing '+marker);
  }
  const js=await (await fetch(host.url+'workspace.js')).text();
  assert.ok(js.includes('events/subscribe'));
  assert.ok(js.includes('AbortController'));
  assert.ok(js.includes('hub/chat-reply'));
});

test('hub read-only endpoints succeed even while an external scheduler holds the .owner.sqlite lock',async t=>{
  const {projA,tasksFile,openHub}=setupFixture(t);
  await manageProject(['open',projA],async()=>({}));
  const pid=projectId(projA);

  const owner=store(tasksFile);
  try{
    const runId=randomUUID();
    owner.save({
      mode:'solo',
      goal:'Implement unified workspace search',
      root:projA,
      lead:'codex',
      run:{
        id:runId,
        mode:'solo',
        status:'done',
        sessionId:'workspace:abcdef123456789012345678',
        start:1000,
        end:2000,
        agents:{'/root':{name:'codex'}},
        stages:[],
        sessions:{},
        sequence:1,
        events:[{kind:'start',t:1000,who:'/root'}],
        result:'Search index verified'
      }
    });

    // Confirm exclusive lock is held on .owner.sqlite
    assert.throws(()=>store(tasksFile),/locked/);

    const {get,post}=await openHub();
    assert.equal((await get('hub/skeleton')).status,200);
    const chats=await get('hub/project-chats?projectId='+pid);
    assert.equal(chats.status,200);
    assert.equal(chats.body.chats.length,1);
    assert.equal(chats.body.chats[0].lead,'codex');
    assert.equal(chats.body.chats[0].originLabel,'CLI 托管');

    const bunny=await get('hub/project-bunny?projectId='+pid);
    assert.equal(bunny.status,200);
    assert.equal(bunny.body.bunny.tokenCost,0);
    assert.equal(bunny.body.briefing.kind,'structured');

    const searchRes=await post('hub/search',{query:'unified workspace'});
    assert.equal(searchRes.status,200);
    assert.ok(searchRes.body.results.some(r=>r.anchor?.runId===runId));
  }finally{
    owner.close();
  }
});

test('weak-signal suggestions, manual project groups, in-page project creation, and external sources whitelist',async t=>{
  const {projA,projB,extDir,openHub}=setupFixture(t);
  writeFileSync(join(extDir,'architecture.md'),'# Architecture\nHivantoji global hub design token.\n','utf8');

  const {get,post}=await openHub();

  // In-page project creation: open-folder & create-space
  const addA=await post('hub/projects',{action:'open-folder',path:projA});
  assert.equal(addA.status,200);
  const addB=await post('hub/projects',{action:'open-folder',path:projB});
  assert.equal(addB.status,200);
  const addSp=await post('hub/projects',{action:'create-space',name:'Design Drafts'});
  assert.equal(addSp.status,200);

  // Weak-signal sibling prefix suggestion (app-web / app-api)
  const sug=await get('hub/suggestions');
  assert.equal(sug.status,200);
  const sibling=sug.body.suggestions.find(s=>s.signals.some(sig=>sig.type==='sibling-prefix'));
  assert.ok(sibling,'expected sibling-prefix suggestion for app-web / app-api');

  // Confirm suggestion -> becomes manual Tier-3 group
  const confirmed=await post('hub/groups',{action:'confirm-suggestion',suggestion:sibling,name:'App Suite'});
  assert.equal(confirmed.status,200);
  assert.equal(confirmed.body.group.name,'App Suite');

  const skel=await get('hub/skeleton');
  assert.ok(skel.body.groups.some(g=>g.name==='App Suite'));

  // External sources whitelist upsert -> search -> toggle -> delete
  const upsert=await post('hub/sources',{
    action:'upsert',
    source:{id:'vault',name:'Obsidian Vault',type:'directory',path:extDir,enabled:true,allowNativeMcp:false}
  });
  assert.equal(upsert.status,200);
  assert.equal(upsert.body.sources.length,1);

  const hit=await post('hub/search',{query:'global hub design',scopes:['external']});
  assert.equal(hit.status,200);
  assert.ok(hit.body.results.some(r=>r.anchor?.sourceId==='vault'&&r.anchor?.file==='architecture.md'));

  const toggled=await post('hub/sources',{action:'toggle',id:'vault',enabled:false});
  assert.equal(toggled.status,200);
  assert.equal(toggled.body.sources[0].enabled,false);

  const del=await post('hub/sources',{action:'delete',id:'vault'});
  assert.equal(del.status,200);
  assert.equal(del.body.sources.length,0);
});

test('quota summary invokes createQuotaReader array signature, formats 6-client data, and uses 5-min TTL cache',async t=>{
  let calls=0;
  const receivedArgs=[];
  const {openHub}=setupFixture(t);
  const {get}=await openHub({
    readQuota:async(ids,force)=>{
      calls++;
      receivedArgs.push({ids,force});
      assert.ok(Array.isArray(ids),'readQuota must receive an array of client IDs');
      return {
        codex:{plan:'plus',windows:[{group:'Codex',label:'5 小时',remaining:70,resetsAt:1893456000000}],updatedAt:1000},
        antigravity:{windows:[{group:'Gemini',label:'每周',remaining:50,resetsAt:null}],updatedAt:1000},
        deepseek:{balances:[{currency:'CNY',normal:7.5,bonus:1.25,total:8.75}],updatedAt:1000},
        kimi:{windows:[{group:'kimi',label:'每周',remaining:65,resetsAt:null}],updatedAt:1000},
        opencode:{stats:{sessions:3,input:440,output:200,prompts:7},updatedAt:1000},
        workbuddy:{plan:'体验版',windows:[{group:'WorkBuddy',label:'积分',remaining:93.75,resetsAt:null,detail:'1,500 / 1,600 Credits'}],updatedAt:1000}
      };
    }
  });

  const first=await get('hub/quotas');
  assert.equal(first.status,200);
  assert.equal(first.body.cached,false);
  assert.equal(first.body.ttlMs,300000);
  assert.equal(calls,1);
  assert.deepEqual(receivedArgs[0],{ids:['codex','antigravity','deepseek','workbuddy','kimi','opencode'],force:false});
  assert.equal(first.body.items.length,6);

  const byClient=Object.fromEntries(first.body.items.map(i=>[i.client,i]));
  assert.equal(byClient.codex.ok,true);
  assert.equal(byClient.codex.plan,'plus');
  assert.match(byClient.codex.summary,/5 小时 70%/);
  assert.equal(byClient.antigravity.ok,true);
  assert.match(byClient.antigravity.summary,/每周 50%/);
  assert.equal(byClient.deepseek.ok,true);
  assert.match(byClient.deepseek.summary,/CNY 8\.75/);
  assert.equal(byClient.kimi.label,'Kimi Code');
  assert.match(byClient.kimi.summary,/每周 65%/);
  assert.equal(byClient.opencode.label,'OpenCode');
  assert.equal(byClient.opencode.stats.sessions,3);
  assert.match(byClient.opencode.summary,/本机用量/);
  assert.equal(byClient.workbuddy.ok,true);
  assert.match(byClient.workbuddy.summary,/1,500 \/ 1,600 Credits/);

  const second=await get('hub/quotas');
  assert.equal(second.status,200);
  assert.equal(second.body.cached,true);
  assert.equal(calls,1);

  const forced=await get('hub/quotas?force=1');
  assert.equal(forced.status,200);
  assert.equal(forced.body.cached,false);
  assert.equal(calls,2);
  assert.equal(receivedArgs[1].force,true);
});

test('project chat list paginates 20 by default and filters by lead vendor and origin',async t=>{
  const {projA,tasksFile,openHub}=setupFixture(t);
  await manageProject(['open',projA],async()=>({}));
  const pid=projectId(projA);

  const owner=store(tasksFile);
  const leads=['codex','antigravity','deepseek','workbuddy'];
  for(let i=0;i<25;i++){
    const lead=leads[i%leads.length];
    const sid='workspace:'+String(i).padStart(24,'0');
    owner.save({
      mode:'solo',
      goal:'Task #'+i,
      root:projA,
      lead,
      run:{
        id:randomUUID(),
        mode:'solo',
        status:'done',
        sessionId:sid,
        start:1000+i*10,
        end:1005+i*10,
        agents:{'/root':{name:lead}},
        stages:[],
        sessions:{},
        sequence:1,
        events:[{kind:'start',t:1000+i*10,who:'/root'}],
        result:'ok '+i
      }
    });
  }
  owner.close();

  const {get}=await openHub();
  const page1=await get('hub/project-chats?projectId='+pid);
  assert.equal(page1.status,200);
  assert.equal(page1.body.total,25);
  assert.equal(page1.body.chats.length,20);
  assert.equal(page1.body.hasMore,true);

  const page2=await get('hub/project-chats?projectId='+pid+'&offset=20&limit=20');
  assert.equal(page2.status,200);
  assert.equal(page2.body.chats.length,5);
  assert.equal(page2.body.hasMore,false);

  const wbOnly=await get('hub/project-chats?projectId='+pid+'&lead=workbuddy');
  assert.equal(wbOnly.status,200);
  assert.ok(wbOnly.body.chats.length>=6);
  assert.ok(wbOnly.body.chats.every(c=>c.lead==='workbuddy'));
});

test('Project Bunny narrative summary requires explicit user confirmation and never auto-triggers',async t=>{
  const {projA,openHub}=setupFixture(t);
  await manageProject(['open',projA],async()=>({}));
  const pid=projectId(projA);

  let invoked=0;
  const {get,post}=await openHub({},{
    narrativeGenerator:async prompt=>{
      invoked++;
      return '阶段总结：'+prompt.facts.projectName;
    }
  });

  // Reading Project Bunny status & structured briefing costs 0 tokens and never calls generator
  const b=await get('hub/project-bunny?projectId='+pid);
  assert.equal(b.status,200);
  assert.equal(b.body.bunny.tokenCost,0);
  assert.equal(b.body.briefing.tokenCost,0);
  assert.equal(invoked,0);

  // Missing explicit:true is rejected
  const denied=await post('hub/project-bunny/narrative',{projectId:pid});
  assert.equal(denied.status,400);
  assert.equal(invoked,0);

  // Explicit click succeeds
  const ok=await post('hub/project-bunny/narrative',{projectId:pid,explicit:true});
  assert.equal(ok.status,200);
  assert.equal(ok.body.explicit,true);
  assert.match(ok.body.text,/app-web/);
  assert.equal(invoked,1);
});

test('unified chat stream and bottom reply box support CLI direct resume and native handover continuation',async t=>{
  const {projA,tasksFile,openHub}=setupFixture(t);
  await manageProject(['open',projA],async()=>({}));
  const pid=projectId(projA);
  const cliChatId='workspace:111111111111111111111111';
  const nativeChatId='deepseek:222222222222222222222222';

  const owner=store(tasksFile);
  owner.save({
    mode:'solo',
    goal:'Fix parser edge case',
    root:projA,
    lead:'codex',
    run:{
      id:randomUUID(),
      mode:'solo',
      status:'done',
      sessionId:cliChatId,
      start:5000,
      end:6000,
      agents:{'/root':{name:'codex'}},
      stages:[],
      sessions:{},
      sequence:1,
      events:[{kind:'start',t:5000,who:'/root'}],
      result:'Parser fixed'
    }
  });
  owner.close();

  const calls=[];
  let shouldFail=false;
  const {get,post}=await openHub({},{
    replyRunner:async req=>{
      calls.push(req);
      if(shouldFail)throw Error('客户端连接超时');
      return {text:'已收到：'+req.rawPrompt,model:'mock-model-v1'};
    }
  });

  // 1) CLI-hosted chat direct reply dispatches to provider and persists assistant reply
  const cliReply=await post('hub/chat-reply',{
    projectId:pid,
    chatId:cliChatId,
    origin:'cli',
    lead:'codex',
    prompt:'请补充边界测试'
  });
  assert.equal(cliReply.status,200);
  assert.equal(cliReply.body.dispatched,true);
  assert.equal(cliReply.body.prepared.mode,'direct_resume');
  assert.equal(cliReply.body.reply.role,'assistant');
  assert.match(cliReply.body.reply.text,/已收到：请补充边界测试/);
  assert.equal(calls.length,1);
  assert.equal(calls[0].lead,'codex');
  assert.equal(calls[0].cwd,projA);

  const stream=await get(`hub/chat-stream?projectId=${pid}&chatId=${encodeURIComponent(cliChatId)}&origin=cli&lead=codex`);
  assert.equal(stream.status,200);
  assert.ok(stream.body.items.some(i=>i.kind==='batch_card'));
  assert.ok(stream.body.items.some(i=>i.kind==='message'&&i.role==='user'&&i.text.includes('补充边界测试')));
  assert.ok(stream.body.items.some(i=>i.kind==='message'&&i.role==='assistant'&&i.text.includes('已收到：请补充边界测试')));

  // 1b) Second turn in the same CLI chat includes prior saved turns in dispatch prompt (multi-turn memory)
  const cliReply2=await post('hub/chat-reply',{
    projectId:pid,
    chatId:cliChatId,
    origin:'cli',
    lead:'codex',
    prompt:'再加一个空字符串用例'
  });
  assert.equal(cliReply2.status,200);
  assert.equal(cliReply2.body.dispatched,true);
  assert.match(calls[1].prompt,/请补充边界测试/);
  assert.match(calls[1].prompt,/已收到：请补充边界测试/);
  assert.match(calls[1].prompt,/再加一个空字符串用例/);

  // 2) Desktop-native chat without live injection falls back to handover continuation and dispatches
  const nativeReply=await post('hub/chat-reply',{
    projectId:pid,
    chatId:nativeChatId,
    origin:'native',
    lead:'deepseek',
    title:'Native DeepSeek Chat',
    prompt:'继续排查内存占用'
  });
  assert.equal(nativeReply.status,200);
  assert.equal(nativeReply.body.dispatched,true);
  assert.equal(nativeReply.body.prepared.mode,'handover_continuation');
  assert.equal(nativeReply.body.prepared.continuedFromNative,true);
  assert.equal(nativeReply.body.prepared.badge,'已从原生对话续接');
  assert.match(nativeReply.body.reply.text,/已收到：继续排查内存占用/);
  assert.match(calls[2].prompt,/已从原生对话续接/);

  // Continued CLI stream retains both user & assistant turns
  const continuedStream=await get(`hub/chat-stream?projectId=${pid}&chatId=${encodeURIComponent(nativeChatId)}&origin=cli&lead=deepseek`);
  assert.equal(continuedStream.status,200);
  assert.ok(continuedStream.body.items.some(i=>i.kind==='message'&&i.role==='assistant'&&i.text.includes('已收到：继续排查内存占用')));

  // 3) Provider failure returns explicit 502 error (never silently 200 with dispatched:false)
  shouldFail=true;
  const failedReply=await post('hub/chat-reply',{
    projectId:pid,
    chatId:cliChatId,
    origin:'cli',
    lead:'codex',
    prompt:'触发失败测试'
  });
  assert.equal(failedReply.status,502);
  assert.equal(failedReply.body.dispatched,false);
  assert.match(failedReply.body.error,/超时/);
});

test('single shared SSE connection supports dynamic workspace <-> project subscription',async t=>{
  const {projA,openHub}=setupFixture(t);
  await manageProject(['open',projA],async()=>({}));
  const pid=projectId(projA);
  const {host,post}=await openHub();

  const ctrl=new AbortController();
  const res=await fetch(host.url+'events?scope=workspace',{signal:ctrl.signal});
  assert.equal(res.status,200);
  const reader=res.body.getReader();
  const dec=new TextDecoder();
  let buf='',clientId=null;
  while(!clientId){
    const {value,done}=await reader.read();
    if(done)break;
    buf+=dec.decode(value,{stream:true});
    const m=/event: ready\ndata: (\{[^\n]+\})/.exec(buf);
    if(m)clientId=JSON.parse(m[1]).clientId;
  }
  assert.ok(clientId,'expected SSE ready event with clientId');

  const sub=await post('events/subscribe',{clientId,scope:'project',projectId:pid});
  assert.equal(sub.status,200);
  assert.equal(sub.body.scope,'project');
  assert.equal(sub.body.projectId,pid);

  ctrl.abort();
});

test('CLI hub / workspace-hub launcher supports --open, --app fallback, and singleton reuse',{timeout:30000},async t=>{
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-hub-cli-')));
  const prevHome=process.env.HIVANTOJI_HOME;
  process.env.HIVANTOJI_HOME=dir;
  t.after(async()=>{
    await hub({action:'stop'}).catch(()=>{});
    if(prevHome===undefined)delete process.env.HIVANTOJI_HOME;else process.env.HIVANTOJI_HOME=prevHome;
    rmSync(dir,{recursive:true,force:true,maxRetries:5});
  });

  // hubUrl validation
  const base='http://127.0.0.1:45678/'+'a'.repeat(48)+'/';
  assert.equal(hubUrl(base,{view:'workspace'}),base+'?view=workspace');
  assert.throws(()=>hubUrl('https://example.com/',{}));
  assert.throws(()=>hubUrl(base,{project:'../evil'}));

  // findAppBrowser & openAppWindow fallback
  assert.equal(findAppBrowser({},'win32',()=>false),null);
  let fallbackUrl=null;
  await openAppWindow(base,u=>{fallbackUrl=u;},null);
  assert.equal(fallbackUrl,base);

  // CLI alias status check
  const statusHub=JSON.parse(execFileSync(process.execPath,[cli,'hub','status'],{encoding:'utf8',windowsHide:true}));
  assert.deepEqual(statusHub,{running:false,active:false});
  const statusAlias=JSON.parse(execFileSync(process.execPath,[cli,'workspace-hub','status'],{encoding:'utf8',windowsHide:true}));
  assert.deepEqual(statusAlias,{running:false,active:false});

  // Start detached Hub with --app mode and verify singleton reuse + stop
  const launched=[];
  const r1=await hub({action:'open',app:true},u=>launched.push(u));
  assert.equal(r1.running,true);
  assert.equal(r1.appMode,true);
  assert.equal(r1.reused,false);
  assert.equal(launched.length,1);

  const r2=await hub({action:'open',app:false},u=>launched.push(u));
  assert.equal(r2.reused,true);
  assert.equal(new Set(launched.map(u=>u.split('?')[0])).size,1);

  const stopped=JSON.parse(execFileSync(process.execPath,[cli,'workspace-hub','stop'],{encoding:'utf8',windowsHide:true}));
  assert.equal(stopped.stopped,true);
});

test('hub skeleton discovers allowDirs + historical task projects when projects.sqlite is absent, excluding unauthorized roots',async t=>{
  const {dir,tasksFile,openHub}=setupFixture(t);
  const workDir=join(dir,'work');
  const allowedProj=join(workDir,'add-demo');
  const allowedGitDir=join(dir,'direct-git-repo');
  const unauthProj=join(dir,'outside-secret');
  for(const d of [allowedProj,allowedGitDir,join(allowedGitDir,'.git'),unauthProj])mkdirSync(d,{recursive:true});

  // No projects.sqlite! Only config.json allowDirs + tasks.sqlite history.
  writeFileSync(join(dir,'config.json'),JSON.stringify({allowDirs:[workDir,allowedGitDir]},null,2),'utf8');

  const owner=store(tasksFile);
  owner.save({
    mode:'solo',
    goal:'Add demo task',
    root:allowedProj,
    lead:'codex',
    run:{id:randomUUID(),mode:'solo',status:'done',sessionId:'workspace:aaaaaaaaaaaaaaaaaaaaaaaa',start:2000,end:3000,
      agents:{'/root':{name:'codex'}},stages:[],sessions:{},sequence:1,events:[{kind:'start',t:2000,who:'/root'}],result:'ok'}
  });
  owner.save({
    mode:'solo',
    goal:'Secret outside task',
    root:unauthProj,
    lead:'codex',
    run:{id:randomUUID(),mode:'solo',status:'done',sessionId:'workspace:bbbbbbbbbbbbbbbbbbbbbbbb',start:4000,end:5000,
      agents:{'/root':{name:'codex'}},stages:[],sessions:{},sequence:1,events:[{kind:'start',t:4000,who:'/root'}],result:'secret'}
  });
  owner.close();

  const {get}=await openHub();
  const skel=await get('hub/skeleton');
  assert.equal(skel.status,200);
  const ids=skel.body.projects.map(p=>p.id);
  assert.ok(ids.includes(projectId(allowedProj)),'expected allowDirs historical project add-demo');
  assert.ok(ids.includes(projectId(allowedGitDir)),'expected direct allowDir git repo');
  assert.ok(!ids.includes(projectId(unauthProj)),'must never expose unauthorized project outside allowDirs');

  // Drilling into discovered allowed project succeeds; unauthorized project returns 404
  const chats=await get('hub/project-chats?projectId='+projectId(allowedProj));
  assert.equal(chats.status,200);
  assert.equal(chats.body.chats.length,1);
  const denied=await get('hub/project-chats?projectId='+projectId(unauthProj));
  assert.equal(denied.status,404);
});

test('hub/project-chats matches Windows root case-insensitively across chat-*.sqlite native stores and Hub serves collaboration panel state',async t=>{
  const {projA,desktopDir,tasksFile,openHub}=setupFixture(t);
  await manageProject(['open',projA],async()=>({}));
  const pid=projectId(projA);

  // Flip drive-letter case on Windows (e.g. C:\ -> c:\) to simulate native client casing mismatch
  const altCaseRoot=process.platform==='win32'
    ? (projA[0]===projA[0].toUpperCase()?projA[0].toLowerCase():projA[0].toUpperCase())+projA.slice(1)
    : projA;

  // Write a native desktop run into .swarm-local/chat-<24hex>.sqlite
  const nativeDbFile=join(desktopDir,'chat-'+'a'.repeat(24)+'.sqlite');
  const nativeRunId=randomUUID();
  const nativeSessionId='codex:'+'b'.repeat(24);
  const nativeStore=store(nativeDbFile);
  nativeStore.save({
    mode:'federated',
    goal:'Native multi-agent collaboration',
    root:altCaseRoot,
    lead:'codex',
    run:{
      id:nativeRunId,
      mode:'federated',
      status:'done',
      sessionId:nativeSessionId,
      start:7000,
      end:8000,
      agents:{'/root':{name:'codex'},'/root/M1':{name:'deepseek'}},
      stages:[{id:'s1',label:'Done'}],
      sessions:{lead:1,M1:1},
      sequence:2,
      events:[{kind:'start',t:7000,who:'/root'},{kind:'done',t:8000,who:'/root'}],
      result:'Native collaboration delivered'
    }
  });
  nativeStore.close();

  const {host,get}=await openHub();

  // 1) hub/project-chats finds the native chat despite drive-letter case difference
  const chats=await get('hub/project-chats?projectId='+pid);
  assert.equal(chats.status,200);
  assert.equal(chats.body.chats.length,1);
  assert.equal(chats.body.chats[0].chatId,nativeSessionId);
  assert.equal(chats.body.chats[0].origin,'native');
  assert.equal(chats.body.chats[0].originLabel,'桌面原生');
  assert.equal(chats.body.chats[0].batches[0].id,nativeRunId);

  // 2) Hub collaboration panel endpoints serve full panel state per projectId (read-only, zero lock)
  const panelStateRes=await fetch(`${host.url}panel/state?id=${nativeRunId}&projectId=${pid}`,{headers:{'X-Swarm-View':'1'}});
  assert.equal(panelStateRes.status,200);
  const panelState=await panelStateRes.json();
  assert.equal(panelState.runs.length,1);
  assert.equal(panelState.runs[0].id,nativeRunId);
  assert.equal(panelState.runs[0].mode,'federated');

  const panelOutcomeRes=await fetch(`${host.url}panel/outcome?id=${nativeRunId}&projectId=${pid}`,{headers:{'X-Swarm-View':'1'}});
  assert.equal(panelOutcomeRes.status,200);

  // 2b) Embedded panel iframe calls GET panel/outcome?id=<batchId> WITHOUT projectId -> must still return 200 OK
  const outcomeNoPidRes=await fetch(`${host.url}panel/outcome?id=${nativeRunId}`,{headers:{'X-Swarm-View':'1'}});
  assert.equal(outcomeNoPidRes.status,200);
  const outcomeNoPid=await outcomeNoPidRes.json();
  assert.ok(outcomeNoPid&&!outcomeNoPid.error,'expected valid outcome summary without projectId');

  const statusRes=await get(`status?id=${nativeRunId}&projectId=${pid}`);
  assert.equal(statusRes.status,200);
  assert.equal(statusRes.body.id,nativeRunId);
  assert.equal(statusRes.body.desktop,true);

  // Verify no .owner.sqlite lock created on tasksFile
  assert.ok(!existsSync(tasksFile+'.owner.sqlite'));
});

test('POST hub/open-client validates lead & project authorization and invokes safe desktop launcher',async t=>{
  const {projA,openHub}=setupFixture(t);
  await manageProject(['open',projA],async()=>({}));
  const pid=projectId(projA);

  const opened=[];
  let installed=true;
  const {post}=await openHub({},{
    openClient:async req=>{
      opened.push(req);
      return {launched:installed};
    }
  });

  // Invalid lead -> 400
  const badLead=await post('hub/open-client',{lead:'bash;rm',projectId:pid});
  assert.equal(badLead.status,400);

  // Unauthorized projectId -> 404
  const badProj=await post('hub/open-client',{lead:'antigravity',projectId:'0'.repeat(24)});
  assert.equal(badProj.status,404);

  // Valid lead & authorized project -> 200
  const ok=await post('hub/open-client',{lead:'antigravity',projectId:pid});
  assert.equal(ok.status,200);
  assert.equal(ok.body.launched,true);
  assert.equal(ok.body.label,'Antigravity');
  assert.equal(opened.length,1);
  assert.equal(opened[0].root,projA);

  // Desktop app not installed -> 404 with clear message
  installed=false;
  const missing=await post('hub/open-client',{lead:'codex',projectId:pid});
  assert.equal(missing.status,404);
  assert.match(missing.body.error,/Codex/);
});

test('Hub batch switching returns selected batch state while preserving project chats',async t=>{
  const {projA,tasksFile,openHub}=setupFixture(t);
  await manageProject(['open',projA],async()=>({}));
  const pid=projectId(projA);
  const sid='workspace:'+'c'.repeat(24);
  const batch1=randomUUID(),batch2=randomUUID();

  const owner=store(tasksFile);
  owner.save({
    mode:'solo',goal:'Batch One',root:projA,lead:'codex',
    run:{id:batch1,mode:'solo',status:'done',sessionId:sid,start:1000,end:2000,
      agents:{'/root':{name:'codex'}},stages:[],sessions:{},sequence:1,events:[{kind:'start',t:1000,who:'/root'}],result:'r1'}
  });
  owner.save({
    mode:'federated',goal:'Batch Two',root:projA,lead:'codex',
    run:{id:batch2,mode:'federated',status:'done',sessionId:sid,start:3000,end:4000,
      agents:{'/root':{name:'codex'},'/root/M1':{name:'deepseek'}},stages:[],sessions:{},sequence:2,events:[{kind:'start',t:3000,who:'/root'}],result:'r2'}
  });
  owner.close();

  const {host,get}=await openHub();
  const s1=await (await fetch(`${host.url}panel/state?id=${batch1}&projectId=${pid}`,{headers:{'X-Swarm-View':'1'}})).json();
  assert.equal(s1.runs.length,1);
  assert.equal(s1.runs[0].id,batch1);
  const s2=await (await fetch(`${host.url}panel/state?id=${batch2}&projectId=${pid}`,{headers:{'X-Swarm-View':'1'}})).json();
  assert.equal(s2.runs.length,1);
  assert.equal(s2.runs[0].id,batch2);
  assert.equal(s2.runs[0].mode,'federated');

  const chats=await get('hub/project-chats?projectId='+pid);
  assert.equal(chats.status,200);
  assert.equal(chats.body.chats.length,1);
  assert.equal(chats.body.chats[0].batchCount,2);
});

test('Hub supports full free space lifecycle: create, skeleton listing, bunny/chats/search, and space file management',async t=>{
  const {tasksFile,openHub}=setupFixture(t);
  const {host,get,post,origin}=await openHub();

  // 1) Create a free space via Hub API
  const created=await post('hub/projects',{action:'create-space',name:'Free Research Space'});
  assert.equal(created.status,200);
  const spaceId=created.body.space.id;
  const spaceRoot=created.body.space.root;

  // Add a file to outputs/ so space view & global search find it
  writeFileSync(join(spaceRoot,'outputs','notes.md'),'# Free Space Note\nQuantum architecture memo.\n','utf8');

  // Add a batch inside the free space
  const runId=randomUUID();
  const owner=store(tasksFile);
  owner.save({
    mode:'solo',goal:'Analyze quantum memo',root:spaceRoot,lead:'deepseek',
    run:{id:runId,mode:'solo',status:'done',sessionId:'workspace:'+'d'.repeat(24),start:1000,end:2000,
      agents:{'/root':{name:'deepseek'}},stages:[],sessions:{},sequence:1,events:[{kind:'start',t:1000,who:'/root'}],result:'Memo done'}
  });
  owner.close();

  // 2) Appears in hub/skeleton with kind='free', spaceId, root, and bunny
  const skel=await get('hub/skeleton');
  assert.equal(skel.status,200);
  const spEntry=skel.body.spaces.find(s=>s.id===spaceId);
  assert.ok(spEntry,'expected free space in hub/skeleton');
  assert.equal(spEntry.kind,'free');
  assert.equal(spEntry.spaceId,spaceId);
  assert.equal(spEntry.bunny.tokenCost,0);

  // 3) Drilling into free space works for chats, bunny, search, and space file view
  const chats=await get('hub/project-chats?projectId='+spaceId);
  assert.equal(chats.status,200);
  assert.equal(chats.body.isSpace,true);
  assert.equal(chats.body.chats.length,1);

  const bunny=await get('hub/project-bunny?projectId='+spaceId);
  assert.equal(bunny.status,200);
  assert.equal(bunny.body.bunny.tokenCost,0);

  const searchRes=await post('hub/search',{query:'Quantum architecture'});
  assert.equal(searchRes.status,200);
  assert.ok(searchRes.body.results.some(r=>r.anchor?.spaceId===spaceId));

  // 4) GET space & POST space work in Hub mode with ?projectId=<spaceId>
  const spView=await get('space?projectId='+spaceId);
  assert.equal(spView.status,200);
  assert.equal(spView.body.name,'Free Research Space');
  assert.ok(spView.body.files.some(f=>f.file==='outputs/notes.md'));

  const renamed=await fetch(`${host.url}space?projectId=${spaceId}`,{
    method:'POST',
    headers:{origin,'Content-Type':'application/json'},
    body:JSON.stringify({action:'rename',name:'Renamed Free Space'})
  });
  assert.equal(renamed.status,200);
  const spView2=await get('space?projectId='+spaceId);
  assert.equal(spView2.body.name,'Renamed Free Space');
});

test('Hub serves GET update and GET hub/settings with version, config overview, and external sources',async t=>{
  const {dir,openHub}=setupFixture(t);
  writeFileSync(join(dir,'config.json'),JSON.stringify({
    clients:['codex','antigravity'],
    allowDirs:[dir],
    maxMembers:4,
    autoOpen:true
  },null,2),'utf8');

  const {get}=await openHub();
  const upd=await get('update');
  assert.equal(upd.status,200);
  assert.ok(typeof upd.body.label==='string');

  const cfg=await get('hub/settings');
  assert.equal(cfg.status,200);
  assert.deepEqual(cfg.body.config.clients,['codex','antigravity']);
  assert.deepEqual(cfg.body.config.allowDirs,[dir]);
  assert.equal(cfg.body.config.maxMembers,4);
  assert.ok(Array.isArray(cfg.body.sources));

  // GET mobile returns 200 (not 404) in Hub mode so 手机查看 QR drawer works
  const mob=await get('mobile');
  assert.equal(mob.status,200);
  assert.ok(Array.isArray(mob.body.interfaces));
});

test('Hub restores v2.6.4 project parity: workspace?projectId, inventory-enabled, worktrees, and watchAvailable',async t=>{
  const {projA,tasksFile,openHub}=setupFixture(t);
  await manageProject(['open',projA],async()=>({}));
  const pid=projectId(projA);
  const runId=randomUUID();

  const owner=store(tasksFile);
  owner.save({
    mode:'solo',goal:'Running parity batch',root:projA,lead:'codex',
    run:{id:runId,mode:'solo',status:'running',sessionId:'workspace:'+'e'.repeat(24),start:1000,
      agents:{'/root':{name:'codex'}},stages:[],sessions:{},sequence:1,events:[{kind:'start',t:1000,who:'/root'}]}
  });
  owner.close();

  const {get}=await openHub();

  // 1) GET workspace?projectId=<pid> returns project metadata with watchAvailable:true
  const ws=await get('workspace?projectId='+pid);
  assert.equal(ws.status,200);
  assert.equal(ws.body.projectId,pid);
  assert.equal(ws.body.watchAvailable,true);
  assert.equal(ws.body.capabilities.files,true);

  // 2) GET inventory-enabled?projectId=<pid> returns boolean (false for non-git folder, never 404)
  const inv=await get('inventory-enabled?projectId='+pid);
  assert.equal(inv.status,200);
  assert.equal(inv.body,false);

  // 3) GET status?id=<runId>&projectId=<pid> reports watchAvailable:true for running Hub batch
  const st=await get(`status?id=${runId}&projectId=${pid}`);
  assert.equal(st.status,200);
  assert.equal(st.body.id,runId);
  assert.equal(st.body.watchAvailable,true);
});

test('an empty home can group spaces before any project and read a partial legacy catalog',async t=>{
  const {dir,openHub}=setupFixture(t);
  const {get,post}=await openHub();
  const {DatabaseSync}=await import('node:sqlite');
  const legacy=new DatabaseSync(join(dir,'projects.sqlite'));
  legacy.exec('CREATE TABLE space_imports(space_id TEXT,target_root TEXT,imported_at INTEGER)');
  legacy.close();
  assert.equal((await get('hub/skeleton')).status,200);
  const members=[ensureSpace(null,'one'),ensureSpace(null,'two')].map(s=>({type:'space',key:s.id}));
  const res=await post('hub/groups',{action:'create',name:'Research',members});
  assert.equal(res.status,200,JSON.stringify(res.body));
  assert.equal((await get('hub/skeleton')).body.groups[0].members.length,2);
});

test('hub routes starts to the selected project, persists before success and keeps ownership scoped',async t=>{
  const {projA,projB,tasksFile,openHub}=setupFixture(t);
  for(const root of [projA,projB])await manageProject(['open',root],async()=>({}));
  const a=projectId(projA),b=projectId(projB);
  const {get,post,host}=await openHub({turn:async()=> 'answer'});
  const data={mode:'solo',goal:'first run',watch:false,team:[{id:'codex',model:'demo',effort:''}]};
  assert.equal((await post('start',data)).status,400);
  assert.equal((await post('start?projectId=unknown',data)).status,404);
  const start=await post('start?projectId='+b,data);
  assert.equal(start.status,200,JSON.stringify(start.body));
  await host.finished;
  const id=start.body.id;
  const list=await get('history?projectId='+b);
  assert.equal(list.body[0].id,id);
  assert.equal(list.body[0].status,'done');
  assert.match(list.body[0].sessionId,/^workspace:/);
  assert.equal((await get('history?projectId='+a)).body.length,0);
  const detail=await get('status?projectId='+b+'&id='+id);
  assert.equal(detail.body.result,'answer');
  assert.equal((await get('hub/project-chats?projectId='+b+'&runId='+randomUUID())).body.chats.length,0);
  assert.equal((await get('hub/project-chats?projectId='+b+'&runId='+id)).body.chats[0].chatId,list.body[0].sessionId);
  assert.equal((await post('review-rework?projectId='+b,{id})).status,400);
  const owner=store(tasksFile);
  try{
    assert.equal(owner.read(id).root,projB);
    assert.notEqual((await post('start?projectId='+b,data)).status,200);
  }finally{owner.close();}
});

test('hub approval reaches the original scheduler, never an unrelated project',async t=>{
  const {projA,projB,tasksFile,openHub}=setupFixture(t);
  for(const root of [projA,projB])await manageProject(['open',root],async()=>({}));
  const {DatabaseSync}=await import('node:sqlite');
  const guard={epoch:randomUUID(),pause:randomUUID(),pending:[{id:randomUUID(),member:'lead',question:'continue?'}]};
  const id=randomUUID(),pid=projectId(projA);
  const owner=store(tasksFile);
  const db=new DatabaseSync(tasksFile);
  try{
    db.exec('CREATE TABLE decisions(request TEXT PRIMARY KEY,epoch TEXT,payload TEXT)');
    owner.save({root:projA,mode:'solo',lead:'codex',goal:'approved',run:{id,mode:'solo',status:'running',start:1,guard,agents:{},events:[],sessions:{}}});
    const {post}=await openHub();
    const msg={id,epoch:guard.epoch,request:guard.pending[0].id,action:'continue'};
    assert.notEqual((await post('panel/decision?projectId='+projectId(projB),msg)).status,200);
    assert.equal((await post('panel/decision?projectId='+pid,msg)).status,200);
    assert.equal(JSON.parse(db.prepare('SELECT payload FROM decisions').get().payload).action,'continue');
    assert.notEqual((await post('decision',msg)).status,200);
  }finally{db.close();owner.close();}
});

test('hub search and groups use the same discovered roots without registering new projects',async t=>{
  const {dir,projA,openHub,tasksFile}=setupFixture(t);
  writeFileSync(join(dir,'config.json'),JSON.stringify({allowDirs:[dir]}));
  const owner=store(tasksFile);
  const id=randomUUID();
  owner.save({root:projA,goal:'allowdirsample',lead:'codex',run:{id,status:'done',start:3,events:[]}});
  owner.close();
  const {get,post}=await openHub();
  const pid=projectId(projA);
  const search=await post('hub/search',{projectId:pid,query:'allowdirsample'});
  assert.ok(search.body.results.some(r=>r.anchor?.runId===id));
  assert.equal((await get('hub/search?projectId=unknown&q=allowdirsample')).status,404);
  assert.equal((await post('hub/search',{projectId:'unknown',query:'allowdirsample'})).status,404);
  const group=await post('hub/groups',{action:'create',name:'demo',members:[{type:'project',key:projA}]});
  assert.equal(group.status,200);
  assert.equal((await get('hub/skeleton')).body.groups[0].members.length,1);
  assert.deepEqual(await manageProject(['list']),[]);
  writeFileSync(join(dir,'config.json'),'{}');
  assert.equal((await get('hub/skeleton')).body.groups[0].members.length,0);
});

test('hub pages follow WAL updates, reject inconsistent roots and reflect new desktop databases',async t=>{
  const {projA,projB,tasksFile,desktopDir,openHub}=setupFixture(t);
  for(const root of [projA,projB])await manageProject(['open',root],async()=>({}));
  const {DatabaseSync}=await import('node:sqlite');
  const pid=projectId(projA),id=randomUUID(),other=randomUUID(),sid='workspace:'+'e'.repeat(24);
  const state={root:projA,lead:'codex',goal:'original',run:{id,start:25,sessionId:sid,status:'running',guard:{pending:[{question:'ok?'}]}}};
  const db=new DatabaseSync(tasksFile);
  try{
    db.exec('PRAGMA journal_mode=WAL; CREATE TABLE tasks(id TEXT PRIMARY KEY, data TEXT NOT NULL)');
    const put=db.prepare('REPLACE INTO tasks VALUES(?,?)');
    put.run(id,JSON.stringify(state));
    put.run(other,JSON.stringify({...state,root:projB,run:{id:other,start:88,projectId:pid}}));
    const {get}=await openHub();
    const url='hub/project-chats?projectId='+pid;
    const first=(await get(url)).body;
    assert.equal(first.total,1);
    assert.equal(first.chats[0].status,'needs_input');
    assert.equal((await get('hub/project-chats?projectId='+projectId(projB))).body.total,1);
    const foreign=(await get('status?projectId='+pid+'&id='+other)).body;
    assert.equal(foreign.status,'idle');
    assert.equal(foreign.id,undefined);
    Object.assign(state.run,{status:'done',guard:null,result:'updated',end:50});
    Object.assign(state,{target:'branch',commits:['a','b'],checks:[{test:{passed:true},review:{approved:false}}]});
    put.run(id,JSON.stringify(state));
    const next=(await get(url)).body.chats[0];
    assert.equal(next.status,'done');
    assert.equal(next.batches[0].result,'updated');
    const stream=(await get('hub/chat-stream?projectId='+pid+'&chatId='+sid+'&origin=cli&lead=codex')).body;
    assert.deepEqual(stream.items.find(i=>i.kind==='batch_card').delivery,
      {hasDiff:true,branch:'branch',commitCount:2,passed:true,approved:false});
    const native=new DatabaseSync(join(desktopDir,'chat-'+'d'.repeat(24)+'.sqlite'));
    try{
      native.exec('CREATE TABLE tasks(id TEXT PRIMARY KEY,data TEXT NOT NULL)');
      native.prepare('INSERT INTO tasks VALUES(?,?)').run(other,JSON.stringify({...state,run:{id:other,start:80}}));
    }finally{native.close();}
    assert.equal((await get(url)).body.total,2);
    db.exec('DELETE FROM tasks');
    assert.equal((await get(url)).body.total,1);
    assert.equal((await get(url+'&origin=cli')).body.total,0);
  }finally{db.close();}
});

test('free-space decisions count once on the home page and appear in their group',async t=>{
  const {openHub,tasksFile}=setupFixture(t);
  const space=ensureSpace(null,'One'),second=ensureSpace(null,'Two');
  const {connect}=await import('../host/watch/service.mjs');
  const watch=connect(space.root),id=randomUUID(),now=Date.now();
  try{
    watch.prepare('INSERT INTO subscriptions VALUES(?,?,?,?,?,?,?,?,?)').run(id,tasksFile,null,null,0,0,now,now+10000,
      JSON.stringify({health:'decision',incidents:[{code:'W03',open:true,at:now}],digest:{lead:'codex',mode:'code'}}));
  }finally{watch.close();}
  const {get,post}=await openHub();
  const group=await post('hub/groups',{action:'create',name:'pending',members:[space,second].map(s=>({type:'space',key:s.id}))});
  assert.equal(group.status,200);
  const {body}=await get('hub/skeleton');
  assert.equal(body.groups[0].bunny.status,'needs-decision');
  assert.deepEqual(body.pendingDecisions.map(d=>[d.projectId,d.runId]),[[space.id,id]]);
});

test('desktop catalog preserves order and detects folders, unborn repositories and commits',async t=>{
  const {projA,projB}=setupFixture(t);
  const {manageSpace,listWorkspaces}=await import('../host/spaces.mjs');
  const git=(...args)=>execFileSync('git',['-c','core.hooksPath=','-c','commit.gpgSign=false',
    '-c','user.name=Test','-c','user.email=t@example.invalid',...args],{cwd:projA,windowsHide:true,stdio:'pipe'});
  for(const root of [projA,projB])await manageProject(['open',root],async()=>({}));
  ensureSpace(null,'free');
  const check=async kind=>{
    const rows=await manageSpace(['catalog']);
    assert.deepEqual(rows.map(r=>[r[0],r[3]]),listWorkspaces().map(s=>[s.id,s.kind]));
    assert.equal(rows.find(r=>r[2]===projA)[3],kind);
  };
  await check('folder');
  git('init','-q');
  await check('unborn');
  git('commit','--allow-empty','-qm','initial');
  await check('git');
});
