import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from '../host/watch/rules.mjs';

const minute=60_000;
function fixture(){
  const run={status:'running',start:0,sequence:0,events:[],graph:[
    {id:'M1',dependsOn:[]},{id:'M2',dependsOn:['M1']},{id:'M3',dependsOn:['M1']}
  ]};
  const state={kind:'code',phase:'work',pending:{M1:'private',M2:'private',M3:'private'},run};
  let previous=null;
  function event(t,kind,id,fields){
    run.events.push({who:id?'/root/'+id:'/root',kind,t,seq:++run.sequence,text:'private',...fields});
  }
  function tick(now,options){
    const input=structuredClone(state);
    const result=evaluate(state,previous,now,options);
    assert.deepEqual(input,state);
    assert.doesNotMatch(JSON.stringify(result),/private/);
    previous=JSON.parse(JSON.stringify(result));
    return result;
  }
  return {run,state,event,tick};
}
const codes=result=>result.alerts.map(a=>a.code);

test('only running turns become quiet; pending dependencies, repairs, transfers and tests do not',()=>{
  const {state,run,event,tick}=fixture();
  event(0,'start','M1');
  event(1,'start','M2');
  event(2,'start','private');
  assert.equal(tick(14*minute).health,'normal');
  assert.deepEqual(tick(15*minute).alerts,[{code:'W04',member:'M1',at:15*minute}]);
  assert.deepEqual(tick(31*minute).alerts,[]);
  event(32*minute,'progress','M1',{rejection:{retrying:true}});
  assert.equal(tick(32*minute).incidents[0].open,false);
  event(33*minute,'reassign',null,{to:'/root/M1'});
  assert.equal(tick(49*minute).health,'normal');
  event(50*minute,'resume','M1');
  assert.deepEqual(codes(tick(65*minute)),['W04']);
  event(66*minute,'done','M1');
  state.phase='test';
  assert.equal(tick(130*minute).health,'normal');
  assert.equal(tick(500*minute).health,'normal');
  run.status='done';
  assert.deepEqual(codes(tick(501*minute)),['W01']);
  assert.equal(tick(502*minute).health,'done');
  assert.deepEqual(tick(503*minute).alerts,[]);
});

test('a new higher-priority alert does not reopen existing quiet-member alerts',()=>{
  const {state,event,tick}=fixture();
  event(0,'start','M1');
  assert.deepEqual(codes(tick(15*minute)),['W04']);
  state.checks=[{test:{passed:false}},{test:{passed:false}}];
  assert.deepEqual(codes(tick(16*minute)),['W07']);
  assert.deepEqual(codes(tick(17*minute)),[]);
});

test('one failed upstream suppresses dependent alarms; brief failures have a grace period',()=>{
  const {event,tick,run}=fixture();
  event(100,'failed','M1');
  assert.equal(tick(30_099).health,'normal');
  assert.deepEqual(tick(30_100).alerts,[{code:'W06',member:'M1',at:30_100}]);
  event(31_000,'resume','M1');
  assert.equal(tick(31_000).health,'normal');
  run.status='failed';
  assert.deepEqual(codes(tick(minute)),['W02']);
  assert.equal(tick(2*minute).health,'attention');
  assert.deepEqual(tick(3*minute).alerts,[]);
});

test('progress differs from chatter; heartbeats are independent and optional',()=>{
  const {event,tick}=fixture();
  event(0,'start','M1');
  event(29*minute,'message','M1');
  assert.deepEqual(codes(tick(30*minute)),['W05']);
  event(31*minute,'done','M1');
  assert.equal(tick(31*minute).health,'normal');
  const opts={heartbeatAt:31*minute};
  assert.equal(tick(32*minute,opts).health,'normal');
  assert.deepEqual(codes(tick(33*minute,opts)),['W11']);
  assert.equal(tick(34*minute,opts).health,'offline');
  assert.deepEqual(tick(35*minute,opts).alerts,[]);
  assert.equal(tick(36*minute,{heartbeatAt:36*minute}).health,'normal');
});

test('input, quota, capture and paused states require explicit metadata',()=>{
  const {run,state,event,tick}=fixture();
  state.kind='observation';
  state.phase='observe';
  event(0,'progress',null,{text:'quota exhausted; need input'});
  assert.equal(tick(0).health,'normal');
  run.needsInput=true;
  assert.deepEqual(codes(tick(1)),['W03']);
  assert.equal(tick(2).health,'decision');
  run.needsInput=false;
  run.quotaExhausted=true;
  assert.deepEqual(codes(tick(3)),['W09']);
  run.status='paused';
  assert.equal(tick(4).health,'paused');
  run.status='stop';
  assert.deepEqual(tick(5).alerts,[]);
  run.capture='unavailable';
  run.status='failed';
  assert.deepEqual(codes(tick(6)),['W12']);
  assert.equal(tick(7).health,'offline');
});

test('group consecutive checks, avoid false positives for unlike tests and assessment-only updates',()=>{
  const {state,run,tick}=fixture();
  function failure(code){
    return {test:{passed:false,suites:[{failures:[{code}]}]},review:{approved:false}};
  }
  run.assessments=3;
  run.revisions=[{afterCommits:0}];
  state.checks=[failure('ERR_A'),failure('ERR_B')];
  assert.equal(tick(100).health,'normal');
  state.checks.push(failure('ERR_B'));
  assert.deepEqual(codes(tick(101)),['W07']);
  state.checks.push({test:{passed:true},review:{approved:false}});
  assert.deepEqual(codes(tick(102)),['W08']);
  state.checks.push({test:{passed:true},review:{approved:true}});
  assert.equal(tick(103).health,'normal');
  run.revisions.push({afterCommits:0});
  assert.deepEqual(codes(tick(104)),['W10']);
  state.commits=[{id:'M1'}];
  assert.equal(tick(105).health,'normal');
});

test('same-id checkpoint resume discards old turns; bounded incident history remains serializable',()=>{
  const {run,event,tick}=fixture();
  event(0,'start','M1');
  run.status='paused';
  assert.equal(tick(2*minute).health,'paused');
  run.status='running';
  event(100*minute,'resume');
  assert.equal(tick(100*minute).health,'normal');
  for(let i=0;i<40;i++){
    run.needsInput=true;
    assert.deepEqual(codes(tick(100*minute+2*i)),['W03']);
    run.needsInput=false;
    assert.equal(tick(100*minute+2*i+1).health,'normal');
  }
  assert.equal(tick(101*minute).incidents.length,32);
});
