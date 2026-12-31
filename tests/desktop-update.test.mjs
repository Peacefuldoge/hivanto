import assert from 'node:assert/strict';
import test from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {activity} from '../host/desktop-lease.mjs';
import {cycle,desktopStatus,due} from '../host/desktop-update.mjs';
import {lease} from '../host/update-install.mjs';
import {updater} from '../host/update.mjs';

function setup(t){
  const root=mkdtempSync(join(tmpdir(),'hivantoji-desktop-'));
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:3}));
  const pkg=join(root,'package.json');
  writeFileSync(pkg,'{"version":"1.3.1"}');
  let clock=0,calls=0,registrations=0,installs=0;
  const now=()=>clock;
  const service=updater({root,home:root,now,get:async route=>{
    if(route==='/releases/latest'){
      calls++;
      return {tag_name:'v1.3.2',draft:false,prerelease:false};
    }
    return {sha:'f'.repeat(40)};
  },apply(dir,{guard,version}){
    const release=guard();
    try{
      assert.throws(()=>lease(dir),/正在使用/);
      installs++;
      writeFileSync(pkg,JSON.stringify({version}));
    }finally{release();}
  }});
  const options={root,now,status:service.status,start:true,
    upgrade:notify=>service.update('desktop',notify),register(){registrations++;}};
  return {root,service,options,run:()=>cycle(options),stats:()=>[calls,installs,registrations],
    advance:ms=>clock+=ms,status:()=>desktopStatus(root,service.status,now())};
}

test('one opted-in desktop upgrade across concurrent starts, recheck on subsequent launch',async t=>{
  const f=setup(t);
  await f.run();
  assert.deepEqual(f.stats(),[0,0,0]);
  f.service.setAuto(true);
  await Promise.all([f.run(),f.run(),f.run()]);
  assert.deepEqual(f.stats(),[1,1,1]);
  assert.equal(f.status().phase,'updated');
  assert.equal(f.status().current,'1.3.2');
  f.advance(59999);
  await f.run();
  assert.deepEqual(f.stats(),[1,1,1]);
  f.advance(2);
  await f.run();
  assert.deepEqual(f.stats(),[2,1,1]);
  assert.equal(f.status().phase,'current');
});

test('requests and asynchronous work retain leases, pending desktop upgrade retries when idle',async t=>{
  const f=setup(t);
  f.service.setAuto(true);
  let active=true;
  const enter=activity(()=>active,()=>lease(f.root),10);
  const a=enter(),b=enter();
  a();
  await f.run();
  assert.equal(f.status().phase,'waiting');
  b();
  f.advance(30001);
  await f.run();
  assert.deepEqual(f.stats(),[1,0,0]);
  active=false;
  await delay(50);
  f.advance(30001);
  await f.run();
  assert.deepEqual(f.stats(),[2,1,1]);
});

test('recheck the idle lease and opt-in after download, before any replacement',async t=>{
  const f=setup(t);
  f.service.setAuto(true);
  let release;
  f.options.upgrade=()=>f.service.update('desktop',()=>{release=lease(f.root);});
  await f.run();
  release();
  assert.equal(f.status().phase,'waiting');
  f.advance(31000);
  f.options.upgrade=()=>f.service.update('desktop',()=>f.service.setAuto(false));
  await f.run();
  assert.deepEqual(f.stats(),[2,0,0]);
  assert.equal(f.status().auto,false);
});

test('registration failure is visible and retried independently of installation',async t=>{
  const f=setup(t);
  f.service.setAuto(true);
  const register=f.options.register;
  f.options.register=()=>{throw Error('private path');};
  await f.run();
  assert.equal(f.status().phase,'registration');
  assert.doesNotMatch(JSON.stringify(f.status()),/private/);
  f.advance(601000);
  f.options.register=register;
  await f.run();
  assert.deepEqual(f.stats(),[1,1,1]);
  assert.equal(f.status().phase,'updated');
});

test('abrupt exit after startup probing cannot hide subsequent checks for five minutes',()=>{
  const interrupted={phase:'checking',at:0,delay:300000};
  assert.equal(due(interrupted,15000,true),false);
  assert.equal(due(interrupted,30000,false),true);
});

test('failed checks back off and do not leak diagnostics into UI',async t=>{
  const f=setup(t);
  f.service.setAuto(true);
  let attempts=0;
  f.options.upgrade=()=>{attempts++;throw Error('private path');};
  await f.run();
  await f.run();
  assert.equal(attempts,1);
  assert.equal(f.status().phase,'failed');
  assert.doesNotMatch(readFileSync(join(f.root,'.swarm-local','desktop-update.json'),'utf8'),/private/);
});
