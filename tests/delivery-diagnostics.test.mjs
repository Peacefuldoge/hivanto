import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {develop} from '../host/code.mjs';
import {store} from '../host/store.mjs';

async function fixture(t,respond,{parallel=false,...options}={}){
  const parent=await realpath(await mkdtemp(join(tmpdir(),'hivantoji-delivery-')));
  t.after(()=>rm(parent,{recursive:true,force:true,maxRetries:4}));
  const root=join(parent,'repo');
  const git=(...args)=>execFileSync('git',['-C',root,'-c','core.hooksPath=',...args],
    {encoding:'utf8',windowsHide:true}).trim();
  execFileSync('git',['init','-q',root],{windowsHide:true});
  git('config','user.name','Test');
  git('config','user.email','test@example.invalid');
  git('-c','commit.gpgSign=false','commit','-qm','base','--allow-empty');
  const jobs=[
    {id:'M1',provider:'builder',files:['value.mjs'],task:'implement',dependsOn:[]},
    {id:'M2',provider:'builder',files:['README.md'],task:'document',dependsOn:['M1']},
    {id:'M3',provider:'qa',files:['value.test.mjs'],task:'verify',dependsOn:parallel?['M1']:['M1','M2']}
  ];
  const plan={goal:'implement value',scope:['.'],team:['lead','builder','qa'].map(id=>({id})),
    native:{base:git('rev-parse','HEAD'),read:[],jobs,tests:jobs[2].files},...options};
  const calls=[];
  const submitted=Promise.withResolvers();
  const rt={validate(){},scrub:String,probe:()=>({model:'offline'}),open:()=>
    ({close(){},ask:async(prompt,signal)=>{
      const req=JSON.parse(prompt.split('\n').at(-1));
      assert.equal(Object.hasOwn(req,'acceptance'),false);
      if(req.checkpoint)return '{"action":"revise","jobs":[]}';
      if(req.sha)return JSON.stringify({sha:req.sha,approved:true,issues:[]});
      calls.push(req.job.task);
      assert.match(prompt,/32000 个 UTF-16/);
      assert.match(prompt,/只读候选工作树/);
      assert.match(prompt,/启动子进程/);
      if(req.job.task==='verify'){
        if(parallel&&!req.repair){
          // Both siblings are active. Reject M3 only after M2's commit has
          // reached SQLite, even though neither is a prerequisite of the other.
          signal.addEventListener('abort',()=>submitted.resolve(),{once:true});
          await submitted.promise;
        }
        return respond(req);
      }
      return JSON.stringify({files:{[req.job.files[0]]:req.job.task==='implement'?'export const value=1;':'x'.repeat(32000)}});
    }})};
  let id;
  async function start(){
    const db=store(join(parent,'runs.sqlite'));
    try{
      return await develop(plan,rt,s=>{
        db.save(s);
        id=s.run.id;
        if(s.commits.some(c=>c.id==='M2'))submitted.resolve();
      },new AbortController().signal,root,id?db.read(id):null);
    }finally{db.close();}
  }
  function snapshot(){
    const db=store(join(parent,'runs.sqlite'));
    try{return db.read(id);}finally{db.close();}
  }
  return {start,snapshot,calls};
}

const valid=JSON.stringify({files:{'value.test.mjs':"import assert from 'node:assert/strict'; import {value} from './value.mjs'; assert.equal(value,1);"}});
test('M3 rejection is terminal before lead failure, and explicit SQLite resume gets safe feedback without redispatching M1/M2',async t=>{
  const run=await fixture(t,req=>{
    if(!req.repair)return JSON.stringify({files:{'../SECRET-FILE':'SECRET-CONTENT'}});
    assert.equal(req.repair.code,'DELIVERY_OUT_OF_SCOPE');
    return valid;
  },{adaptive:true,parallel:true});
  await assert.rejects(run.start(),/M3 DELIVERY_OUT_OF_SCOPE/);
  const prior=run.snapshot();
  assert.equal(prior.run.status,'failed');
  assert.deepEqual(Object.keys(prior.pending),['M3']);
  assert.equal(prior.commits.length,2);
  const m3start=prior.run.events.find(e=>e.who==='/root/M3'&&e.kind==='start');
  const m2done=prior.run.events.find(e=>e.who==='/root/M2'&&e.kind==='done');
  assert.ok(m3start.seq<m2done.seq);
  assert.equal(prior.checks.length,0);
  assert.deepEqual(prior.run.events.slice(-2).map(e=>[e.who,e.kind]),[['/root/M3','failed'],['/root','failed']]);
  assert.ok(prior.run.events.some(e=>e.text.includes('REPLAN_GRAPH')));
  const [receipt]=prior.run.rejections;
  assert.deepEqual(receipt,{member:'M3',code:'DELIVERY_OUT_OF_SCOPE',file:null,actualCount:1,allowedCount:1,
    length:null,limit:32000,attempt:1,retrying:false});
  assert.deepEqual(prior.run.events.at(-2).rejection,receipt);
  assert.doesNotMatch(JSON.stringify(prior),/SECRET/);
  const state=await run.start();
  assert.equal(state.run.status,'done');
  assert.equal(state.target,prior.target);
  assert.deepEqual(state.commits.slice(0,2),prior.commits);
  assert.deepEqual(run.calls,['implement','document','verify','verify']);
  assert.equal(state.run.events.filter(e=>e.text.startsWith('复用集成分支 ')).length,1);
  assert.equal(state.run.deliveryAttempts.M3,2);
  assert.deepEqual(state.deliveryFeedback,{});
});

test('opt-in correction is bounded, never persists malformed output, never pays for a second automatic repair on resume',async t=>{
  const run=await fixture(t,req=>req.repair?'{"files":{}}':'not JSON SECRET',{repairAttempts:1});
  await assert.rejects(run.start(),/DELIVERY_EMPTY/);
  const state=run.snapshot();
  assert.deepEqual(state.run.rejections.map(r=>[r.code,r.attempt,r.retrying]),
    [['DELIVERY_JSON',1,true],['DELIVERY_EMPTY',2,false]]);
  assert.doesNotMatch(JSON.stringify(state),/SECRET/);
  await assert.rejects(run.start(),/DELIVERY_EMPTY/);
  assert.deepEqual(run.calls,['implement','document','verify','verify','verify']);
});

test('opt-in correction commits the valid retry once without restarting the batch',async t=>{
  const run=await fixture(t,req=>{
    if(!req.repair)return JSON.stringify({files:{'value.test.mjs':'x'.repeat(32001)}});
    assert.equal(req.repair.file,'F1');
    assert.equal(req.repair.length,32001);
    return valid;
  },{repairAttempts:1});
  const state=await run.start();
  assert.equal(state.run.status,'done');
  assert.deepEqual(run.calls,['implement','document','verify','verify']);
  assert.equal(state.run.rejections.length,1);
  assert.equal(state.commits.length,3);
  assert.equal(state.checks.length,1);
});
