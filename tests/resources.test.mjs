import test from 'node:test';
import assert from 'node:assert/strict';
import {meteredSession,nativeUsage,resources} from '../host/resources.mjs';
import {serve} from '../host/server.mjs';
import {sidePanel} from '../host/card.mjs';
import {progress} from '../host/progress.mjs';

test('compression, repeated snapshots and a new session retain exactly one copy of each token',async()=>{
  let state={run:{agents:{'/root':{name:'codex'}},sessions:{}}};
  let changes=0;
  const start=()=>meteredSession(state,'lead',update=>({
    ask:(...snapshots)=>snapshots.forEach(update),close(){}
  }),()=>changes++);
  const s=start();
  const one={total:100,input:90,cached:80,output:10,reasoning:4,size:256,used:100,estimated:true};
  await s.ask(one);
  await s.ask(one);
  assert.equal(changes,1);
  await s.ask({...one,used:20},{...one,total:80});
  assert.equal(resources(state).agents['/root'].used,20);
  assert.equal(resources(state).total,100);
  await s.close();
  state=JSON.parse(JSON.stringify(state));
  const review=start();
  assert.equal(resources(state).agents['/root'].used,undefined);
  await review.ask(one);
  await review.ask(one);
  await s.ask({...one,total:999});
  assert.deepEqual(resources(state).agents['/root'],{provider:'codex',model:'',total:200,
    input:180,cached:160,output:20,reasoning:8,used:100,size:256,estimated:true});
  await review.ask({partial:true,used:35,size:256});
  assert.equal(resources(state).total,200);
  assert.equal(resources(state).partial,true);
  await review.close();
});

test('agent IDs isolate shared providers, old records are unknown and quotas stay out of history',async t=>{
  const calls=[];
  const rt={scrub:String,validate(){},readQuota(ids,force){
    calls.push({ids,force});
    return {codex:{plan:'PRIVATE_ACCOUNT'}};
  },open(spec,connected,files,update){
    connected('PRIVATE_SESSION');
    let total=0;
    return {ask(prompt){
      const data=JSON.parse(prompt.split('\n').at(-1));
      total+=spec.role==='B'?10:25;
      update({total,used:total,size:200,sessionId:'PRIVATE_SESSION',arbitrary:'PRIVATE_BODY'});
      if(data.members)return '{"M1":"A","M2":"B"}';
      if(data.reports)return 'done';
      return '{"report":"ok","messages":[]}';
    },close(){}};
  }};
  const host=await serve(rt);
  t.after(()=>host.close());
  const headers={'X-Swarm-View':'1'};
  const start=await fetch(host.url+'start',{method:'POST',
    headers:{Origin:new URL(host.url).origin,'Content-Type':'application/json'},
    body:JSON.stringify({goal:'test',team:['lead','A','B'].map(role=>({role,id:'codex',model:'m'}))})});
  const {id}=await start.json();
  await host.finished;
  const state=host.snapshot();
  const panel=await sidePanel(()=>({run:progress(state)}),undefined,rt.readQuota);
  t.after(()=>panel.close());
  const saved=(await (await fetch(host.url+'panel/state?id='+id,{headers})).json()).runs[0].resources;
  assert.equal(saved.total,85);
  assert.deepEqual(Object.values(saved.agents).map(a=>a.total),[50,25,10]);
  assert.deepEqual(saved,progress(state).resources);
  assert.equal(calls.length,0);
  for(const base of [host.url+'panel/',panel.url]){
    const url=base+'quota?id='+id;
    assert.ok(!(await fetch(url)).ok);
    await fetch(url+'wrong',{headers});
    assert.match(await (await fetch(url+'&force=1',{headers})).text(),/PRIVATE_ACCOUNT/);
  }
  assert.deepEqual(calls,Array(2).fill({ids:['codex'],force:true}));
  assert.doesNotMatch(JSON.stringify(host.snapshot()),/PRIVATE/);
  delete state.usage['M1@codex'];
  assert.equal(resources(state).partial,true);
  assert.equal(resources(state).total,60);
  delete state.usage;
  assert.equal(resources(state).total,null);
});

test('handoff preserves previous costs, native advice and retired children without leaking sessions',async()=>{
  const member={name:'codex'};
  const state={run:{agents:{'/root/M1':member,'/root/H1':{name:'deepseek'}},sessions:{}}};
  const open=()=>meteredSession(state,'M1',update=>({
    ask:total=>update({total,used:total,size:100}),draft:()=>42,close(){}
  }),()=>{});
  const writer=open();
  await writer.ask(25);
  assert.equal(writer.draft(),42);
  await writer.close();
  member.name='deepseek';
  const replacement=open();
  await replacement.ask(15);
  const child={id:'H1',usage:{total:5,sessionId:'PRIVATE'}};
  assert.equal(nativeUsage(state,child),true);
  assert.equal(nativeUsage(state,child),false);
  assert.equal(nativeUsage(state,{id:'M1',usage:{total:10}}),true);
  assert.equal(nativeUsage(state,{id:'M1',usage:{total:9}}),false);
  const r=resources(state);
  assert.equal(r.total,55);
  assert.equal(r.agents['M1@codex'].total,25);
  assert.equal(r.agents['/root/M1'].total,25);
  assert.equal(r.agents['/root/M1'].used,15);
  assert.equal(r.agents['/root/H1'].total,5);
  assert.doesNotMatch(JSON.stringify(state),/PRIVATE/);
  delete state.run.agents['/root/H1'];
  assert.equal(resources(state).total,55);
  await replacement.close();
});
