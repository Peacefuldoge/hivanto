import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,mkdirSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {updater} from '../host/update.mjs';
import {cycle,desktopStatus} from '../host/desktop-update.mjs';
import {installation,installRelease,lease,upstream} from '../host/update-install.mjs';
import {store} from '../host/store.mjs';

const release={tag_name:'v1.2.0',draft:false,prerelease:false};
function fixture(t){
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji update ')));
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:4}));
  const root=join(dir,'app'),home=join(dir,'user');
  mkdirSync(root);
  mkdirSync(home);
  writeFileSync(join(home,'config.json'),'{"autoOpen":false}');
  const pkg=join(root,'package.json');
  writeFileSync(pkg,'{"name":"hivantoji","version":"1.1.0"}');
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
  const run=(cmd,...args)=>execFileSync(cmd,args,{encoding:'utf8',stdio:'pipe',windowsHide:true,cwd:root,
    env:{...env,HIVANTOJI_HOME:home}}).trim();
  const cli=(...args)=>run(process.execPath,join(installation,'bin/hivantoji.mjs'),...args);
  const git=(...args)=>run('git','-c','core.hooksPath=','-c','user.name=Test','-c','commit.gpgSign=false',
    '-c','user.email=update@example.invalid',...args);
  return {root,home,pkg,git,cli};
}
test('update CLI keeps opt-in separate from client configuration, validates flags without contacting the network',t=>{
  const {cli,home}=fixture(t);
  assert.equal(JSON.parse(cli('update','--auto','on','--json')).auto,true);
  assert.equal(JSON.parse(cli('update','--auto','off','--json')).auto,false);
  assert.throws(()=>cli('update','--auto','yes'));
  assert.throws(()=>cli('check-update','--auto','on'));
  assert.equal(readFileSync(join(home,'config.json'),'utf8'),'{"autoOpen":false}');
});

test('only newer, stable GitHub versions are offered, independently of the cached version',async t=>{
  let data=release;
  const fx=fixture(t),calls=[];
  const service=updater({...fx,get:async path=>{calls.push(path);return data;}});
  assert.equal(service.status().latest,null);
  for(const bad of [{...release,prerelease:true},{...release,draft:true},{tag_name:'v9.9.9'},
    {...release,tag_name:'v1.2.0-rc.1'},{...release,tag_name:'v1.2.0\n--help'}]){
    data=bad;
    await assert.rejects(service.check(),/正式版/);
  }
  data={...release,tag_name:'v1.10.0',html_url:'https://example.invalid/'};
  const newer=await service.check();
  assert.equal(newer.available,true);
  assert.equal(newer.url,upstream+'/releases/tag/v1.10.0');
  for(const version of ['v1.1.0','v0.99.99']){
    data={...release,tag_name:version};
    assert.equal((await service.update()).updated,false);
  }
  assert.ok(calls.every(path=>path==='/releases/latest'));
});

test('automatic installation requires opt-in and only attempts once a day, even offline',async t=>{
  const fx=fixture(t);
  let requests=0,clock=0;
  const service=updater({...fx,now:()=>clock,get:async()=>{
    if(++requests===1)throw Error('offline');
    return {...release,tag_name:'v1.1.0'};
  }});
  assert.equal(await service.update(true),undefined);
  service.setAuto(true);
  await assert.rejects(service.update(true),/offline/);
  clock=86399999;
  assert.equal(await service.update(true),undefined);
  clock++;
  assert.equal((await service.update(true)).available,false);
  service.setAuto(false);
  clock*=2;
  assert.equal(await service.update(true),undefined);
  assert.equal(requests,2);
});

test('legacy running schedulers and active clients prevent an update, crashes leave no stale PID file',async t=>{
  const fx=fixture(t);
  const service=updater({...fx,get:async path=>path.startsWith('/commits/')?{sha:'a'.repeat(40)}:release,
    apply(){assert.fail('must not install while a client is active');}});
  const a=lease(fx.root),b=lease(fx.root);
  try{await assert.rejects(service.update(),/正在使用/);}finally{a();b();}
  const scheduler=store(join(fx.root,'.swarm-local/tasks.sqlite'));
  try{await assert.rejects(service.update(),/正在使用/);}finally{scheduler.close();}
  const exclusive=lease(fx.root,true);
  try{assert.throws(()=>lease(fx.root),/正在使用/);}finally{exclusive();}
});

function checkout(t){
  const fx=fixture(t),{git,root}=fx;
  const put=(path,data)=>writeFileSync(join(root,path),data);
  git('init','-q','-b','main');
  git('remote','add','origin',upstream+'.git');
  put('.gitignore','.swarm-local/\nnode_modules/\nlocal-only\n');
  put('marker','old');
  mkdirSync(join(root,'node_modules'));
  put('node_modules/unchanged','old');
  git('add','.');
  git('commit','-qm','original');
  git('switch','-qc','release');
  mkdirSync(join(root,'bridge'));
  const name='hivantoji',version='1.2.0',workspaces=['bridge'];
  const bridge={name:'swarm-bridge',version};
  put('package.json',JSON.stringify({name,version,workspaces,scripts:{postinstall:'exit 42'}}));
  put('bridge/package.json',JSON.stringify(bridge));
  put('package-lock.json',JSON.stringify({name,version,lockfileVersion:3,requires:true,packages:{
    '':{name,version,workspaces},bridge,'node_modules/swarm-bridge':{resolved:'bridge',link:true}
  }}));
  put('marker','new');
  put('local-only','tracked by release');
  git('add','-f','local-only');
  git('add','.');
  git('commit','-qm','stable version');
  git('tag',release.tag_name);
  const sha=git('rev-parse','HEAD');
  git('switch','-q','main');
  const service=updater({...fx,get:async path=>{
    if(path==='/releases/latest')return release;
    assert.equal(path,'/commits/v1.2.0');
    return {sha};
  },apply:(dir,info)=>installRelease(dir,info,(run,tag)=>run('rev-parse','refs/tags/'+tag))});
  return {...fx,sha,service};
}
test('desktop worker retries an occupied install and rebinds after real Git and npm replacement',async t=>{
  const {root,service,git,sha}=checkout(t);
  service.setAuto(true);
  const unlock=lease(root);
  let time=1000,seen;
  const opts={root,status:service.status,now:()=>time,
    upgrade:notify=>service.update('desktop',notify),
    register:()=>{seen=git('rev-parse','HEAD');}};
  try{
    await cycle(opts);
    assert.equal(desktopStatus(root,service.status,time).phase,'waiting');
    assert.equal(service.status().current,'1.1.0');
    assert.equal(seen,undefined);
  }finally{unlock();}
  time+=31000;
  await cycle(opts);
  assert.equal(service.status().current,'1.2.0');
  assert.equal(seen,sha);
  assert.equal(desktopStatus(root,service.status,time).phase,'updated');
  assert.equal(git('status','--porcelain'),'');
});

test('official clean main can fast-forward with staged dependencies and disabled npm lifecycle scripts',async t=>{
  const {git,root,sha,service}=checkout(t);
  service.setAuto(true);
  const result=await service.update(true);
  assert.equal(result.updated,true);
  assert.equal(result.current,'1.2.0');
  assert.equal(result.available,false);
  assert.equal(git('rev-parse','HEAD'),sha);
  assert.equal(git('status','--porcelain'),'');
  assert.equal(realpathSync.native(join(root,'node_modules/swarm-bridge')),join(root,'bridge'));
  assert.equal((await service.update()).updated,false);
});
test('dirty files, forks, wrong branches, local divergence and mismatched commits cannot get overwritten',async t=>{
  const {git,root,service}=checkout(t);
  const marker=join(root,'marker');
  writeFileSync(marker,'user edits');
  await assert.rejects(service.update(),/本地改动/);
  assert.equal(readFileSync(marker,'utf8'),'user edits');
  writeFileSync(marker,'old');
  git('remote','set-url','origin','https://example.invalid/hivantoji.git');
  await assert.rejects(service.update(),/官方/);
  git('remote','set-url','origin',upstream+'.git');
  git('switch','-qc','work');
  await assert.rejects(service.update(),/main/);
  git('switch','-q','main');
  assert.throws(()=>installRelease(root,{version:'1.2.0',sha:'9'.repeat(40)},()=>git('rev-parse','HEAD')),/不一致/);
  git('commit','--allow-empty','-qm','local changes');
  await assert.rejects(service.update(),/快进/);
  assert.ok(existsSync(join(root,'node_modules/unchanged')));
});

test('a checkout conflict after dependency staging restores the original install and preserves ignored files',async t=>{
  const {git,root,service}=checkout(t);
  const before=git('rev-parse','HEAD');
  const local=join(root,'local-only');
  writeFileSync(local,'existing ignored file');
  await assert.rejects(service.update(),/Git merge/);
  assert.equal(git('rev-parse','HEAD'),before);
  assert.equal(readFileSync(local,'utf8'),'existing ignored file');
  assert.equal(readFileSync(join(root,'node_modules/unchanged'),'utf8'),'old');
  assert.equal(service.status().current,'1.1.0');
});
