import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {binding,controls} from '../host/native.mjs';
import {approveFixturePlan,codeRequest} from './managed-code-fixture.mjs';

// Hold a model mid-response. The simulated provider can still return a valid
// late delivery after cancellation, which must never reach the checkout.
function gate(){
  const {promise,resolve}=Promise.withResolvers();
  return {release:resolve,async hold(signal){
    signal.throwIfAborted();
    signal.addEventListener('abort',resolve,{once:true});
    await promise;
    signal.removeEventListener('abort',resolve);
  }};
}
async function until(api,predicate){
  const deadline=Date.now()+30000;
  for(;;){
    const status=await api.status();
    if(predicate(status))return status;
    assert.equal(status.status,'running',status.result);
    assert.ok(Date.now()<deadline,'waiting for '+predicate);
    await sleep(40);
  }
}
async function fixture(t,lead,reply){
  const parent=await realpath(await mkdtemp(join(tmpdir(),'hivantoji-live-')));
  const root=join(parent,'repo');
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8',windowsHide:true}).trim();
  git('init','-q',root);
  git('-C',root,'config','user.name','Fixture');
  git('-C',root,'config','user.email','fixture@example.invalid');
  git('-C',root,'-c','commit.gpgSign=false','commit','--allow-empty','-qm','base');
  const config={...binding([lead,'--root',root,'--no-open']),file:join(parent,'chat.sqlite')};
  const sessions=[];
  const rt={list:['deepseek','codex','antigravity'].map(id=>({id})),scrub:String,validate(){},
    async probe(id,model){return {model:model||id+'-default'};},
    open(spec,onSession,worker){
      const session={spec,worker,closed:0,requests:[],
        close(){this.closed++;},
        async ask(prompt,signal){
          if(!this.requests.length)onSession();
          const request=codeRequest(prompt);
          this.requests.push(request);
          this.signal=signal;
          if(request.checkpoint)return '{"action":"keep"}';
          return JSON.stringify(await reply(this,request,signal));
        }};
      sessions.push(session);
      return session;
    }};
  const api=await controls(config,rt);
  t.after(async()=>{
    await api.close();
    await rm(parent,{recursive:true,force:true,maxRetries:5});
  });
  await api.explore({});
  return {api,config,rt,sessions,read:(ref,path)=>git('-C',root,'show',ref+':'+path)};
}

test('live handoff fences stale replies and commits ordered units once without stopping peers',{timeout:90000},async t=>{
  const retired=gate(),peerGate=gate(),secondUnit=gate();
  const draft={'a.mjs':'export const a=/* unfinished */'};
  const jobs=[
    {id:'M1',task:'implementation',provider:'deepseek',files:['a.mjs','b.mjs'],dependsOn:[],model:'old',effort:'high'},
    {id:'M2',task:'parallel',provider:'antigravity',files:['peer.mjs'],dependsOn:[]},
    {id:'M3',task:'verify',provider:'deepseek',files:['sum.test.mjs'],dependsOn:['M1','M2']}
  ];
  let source,peer,target,paths,verification;
  const {api,config,rt,read,sessions}=await fixture(t,'codex',async(session,request,signal)=>{
    if(request.sha)return {sha:request.sha,approved:true,issues:[]};
    if(session.spec.id==='antigravity'){
      peer=session;
      await peerGate.hold(signal);
      return {files:{'peer.mjs':'export const peer=2;'}};
    }
    if(session.spec.id==='codex'){
      target=session;
      if(!request.unit)return {units:[{task:'base',files:['b.mjs']},{task:'consume',files:['a.mjs']}]};
      if(request.unit.files[0]==='b.mjs')return {files:{'b.mjs':'export const b=1;'}};
      await secondUnit.hold(signal);
      return {files:{'a.mjs':"import {b} from './b.mjs'; export const a=b+1;"}};
    }
    if(request.job.task==='verify'){
      verification=request;
      return {files:{'sum.test.mjs':"import assert from 'node:assert/strict'; import {a} from './a.mjs'; import {peer} from './peer.mjs'; assert.equal(a,peer);"}};
    }
    source=session;
    source.draft=files=>{paths=files;return draft;};
    await retired.hold(signal);
    return {files:{'a.mjs':'export const a=777;','b.mjs':'export const b=777;'}};
  });
  const {id}=await api.start({goal:'sum',jobs,tests:jobs[2].files,adaptive:true});
  await approveFixturePlan(api,config.file,id);
  await until(api,()=>source&&peer);
  const change={id,member:'M1',provider:'codex'};
  const observer=await controls(config,rt);
  try{await assert.rejects(observer.handoff(change),/原对话/);}
  finally{await observer.close();}
  await assert.rejects(api.handoff({provider:'codex'}),/指定/);
  await assert.rejects(api.handoff({...change,id:'stale'}),/批次/);
  await assert.rejects(api.handoff({...change,member:'M3'}),/会话/);
  await assert.rejects(api.handoff({...change,member:'M2',provider:'antigravity'}),/已使用/);
  await assert.rejects(api.handoff({...change,provider:'other'}),/不可用/);
  const probe=rt.probe;
  rt.probe=async()=>{throw Error('offline');};
  await assert.rejects(api.handoff(change),/offline/);
  assert.equal(source.signal.aborted,false);
  assert.equal(source.closed,0);
  const ready=Promise.withResolvers();
  rt.probe=async(...args)=>{await ready.promise;return probe(...args);};
  const moving=api.handoff(change);
  try{await assert.rejects(api.handoff(change),/正在移交/);}
  finally{ready.resolve();rt.probe=probe;}
  const result=await moving;
  assert.equal(result.id,id);
  assert.deepEqual(result.transfer,{member:'M1',from:'deepseek',to:'codex',seq:result.reassignments[0].seq});
  assert.equal(source.signal.aborted,true);
  assert.equal(source.closed,1);
  assert.deepEqual(paths,jobs[0].files);
  assert.equal(peer.closed,0);
  assert.equal(peer.signal.aborted,false);
  const partial=await until(api,()=>target?.requests.length===3);
  assert.equal(target.worker,true);
  assert.deepEqual(target.spec,{id:'codex',model:'codex-default',effort:''});
  assert.deepEqual(target.requests[0].handoff.draft,draft);
  assert.deepEqual(target.requests.slice(1).map(r=>r.unit.files),[['b.mjs'],['a.mjs']]);
  assert.equal(target.requests[2].contents['b.mjs'],'export const b=1;');
  const [receipt]=partial.reassignments;
  assert.equal(receipt.live,true);
  assert.equal(receipt.units,2);
  assert.equal(receipt.completed,1);
  assert.equal(partial.commits.length,0);
  assert.doesNotMatch(JSON.stringify(partial),/unfinished/);
  peerGate.release();
  const during=await until(api,s=>s.commits.some(c=>c.id==='M2'));
  assert.deepEqual(during.pending.sort(),['M1','M3']);
  assert.equal(verification,undefined);
  secondUnit.release();
  const done=await api.status({waitSeconds:35});
  assert.equal(done.status,'done',done.result);
  assert.equal(done.adaptive,true);
  assert.equal(done.reassignments[0].completed,2);
  assert.deepEqual(done.commits.map(c=>c.id),['M2','M1','M3']);
  assert.equal(peer.requests.length,1);
  assert.equal(sessions.filter(s=>s.worker&&s.spec.id==='codex').length,1);
  assert.match(verification.contents['a.mjs'],/a=b\+1/);
  assert.equal(read(done.branch,'b.mjs'),'export const b=1;');
  await assert.rejects(api.handoff(change));
});

test('a unique rework turn transfers to Antigravity with its previous commit and review evidence',{timeout:90000},async t=>{
  const retired=gate();
  let rework,plan,reviews=0;
  const path='sum.test.mjs';
  const jobs=[{id:'M1',provider:'deepseek',task:'test',files:[path],dependsOn:[]}];
  const {api,config,read}=await fixture(t,'deepseek',async(session,request,signal)=>{
    if(request.sha){
      const approved=++reviews>1;
      return {sha:request.sha,approved,issues:approved?[]:[{file:path,reason:'include negatives'}]};
    }
    if(session.spec.id==='antigravity'){
      if(!request.unit){
        plan=request;
        return {units:[{task:'cover negatives',files:[path]}]};
      }
      return {files:{[path]:request.contents[path]+"assert.equal(-1+1,0);"}};
    }
    if(!reviews)return {files:{[path]:"import assert from 'node:assert/strict'; assert.equal(1+1,2);"}};
    rework=session;
    await retired.hold(signal);
    throw Error('retired');
  });
  const {id}=await api.start({goal:'sum',mode:'homogeneous',jobs,tests:[path]});
  await approveFixturePlan(api,config.file,id);
  const before=await until(api,()=>rework);
  const result=await api.handoff({provider:'antigravity'});
  assert.equal(result.transfer.member,'M1');
  assert.equal(result.mode,'federated');
  const done=await api.status({waitSeconds:35});
  assert.equal(done.status,'done',done.result);
  assert.equal(done.reassignments[0].head,before.commits[0].sha.slice(0,8));
  assert.deepEqual(done.commits[0],before.commits[0]);
  assert.equal(done.commits.length,2);
  assert.equal(done.checks.length,2);
  assert.match(plan.reason,/include negatives/);
  assert.match(plan.contents[path],/1\+1/);
  assert.match(read(done.branch,path),/-1\+1/);
});

test('a rejected replacement unit lets peers finish and resumes at the rejected step',{timeout:90000},async t=>{
  const sourceGate=gate(),peerGate=gate();
  let source,peer;
  const steps=[];
  const jobs=[
    {id:'M1',task:'implementation',provider:'deepseek',files:['a.mjs','b.mjs'],dependsOn:[]},
    {id:'M2',task:'test',provider:'antigravity',files:['check.test.mjs'],dependsOn:[]}
  ];
  const {api,config,rt}=await fixture(t,'codex',async(session,request,signal)=>{
    if(request.sha)return {sha:request.sha,approved:true,issues:[]};
    if(session.spec.id==='deepseek'){
      source=session;
      await sourceGate.hold(signal);
      throw Error('retired');
    }
    if(session.spec.id==='antigravity'){
      peer=session;
      await peerGate.hold(signal);
      return {files:{'check.test.mjs':"import assert from 'node:assert/strict'; import {b} from './b.mjs'; assert.equal(b,2);"}};
    }
    steps.push(request.step??'plan');
    if(!request.unit)return {units:[{task:'A',files:['a.mjs']},{task:'B',files:['b.mjs']}]};
    if(request.step===1)return {files:{'a.mjs':'export const a=1;'}};
    if(steps.length===3)return {files:{'a.mjs':'export const a=999;'}};
    assert.equal(request.contents['a.mjs'],'export const a=1;');
    return {files:{'b.mjs':"import {a} from './a.mjs'; export const b=a+1;"}};
  });
  const {id}=await api.start({goal:'verify',jobs,tests:jobs[1].files});
  await approveFixturePlan(api,config.file,id);
  await until(api,()=>source&&peer);
  await api.handoff({provider:'codex',member:'M1'});
  const rejected=await until(api,s=>s.rejections?.length);
  assert.equal(rejected.rejections[0].code,'DELIVERY_OUT_OF_SCOPE');
  assert.equal(peer.signal.aborted,false);
  peerGate.release();
  const failed=await api.status({waitSeconds:35});
  assert.equal(failed.status,'failed',failed.result);
  assert.deepEqual(failed.pending,['M1']);
  assert.equal(failed.reassignments[0].completed,1);
  assert.deepEqual(failed.commits.map(c=>c.id),['M2']);
  await api.close();
  const resumed=await controls(config,rt);
  try{
    await resumed.resume({id});
    const done=await resumed.status({waitSeconds:35});
    assert.equal(done.status,'done',done.result);
    assert.deepEqual(steps,['plan',1,2,2]);
    assert.deepEqual(done.commits[0],failed.commits[0]);
    assert.equal(done.reassignments[0].completed,2);
  }finally{await resumed.close();}
});

test('a transfer delegates within the remaining seats, then the parent finishes in one commit',{timeout:90000},async t=>{
  const gate1=gate();
  let source,parent,child;
  const paths=['one.mjs','two.mjs','both.test.mjs'];
  const {api,config,sessions}=await fixture(t,'codex',async(session,r,signal)=>{
    if(r.sha)return {sha:r.sha,approved:true,issues:[]};
    if(session.spec.id==='deepseek'){
      source=session;
      await gate1.hold(signal);
      throw Error('retired');
    }
    if(!r.unit){
      parent=session;
      assert.equal(r.childSlots,1);
      return {units:paths.map(f=>({files:[f],action:'rewrite',task:'private instructions',delegate:true}))};
    }
    if(r.step===1){
      child=session;
      assert.equal(r.child,'H1');
      assert.equal(r.supervisor,'M1');
      assert.notEqual(child,parent);
      assert.deepEqual(r.job.files,['one.mjs']);
      return {files:{'one.mjs':'export const x=1;'}};
    }
    assert.equal(session,parent);
    assert.equal(r.child,undefined);
    assert.equal(r.contents['one.mjs'],'export const x=1;');
    if(r.step===2)return {files:{'two.mjs':"import {x} from './one.mjs'; export const y=x+1;"}};
    return {files:{'both.test.mjs':"import {y} from './two.mjs'; import assert from 'node:assert/strict'; assert.equal(y,2);"}};
  });
  const jobs=[{id:'M1',provider:'deepseek',files:paths,dependsOn:[],task:'two'}];
  const {id}=await api.start({goal:'two',maxMembers:2,jobs,tests:[paths[2]]});
  await approveFixturePlan(api,config.file,id);
  await until(api,()=>source);
  await api.handoff({provider:'codex'});
  const done=await api.status({waitSeconds:35});
  assert.equal(done.status,'done',done.result);
  assert.equal(done.id,id);
  assert.equal(done.commits.length,1);
  assert.equal(done.commits[0].id,'M1');
  assert.equal(child.closed,1);
  assert.equal(sessions.filter(s=>s.worker).length,3);
  assert.deepEqual(done.members.find(m=>m.id==='H1'),{id:'H1',provider:'codex',status:'done',parent:'M1'});
  assert.deepEqual(done.reassignments[0].decisions.map(d=>d.child),['H1',undefined,undefined]);
  assert.doesNotMatch(JSON.stringify(done),/private instructions/);
});
