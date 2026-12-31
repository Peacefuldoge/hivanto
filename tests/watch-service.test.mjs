import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,existsSync,writeFileSync,utimesSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {DatabaseSync} from 'node:sqlite';
import {store} from '../host/store.mjs';
import {serve} from '../host/server.mjs';
import {bindBatchWatch,watchSnapshot,control,connect,poll,list} from '../host/watch/service.mjs';
import {watchDirectory,marker} from '../host/watch/pulse.mjs';
import {desktopHistory} from '../host/desktop-history.mjs';
import {visual} from '../host/progress.mjs';
import {controls} from '../host/native.mjs';

const noWorker={launch:async()=>{}};
function fixture(t,lead='codex'){
  const root=mkdtempSync(join(process.env.HIVANTOJI_HOME,'repo-'));
  const source=join(root,'chat-'+'0'.repeat(24)+'.sqlite');
  const id=randomUUID(),db=store(source);
  t.after(()=>db.close());
  const state={kind:'observation',root,lead,phase:'observe',goal:'sensitive',
    run:{id,start:Date.now(),sequence:1,status:'running',mode:'native',title:'native',capture:'live',
      agents:{'/root':{name:lead}},sessions:{},events:[{who:'/root',kind:'start',t:Date.now(),text:'sensitive'}]}};
  db.save(state);
  return {root,source,id,state,db};
}

test('Watch colors belong to a project and survive stop, late binding and palette exhaustion',async t=>{
  const {root,source,state,db}=fixture(t);
  const chat=n=>'codex:'+n.toString(16).padStart(24,'0');
  const start=async sessionId=>{
    const item=structuredClone(state);
    const id=randomUUID();
    Object.assign(item.run,{id,sessionId,executionId:randomUUID()});
    db.save(item);
    const {tint}=await control(root,source,id,'start',noWorker);
    return {id,tint,item};
  };
  const rows=[];
  for(let i=0;i<20;i++)rows.push(await start(chat(i)));
  assert.equal(rows[0].tint[1],'#8e60df');
  assert.equal(rows[1].tint[1],'#df508e');
  assert.equal(rows[15].tint[1],'#db913d');
  assert.equal(new Set(rows.map(r=>r.tint[1])).size,20);
  for(const row of rows)for(const c of row.tint)assert.match(c,/^#[0-9a-f]{6}$/);
  const other=fixture(t);
  assert.deepEqual((await control(other.root,other.source,other.id,'start',noWorker)).tint,rows[0].tint);
  const same=await start(chat(1));
  assert.deepEqual(same.tint,rows[1].tint);
  const late=await start();
  late.item.run.sessionId=chat(1);
  db.save(late.item);
  await bindBatchWatch(root,source,late.item.run);
  assert.deepEqual(watchSnapshot(root,late.id).tint,same.tint);
  const stop=id=>control(root,source,id,'stop',noWorker);
  await stop(rows[0].id);
  await stop(rows[17].id);
  assert.deepEqual((await start(chat(17))).tint,rows[17].tint);
  assert.deepEqual((await start(chat(40))).tint,rows[0].tint);
  assert.notEqual((await start(chat(0))).tint[1],rows[0].tint[1]);
  assert.deepEqual(watchSnapshot(root,rows[2].id).tint,rows[2].tint);
  assert.ok(list(root).every(row=>!('bunnyKey' in row)));
});

test('subscriptions pin the active run, preserve scheduler ownership and survive missing data',async t=>{
  const {root,source,id,state,db}=fixture(t,'antigravity');
  assert.equal(watchSnapshot(root,id),undefined);
  assert.equal(existsSync(watchDirectory(root)),false);
  assert.equal(desktopHistory(root,root).source(id),source);
  await assert.rejects(control(root+'-other',source,id,'start',noWorker));
  const enabled=await control(root,source,id,'start',noWorker);
  assert.equal(enabled.health,'normal');
  const watcher=connect(root);
  t.after(()=>watcher.close());
  const now=Date.now(),pulse=marker(root,state.run.executionId);
  assert.ok(existsSync(pulse));
  utimesSync(pulse,new Date(now-110000),new Date(now-110000));
  poll(watcher,root,now+11000);
  assert.equal(watchSnapshot(root,id).health,'offline');
  assert.equal(watchSnapshot(root,id).incidents[0].code,'W11');
  assert.equal(db.read(id).run.status,'running');
  assert.throws(()=>store(source));
  state.run.status='paused';
  db.save(state);
  poll(watcher,root,now+22000);
  assert.equal(watchSnapshot(root,id).health,'paused');
  assert.ok(!existsSync(pulse));
  const prior=state.run.executionId;
  state.run.status='running';db.save(state);
  assert.notEqual(state.run.executionId,prior);
  assert.equal((await control(root,source,id,'start',noWorker)).health,'normal');
  assert.equal(list(root).length,1);
  assert.doesNotMatch(JSON.stringify(list(root)),/sensitive|sqlite/);
  await control(root,source,id,'stop');
  assert.equal(watchSnapshot(root,id),undefined);
  assert.equal(db.read(id).run.status,'running');
});

test('explicit webhook consent, durable queue, mute and stop have no scheduler side effects',async t=>{
  const {root,source,id,state,db}=fixture(t,'deepseek');
  const watcher=connect(root);
  t.after(()=>watcher.close());
  const config=join(process.env.HIVANTOJI_HOME,'watch','webhook.json');
  writeFileSync(config,JSON.stringify({url:'https://invalid.example/secret',token:'sensitive'}));
  const count=()=>watcher.prepare("SELECT count(*) n FROM outbox WHERE state='queued'").get().n;
  state.run.needsInput=true;db.save(state);
  await control(root,source,id,'start',noWorker);
  assert.equal(count(),0);
  state.run.needsInput=false;db.save(state);
  await control(root,source,id,'start',{...noWorker,notify:true});
  state.run.needsInput=true;db.save(state);
  poll(watcher,root,Date.now()+11000);
  poll(watcher,root,Date.now()+22000);
  assert.equal(count(),1);
  assert.doesNotMatch(JSON.stringify(watcher.prepare('SELECT * FROM outbox').all()),/sensitive|secret/);
  await control(root,source,id,'mute');
  assert.equal(count(),0);
  await control(root,source,id,'unmute');
  state.run.status='done';db.save(state);
  poll(watcher,root,Date.now()+35000);
  assert.equal(count(),1);
  assert.equal(watchSnapshot(root,id).delivery,'queued');
  await control(root,source,id,'stop');
  assert.equal(count(),0);
});

test('desktop MCP and independent dashboard see one detached Watch, including after closing dashboard', {timeout:30000},async t=>{
  const {root,source,id,state,db}=fixture(t);
  const rt={list:[],scrub:String};
  const host=await serve(rt,join(root,'standalone.sqlite'),null,null,null,root,root);
  const api=await controls({root,file:source,lead:'codex',scope:['.'],max:4},rt);
  t.after(async()=>{await control(root,source,id,'stop');await api.close();await host.close();await sleep(1300);});
  const invoke=async(action,id0=id)=>fetch(host.url+'watch',{method:'POST',headers:{origin:new URL(host.url).origin,
    'content-type':'application/json'},body:JSON.stringify({action,id:id0})});
  assert.equal((await invoke('start',randomUUID())).status,400);
  assert.equal((await invoke('start')).status,200);
  assert.equal((await api.watch({action:'start',id})).watch.enabled,true);
  assert.equal(list(root).length,1);
  const summary=await api.status();
  assert.equal(summary[visual].watch.health,'normal');
  assert.equal(summary.watch.enabled,true);
  assert.equal((await (await fetch(host.url+'status?id='+id)).json()).watchAvailable,true);
  assert.equal((await (await invoke('mute')).json()).watch.muted,true);
  await api.watch({id,action:'unmute'});
  await assert.rejects(api.watch({id:randomUUID(),action:'start'}));
  await host.close();
  state.run.status='done';state.run.end=Date.now();db.save(state);
  for(let i=0;i<64&&watchSnapshot(root,id)?.health!=='done';i++)await sleep(250);
  assert.equal(watchSnapshot(root,id).health,'done');
  assert.equal(watchSnapshot(root,id).incidents.filter(r=>r.code==='W01').length,1);
  assert.equal(db.read(id).run.status,'done');
});

test('automatic Watch samples the running conversation, respects stop and never enables external delivery', {timeout:15000},async t=>{
  const root=mkdtempSync(join(process.env.HIVANTOJI_HOME,'auto-')),file=join(root,'test.sqlite');
  const api=await controls({root,file,lead:'codex',max:2,scope:['.'],quiet:true},{list:[],scrub:String,discoverSession:async()=>'verified-auto'});
  t.after(()=>api.close());
  const first=await api.start({...api.context(),mode:'solo',goal:'local only'});
  const {id,watch}=first;
  assert.equal(watch?.active,true);
  assert.equal(watch.delivery,undefined);
  assert.equal(watch.dot,undefined);
  const db=connect(root);
  try{db.prepare('UPDATE subscriptions SET next=0 WHERE id=?').run(id);}
  finally{db.close();}
  for(let i=0;i<50&&watchSnapshot(root,id)?.checkedAt===watch.checkedAt;i++)await sleep(100);
  assert.ok(watchSnapshot(root,id).checkedAt>watch.checkedAt);
  await api.watch({id,action:'stop'});
  const update=await api.observe({id,events:[{id:'lead',kind:'progress',step:'verify'}]});
  assert.equal(update.watch,undefined);
  await api.observe({id,status:'done'});
  assert.equal(watchSnapshot(root,id),undefined);
  const second=await api.start({...api.context(),mode:'solo',goal:'no watch',watch:false});
  assert.equal(second.watch,undefined);
  await api.observe({id:second.id,status:'done'});
  assert.equal(watchSnapshot(root,second.id),undefined);
});

test('launch failure rolls back, quick resumes and stale grants do not auto-subscribe', async t=>{
  const {root,source,id,state,db}=fixture(t);
  await assert.rejects(control(root,source,id,'start',{launch:async()=>{throw Error('start failed');}}));
  assert.equal(list(root).length,0);
  await control(root,source,id,'start',noWorker);
  state.run.status='paused';db.save(state);
  state.run.status='running';db.save(state);
  assert.equal(watchSnapshot(root,id,state.run.executionId),undefined);
  const watcher=connect(root);
  t.after(()=>watcher.close());
  poll(watcher,root,Date.now()+12000);
  assert.equal(list(root).length,0);
});

test('Watch storage corruption does not break reading a running task',t=>{
  const {root,id,db}=fixture(t);
  connect(root).close();
  const broken=new DatabaseSync(join(watchDirectory(root),'watch.sqlite'));
  broken.exec('DROP TABLE subscriptions');broken.close();
  assert.equal(watchSnapshot(root,id).health,'offline');
  assert.equal(db.read(id).run.status,'running');
});
