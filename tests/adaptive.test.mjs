import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {revision} from '../host/adaptive.mjs';
import {develop} from '../host/code.mjs';
import {graph} from '../host/planner.mjs';
import {store} from '../host/store.mjs';
import {delivery} from '../host/providers.mjs';

const bridge=await delivery();
const jobs=[
  {id:'M1',provider:'writer',task:'define',files:['spec.md'],dependsOn:[]},
  {id:'M2',provider:'writer',task:'implement',files:['value.mjs','readme.md','helper.mjs'],dependsOn:['M1']},
  {id:'M3',provider:'qa',task:'verify',files:['value.test.mjs'],dependsOn:['M2']}
];
const tests=jobs[2].files;
const plan={scope:['.'],goal:'Return two.',mode:'federated',team:['lead','writer','qa'].map(id=>({id})),
  maxMembers:5,adaptive:true,native:{jobs,tests,read:[]}};
const split=[jobs[0],{...jobs[1],files:['value.mjs'],dependsOn:['M1','M4','M5']},jobs[2],
  {id:'M4',provider:'qa',task:'document',files:['readme.md'],dependsOn:['M1']},
  {id:'M5',provider:'writer',task:'helper',files:['helper.mjs'],dependsOn:['M4']}];
const combined=[jobs[0],{...split[1],files:['value.mjs','helper.mjs'],dependsOn:['M1','M4']},jobs[2],split[3]];

test('reject unsafe replacements before changing any saved ownership or dependencies',()=>{
  const state={plan,...graph({jobs,tests},plan,bridge),commits:[{id:'M1'}],pending:{M2:'',M3:''},run:{events:[]}};
  const previous=structuredClone(state);
  for(const mutation of [
    x=>x.jobs[0].provider='qa',x=>x.jobs[1].dependsOn=['M3'],x=>x.jobs[2].provider='lead',
    x=>x.jobs[1].files.push('extra.mjs'),x=>x.jobs[2].model='override',
    x=>x.jobs[1].files.pop(),x=>x.jobs[1].id='M3',x=>x.jobs[1].id='M9',
    x=>x.jobs[1].nativeChildren=1,x=>x.jobs[1].dependsOn=['M6'],x=>x.jobs[1].files.push('spec.md'),
    x=>x.tests=['spec.md'],x=>x.jobs.splice(0,1)
  ]){
    const candidate=structuredClone({jobs,tests});
    mutation(candidate);
    assert.throws(()=>revision(state,candidate,bridge));
    assert.deepEqual(state,previous);
  }
  assert.throws(()=>revision({...state,plan:{...plan,maxMembers:4}},{jobs:split,tests},bridge));
  assert.deepEqual(revision(state,{jobs:split,tests},bridge).delta.added,['M4','M5']);
});

test('replan between waves, restore twice, retire a pending worker and revise a rejected assignment',{timeout:90000},async t=>{
  const parent=await realpath(await mkdtemp(join(tmpdir(),'adaptive-')));
  t.after(()=>rm(parent,{recursive:true,force:true,maxRetries:3}));
  const root=join(parent,'repo');
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
  execFileSync('git',['init','-q',root]);
  git('config','user.name','Test');
  git('config','user.email','offline@example.invalid');
  await writeFile(join(root,'base.txt'),'Initial');
  git('add','base.txt');
  git('-c','commit.gpgSign=false','commit','-qm','Initial');
  const base=git('rev-parse','HEAD');
  const input=structuredClone(plan);
  input.native.base=base;
  const calls=[],seen=[];
  let attempt=0;
  function respond(req){
    if(req.checkpoint){
      seen.push(req);
      if(req.checkpoint==='review')return {action:'revise',jobs:req.jobs.map(job=>job.id==='M2'?
        {...job,task:'fix value',dependsOn:['M4']}:job),tests};
      if(req.commits.length===1)return {action:'revise',jobs:split,tests};
      if(req.commits.length===2)return {action:'revise',jobs:combined,tests};
      return {action:'revise',jobs:[]}; // malformed decisions must fall back safely
    }
    if(req.sha)return {sha:req.sha,approved:req.test.passed,
      issues:req.test.passed?[]:[{file:'value.mjs',reason:'must return two'}]};
    calls.push(req.job.task);
    if(req.job.task==='define')return {files:{'spec.md':'two'}};
    if(req.job.task==='document')return {files:{'readme.md':'returns two'}};
    if(req.job.task==='verify')return {files:{'value.test.mjs':
      "import assert from 'node:assert/strict'; import {value} from './value.mjs'; assert.equal(value,2);"}};
    if(req.job.task==='fix value')return {files:{'value.mjs':'export const value=2;'}};
    assert.equal(req.contents['readme.md'],'returns two\n');
    return {files:{'value.mjs':'export const value='+(++attempt)+';','helper.mjs':'export const n=2;'}};
  }
  const rt={validate(){},scrub:String,probe:()=>({model:'offline'}),open:()=>({
    close(){},ask:prompt=>JSON.stringify(respond(JSON.parse(prompt.split('\n').at(-1))))
  })};
  let id,head,state;
  for(const stage of ['replan','replan',undefined]){
    const db=store(join(parent,'db.sqlite'));
    try{
      const prior=id?db.read(id):null;
      state=await develop(input,rt,db.save,new AbortController().signal,root,prior,stage);
      id=state.run.id;
      assert.equal(state.run.status,stage?'paused':'done',state.run.result);
      head??=state.git.workers.M1.head;
      assert.equal(state.git.workers.M1.head,head);
      assert.equal(state.git.workers.M5,undefined);
    }finally{db.close();}
  }
  assert.deepEqual(calls,['define','document','implement','verify','fix value']);
  assert.deepEqual(seen.map(s=>s.checkpoint),['wave','wave','wave','review']);
  assert.deepEqual(state.run.revisions.map(r=>[r.added,r.removed,r.changed]),[
    [['M4','M5'],[],['M2']],[[],['M5'],['M2']],[[],[],['M2']]]);
  assert.equal(state.run.events.filter(e=>e.kind==='replan').length,3);
  assert.deepEqual(state.run.revisions[0].previousEdges,jobs.map(({id,dependsOn})=>({id,dependsOn})));
  assert.deepEqual(state.run.revisions[1].previousEdges,state.run.revisions[0].edges);
  assert.equal(state.run.agents['/root/M5'],undefined);
  assert.equal(state.checks.length,2);
  assert.deepEqual(state.checks[0].members,['M1','M2','M3','M4']);
  assert.equal(state.checks[0].fileCount,5);
  assert.equal(git('rev-parse',state.target),state.checks[1].sha);
  assert.equal(git('rev-parse','HEAD'),base);
  assert.equal(git('status','--porcelain'),'');
});

test('auto-planning switches a pending provider and adds a scoped test on review without stale sources',{timeout:90000},async t=>{
  const parent=await realpath(await mkdtemp(join(tmpdir(),'adaptive-extra-')));
  t.after(()=>rm(parent,{recursive:true,force:true,maxRetries:3}));
  const root=join(parent,'repo');
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
  execFileSync('git',['init','-q',root]);
  git('config','user.name','Test');
  git('config','user.email','offline@example.invalid');
  const extra='extra.test.mjs';
  await writeFile(join(root,extra),'// original');
  git('add',extra);
  git('-c','commit.gpgSign=false','commit','-qm','Initial');
  const initial=[
    {id:'M1',task:'implement',provider:'writer',files:['value.mjs'],dependsOn:[]},
    {id:'M2',task:'test',provider:'writer',files:tests,dependsOn:['M1']}
  ];
  const input={goal:plan.goal,team:plan.team,mode:'federated',scope:['.'],maxMembers:3};
  const suite="import assert from 'node:assert/strict'; import {value} from './value.mjs'; assert.equal(value,2);";
  let count=0;
  const respond=(req,provider)=>{
    if(req.index)return {read:[extra]};
    if(req.checkpoint==='review')return {action:'revise',jobs:[...req.jobs,
      {id:'M3',provider:'qa',task:'additional regression',files:[extra],dependsOn:['M1']}],tests:[...tests,extra]};
    if(req.checkpoint==='wave')return req.commits.length===1?
      {action:'revise',jobs:[initial[0],{...initial[1],provider:'qa'}],tests}:{action:'keep'};
    if(req.sha)return {sha:req.sha,approved:req.test.passed,issues:req.test.passed?[]:[{file:'value.mjs',reason:'return two'}]};
    if(!req.job)return {jobs:initial,tests};
    if(req.job.task==='implement')return {files:{'value.mjs':'export const value='+(++count)+';'}};
    assert.equal(provider,'qa');
    if(req.job.task==='test')return {files:{[tests[0]]:suite}};
    assert.equal(req.contents[extra],'// original');
    assert.equal(req.contents['value.mjs'],'export const value=2;\n');
    assert.equal(req.sources[extra],undefined);
    return {files:{[extra]:suite+' assert.ok(value>0);'}};
  };
  const rt={validate(){},scrub:String,probe:()=>({model:'offline'}),open:spec=>({
    close(){},ask:prompt=>JSON.stringify(respond(JSON.parse(prompt.split('\n').at(-1)),spec.id))
  })};
  const state=await develop(input,rt,()=>{},new AbortController().signal,root);
  assert.equal(state.run.status,'done');
  assert.deepEqual(state.tests,[...tests,extra]);
  assert.equal(state.models.M2.id,'qa');
  assert.deepEqual(state.checks.map(c=>c.members),[['M1','M2'],['M1','M2','M3']]);
  assert.deepEqual(state.checks.map(c=>c.test.passed),[false,true]);
  assert.ok(git('show',state.target+':'+extra).includes('assert.ok'));
});

test('a live worker exception stays bound to its ID during later graph revisions',()=>{
  const state={plan,...graph({jobs,tests},plan,bridge),commits:[{id:'M1'}],pending:{M2:'',M3:''},
    run:{events:[]},replacements:{M1:{id:'lead'}}};
  state.jobs.M1.provider='lead';
  const changed=structuredClone(split);
  changed[0].provider='lead';
  const next=revision(state,{jobs:changed,tests},bridge);
  assert.equal(next.jobs.M1.provider,'lead');
  assert.deepEqual(next.delta.added,['M4','M5']);
  changed.at(-1).provider='lead';
  assert.throws(()=>revision(state,{jobs:changed,tests},bridge),/厂商/);
});
