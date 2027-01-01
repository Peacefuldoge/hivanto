import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync,readFileSync,mkdirSync,writeFileSync,linkSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {binding,router,projectRoot} from '../host/native.mjs';
import {serve} from '../host/server.mjs';
import {codexMovement} from '../host/space-router.mjs';
import {manageProject,projectList} from '../host/projects.mjs';
import {watchSnapshot} from '../host/watch/service.mjs';
import {captureDelivery,ensureSpace,manageSpace,changeSpace,layouts,saveArtifact,importFiles,promote,previewFile,filesOf,findSpace} from '../host/spaces.mjs';

const base=process.env.HIVANTOJI_HOME;
const dir=()=>{const d=join(base,randomUUID());mkdirSync(d);return d;};
async function grant(){
  const d=dir();
  await manageProject(['open',d],async()=>({}));
  return d;
}
const create=async(t,lead='codex',rt={})=>{
  const client=await router(binding([lead,'--projects','--registered','--unified','--no-open']),
    {list:[],scrub:String,discoveryTimeout:0,...rt});
  t.after(()=>client.close());
  const call=(name,input,roots=[])=>client.invoke(name,input,roots);
  async function open(project,space='outside',roots=[]){
    const {contextKey}=await call('context',{project,space},roots);
    const value=await call('space',{action:'resolve',contextKey},roots);
    await assert.rejects(call('space',{action:'resolve',contextKey}),/过期/);
    return value;
  }
  return {open,call};
};
test('verified sessions reuse only their own space across transports and providers',async t=>{
  let identity=randomUUID();
  const rt={discoverSession:async()=>identity};
  const a=await create(t,'codex',rt),b=await create(t,'codex',rt);
  const cwd=dir(),first=await a.open(cwd);
  assert.equal(first.space.phase,'FREE');
  assert.ok(!projectList().includes(first.project));
  assert.equal((await b.open(cwd)).project,first.project);
  await assert.rejects(b.call('status',{spaceKey:first.spaceKey}),/失效/);
  for(const lead of ['antigravity','deepseek']){
    const c=await create(t,lead,rt);
    const {spaceKey,contextKey,project}=await c.open(cwd);
    assert.notEqual(project,first.project);
    const run=await c.call('start',{spaceKey,contextKey,mode:'solo',goal:'local report'});
    assert.equal(run.watch?.active,true);
    await c.call('observe',{spaceKey,id:run.id,status:'done'});
  }
  identity=randomUUID();
  assert.notEqual((await a.open(cwd)).project,first.project);
  identity=undefined;
  const temp=await a.open(cwd);
  assert.ok(temp.space.temporary);
  assert.notEqual((await a.open(cwd)).project,temp.project);
  await assert.rejects(a.open(cwd,'auto'),/授权/);
  await assert.rejects(a.call('status',{project:first.project}),/授权/);
});

test('Codex pending and applied moves keep a running batch, files and Watch on the original root',async t=>{
  const native=randomUUID(),cwd=dir(),target=await grant();
  let state={cwd};
  const {open,call}=await create(t,'codex',{discoverSession:async()=>native,codexMovement:()=>state});
  const {spaceKey,contextKey,project}=await open(cwd);
  const run=await call('start',{contextKey,spaceKey,mode:'solo',goal:'outline'});
  assert.equal(run.layout.outputs,join(project,'outputs',run.id));
  assert.equal(run.watch?.active,true);
  state={cwd,pending:true,next:target};
  assert.equal((await call('watch',{spaceKey,id:run.id,action:'status'})).watch.enabled,true);
  assert.ok(!watchSnapshot(target,run.id)?.enabled);
  await call('watch',{spaceKey,id:run.id,action:'stop'});
  assert.equal((await call('status',{spaceKey})).space.phase,'PENDING');
  await assert.rejects(call('start',{spaceKey,mode:'solo',goal:'wait'}),/PENDING/);
  const saved=await call('space',{spaceKey,id:run.id,action:'write',file:'nested/plan.md',text:'draft'});
  await assert.rejects(call('space',{spaceKey,id:run.id,action:'write',file:'nested/plan.md',text:'collision'}),/EEXIST/);
  assert.equal(readFileSync(join(project,saved.file),'utf8'),'draft');
  await call('observe',{spaceKey,id:run.id,status:'done',summary:'approved'});
  assert.equal(watchSnapshot(project,run.id),undefined);
  state={cwd:target,pending:false};
  assert.equal((await call('status',{spaceKey})).space.phase,'CHANGED');
  const next=await open(target,'auto');
  assert.equal(next.space.phase,'PROJECT');
  assert.equal(next.space.spaceId,run.space.spaceId);
  assert.equal(next.project,target);
  const newRun=await call('start',{spaceKey:next.spaceKey,contextKey:next.contextKey,mode:'solo',goal:'review',inherit:true});
  assert.equal(newRun.inheritedContext,undefined);
  assert.equal(newRun.sessionId,run.sessionId);
  assert.equal(newRun.watch,undefined,'switch follows verified chat into the project');
  await call('observe',{spaceKey:next.spaceKey,id:newRun.id,status:'done'});
  const history=(await call('space',{spaceKey:next.spaceKey,action:'status'})).history;
  assert.deepEqual(history.map(r=>r.origin),['project','free']);
  assert.equal((await call('status',{spaceKey})).id,run.id);
  assert.ok(!existsSync(join(target,'nested')));
});

test('read only Codex hints use exact receipt identity and ignore ambiguous or broken settings',()=>{
  const home=dir(),id=randomUUID(),db=new DatabaseSync(join(home,'.codex-global-state.sqlite'));
  db.exec('CREATE TABLE settings (scope TEXT,key TEXT,value TEXT)');
  const add=db.prepare('INSERT INTO settings VALUES(?,?,?)');
  const key='thread-workspace-state-v1:'+id;
  add.run('electron-owner-atoms:a',key,JSON.stringify({applied:{cwd:base},pending:{cwd:home}}));
  assert.deepEqual(codexMovement(id,home),{cwd:base,next:home,pending:true});
  assert.equal(codexMovement(randomUUID(),home),undefined);
  add.run('electron-owner-atoms:b',key,'{}');
  assert.equal(codexMovement(id,home),undefined);
  db.close();
});

test('manual binding is explicit, constrained by client roots, revoked promptly and reversible',async t=>{
  const identity=randomUUID(),{call,open}=await create(t,'deepseek',{discoverSession:async()=>identity});
  const cwd=dir(),target=await grant(),other=await grant();
  const free=await open(cwd),spaceKey=free.spaceKey;
  const bind={spaceKey,action:'bind',target};
  await assert.rejects(call('space',bind),/确认/);
  await assert.rejects(call('space',{...bind,confirm:true},[pathToFileURL(other).href]),/不匹配/);
  await call('space',{...bind,confirm:true});
  const pin=await open(cwd);
  assert.equal(pin.project,target);
  await assert.rejects(open(other,'auto'),/CONFLICT/);
  await assert.rejects(call('start',{spaceKey:pin.spaceKey,mode:'solo',goal:'no'}),/绑定项目/);
  await manageProject(['remove',target]);
  await assert.rejects(call('status',{spaceKey:pin.spaceKey}),/授权/);
  assert.equal((await open(cwd,'free')).space.phase,'FREE');
  await call('space',{spaceKey,action:'auto',confirm:true});
  assert.equal((await open(cwd)).project,free.project);
  await assert.rejects(call('explore',{spaceKey}),/Git/);
});

test('managed free folders cannot be authorized as projects or used as export targets',async()=>{
  const s=ensureSpace(),other=ensureSpace();
  for(const p of [s.root,join(s.root,'outputs'),join(base,'spaces')]){
    await assert.rejects(manageProject(['open',p],async()=>({})),/自由空间/);
    assert.throws(()=>projectRoot([base],p),/授权/);
  }
  await assert.rejects(promote(s,join(other.root,'copy'),[],{exportOnly:true}),/自由空间/);
  assert.ok(!existsSync(join(other.root,'copy')));
});

test('one occupied report path does not discard sibling reports or the summary',()=>{
  const s=ensureSpace(),id=randomUUID();
  const state={run:{id,start:Date.now(),status:'running'},reports:{M1:'a',M2:'b'}};
  captureDelivery(s,state,2);
  saveArtifact(s,{run:id,member:'M1',file:'report.md',text:'keep'});
  Object.assign(state.run,{status:'done',result:'final'});
  captureDelivery(s,state,2);
  assert.match(state.run.deliveryWarning,/同名/);
  assert.equal(previewFile(s,'members/M1/'+id+'/report.md'),'keep');
  assert.equal(previewFile(s,'members/M2/'+id+'/report.md'),'b');
  assert.equal(previewFile(s,'outputs/'+id+'/summary.md'),'final');
});

test('member publication, versioning, selected imports and safe promotion',async()=>{
  const s=ensureSpace(null,'drawing'),run=randomUUID(),target=await grant();
  const layout=layouts(s,run,2);
  assert.notEqual(layout.members[0].cwd,layout.members[1].cwd);
  const member={run,member:'M2',file:'docs/plan.md'};
  saveArtifact(s,{...member,text:'prototype'});
  const file=saveArtifact(s,{...member,publish:true});
  assert.equal(previewFile(s,file),'prototype');
  for(const bad of ['../escape','bad/../../x','bad\\file','.git/HEAD','D:ads','nul.txt','file.']){
    assert.throws(()=>saveArtifact(s,{run,file:bad,text:'refuse'}));
  }
  const hidden=join(target,'private');
  writeFileSync(hidden,'private');
  linkSync(hidden,join(layout.outputs,'alias'));
  assert.throws(()=>previewFile(s,'outputs/'+run+'/alias'));
  assert.ok(!filesOf(s).some(x=>x.file.endsWith('alias')));
  assert.throws(()=>importFiles(s,target,['members/M2/'+run+'/docs/plan.md']));
  const copy=importFiles(s,target,[file]);
  assert.equal(readFileSync(join(copy.destination,'docs/plan.md'),'utf8'),'prototype');
  assert.equal(readFileSync(hidden,'utf8'),'private');
  const destination=join(base,randomUUID());
  await assert.rejects(manageSpace(['promote',s.id,destination,file]),/confirm/);
  await promote(s,destination,[file],{git:true});
  assert.ok(existsSync(join(destination,'.git')));
  assert.equal(findSpace(s.id).target,destination);
  assert.equal(execFileSync('git',['ls-files'],{cwd:destination,encoding:'utf8'}),'');
  assert.equal(previewFile(s,file),'prototype');
  await assert.rejects(promote(s,destination,[file]),/不存在/);
  changeSpace(s.id,'archive');
  await assert.rejects(manageSpace(['show',s.id]),/归档/);
  changeSpace(s.id,'restore');
  assert.equal((await manageSpace(['show',s.id])).files.length,2);
});

test('free workspace control server limits target selection to current local grants',async t=>{
  const s=ensureSpace(),target=await grant();
  const server=await serve({list:[],scrub:String},':memory:',undefined,undefined,undefined,s.root);
  t.after(()=>server.close());
  const response=await fetch(server.url+'space');
  const data=await response.json();
  assert.equal(data.id,s.id);
  const post=(body,origin=new URL(server.url).origin)=>fetch(server.url+'space',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await post({action:'free'},'https://invalid.example')).status,403);
  assert.equal((await post({action:'bind',target})).status,400);
  assert.equal((await post({action:'bind',target:data.projects.find(p=>p.name===target.split(/[\\/]/).pop()).id})).status,200);
  assert.equal(findSpace(s.id).target,target);
});
test('free discussion persists member reports, final delivery and the next independent version',async t=>{
  const identity=randomUUID(),cwd=dir();
  const {open,call}=await create(t,'codex',{
    list:[{id:'codex'},{id:'deepseek'}],scrub:String,validate(){},
    discoverSession:async()=>identity,
    async probe(){return {model:'stub'};},
    async turn(spec,text){
      const data=JSON.parse(text.split('\n').at(-1));
      return data.members?'{"M1":"research","M2":"review"}':data.job?'{"report":"checked","messages":[]}':'reviewed';
    }
  });
  const paths=new Set();
  for(const mode of ['homogeneous','federated']){
    const {spaceKey,contextKey}=await open(cwd);
    // This fixture exercises automatic publication after discussion. The
    // interactive approval path is covered in guard.test and host-ui.
    const run=await call('start',{spaceKey,contextKey,goal:'讨论设计',mode,decisions:false});
    const final=await call('status',{spaceKey,waitSeconds:3});
    assert.equal(final.status,'done');
    assert.equal(run.layout.members.length,2);
    paths.add(run.layout.outputs);
    assert.equal(readFileSync(join(run.layout.outputs,'summary.md'),'utf8'),'reviewed');
    assert.equal(readFileSync(join(run.layout.members[0].cwd,'report.md'),'utf8'),'checked');
    assert.equal((await call('space',{spaceKey,action:'files'})).files.length,paths.size*3);
  }
  assert.equal(paths.size,2);
});

test('new project can explicitly commit selected outputs without staging other material',async()=>{
  const s=ensureSpace(),run=randomUUID(),target=join(base,randomUUID());
  layouts(s,run,1);
  const file=saveArtifact(s,{run,file:'notes.txt',text:'approved'});
  const draft=saveArtifact(s,{run,file:'draft.txt',text:'draft'});
  // The Git adapter deliberately strips GIT_*; provide a fixture identity via a local home.
  const local=dir();
  writeFileSync(join(local,'.gitconfig'),'[user]\n name = Fixture\n email = test@example.invalid\n[commit]\n gpgsign = false\n');
  const cli=(...args)=>execFileSync(process.execPath,['bin/hivantoji.mjs','space',...args],
    {env:{...process.env,HOME:local,USERPROFILE:local},encoding:'utf8',stdio:'pipe'});
  assert.ok(JSON.parse(cli('home')).some(([id])=>id===s.id));
  assert.deepEqual(JSON.parse(cli('outputs',s.id)).sort(),[draft,file]);
  cli('promote',s.id,target,file,'--git','--commit','--confirm');
  assert.equal(execFileSync('git',['ls-tree','--name-only','HEAD'],{cwd:target,encoding:'utf8'}).trim(),'notes.txt');
  assert.equal(findSpace(s.id).target,target);
});

test('custom free workspace location affects future roots only and retains grant boundaries',async()=>{
  const original=ensureSpace(),parent=dir();
  await manageSpace(['location',parent]);
  try{
    const space=ensureSpace();
    assert.equal(space.root,join(parent,space.id));
    assert.equal(findSpace(original.id).root,original.root);
    await assert.rejects(manageProject(['open',space.root],async()=>({})),/自由空间/);
    await manageSpace(['location','reset']);
    assert.equal(findSpace(space.id).root,space.root);
    const later=ensureSpace();
    assert.equal(later.root,join(base,'spaces',later.id));
  }finally{await manageSpace(['location','reset']);}
});
