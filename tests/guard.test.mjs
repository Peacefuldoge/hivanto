import test from 'node:test';
import assert from 'node:assert/strict';
import {startTeam} from '../host/team.mjs';
import {respond} from '../host/guard.mjs';
const team=['a','b','c'].map(id=>({id,role:id,model:'fake'}));
const runtime={validate(){},scrub:String,turn:async(spec,p)=>{
  if(p.includes('给每名成员'))return '{"M1":"one","M2":"two"}';
  if(spec.id==='a')return 'finished';
  if(spec.id==='b'&&!p.includes('humanReply'))return '{"decision":{"question":"which","options":["one","two"]}}';
  return '{"report":"ok","messages":[]}';
}};

test('return revises assignments before confirming, pause holds dispatch',async()=>{
  const j=start({decisions:true},{...runtime,turn:async(spec,p)=>p.includes('revisionNote')?'{"M1":"new","M2":"two"}':runtime.turn(spec,p)});
  await tick();
  const g=j.run.guard;
  const send=(action,request,note='')=>respond(j.run,{epoch:g.epoch,request,action,note});
  try{
    send('return',g.pending[0].id,'try again');
    await tick();
    assert.match(g.pending[0].question,/new/);
    send('pause',g.pause);
    send('continue',g.pending[0].id);
    await tick();
    assert.equal(g.used.calls,2);
    send('resume',g.pending[0].id);
    await tick();
    send('B',g.pending[0].id);
    await j.finished;
    assert.equal(j.run.status,'done');
  }finally{j.cancel();await j.finished;}
});
test('seconds and invalid caps',async()=>{
  assert.throws(()=>start({limits:{tokens:-1}}));
  const j=start({limits:{seconds:1},decisions:true});
  await j.finished;
  assert.equal(j.run.guard.reason,'seconds');
  assert.equal(j.run.needsInput,false);
});
test('same-provider light routing applied to a single delegated discussion task',async()=>{
  const selected=[];
  const j=start({team:team.map(x=>({...x,automatic:true}))},{...runtime,
    probe:async(id,m)=>({model:m,models:['fake','fake-mini'],efforts:['low']}),
    turn:async(s,p)=>{
      if(p.includes('给每名成员'))return '{"M1":{"task":"one","simple":true},"M2":"two"}';
      selected.push([s.id,s.model,s.effort]);
      return s.id==='a'?'ok':'{"report":"ok","messages":[]}';
    }});
  await j.finished;
  assert.deepEqual(selected.find(x=>x[0]==='b'),['b','fake-mini','low']);
  assert.equal(selected.find(x=>x[0]==='c')[1],'fake');
});
test('limit recovery rejects stale allowance and keeps prior usage',async()=>{
  const {raise}=await import('../host/guard.mjs');
  let state;
  const j=startTeam({goal:'demo',team,limits:{calls:1}},runtime,s=>{state=s;});
  await j.finished;
  assert.throws(()=>raise(state.run,{calls:1}));
  raise(state.run,{calls:6});
  const k=startTeam(state,{...runtime,turn:async()=> '{"report":"ok","messages":[]}'},()=>{},state);
  await k.finished;
  assert.equal(k.run.status,'done');
  assert.equal(k.run.guard.used.calls,4);
});

import {guard} from '../host/guard.mjs';
import {delegation} from '../host/delegation.mjs';
function makeGuard(limits){
  const state={jobs:{M1:{nativeChildren:1}},models:{},run:{agents:{}}};
  const ctrl=new AbortController();
  let saved;
  const save=()=>{saved=structuredClone(state);};
  const gate=guard(state,{limits},ctrl.signal,e=>ctrl.abort(e),save);
  return {state,gate,save,stop:ctrl.signal,snapshot:()=>saved};
}
test('reserve calls durably before send, do not mark blocked native helper as launched',async()=>{
  const ctx=makeGuard({calls:1});
  await ctx.gate.ask('lead','plan',async()=>{
    assert.equal(ctx.snapshot()?.run.guard.used.calls,1);
    return 'ok';
  });
  await assert.rejects(delegation(ctx).helpers('M1'));
  assert.equal(ctx.state.inflightNative?.M1,undefined);
  ctx.gate.close();
});
test('review messages fit together or no rework is charged',()=>{
  const {state,gate}=makeGuard({messages:1});
  const issue={file:'demo',reason:'fix'};
  assert.throws(()=>gate.rework([issue,issue]));
  assert.equal(state.run.guard.used.reworks,0);
  gate.close();
});
test('light model stays on same account',async()=>{
  const rt={probe:async(id,m)=>({models:['["a","big"]','["b","task-mini"]'],model:m||'["a","big"]',efforts:[]}),validate(){}};
  assert.equal(await lightSelection(rt,{id:'deepseek'}),null);
});
import {sharing,sameNetwork} from '../host/mobile.mjs';
test('phone fails closed without TLS and enforces approval durations (30m, 60m, unlimited)',async()=>{
  const server=sharing(()=>({run:{status:'running',guard:{epoch:'test'}}}),String,{
    interfaces:()=>[{address:'127.0.0.1'}],tls:{},decide(){}
  });
  await assert.rejects(server.start({address:'127.0.0.1',minutes:15}),/HTTPS/);
  await assert.rejects(server.start({address:'127.0.0.1',minutes:15,control:true}),/审批/);
  await assert.rejects(server.start({address:'127.0.0.1',minutes:120,control:true}),/审批/);
  for(const minutes of [30,60,'unlimited']){
    await assert.rejects(server.start({address:'127.0.0.1',minutes,control:true}),/HTTPS/);
  }
  assert.equal(server.enabled,false);
  assert.equal(sameNetwork({address:'100.64.1.1'},'100.100.8.2'),true);
  assert.equal(sameNetwork({address:'100.64.1.1'},'192.168.1.4'),false);
  const auto=sharing(()=>({run:{status:'running',guard:{epoch:'test'},agents:{},events:[]}}),String,{
    interfaces:()=>[{name:'Loopback',address:'127.0.0.1',netmask:'255.0.0.0'}],
    allowed:()=>true,
    ephemeral:true,
    decide(){}
  });
  try{
    assert.equal(auto.info().configured,true);
    assert.equal(auto.info().ephemeral,true);
    const started=await auto.start({id:'r1',address:'127.0.0.1',minutes:30,control:true});
    assert.equal(started.active.ephemeral,true);
    assert.match(started.active.qr,/^data:image\//);
    auto.stop();
    assert.equal(auto.info().active,undefined);
  }finally{auto.stop();}

  // Non-running batches (done / archive) and standby (no active batch) can still generate read-only QR codes.
  let current=null;
  const standby=sharing(id=>id==='done1'?{run:{status:'done',agents:{'/root':{name:'codex'}},events:[]}}:
    id==='arch1'?{run:{status:'archive',agents:{'/root':{name:'codex'}},events:[]}}:current,String,{
    interfaces:()=>[{name:'Loopback',address:'127.0.0.1',netmask:'255.0.0.0'}],
    allowed:()=>true,
    ephemeral:true,
    decide(){}
  });
  try{
    const idleStarted=await standby.start({id:'',address:'127.0.0.1',minutes:15,control:false});
    assert.equal(idleStarted.active.standby,true);
    assert.match(idleStarted.active.qr,/^data:image\//);
    standby.stop();
    await assert.rejects(standby.start({id:'',address:'127.0.0.1',minutes:30,control:true}),/审批/);
    for(const bid of ['done1','arch1']){
      const fin=await standby.start({id:bid,address:'127.0.0.1',minutes:15,control:false});
      assert.equal(fin.active.id,bid);
      assert.match(fin.active.qr,/^data:image\//);
      standby.stop();
      await assert.rejects(standby.start({id:bid,address:'127.0.0.1',minutes:30,control:true}),/审批/);
    }
    await assert.rejects(standby.start({id:'missing-id',address:'127.0.0.1',minutes:15,control:false}),/请选择有效的批次/);
  }finally{standby.stop();}
});
const start=(extra={},rt=runtime)=>startTeam({goal:'demo',team,...extra},rt);
import {lightSelection} from '../host/routing.mjs';
test('lightweight selection probes effort on the chosen model and respects pins',async()=>{
  const rt={probe:async(id,model)=>({models:['big','task-mini'],model:model||'big',efforts:model==='task-mini'?['low','high']:['high']}),validate(){}};
  assert.deepEqual(await lightSelection(rt,{id:'codex'}),{id:'codex',model:'task-mini',effort:'low'});
  assert.equal(await lightSelection(rt,{id:'codex',model:'big'}),null);
});
const tick=()=>new Promise(r=>setTimeout(r,10));
test('independent member runs while plan and choice are one-shot',async()=>{
  const j=start({decisions:true});
  await tick();
  function send(action){
    const g=j.run.guard;
    const payload={epoch:g.epoch,request:g.pending[0].id,action};
    respond(j.run,payload);
    assert.throws(()=>respond(j.run,payload));
  }
  send('continue');
  await tick();
  assert.ok(j.run.events.some(e=>e.kind==='done'&&e.who==='/root/M2'));
  assert.equal(j.run.needsInput,true);
  send('A');
  await j.finished;
  assert.equal(j.run.status,'done');
  assert.equal(j.run.needsInput,false);
});
test('usage trips in-flight and survives checkpoint',async()=>{
  const rt={...runtime,open(spec,c,b,usage){return {async ask(){usage({total:45});return '{}'},close(){}}}};
  const j=start({limits:{tokens:40}},rt);
  await j.finished;
  assert.equal(j.run.status,'paused');
  assert.equal(j.run.guard.reason,'tokens');
  assert.equal(j.run.guard.used.tokens,45);
});
test('model call cap blocks next dispatch',async()=>{
  const j=start({limits:{calls:1}});
  await j.finished;
  assert.equal(j.run.status,'paused');
  assert.equal(j.run.guard.used.calls,1);
});
test('plan approval exposes member models and effort and applies user overrides before dispatch',async()=>{
  const used=[];
  const probed=new Map([['deepseek',{models:['m-default','m-fast'],efforts:['low','high']}],['codex',{models:['c-1','c-2'],efforts:['medium','high']}]]);
  const rt={
    validate(){},scrub:String,
    async probe(id,model){const info=probed.get(id);return {models:info.models,model:model||info.models[0],efforts:info.efforts};},
    async turn(spec,p){
      if(p.includes('"members"'))return '{"M1":"audit docs","M2":"verify output"}';
      if(p.includes('"reports"'))return 'summary-ok';
      used.push({id:spec.id,model:spec.model,effort:spec.effort});
      return '{"report":"done","messages":[]}';
    }
  };
  const customTeam=[
    {id:'deepseek',role:'主控',model:'m-default',effort:''},
    {id:'deepseek',role:'文档审计',model:'m-default',effort:'low'},
    {id:'codex',role:'结果核验',model:'c-1',effort:'medium'}
  ];
  const j=startTeam({goal:'check',team:customTeam,decisions:true},rt);
  for(let i=0;i<30&&!j.run.guard.pending.length;i++)await tick();
  const q=j.run.guard.pending[0];
  assert.ok(Array.isArray(q.plan)&&q.plan.length===2);
  assert.equal(q.plan[0].model,'m-default');
  assert.deepEqual(q.plan[0].models,['m-default','m-fast']);
  assert.deepEqual(q.plan[1].efforts,['medium','high']);
  assert.throws(()=>respond(j.run,{epoch:j.run.guard.epoch,request:q.id,action:'continue',models:{M1:{model:'not-allowed',effort:'low'}}}),/可选列表/);
  respond(j.run,{epoch:j.run.guard.epoch,request:q.id,action:'continue',models:{M1:{model:'m-fast',effort:'high'},M2:{model:'c-2',effort:'high'}}});
  await j.finished;
  assert.equal(j.run.status,'done');
  assert.deepEqual(j.run.routing.M1,{by:'user',model:'m-fast',effort:'high'});
  assert.deepEqual(j.run.routing.M2,{by:'user',model:'c-2',effort:'high'});
  assert.ok(used.some(u=>u.id==='deepseek'&&u.model==='m-fast'&&u.effort==='high'));
  assert.ok(used.some(u=>u.id==='codex'&&u.model==='c-2'&&u.effort==='high'));
});
