import test from 'node:test';
import assert from 'node:assert/strict';
import {liveHandoffs,WorkerChanged} from '../host/live-handoff.mjs';
import {report} from '../host/report.mjs';

function setup(probe){
  const state={plan:{native:{}},phase:'work',commits:[],models:{},
    jobs:{M1:{provider:'deepseek',files:['a.js'],dependsOn:[]}},
    run:{id:'batch',status:'running',sequence:0,agents:{'/root/M1':{}}}};
  const rt={list:[{id:'codex'},{id:'antigravity'}],validate(){},probe};
  const session={closed:false,close(){this.closed=true;}};
  const sessions=new Map([['M1',session]]);
  const live=liveHandoffs(state,rt,sessions,{},new AbortController().signal,()=>state.run.sequence++);
  return {state,session,sessions,...live};
}

test('a slow target probe cannot replace a later turn in the same slot',async()=>{
  const probe=Promise.withResolvers();
  const {state,session,turn,handoff}=setup(()=>probe.promise);
  const first=turn('M1',['a.js'],async()=>1);
  const transfer=handoff({provider:'codex'});
  assert.equal(await first,1);
  const next=Promise.withResolvers();
  const second=turn('M1',['a.js'],()=>next.promise);
  probe.resolve({model:'ready'});
  await assert.rejects(transfer,/回合已结束/);
  assert.equal(state.jobs.M1.provider,'deepseek');
  assert.equal(session.closed,false);
  next.resolve(2);
  assert.equal(await second,2);
});

test('successive transfers retire unresponsive sessions and preserve scoped work',{timeout:2000},async()=>{
  const {state,session,sessions,turn,handoff}=setup(async()=>({model:'ready'}));
  const hang=()=>new Promise(()=>{});
  const first=assert.rejects(turn('M1',['a.js'],hang),WorkerChanged);
  await handoff({provider:'codex'});
  await first;
  assert.ok(session.closed);
  state.transfers.M1.staged={'a.js':'first draft'};
  sessions.set('M1',{close(){}});
  const second=assert.rejects(turn('M1',[],hang),WorkerChanged);
  await handoff({provider:'antigravity'});
  await second;
  assert.deepEqual(state.transfers.M1.draft,{'a.js':'first draft'});
  assert.equal(state.jobs.M1.provider,'antigravity');
  assert.equal(state.run.reassignments.length,2);
  const html=report({run:{reassignments:[{...state.run.reassignments[0],units:2,completed:1}]},
    nodes:[],checks:[],status:'running'});
  assert.match(html,/运行中移交 · 1\/2 步/);
  assert.doesNotMatch(html,/first draft/);
});

test('replacing a parent during delegation retires its child, keeps its draft and leaves peers alone',async()=>{
  const {state,session,sessions,turn,handoff}=setup(async()=>({model:'ready'}));
  const closed=[];
  sessions.set('H1',{draft:paths=>({[paths[0]]:'partial'}),close:()=>closed.push('child')});
  sessions.set('M2',{close:()=>closed.push('peer')});
  const done=assert.rejects(turn('M1',['a.js'],()=>new Promise(()=>{}),'H1'),WorkerChanged);
  await handoff({provider:'codex'});
  await done;
  assert.equal(session.closed,true);
  assert.deepEqual(closed,['child']);
  assert.deepEqual(state.transfers.M1.draft,{'a.js':'partial'});
  assert.deepEqual([...sessions.keys()],['M2']);
});
