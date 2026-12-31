import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {resources} from '../host/resources.mjs';
import {mkdtemp,writeFile,realpath,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {delivery} from '../host/providers.mjs';
import {develop} from '../host/code.mjs';
import {store} from '../host/store.mjs';
const {repository,paths}=await delivery();

async function fixture(t){
  const parent=await realpath(await mkdtemp(join(tmpdir(),'code-workflow-')));
  t.after(()=>rm(parent,{recursive:true,force:true}));
  const root=join(parent,'example');
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
  execFileSync('git',['init','-q',root]);
  git('config','user.name','Offline Test');
  git('config','user.email','test@example.invalid');
  await writeFile(join(root,'source.txt'),'Initial');
  git('add','source.txt');
  git('-c','commit.gpgSign=false','commit','-qm','Baseline');
  return {root,git};
}
const files=['value.mjs','value.test.mjs'];
const tests=[files[1]];
test('explore and delegate three jobs, restart from SQLite before testing, review and merge once',async t=>{
  const {root,git}=await fixture(t);
  const base=git('rev-parse','HEAD');
  const file=join(root,'..','progress.sqlite');
  const plan={goal:'implement',scope:['.'],maxMembers:3,team:[{id:'lead'},{id:'builder'},{id:'qa'}]};
  const jobs=[
    {id:'M1',task:'implement',provider:'builder',files:['value.mjs'],dependsOn:[]},
    {id:'M2',task:'docs',provider:'builder',files:['README.md'],dependsOn:['M1']},
    {id:'M3',task:'test',provider:'qa',files:tests,dependsOn:['M1','M2']}
  ];
  const calls=[];
  let turns=0,leadTurns=0;
  const rt={validate(){},scrub:String,probe:()=>({model:'p'}),open(spec,connected,files,update){
    let counter=0;
    connected();
    return {close(){},ask(prompt){
    turns++;
    if(spec.id==='lead')leadTurns++;
    const snapshot={total:++counter,used:counter,size:512};
    update(snapshot);
    update(snapshot);
    const req=JSON.parse(prompt.split('\n').at(-1));
    if(req.checkpoint==='wave')return '{"action":"keep"}';
    if(req.index){calls.push('read');assert.deepEqual(req.index,['source.txt']);return '{"read":["source.txt"]}';}
    if(req.sha){calls.push('review');return JSON.stringify({sha:req.sha,approved:true,issues:[]});}
    if(!req.job){calls.push('plan');assert.equal(req.sources['source.txt'],'Initial');return JSON.stringify({jobs,tests});}
    const task=req.job.task;
    calls.push(task);
    if(task==='test')assert.equal(req.contents['README.md'],'two\n');
    return JSON.stringify({files:{[req.job.files[0]]:task==='test'?suite:task==='docs'?'two':'export const value=2;'}});
  }};}};
  let id;
  for(const stage of ['plan','work','test','review',undefined]){
    const db=store(file);
    try{
      const prior=id?db.read(id):null;
      const state=await develop(plan,rt,db.save,new AbortController().signal,root,prior,stage);
      id=state.run.id;
      assert.equal(state.run.status,stage?'paused':'done');
      const trees=git('worktree','list','--porcelain','-z').split('\0').filter(line=>line.startsWith('worktree '));
      const count={plan:0,work:4,test:5,review:5}[stage]??0;
      assert.equal(trees.length,1+count);
      for(const path of trees.slice(1)){
        assert.ok(path.startsWith('worktree '+join(process.env.HIVANTOJI_HOME,'worktrees').replaceAll('\\','/')+'/'),path);
      }
      if(!stage){
        assert.equal(state.commits.length,3);
        assert.equal(resources(state).total,turns);
        assert.equal(resources(state).agents['/root'].total,leadTurns);
        assert.equal(resources(state).agents['/root'].used,1);
        assert.equal(git('rev-parse',state.target),state.checks[0].sha);
      }
    }finally{db.close();}
  }
  assert.equal(git('rev-parse','HEAD'),base);
  assert.deepEqual(calls,['read','plan','implement','docs','test','review']);
});
const suite="import test from 'node:test'; import assert from 'node:assert/strict'; import {value} from './value.mjs'; test('value',()=>assert.equal(value,2));";
test('resume a schema 4 SQLite checkpoint without claiming its legacy sibling worktree',async t=>{
  const {root,git}=await fixture(t);
  const plan={goal:'two',team:['lead','code','qa'].map(id=>({id,role:id})),files,tests};
  const runtime={validate(){},scrub:String,probe:()=>({model:'offline'}),open(spec){
    return {close(){},ask(prompt){
      if(spec.id==='code')return JSON.stringify({files:{[files[0]]:'export const value=2;'}});
      if(spec.id==='qa')return JSON.stringify({files:{[files[1]]:suite}});
      const {sha}=JSON.parse(prompt.split('\n').at(-1));
      return JSON.stringify(sha?{sha,approved:true,issues:[]}:
        {M1:{task:'develop',files:[files[0]]},M2:{task:'test',files:tests}});
    }};
  }};
  const file=join(root,'..','legacy.sqlite'),signal=new AbortController().signal;
  const prior=await develop(plan,runtime,()=>{},signal,root,null,'plan');
  const id='123456789abc',legacy=root+'.swarm-'+id,base=git('rev-parse','HEAD');
  git('worktree','add','-q','-b','swarm/'+id,legacy,base);
  prior.git={base,project:root,target:{id,head:base},workers:{}};
  prior.base=base;
  prior.target='swarm/'+id;
  const db=store(file);
  try{db.save(prior);}finally{db.close();}
  const reopened=store(file);
  try{
    const result=await develop(plan,runtime,reopened.save,signal,root,reopened.read(prior.run.id));
    assert.equal(result.run.status,'done');
    assert.equal(git('rev-parse',prior.target),result.checks[0].sha);
    assert.equal((await readFile(join(legacy,files[0]),'utf8')).trim(),'export const value=2;');
    assert.equal(git('worktree','list','--porcelain').match(/^worktree /gm).length,2);
  }finally{reopened.close();}
});
test('only explicitly scoped regular file names',()=>{
  for(const bad of ['../a.js','C:/x.js','nested/.git/a.js','-x.js','src/aux.js','a.js:other','a\\b.js'])
    assert.throws(()=>paths([bad]));
  assert.throws(()=>paths(['FOO.js','foo.js']));
});
test('ownership, failed tests, stale approvals and moving target all fail closed',async t=>{
  const {root,git}=await fixture(t);
  const repo=await repository(root,files,tests,new AbortController().signal);
  await repo.allocate('M1',[files[0]]);
  await assert.rejects(repo.allocate('M2',[files[0]]),/冲突/);
  await repo.allocate('M2',tests);
  await assert.rejects(repo.apply('M1',{[files[1]]:suite}),/越权/);
  await repo.apply('M1',{[files[0]]:'export const value=1;'});
  await repo.apply('M2',{[files[1]]:suite});
  const bad=await repo.candidate();
  assert.equal(bad.test.passed,false);
  const approve=sha=>({approved:true,sha,issues:[]});
  await assert.rejects(repo.merge(bad.sha,approve(bad.sha)),/审查/);
  await repo.apply('M1',{[files[0]]:'export const value=2;'});
  const good=await repo.candidate();
  assert.ok(good.test.passed,good.test.log);
  await assert.rejects(repo.merge(good.sha,approve(bad.sha)),/审查/);
  await writeFile(join(repo.target.cwd,'source.txt'),'manual edit');
  await assert.rejects(repo.merge(good.sha,approve(good.sha)),/额外改动/);
  assert.equal(git('rev-parse',repo.target.branch),repo.base);
});
test('independent review returns the failure to its owner and merges the exact retested version',async t=>{
  const {root,git}=await fixture(t);
  const baseline=git('rev-parse','HEAD');
  let author=0,reviewer=0,testsWritten=0;
  const runtime={validate(){},scrub:String,probe:()=>({model:'offline'}),
    open(spec){return {close(){},ask(prompt){
      const {sha,test}=JSON.parse(prompt.split('\n').at(-1));
      if(spec.id==='lead'&&!sha)return JSON.stringify({M1:{task:'develop',files:[files[0]]},M2:{task:'test',files:tests}});
      if(sha){
        reviewer++;
        if(reviewer===1)return JSON.stringify({sha,approved:false,issues:[{file:'other.py',reason:'invalid'}]});
        return JSON.stringify({sha,approved:test.passed,issues:test.passed?[]:[{file:files[0],reason:'return two'}]});
      }
      if(spec.id==='code')return JSON.stringify({files:{[files[0]]:'export const value='+(++author)+';'}});
      testsWritten++;
      return JSON.stringify({files:{[files[1]]:suite}});
    }};}};
  let prior;
  const plan={goal:'two',team:['lead','code','qa'].map(id=>({id,role:id})),files,tests};
  await assert.rejects(develop(plan,runtime,s=>{prior=structuredClone(s);},new AbortController().signal,root),
    /无法确定返工责任人/);
  assert.equal(prior.phase,'review');
  assert.equal(git('worktree','list','--porcelain').match(/^worktree /gm).length,5);
  const state=await develop(plan,runtime,()=>{},new AbortController().signal,root,prior);
  assert.deepEqual([author,reviewer,testsWritten],[2,3,1]);
  assert.equal(git('worktree','list','--porcelain').match(/^worktree /gm).length,1);
  assert.equal(git('rev-parse',state.target),state.checks[1].sha);
  assert.equal(git('rev-parse','HEAD'),baseline);
  assert.equal(git('status','--porcelain'),'');
  assert.equal(await readFile(join(root,'source.txt'),'utf8'),'Initial');
});

test('an explicit keep requires an existing owned file and never rewrites its bytes',async t=>{
  const {root,git}=await fixture(t);
  const stable='source.txt';
  const repo=await repository(root,[stable,...files],tests,new AbortController().signal);
  await repo.allocate('M1',[stable]);
  await repo.allocate('M2',files);
  await assert.rejects(repo.apply('M1',{},true,files),/范围/);
  await assert.rejects(repo.apply('M2',{},true,files),/不存在/);
  await assert.rejects(repo.apply('M1',{[stable]:'replace'},true,[stable]),/越权/);
  const receipt=await repo.apply('M1',{},true,[stable]);
  assert.equal(git('rev-parse',receipt+':'+stable),git('rev-parse','HEAD:'+stable));
  await repo.apply('M2',{[files[0]]:'export const value=2;', [files[1]]:suite},true);
  const checked=await repo.candidate();
  assert.ok(checked.test.passed);
});
