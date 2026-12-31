import './isolated-home.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,readdirSync,existsSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {canRetire,workspace,workspaceUrl} from '../host/workspace-launch.mjs';
import {binding,router} from '../host/native.mjs';

const cli=fileURLToPath(new URL('../bin/hivantoji.mjs',import.meta.url));
const base='http://127.0.0.1:12345/'+'f'.repeat(48)+'/';
const id='01234567-0000-4111-8111-123456789abc';

test('workspace links accept exclusively a local service and validated deep links',()=>{
  const session='deepseek:'+'a'.repeat(24);
  assert.equal(workspaceUrl(base,{}),base);
  assert.equal(workspaceUrl(base,{id}),base+'?id='+id);
  assert.equal(workspaceUrl(base,{session,view:'delivery'}),base+'?session='+encodeURIComponent(session)+'&tab=delivery');
  for(const url of ['file:///tmp','https://example.com',base+'xyz',base.replace('127.0.0.1','localhost')])
    assert.throws(()=>workspaceUrl(url,{}));
  for(const input of [{id,session},{view:'browser'},{session:'deepseek:123'},{id:'../'}])
    assert.throws(()=>workspaceUrl(base,input));
});

test('running tasks, connected pages and recent requests protect a workspace from idle shutdown',()=>{
  assert.equal(canRetire({active:true,clients:0,lastAccess:0},400000),false);
  assert.equal(canRetire({active:false,clients:1,lastAccess:0},400000),false);
  assert.equal(canRetire({active:false,clients:0,lastAccess:300000},400000),false);
  assert.equal(canRetire({active:false,clients:0,lastAccess:0},300000),true);
});

test('MCP opens a verified conversation or batch, with no URL or session content in its result',async t=>{
  const root=join(process.env.HIVANTOJI_HOME,'conversation');
  mkdirSync(root);
  const sub=join(root,'src'),other=join(process.env.HIVANTOJI_HOME,'another project');
  for(const dir of [join(root,'.git'),sub,other,join(other,'.git')])mkdirSync(dir);
  const config=binding(['codex','--allow-dir',process.env.HIVANTOJI_HOME,'--registered','--no-open']);
  const {file}=binding(['codex','--root',root]);
  assert.ok(!existsSync(file)&&!existsSync(file+'.owner.sqlite'));
  const saved=process.env.SWARM_DB;
  delete process.env.SWARM_DB;
  const urls=[];
  let current='old';
  const api=await router(config,{scrub:String,list:[{id:'codex'}],
    discoverSession:async()=>current,openBrowser:url=>urls.push(new URL(url))});
  t.after(async()=>{
    await api.close();
    await workspace(root,{action:'stop'});
    if(saved!==undefined)process.env.SWARM_DB=saved;
    for(const tmp of [file,file+'.owner.sqlite'])if(existsSync(tmp))unlinkSync(tmp);
  });
  const call=(name,params={})=>api.invoke(name,{project:sub,...params},[pathToFileURL(root).href]);
  const launch=options=>call('workspace',{action:'open',...options});
  await assert.rejects(launch({id,view:'delivery'}),/批次/);
  assert.equal((await call('workspace',{action:'status'})).running,false);
  const {contextKey}=await call('context');
  const batch=await call('start',{mode:'solo',goal:'Private topic',contextKey});
  await call('observe',{id:batch.id,status:'done',summary:'Private outcome'});
  await assert.rejects(launch({project:other,id:batch.id}),/工作区/);
  await assert.rejects(api.invoke('workspace',{project:other,action:'open',id:batch.id},[]),/批次/);
  await assert.rejects(launch({view:'current'}),/批次/);
  process.env.SWARM_DB=join(root,'custom.sqlite');
  try{await assert.rejects(launch({id:batch.id}),/SWARM_DB/);}
  finally{delete process.env.SWARM_DB;}
  const ticket=await call('context');
  const result=await launch({contextKey:ticket.contextKey,view:'delivery'});
  assert.deepEqual(result,{running:true,reused:false,browserRequested:true,view:'delivery'});
  assert.equal(urls[0].searchParams.get('session'),batch.sessionId);
  assert.equal(urls[0].searchParams.get('tab'),'delivery');
  const history=await (await fetch(new URL('history',urls[0]))).json();
  assert.equal(history.length,1);
  assert.equal(history[0].id,batch.id);
  assert.equal(history[0].sessionId,batch.sessionId);
  assert.doesNotMatch(JSON.stringify(history),/Private topic|Private outcome/);
  await assert.rejects(launch({contextKey:ticket.contextKey}),/凭据/);
  current='other';
  await assert.rejects(launch({contextKey:(await call('context')).contextKey}),/未找到/);
  const pinned=await launch({id:batch.id});
  assert.equal(pinned.reused,true);
  assert.equal(urls.length,2);
  assert.equal(urls[1].searchParams.get('id'),batch.id);
  assert.equal((await call('status')).id,batch.id);
  assert.equal((await call('status')).status,'done');
});

test('simultaneous opens reuse one detached Project Workspace, private admin controls and CLI stop',{timeout:30000},async t=>{
  const home=process.env.HIVANTOJI_HOME,root=join(home,'hello 世界'),other=join(home,'sibling');
  mkdirSync(root);
  mkdirSync(other);
  const run=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args,'--root',root],
    {encoding:'utf8',windowsHide:true,stdio:'pipe'}));
  t.after(async()=>{await workspace(root,{action:'stop'});});
  assert.deepEqual(run('workspace','status'),{running:false,active:false});
  const urls=[],launch=url=>urls.push(url);
  const results=await Promise.all([workspace(root,{action:'open'},launch),workspace(root,{action:'open',id,view:'delivery'},launch)]);
  assert.equal(results.filter(r=>r.reused).length,1);
  assert.ok(results.every(r=>r.browserRequested&&r.running));
  assert.doesNotMatch(JSON.stringify(results),/127\.0\.0\.1|adminKey|http:/);
  assert.equal(new Set(urls.map(u=>u.split('?')[0])).size,1);
  assert.ok(urls.some(u=>u.endsWith('?id='+id+'&tab=delivery')));
  assert.equal((await workspace(other,{action:'status'})).running,false);
  assert.deepEqual(run('workspace','status'),{running:true,active:false});
  const rootURL=urls[0].split('?')[0],origin=new URL(rootURL).origin;
  assert.equal((await fetch(rootURL)).status,200);
  assert.equal((await fetch(rootURL+'history')).status,200);
  const directory=join(home,'workspaces');
  const records=readdirSync(directory).filter(f=>f.endsWith('.json'));
  assert.equal(records.length,1);
  const record=join(directory,records[0]);
  const {key}=JSON.parse(readFileSync(record,'utf8'));
  for(const headers of [{},{Authorization:'Bearer '+key},{origin,'x-hivantoji-admin':'1',Authorization:'Bearer '+key}]){
    const response=await fetch(origin+'/admin/stop',{method:'POST',headers});
    assert.equal(response.status,403);
  }
  await assert.rejects(workspace(root,{action:'open'},url=>{throw Error(url);}),
    e=>e.message.includes('浏览器')&&!e.message.includes('127.0.0.1'));
  assert.equal(run('workspace','stop').stopped,true);
  assert.equal(run('workspace','status').running,false);
  assert.equal(existsSync(record),false);
});

test('swarm_start auto-opens Project Workspace with batch id and keeps swarm_panel bound to the started task',async t=>{
  const root=join(process.env.HIVANTOJI_HOME,'synced-task');
  const other=join(process.env.HIVANTOJI_HOME,'other-workspace');
  for(const dir of [root,join(root,'.git'),other,join(other,'.git')])mkdirSync(dir);
  const config=binding(['codex','--allow-dir',process.env.HIVANTOJI_HOME,'--registered']);
  const {file}=binding(['codex','--root',root]);
  const saved=process.env.SWARM_DB;
  delete process.env.SWARM_DB;
  const urls=[];
  const api=await router(config,{scrub:String,list:[{id:'codex'}],
    discoverSession:async()=>'sync-thread',openBrowser:url=>urls.push(new URL(url))});
  t.after(async()=>{
    await api.close();
    await workspace(root,{action:'stop'});
    if(saved!==undefined)process.env.SWARM_DB=saved;
    for(const tmp of [file,file+'.owner.sqlite'])if(existsSync(tmp))unlinkSync(tmp);
  });
  const {contextKey}=await api.invoke('context',{project:root},[]);
  const started=await api.invoke('start',{project:root,mode:'solo',goal:'Add demo',contextKey},[]);
  assert.equal(started.workspaceOpened,true);
  assert.equal(urls.length,1);
  assert.equal(urls[0].searchParams.get('id'),started.id);
  assert.ok(started.sideUrl);
  const startSnap=await (await fetch(started.sideUrl+'snapshot')).json();
  assert.equal(startSnap.run.id,started.id);

  // Calling swarm_panel from another workspace path still opens the conversation's started task.
  const panel=await api.invoke('panel',{project:other,view:'side'},[]);
  assert.equal(panel.id,started.id);
  assert.equal(panel.project,root);
  const panelSnap=await (await fetch(panel.sideUrl+'snapshot')).json();
  assert.equal(panelSnap.run.id,started.id);

  await api.invoke('observe',{project:root,id:started.id,status:'done',summary:'done'},[]);
});
