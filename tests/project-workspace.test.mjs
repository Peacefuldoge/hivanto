import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,realpathSync,rmSync,mkdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,basename} from 'node:path';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {EventEmitter} from 'node:events';
import {serve} from '../host/server.mjs';
import {store} from '../host/store.mjs';
import {control} from '../host/watch/service.mjs';
import {archive} from '../bridge/src/archive.js';

const solo={mode:'solo',goal:'Implement search',team:[{id:'codex'}]};
function fixture(t){
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-workspace-')));
  const root=join(dir,'app'),other=join(dir,'unrelated'),file=join(dir,'tasks.sqlite');
  mkdirSync(root);mkdirSync(other);
  const home=process.env.HIVANTOJI_HOME;
  process.env.HIVANTOJI_HOME=dir;
  const hosts=[];
  t.after(async()=>{
    for(const host of hosts)await host.close();
    if(home===undefined)delete process.env.HIVANTOJI_HOME;else process.env.HIVANTOJI_HOME=home;
    rmSync(dir,{recursive:true,force:true,maxRetries:5});
  });
  async function open(project=root,rt={},config){
    const host=await serve({list:[],scrub:String,validate(){},...rt},file,null,null,null,project,dir,config);
    hosts.push(host);
    const origin=new URL(host.url).origin;
    const get=async route=>(await fetch(host.url+route,{headers:{'X-Swarm-View':'1'}})).json();
    const post=(route,data)=>fetch(host.url+route,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(data)});
    return {host,get,post};
  }
  function task(project=root,status='running'){
    return {...solo,root:project,lead:'codex',run:{id:randomUUID(),mode:'solo',status,start:1,agents:{'/root':{name:'codex'}},
      stages:[],sessions:{},sequence:1,events:[{kind:'start',t:1,who:'/root'}],result:'answer'}};
  }
  return {dir,root,other,file,open,task};
}

test('opening, listing and closing an empty project never creates a scheduler database',async t=>{
  const {open,root,file}=fixture(t);
  const {get,host}=await open();
  const meta=await get('workspace');
  assert.equal(meta.name,basename(root));
  assert.match(meta.projectId,/^[0-9a-f]{24}$/);
  assert.deepEqual(await get('history'),[]);
  assert.deepEqual(await get('panel/state'),{runs:[]});
  assert.equal((await get('status')).status,'idle');
  await host.close();
  assert.ok(!existsSync(file)&&!existsSync(file+'.owner.sqlite'));
});

test('project identity scopes default and explicit reads, local control and recovery even across a shared SQLite store',async t=>{
  const {file,open,task,other}=fixture(t);
  const owner=store(file);
  const mine=task(),foreign=task(other),legacy=task();
  foreign.run.start=10;
  delete legacy.root;
  owner.save(mine);owner.save(foreign);owner.save(legacy);
  const {host,get,post}=await open(undefined,{turn:async()=>'result'});
  try{
    assert.deepEqual((await get('history')).map(t=>t.id),[mine.run.id]);
    assert.equal((await get('status')).foreignOwner,true);
    assert.equal((await get('status')).recoverable,false);
    assert.equal((await post('recover',{id:mine.run.id})).status,409);
    assert.equal((await get('status')).id,mine.run.id);
    assert.equal(host.active,false);
    for(const {run:{id}} of [foreign,legacy]){
      assert.equal((await get('status?id='+id)).id,undefined);
      assert.equal((await get('panel/state?id='+id)).runs.length,0);
      assert.deepEqual(await get('panel/quota?id='+id),{});
      assert.ok((await get('metrics?id='+id)).error);
      for(const action of ['resume','pause','cancel','watch'])assert.equal((await post(action,{id,action:'start'})).status,400);
    }
    assert.equal((await post('start',solo)).status,400);
    assert.equal(owner.read(mine.run.id).run.status,'running');
  }finally{owner.close();}
  assert.equal((await get('status')).status,'running');
  assert.equal((await get('status')).recoverable,true);
  assert.equal((await post('start',solo)).status,200);
  await host.finished;
  assert.equal((await get('status')).status,'done');
  assert.equal((await get('status?id='+mine.run.id)).status,'running');
  assert.equal((await get('status?id='+mine.run.id)).watch,undefined);
  assert.equal((await post('recover',{id:foreign.run.id})).status,409);
  assert.equal((await post('recover',{id:legacy.run.id})).status,409);
  assert.deepEqual(await (await post('recover',{id:mine.run.id})).json(),{id:mine.run.id,status:'paused'});
  assert.equal((await post('recover',{id:mine.run.id})).status,409);
  assert.equal((await get('status?id='+mine.run.id)).status,'paused');
  const second=await open(other);
  assert.equal((await second.get('status')).status,'running');
  assert.deepEqual((await second.get('history')).map(t=>t.id),[foreign.run.id]);
});

test('workspace reads project-stamped Bridge archives without adopting unscoped legacy data',async t=>{
  const {root,file,open,other}=fixture(t);
  for(const [project,title] of [[root,'Visible'],[other,'Hidden'],[undefined,'Unbound']]){
    const engine=Object.assign(new EventEmitter(),{config:{project},tasks:new Map([['root',{
      id:randomUUID(),title,provider:'codex',prompt:'private',status:'failed',createdAt:5,endedAt:8,events:[{at:6,seq:1,kind:'start'}]
    }]])});
    archive(engine,file)();
  }
  const db=new DatabaseSync(file,{readOnly:true});
  const stored=db.prepare('SELECT id,data FROM bridge_runs').all();
  db.close();
  assert.equal(stored.length,3);
  assert.ok(stored.every(r=>!r.data.includes('private')&&!r.data.includes('unrelated')));
  const {get,post}=await open();
  const rows=await get('history');
  assert.equal(rows.length,1);
  assert.match(rows[0].title,/Visible/);
  assert.equal((await get('status?id='+rows[0].id)).status,'archive');
  assert.equal((await post('resume',{id:rows[0].id})).status,400);
  for(const item of stored.filter(r=>!r.data.includes('Visible'))){
    assert.equal((await get('panel/state?id=bridge-'+item.id)).runs.length,0);
  }
});

test('project monitor summary is bound to the execution and excludes private Dot instructions',async t=>{
  const {root,file,open,task}=fixture(t);
  const db=store(file),state=task(),id=state.run.id;
  state.goal='password=private';
  db.save(state);
  try{
    await control(root,file,id,'start',{launch:async()=>{}});
    const {dot}=await control(root,file,id,'dot-enable');
    const {get}=await open();
    const rows=await get('history');
    assert.equal(rows[0].watch.dot.enabled,true);
    assert.equal(rows[0].lead,'codex');
    assert.equal(rows[0].activity,1);
    assert.doesNotMatch(JSON.stringify(rows),/private|executionId|prompt|feed/);
    assert.ok(!JSON.stringify(rows).includes(dot.feed));
    state.run.status='paused';db.save(state);
    state.run.status='running';db.save(state);
    assert.ok(!(await get('history'))[0].watch);
    await control(root,file,id,'stop');
  }finally{db.close();}
});

test('admin capability stays separate, cannot stop an active team, and releases ownership on completion',{timeout:15000},async t=>{
  const {file,open,root}=fixture(t);
  const adminKey=randomUUID(),ready=Promise.withResolvers(),closed=Promise.withResolvers();
  const {post,host,get}=await open(root,{turn:async(spec,prompt,signal)=>{
    signal.addEventListener('abort',()=>ready.reject(Error('aborted')));
    return ready.promise;
  }},{adminKey,onClose:closed.resolve});
  const origin=new URL(host.url).origin;
  const admin=(action,headers={})=>fetch(origin+'/admin/'+action,{method:'POST',headers:{
    'X-Hivantoji-Admin':'1',Authorization:'Bearer '+adminKey,...headers}});
  assert.equal((await admin('status',{origin})).status,403);
  assert.equal((await admin('status',{Authorization:'Bearer '+randomUUID()})).status,403);
  assert.equal((await (await admin('status')).json()).url,host.url);
  const observer=await open();
  assert.equal((await observer.get('status')).status,'idle');
  const {id}=await (await post('start',solo)).json();
  assert.equal(host.active,true);
  assert.equal((await get('status')).foreignOwner,false);
  assert.equal((await post('start',solo)).status,409);
  assert.equal((await admin('stop')).status,409);
  assert.throws(()=>store(file),/locked/);
  assert.equal((await observer.get('status')).id,id);
  assert.equal((await observer.get('status?id='+id)).foreignOwner,true);
  assert.equal((await get('status')).watch?.active,true);
  assert.equal((await post('watch',{id,action:'stop'})).status,200);
  assert.equal((await observer.get('status?id='+id)).watch,undefined);
  assert.equal((await observer.post('cancel',{id})).status,400);
  ready.resolve('finished');
  await host.finished;
  assert.equal(host.active,false);
  assert.equal((await observer.get('status?id='+id)).status,'done');
  assert.equal((await get('status')).watch,undefined);
  store(file).close();
  assert.equal((await (await admin('stop')).json()).stopped,true);
  await closed.promise;
});
