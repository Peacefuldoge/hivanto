import {test} from 'node:test';
import assert from 'node:assert/strict';
import {digest} from '../host/watch/digest.mjs';
import {startTeam} from '../host/team.mjs';

function sample(){
  const run={mode:'federated',status:'running',events:[],agents:{'/root':{name:'codex'}},
    graph:[{id:'M1',dependsOn:[]},{id:'M2',dependsOn:['M1']}]};
  for(const row of run.graph)run.agents['/root/'+row.id]={name:'private',role:'private'};
  const state={kind:'code',goal:'private',root:'private',phase:'work',run,
    plan:{team:[{id:'codex'}]},pending:{M1:'private',M2:'private'},commits:[],checks:[]};
  const event=(who,kind,to)=>run.events.push({who,kind,to,text:'private'});
  return {state,run,event};
}

test('Dot counts active assignments, dependency waits, handoffs and current deliveries',()=>{
  const {state,run,event}=sample();
  event('/root/M1','start');
  event('/root/M2','start');
  const before=structuredClone(state);
  assert.deepEqual(digest(state),{mode:'federated',lead:'codex',phase:'work',members:2,active:1,
    pending:2,waiting:1,committed:0,checks:0});
  assert.deepEqual(state,before);
  event('/root','reassign','/root/M1');
  assert.equal(digest(state).active,0);
  event('/root/M1','resume');
  run.agents['/root/H1']={handoffChild:true};
  event('/root/H1','start');
  assert.equal(digest(state).active,2);
  event('/root/H1','done');
  event('/root','resume');
  assert.equal(digest(state).active,0);
  state.commits=[{id:'M1',sha:'a'.repeat(40)},{id:'M1',sha:'b'.repeat(40)}];
  delete state.pending.M1;
  event('/root/M2','start');
  assert.deepEqual(digest(state),{mode:'federated',lead:'codex',phase:'work',members:3,active:1,
    pending:1,waiting:0,committed:1,checks:0});
  state.pending.M1='private';
  assert.equal(digest(state).committed,0);
  run.status='paused';
  assert.equal(digest(state).active,0);
});

test('Dot never labels a new candidate with a previous integration or review result',()=>{
  const {state}=sample();
  state.checks.push({test:{passed:false,stdout:'private'},review:{approved:false,issues:['private']}});
  state.phase='test';
  assert.equal(digest(state).checks,1);
  assert.equal(digest(state).testsPassed,undefined);
  assert.equal(digest(state).approved,undefined);
  state.checks.push({test:{passed:true}});
  state.phase='review';
  assert.equal(digest(state).testsPassed,true);
  assert.equal(digest(state).approved,undefined);
  state.checks[1].review={approved:false,issues:['private']};
  state.phase='decision';
  assert.equal(digest(state).approved,false);
  assert.doesNotMatch(JSON.stringify(digest(state)),/private/);
});

test('Dot represents partial native capture and independent conversations',()=>{
  const state={kind:'observation',lead:'antigravity',phase:'observe',
    run:{mode:'native',status:'running',capture:'live',unattributed:1,agents:{'/root':{},'/root/M1':{}},
      events:[{who:'/root/M1',kind:'start'}]}};
  assert.deepEqual(digest(state),{mode:'native',lead:'antigravity',phase:'observe',members:1,active:1,partial:true});
  state.run.capture='unavailable';
  assert.equal(digest(state).active,0);
  state.run={mode:'solo',status:'running',agents:{'/root':{}},events:[{kind:'start',who:'/root'}]};
  assert.deepEqual(digest(state),{mode:'solo',lead:'antigravity',phase:'observe',members:0,active:0});
});

test('Dot reports real team checkpoints without copying a discussion or exposing queued messages',async()=>{
  const snapshots=[];
  const runtime={validate(){},turn:async(spec,prompt)=>spec.id==='local'?
    prompt.includes('JSON')?'{"M1":"private"}':'private':'{"report":"private","messages":[]}',scrub:String};
  const job=startTeam({goal:'private',mode:'federated',team:[{id:'local',role:'lead'},{id:'deepseek',role:'worker'}]},
    runtime,state=>snapshots.push(digest(state)));
  await job.finished;
  assert.equal(job.run.status,'done');
  assert.ok(snapshots.some(s=>s.active===1&&s.members===1&&s.pendingMessages===1));
  assert.deepEqual(snapshots.at(-1),{mode:'federated',lead:'local',phase:'summary',members:1,active:0,pendingMessages:0});
  assert.doesNotMatch(JSON.stringify(snapshots),/private/);
});

test('Dot skips unsupported provider names, identifiers, phases and forged free text',()=>{
  const {state,run}=sample();
  run.mode='private';state.phase='private';state.plan.team[0].id='private';
  run.agents['/root/private']={};
  run.events.push({who:'/root/private',kind:'start',text:'private'});
  state.pending.private='private';
  state.checks.push({test:{passed:'private'},review:{approved:'private'}});
  assert.deepEqual(digest(state),{mode:'unknown',lead:'unknown',phase:'unknown',members:2,active:0,
    pending:2,waiting:1,committed:0,checks:1});
  assert.deepEqual(digest(null),{mode:'unknown',lead:'unknown',phase:'unknown',members:0,active:0,partial:true});
});
