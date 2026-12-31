import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {mkdirSync,readdirSync,existsSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {manageProject,projectList,repositoryKind} from '../host/projects.mjs';
import {workspaceFor,manageSpace,ensureSpace,workspaceInfo,filesOf,recordRun,timeline} from '../host/spaces.mjs';
import {projectId} from '../host/sessions.mjs';
import {binding,router} from '../host/native.mjs';
import {serve} from '../host/server.mjs';

const home=process.env.HIVANTOJI_HOME;
const dir=()=>{const d=join(home,randomUUID());mkdirSync(d);return d;};
const open=async root=>({opened:root});
const grant=async()=>{const root=dir();await manageProject(['open',root],open);return root;};
function commit(cwd){
  execFileSync('git',['-c','core.hooksPath=','-c','user.name=Test','-c','user.email=fixture@example.invalid',
    '-c','commit.gpgSign=false','commit','-qm','demo','--allow-empty'],{cwd,stdio:'pipe'});
}
const rt={list:[],scrub:String,validate(){},turn:async()=>'sample'};
async function local(t,root){
  const host=await serve(rt,join(home,projectId(root)+'.sqlite'),undefined,undefined,undefined,root);
  t.after(()=>host.close());
  const get=async route=>(await fetch(host.url+route)).json();
  const post=async(route,data)=>fetch(host.url+route,{method:'POST',headers:{
    origin:new URL(host.url).origin,'Content-Type':'application/json'},body:JSON.stringify(data)});
  const run=async(goal,conversation='new')=>{
    const result=await post('start',{mode:'solo',team:[{id:'codex'}],conversation,goal});
    assert.equal(result.status,200);
    const {id}=await result.json();
    await host.finished;
    const row=(await get('history')).find(r=>r.id===id);
    assert.equal(row.status,'done');
    return row;
  };
  return {get,post,run,close:host.close};
}

test('v2.2 projects and v2.3 preview records remain usable without changing grants, names or existing history',async()=>{
  const root=dir(),s=ensureSpace(null,'Old'),run=randomUUID();
  const legacy=new DatabaseSync(join(home,'projects.sqlite'));
  legacy.exec('CREATE TABLE projects(root TEXT PRIMARY KEY)');
  legacy.prepare('INSERT INTO projects VALUES(?)').run(root);
  legacy.close();
  const db=new DatabaseSync(join(home,'spaces.sqlite'));
  db.exec('DROP TABLE activity; DROP TABLE run_owner; CREATE TABLE activity(space TEXT,run TEXT PRIMARY KEY,root TEXT,started INTEGER,mode TEXT)');
  db.prepare('INSERT INTO activity VALUES(?,?,?,?,?)').run(s.id,run,s.root,100,'solo');
  db.close();
  const id=projectId(root),catalog=await manageSpace(['catalog']);
  assert.equal(catalog.find(p=>p[0]===id)[3],'folder');
  assert.equal(catalog.find(p=>p[0]===s.id)[1],'Old');
  assert.deepEqual(await manageProject(['list']),[root]);
  await manageSpace(['rename',id,'资料']);
  await manageSpace(['archive',id]);
  assert.equal((await manageSpace(['catalog'])).find(p=>p[0]===id)[4],'archived');
  assert.deepEqual(projectList(),[root]);
  await manageSpace(['restore',id]);
  assert.equal((await manageSpace(['show',id])).name,'资料');
  assert.equal((await manageSpace(['open',id],open)).opened,root);
  assert.equal((await manageSpace(['open',s.id],open)).opened,s.root);
  const w=workspaceFor(root);
  recordRun(w,{id:run,start:100,mode:'solo'},root);
  assert.equal(timeline(w)[0].origin,'project');
  assert.equal(timeline(s)[0].origin,'free');
  assert.deepEqual(readdirSync(root),[]);
  await manageProject(['remove',root]);
  await assert.rejects(manageSpace(['open',id],open),/授权/);
  await assert.rejects(manageSpace(['restore',id]),/授权/);
});

test('capabilities follow the same directory through folder, initial Git and committed Git',async()=>{
  const root=await grant(),id=projectId(root);
  await manageSpace(['rename',id,'One space']);
  for(const [kind,ready] of [['folder',false],['unborn',false],['git',true]]){
    const info=workspaceInfo(workspaceFor(root));
    assert.equal(info.kind,kind);
    assert.equal(info.id,id);
    assert.equal(info.name,'One space');
    assert.equal(info.capabilities.worktrees,ready);
    assert.equal(info.capabilities.code,ready);
    assert.equal(info.capabilities.initialize,kind==='folder');
    if(kind==='folder')await manageProject(['init-git',root,'--confirm']);
    if(kind==='unborn')commit(root);
  }
  assert.equal(repositoryKind(root),'git');
});

test('all three kinds support multiple conversations, scoped history and deliveries with a clean checkout',async t=>{
  const free=ensureSpace(),folder=await grant(),repo=await grant();
  await manageProject(['init-git',repo,'--confirm']);commit(repo);
  let previous;
  for(const [root,kind] of [[free.root,'free'],[folder,'folder'],[repo,'git']]){
    const {get,post,run,close}=await local(t,root);
    const current=await get('workspace');
    assert.equal(current.kind,kind);
    assert.equal(current.capabilities.files,true);
    assert.equal(await get('inventory-enabled'),kind==='git');
    assert.equal((await post('space',{action:'rename',name:'New name'})).status,200);
    assert.equal((await get('workspace')).name,'New name');
    const a=await run('alpha'),b=await run('beta'),c=await run('alpha again',a.sessionId);
    for(const row of [a,b,c]){
      assert.equal(row.watch?.health,'done');
      assert.equal(row.watch.active,false);
      assert.equal(row.watch.dot,undefined);
      assert.equal(row.watch.delivery,undefined);
    }
    assert.match(a.sessionId,/^workspace:/);
    assert.notEqual(a.sessionId,b.sessionId);
    assert.equal(c.workspaceTitle,'alpha');
    assert.equal(c.sessionStats.batches,2);
    assert.equal(c.sessionId,a.sessionId);
    assert.equal((await get('space')).files.filter(f=>f.file.endsWith('summary.md')).length,3);
    for(const conversation of ['codex:'+'c'.repeat(24),previous||'invalid']){
      assert.equal((await post('start',{conversation,mode:'solo',goal:'blocked',team:[{id:'codex'}]})).status,400);
    }
    previous=a.sessionId;
    await close();
    const again=await local(t,root);
    assert.equal((await again.get('history')).filter(r=>r.sessionId===a.sessionId).length,2);
    if(kind!=='free'){
      assert.deepEqual(readdirSync(root),kind==='git'?['.git']:[]);
      assert.equal((await again.post('space',{action:'bind',target:current.id})).status,400);
      await manageProject(['remove',root]);
      assert.ok((await again.get('space')).error);
      assert.equal((await again.post('space',{action:'rename',name:'revoked'})).status,400);
    }
    await again.close();
  }
});

test('dynamic project delivery uses the same protocol while MCP file access stays conversation-scoped',async t=>{
  const root=await grant(),owner=randomUUID();
  const client=async native=>{
    const api=await router(binding(['codex','--registered','--projects','--unified','--no-open']),
      {...rt,discoverSession:async()=>native,codexMovement:()=>undefined});
    t.after(()=>api.close());
    const call=(key,args)=>api.invoke(key,args,[]);
    const ticket=await call('context',{project:root,space:'auto'});
    const resolved=await call('space',{action:'resolve',contextKey:ticket.contextKey});
    const {spaceKey,contextKey}=resolved;
    assert.equal(resolved.space.workspaceId,projectId(root));
    assert.equal(resolved.space.kind,'folder');
    return {call:(name,input)=>call(name,{spaceKey,...input}),contextKey};
  };
  const a=await client(owner);
  const run=await a.call('start',{contextKey:a.contextKey,goal:'solo',mode:'solo'});
  const {file}=await a.call('space',{action:'write',id:run.id,file:'notes.md',text:'private'});
  await a.call('observe',{id:run.id,status:'done',summary:'complete'});
  assert.equal(readFileSync(join(run.layout.outputs,'notes.md'),'utf8'),'private');
  assert.ok(!existsSync(join(root,'outputs')));
  const b=await client(randomUUID());
  assert.deepEqual((await b.call('space',{action:'files'})).files,[]);
  await assert.rejects(b.call('space',{action:'preview',file}),/当前对话/);
  const a2=await client(owner);
  assert.equal((await a2.call('space',{action:'preview',file})).text,'private');
  assert.equal(filesOf(workspaceFor(root)).length,2);
  await manageProject(['remove',root]);
  await assert.rejects(a.call('space',{action:'files'}),/授权/);
});
