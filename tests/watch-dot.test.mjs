import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdtempSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {execFileSync,spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {store} from '../host/store.mjs';
import {connect,control,poll,watchSnapshot} from '../host/watch/service.mjs';
import {watchDirectory} from '../host/watch/pulse.mjs';
import {readLocal,readFeed} from '../host/watch/dot.mjs';
import {serve} from '../host/server.mjs';
import {router} from '../host/native.mjs';

const home=process.env.HIVANTOJI_HOME;
const bin=fileURLToPath(new URL('../bin/hivantoji.mjs',import.meta.url));
const local={launch:async()=>{}};
async function start(t){
  const root=mkdtempSync(join(home,'private-'));
  const source=join(root,'chat-'+('a'.repeat(24))+'.sqlite');
  const db=store(source),watcher=connect(root),id=randomUUID();
  t.after(()=>{db.close();watcher.close();});
  const state={root,kind:'observation',lead:'antigravity',goal:'PRIVATE GOAL',phase:'observe',
    run:{id,title:'secret label',start:Date.now(),sequence:1,mode:'native',status:'running',capture:'live',
      agents:{'/root':{name:'antigravity'},'/root/M1':{name:'secret model'}},sessions:{},events:[
        {who:'/root/M1',kind:'start',t:Date.now(),text:'secret content'}]}};
  db.save(state);
  const action=a=>control(root,source,id,a,local);
  await assert.rejects(action('dot-enable'));
  await action('start');
  const result=await action('dot-enable');
  const {feed,prompt,expiresAt}=result.dot;
  assert.ok(prompt.includes(feed));
  assert.match(feed,/^[a-f0-9]{64}-[a-f0-9]{32}$/);
  const run=(...args)=>JSON.parse(execFileSync(process.execPath,[bin,'watch',...args],{cwd:root,
    env:{...process.env,SWARM_DB:source,CODEX_HOME:root},stdio:'pipe',windowsHide:true,encoding:'utf8'}));
  return {db,root,source,state,id,watcher,action,run,feed,expiresAt};
}

test('Dot local skill and Codex MCP read the same cross-client projection without a scheduler',async t=>{
  const {run,id,feed,root,source,action}=await start(t);
  assert.equal(run('dot-enable','--run',id).dot.feed,feed);
  assert.equal(run('dot-install').installed,'hivantoji-watch-dot');
  const file=join(root,'skills','hivantoji-watch-dot','SKILL.md');
  const skill=readFileSync(file,'utf8');
  const [exe,...argv]=JSON.parse(skill.split('```json')[1].split('```')[0].trim());
  const fromSkill=JSON.parse(execFileSync(exe,[...argv,feed],{encoding:'utf8',windowsHide:true}));
  assert.equal(fromSkill.progress.lead,'antigravity');
  assert.equal(fromSkill.progress.active,1);
  assert.equal(fromSkill.notify,false);
  assert.doesNotMatch(JSON.stringify(fromSkill),/private|secret|swarm|sqlite|[a-f0-9]{24}/i);
  assert.ok(!JSON.stringify(fromSkill).includes(id));
  const api=await router({lead:'codex',root},null);
  assert.deepEqual(await api.invoke('dot_read',{feed}),fromSkill);
  const wrong=await router({lead:'codex',root:home},null);
  await assert.rejects(wrong.invoke('dot_read',{feed}));
  assert.ok(existsSync(source));
  assert.deepEqual(watchSnapshot(root,id).dot,{enabled:true});
  assert.equal((await action('dot-enable')).dot.feed,feed);
  run('dot-disable','--run',id);
  assert.throws(()=>run('dot-read','--feed',feed));
  assert.notEqual((await action('dot-enable')).dot.feed,feed);
  writeFileSync(file,'private custom skill');
  assert.throws(()=>run('dot-install'));
  assert.equal(readFileSync(file,'utf8'),'private custom skill');
});

test('registered Codex stdio reads an Antigravity grant without returning a path, card or console activity', {timeout:20000},async t=>{
  const {feed,root,action}=await start(t);
  const child=spawn(process.execPath,[bin,'mcp','codex','--root',root,'--registered','--no-open'],{
    windowsHide:true,env:{...process.env,HIVANTOJI_HOME:home}});
  t.after(()=>child.kill());
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let seq=0;
  const send=data=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...data})+'\n');
  async function request(method,params){
    send({method,params,id:++seq});
    const reply=JSON.parse((await lines.next()).value);
    assert.equal(reply.id,seq);
    assert.ok(reply.result,JSON.stringify(reply.error));
    return reply.result;
  }
  await request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'dot-fixture',version:'1'}});
  send({method:'notifications/initialized'});
  const read=()=>request('tools/call',{name:'swarm_dot_read',arguments:{project:root,feed}});
  const response=await read();
  assert.deepEqual(JSON.parse(response.content[0].text),readFeed(feed));
  assert.equal(response.structuredContent,undefined);
  await action('dot-disable');
  assert.equal((await read()).isError,true);
});

test('Dot events are stable across checks, silent on mute, stale on disconnect and revoked by stop',async t=>{
  const {feed,db,state,action,watcher,root,expiresAt}=await start(t);
  const now=Date.now();
  const first=readFeed(feed);
  assert.equal(readFeed(feed,now+60000).health,'offline');
  assert.throws(()=>readFeed(feed,expiresAt));
  assert.throws(()=>readFeed('../'+feed));
  assert.throws(()=>readFeed(feed.slice(0,-2)+'xx'));
  state.run.needsInput=true;db.save(state);
  poll(watcher,root,now+12000);
  const second=readFeed(feed,now+12001);
  assert.equal(second.notify,true);
  assert.deepEqual(readLocal(feed,now+12001),second);
  assert.equal(second.health,'decision');
  assert.ok(second.incidents.some(i=>i.code==='W03'));
  assert.notEqual(second.event,first.event);
  poll(watcher,root,now+23000);
  assert.equal(readFeed(feed,now+23001).event,second.event);
  await action('mute');
  assert.deepEqual(readFeed(feed),{checkedAt:now+23000,finished:false,health:'muted',notify:false});
  await action('unmute');
  state.run.status='done';db.save(state);
  poll(watcher,root,now+34000);
  const last=readFeed(feed,now+200000);
  assert.equal(last.health,'done');
  assert.equal(last.finished,true);
  assert.equal(last.notify,true);
  assert.equal(last.incidents[0].code,'W01');
  await action('stop');
  assert.throws(()=>readFeed(feed));
});

test('alert conditions filter reminders without hiding status or revoking the grant',async t=>{
  const {root,watcher,feed,id,db,state,run}=await start(t);
  const set=preset=>run('alerts','--run',id,'--alerts',preset);
  assert.throws(()=>set('everywhere'));
  assert.equal(set('completion').alerts,'completion');
  const now=Date.now();
  state.run.needsInput=true;db.save(state);
  poll(watcher,root,now+12000);
  assert.equal(readFeed(feed).health,'decision');
  assert.equal(readFeed(feed).notify,false);
  assert.equal(readLocal(feed).notify,false);
  set('important');
  assert.equal(readFeed(feed).notify,true);
  set('completion');
  state.run.status='done';db.save(state);
  poll(watcher,root,now+25000);
  assert.equal(readFeed(feed).notify,true);
  assert.equal(readFeed(feed).finished,true);
});

test('workbench issue and revoke only affect the selected batch, never leak the feed into a panel',async t=>{
  const {root,id,feed,source}=await start(t);
  const host=await serve({list:[],scrub:String},join(root,'standalone.sqlite'),null,null,null,root,root);
  t.after(()=>host.close());
  const post=async (action,options={})=>(await fetch(host.url+'watch',{method:'POST',headers:{
    origin:new URL(host.url).origin,'content-type':'application/json'},body:JSON.stringify({action,id,...options})})).json();
  const status=async()=>(await fetch(host.url+'status?id='+id)).json();
  const panel=await (await fetch(host.url+'panel/state?id='+id,{headers:{'x-swarm-view':'1'}})).json();
  assert.deepEqual(panel.runs[0].watch.dot,{enabled:true});
  assert.ok(!JSON.stringify(panel).includes(feed));
  assert.equal((await status()).watch.dot.feed,feed);
  await post('dot-confirm',{feed,confirmation:'sent'});
  assert.equal((await status()).watch.dot.confirmation,'sent');
  await post('dot-disable');
  assert.equal((await status()).watch.dot,undefined);
  assert.throws(()=>readFeed(feed));
  const fresh=(await post('dot-enable')).watch.dot;
  assert.notEqual(fresh.feed,feed);
  assert.equal(readFeed(fresh.feed).health,'normal');
  assert.equal((await control(root,source,id,'status')).active,true);
});

test('version 1.9.0 subscriptions upgrade in place and input data is never trusted as output',async t=>{
  const {root,watcher,feed,id,action,state,db}=await start(t);
  const malicious={health:'private',digest:{members:2,mode:'secret',active:'secret',goal:'secret'},
    incidents:[{open:true,at:1,code:'W04',member:'secret'},{open:true,code:'secret'}]};
  watcher.prepare('UPDATE subscriptions SET snapshot=?').run(JSON.stringify(malicious));
  assert.doesNotMatch(JSON.stringify(readFeed(feed)),/secret|private/);
  watcher.exec('DROP TABLE dot_grants');
  assert.equal(watchSnapshot(root,id).dot,undefined);
  const newer=await action('dot-enable');
  assert.ok(newer.dot.feed);
  assert.throws(()=>readFeed(feed));
  state.run.status='paused';db.save(state);
  state.run.status='running';db.save(state);
  await action('start');
  assert.throws(()=>readFeed(newer.dot.feed));
  assert.throws(()=>readLocal(newer.dot.feed));
  assert.equal(watchSnapshot(root,id).dot,undefined);
});

test('local snapshot is scoped, redacted, independent of SQLite and revocable',async t=>{
  const {root,watcher,feed,action,expiresAt,id,source}=await start(t);
  const path=join(watchDirectory(root),'dot-'+createHash('sha256').update(feed).digest('hex')+'.json');
  const raw=readFileSync(path,'utf8');
  assert.doesNotMatch(raw,/secret|PRIVATE|antigravity:|sqlite|[a-f0-9]{24}/i);
  assert.ok(!raw.includes(id));
  const actual=readFeed(feed);
  writeFileSync(path,JSON.stringify({...JSON.parse(raw),key:'another grant'}));
  assert.throws(()=>readLocal(feed),{code:'DOT_DENIED'});
  writeFileSync(path,raw);
  watcher.exec('BEGIN IMMEDIATE');
  try{assert.deepEqual(readLocal(feed),actual);}finally{watcher.exec('ROLLBACK');}
  assert.equal(readLocal(feed,Date.now()+50000).health,'offline');
  assert.throws(()=>readLocal(feed,expiresAt),{code:'DOT_DENIED'});
  assert.throws(()=>readLocal('../'+feed),{code:'DOT_DENIED'});
  writeFileSync(path,'{');
  assert.throws(()=>readLocal(feed),{code:'DOT_DATA'});
  assert.deepEqual(readFeed(feed),actual);
  await action('mute');
  assert.equal(readLocal(feed).health,'muted');
  assert.deepEqual(readLocal(feed),readFeed(feed));
  assert.doesNotMatch(readFileSync(path,'utf8'),/digest|incidents|snapshot|lead/);
  await action('unmute');
  const confirm=confirmation=>control(root,source,id,'dot-confirm',{feed,confirmation});
  for(const stage of ['read','sent','mobile']){
    await confirm(stage);
    assert.deepEqual(watchSnapshot(root,id).dot,{enabled:true,confirmation:stage});
    assert.deepEqual(readLocal(feed),actual);
  }
  await assert.rejects(confirm('fake'));
  await action('dot-disable');
  assert.equal(existsSync(path),false);
  assert.throws(()=>readLocal(feed),{code:'DOT_DENIED'});
  const next=await action('dot-enable');
  await assert.rejects(confirm('sent'));
  assert.equal(next.dot.confirmation,undefined);
  await action('stop');
  assert.throws(()=>readLocal(next.dot.feed),{code:'DOT_DENIED'});
});

test('switching between batches never moves the grant or copies monitoring',async t=>{
  const {db,root,source,state,watcher,feed,action,id}=await start(t);
  const other=structuredClone(state);
  other.run.id=randomUUID();
  delete other.run.executionId;
  db.save(other);
  assert.equal(watchSnapshot(root,other.run.id),undefined);
  assert.equal(watchSnapshot(root,id).active,true);
  const change=a=>control(root,source,other.run.id,a,local);
  await change('start');
  const second=(await change('dot-enable')).dot.feed;
  assert.notEqual(second,feed);
  await action('mute');
  assert.equal(readLocal(second).health,'normal');
  assert.equal(readLocal(feed).health,'muted');
  await action('unmute');
  state.run.status='done';db.save(state);
  poll(watcher,root,Date.now()+12000);
  assert.deepEqual(readLocal(feed),readFeed(feed));
  assert.equal(readLocal(feed).finished,true);
  assert.equal(readLocal(second).finished,false);
  await change('stop');
  assert.equal(readLocal(feed).health,'done');
  assert.throws(()=>readLocal(second),{code:'DOT_DENIED'});
});
