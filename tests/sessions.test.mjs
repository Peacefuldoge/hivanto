import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {binding,router} from '../host/native.mjs';
import {desktopHistory} from '../host/desktop-history.mjs';
import {aggregate} from '../host/sessions.mjs';
import {marker,watchDirectory} from '../host/watch/pulse.mjs';
import {watchSnapshot,watchForRun} from '../host/watch/service.mjs';
import {readTask} from '../host/desktop-history.mjs';
import {existsSync} from 'node:fs';
import {scrub} from '../bridge/src/process.js';

async function fixture(t,lookup){
  const root=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-session-')));
  const config={...binding(['codex','--root',root]),file:join(root,'chat-'+'0'.repeat(24)+'.sqlite')};
  let native='private-thread';
  const api=await router(config,{list:[{id:'codex'}],scrub,discoverSession:lookup|| (async()=>native)});
  t.after(async()=>{await api.close();rmSync(root,{recursive:true,force:true,maxRetries:3});});
  async function start(extra={},status='done'){
    const {contextKey}=await api.invoke('context',{});
    const r=await api.invoke('start',{mode:'solo',goal:'private goal',contextKey,...extra});
    await api.invoke('observe',{id:r.id,status,summary:'private decision token=confidential'});
    return r;
  }
  return {root,file:config.file,api,start,change:id=>{native=id;}};
}

test('Watch follows a verified chat across launches and restarts until explicitly re-enabled',async t=>{
  const {api,start,change}=await fixture(t);
  const context=()=>api.invoke('context',{});
  const begin=async()=>api.invoke('start',{...await context(),mode:'solo',goal:'same name'});
  const a=await begin();
  assert.equal(a.watch.active,true);
  await api.invoke('watch',{id:a.id,action:'stop'});
  await api.invoke('observe',{id:a.id,status:'done'});
  assert.equal((await start()).watch,undefined);
  change('other-thread');
  assert.equal((await start()).watch.active,true);
  await api.close();
  const next=await fixture(t);
  assert.equal((await next.start()).watch,undefined);
  const b=await next.api.invoke('start',{...await next.api.invoke('context',{}),mode:'solo',goal:'same name'});
  await next.api.invoke('watch',{id:b.id,action:'start'});
  assert.equal((await next.api.invoke('observe',{id:b.id,status:'done'})).watch.health,'done');
  assert.equal((await next.start()).watch.active,true);
  assert.equal((await next.start({watch:false})).watch,undefined);
  assert.equal((await next.start()).watch,undefined);
  assert.equal((await next.start({watch:true})).watch.active,true);
  assert.equal((await next.start()).watch.active,true);
});

test('late receipt applies the saved Watch preference without affecting other chats',async t=>{
  const {api,start,root,file}=await fixture(t);
  await start({watch:false});
  const direct=await api.invoke('start',{mode:'solo',goal:'late receipt'});
  assert.deepEqual(direct.watch,{health:'waiting',enabled:false,active:false,manual:true});
  assert.equal((await api.invoke('watch',{action:'status',id:direct.id})).watch.health,'waiting');
  const run=readTask(file,root,direct.id).run;
  assert.equal(existsSync(marker(root,run.executionId)),false);
  assert.equal(existsSync(watchDirectory(root)),false);
  await api.invoke('observe',{id:direct.id,events:[{id:'lead',kind:'progress',step:'verify'}]});
  for(let n=0;n<40;n++){
    const state=await api.invoke('status',{});
    if(state.sessionId&&!state.watch)break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const linked=await api.invoke('status',{});
  assert.ok(linked.sessionId);
  assert.equal(linked.watch,undefined);
  assert.equal(existsSync(watchDirectory(root)),false);
  await api.invoke('observe',{id:direct.id,status:'done'});
  await start({watch:true});
});

test('a new chat waits without a worker, then subscribes once when verified',async t=>{
  const {api,root,file,change}=await fixture(t);
  change('new-late-chat');
  const run=await api.invoke('start',{mode:'solo',goal:'wait'});
  assert.equal(run.watch.health,'waiting');
  assert.equal(watchSnapshot(root,run.id),undefined);
  assert.equal(existsSync(watchDirectory(root)),false);
  assert.equal(run.watch.manual,true);
  const state=readTask(file,root,run.id);
  assert.equal(watchForRun(root,{...state.run,watchPendingUntil:1}).manual,true);
  for(let n=0;n<40&&!watchSnapshot(root,run.id)?.active;n++)await new Promise(resolve=>setTimeout(resolve,100));
  assert.equal((await api.invoke('status',{})).watch.active,true);
  assert.ok(existsSync(marker(root,state.run.executionId)));
  await api.invoke('observe',{id:run.id,status:'done'});
  assert.equal(watchSnapshot(root,run.id).health,'done');
});

test('manual choices stop discovery, apply immediately and leave saved preferences intact',async t=>{
  let attempts=0;
  const {api,start}=await fixture(t,async()=>{attempts++;return 'manual-chat';});
  await start({watch:false});
  attempts=0;
  const run=await api.invoke('start',{mode:'solo',goal:'manual'});
  const watch=async action=>(await api.invoke('watch',{id:run.id,action})).watch;
  await watch('stop');
  assert.equal((await watch('status')).health,'off');
  await watch('start');
  await watch('mute');
  await new Promise(resolve=>setTimeout(resolve,650));
  assert.equal(attempts,0);
  const current=await api.invoke('status',{});
  assert.equal(current.sessionId,undefined);
  assert.equal(current.watch.active,true);
  assert.equal(current.watch.muted,true);
  await api.invoke('observe',{id:run.id,status:'done'});
  assert.equal((await start()).watch,undefined);
});

test('an explicit unbound launch never probes for identity',async t=>{
  let attempts=0;
  const {api}=await fixture(t,async()=>{attempts++;return 'explicit';});
  for(const watch of [true,false]){
    const run=await api.invoke('start',{mode:'solo',goal:'manual',watch});
    assert.equal(run.watch.active,watch);
    await new Promise(resolve=>setTimeout(resolve,450));
    assert.equal(attempts,0);
    await api.invoke('observe',{id:run.id,status:'done'});
  }
});

test('manual stop discards a receipt already in flight and prevents retries',{timeout:7000},async t=>{
  const entered=Promise.withResolvers(),receipt=Promise.withResolvers();
  let attempts=0;
  const {api}=await fixture(t,async()=>{attempts++;entered.resolve();return receipt.promise;});
  const {id}=await api.invoke('start',{mode:'solo',goal:'late'});
  await entered.promise;
  await api.invoke('watch',{id,action:'stop'});
  receipt.resolve('late-chat');
  await new Promise(resolve=>setTimeout(resolve,1500));
  const state=await api.invoke('status',{});
  assert.equal(state.watch.health,'off');
  assert.equal(state.sessionId,undefined);
  assert.equal(attempts,1);
  await api.invoke('observe',{id,status:'done'});
});

test('ending before discovery never creates a subscription',async t=>{
  const {api,root}=await fixture(t);
  const run=await api.invoke('start',{mode:'solo',goal:'quick'});
  assert.equal(run.watch.health,'waiting');
  const result=await api.invoke('observe',{id:run.id,status:'done'});
  assert.equal(result.watch,undefined);
  await new Promise(resolve=>setTimeout(resolve,600));
  assert.equal((await api.invoke('status',{})).sessionId,undefined);
  assert.equal(existsSync(watchDirectory(root)),false);
});

test('explicit continuation is bounded, redacted and scoped to a verified conversation',async t=>{
  const {root,api,start,change}=await fixture(t);
  const a=await start();
  const b=await start({inherit:true});
  assert.equal(b.sessionId,a.sessionId);
  assert.equal(b.previousRunId,a.id);
  assert.equal(b.inheritedFrom,a.id);
  assert.equal(b.inheritedContext.summary,'private decision token=[hidden]');
  assert.doesNotMatch(JSON.stringify(api.cardData(b)),/private|confidential/);
  const c=await start();
  assert.equal(c.previousRunId,b.id);
  assert.ok(!c.inheritedFrom&&!c.inheritedContext);
  change('another private thread');
  const d=await start({inherit:true});
  assert.notEqual(d.sessionId,c.sessionId);
  assert.equal(d.projectId,c.projectId);
  assert.ok(!d.inheritedContext&&!d.previousRunId);
  const panel=await (await fetch(a.sideUrl+'snapshot',{headers:{'X-Hivantoji-History':'1'}})).json();
  assert.equal(panel.currentId,c.id);
  assert.equal(panel.run.sessionStats.batches,3);
  assert.equal(panel.history.find(r=>r.run.id===b.id).run.inheritedFrom,a.id);
  assert.doesNotMatch(JSON.stringify(panel),/private|confidential/);
  const reply=await api.invoke('status',{includeHistory:true,anchorId:a.id});
  assert.equal(reply.result,undefined);
  const inline=api.cardData(reply);
  assert.equal(inline.currentId,c.id);
  assert.equal((await api.invoke('status',{})).id,d.id);
  const rows=desktopHistory(root,root).list();
  assert.equal(rows.length,4);
  assert.equal(rows.find(r=>r.id===b.id).inheritedFrom,a.id);
  assert.equal(rows.find(r=>r.id===c.id).sessionStats.batches,3);
  assert.doesNotMatch(JSON.stringify(rows),/private|confidential/);
  assert.equal(desktopHistory(root,join(root,'another')).list().length,0);
});

test('failed predecessor blocks inheritance, keys cannot be replayed, direct starts never import context',async t=>{
  const {start,api}=await fixture(t);
  await start();
  const failed=await start({},'failed');
  const fresh=await start({inherit:true});
  assert.equal(fresh.previousRunId,failed.id);
  assert.equal(fresh.inheritanceRequested,true);
  assert.ok(!fresh.inheritedFrom&&!fresh.inheritedContext);
  const {contextKey}=await api.invoke('context',{});
  await start({contextKey});
  await assert.rejects(start({contextKey}),/凭据/);
  const direct=await start({inherit:true,contextKey:undefined});
  assert.ok(!direct.sessionId&&!direct.inheritedContext);
});

test('session totals count a resumed batch once, unknown usage is not a zero measurement',()=>{
  const sessionId='codex:'+'a'.repeat(24);
  const rows=aggregate([{sessionId,id:'resumed',start:1,end:6,tokens:9},
    {sessionId,id:'second',start:2,end:5,tokens:null},{id:'unbound',tokens:12}]);
  assert.deepEqual(rows[1].sessionStats,{currentId:'resumed',batches:2,tokens:9,durationMs:8,partial:true,measured:1});
  assert.equal(rows[2].sessionStats,undefined);
});

test('conversation routing keeps refinements, resets, exit and chat identity separate',async t=>{
  const {api,change,start}=await fixture(t);
  const turn=async(intent,update)=>api.invoke('turn',{...await api.invoke('context',{}),intent,update});
  assert.equal((await turn('activate')).action,'active');
  const first=await turn('new');
  assert.equal(first.settings.mode,'solo');
  const run=await api.invoke('start',{...first.settings,goal:'original',contextKey:first.contextKey});
  const appended=await turn('continue','refinement');
  assert.equal(appended.action,'appended');
  assert.equal(appended.id,run.id);
  assert.equal((await turn('new')).action,'wait');
  await api.invoke('observe',{id:run.id,status:'done',summary:'done'});
  const next=await turn('continue');
  assert.equal(next.inherit,true);
  const result=await start({contextKey:next.contextKey});
  assert.equal(result.inheritedFrom,run.id);
  assert.match(result.inheritedContext.goal,/refinement/);
  for(const intent of ['new','reset'])assert.equal((await turn(intent)).inherit,false);
  change('another');
  assert.equal((await turn('continue')).action,'inactive');
  change('private-thread');
  const stale=await turn('continue');
  await turn('exit');
  await assert.rejects(start({contextKey:stale.contextKey}),/批次已变化/);
  assert.equal((await turn('continue')).action,'inactive');
  await start({},'failed');
  assert.equal((await turn('continue')).inherit,false);
});
