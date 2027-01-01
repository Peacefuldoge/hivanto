import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {binding,controls} from '../host/native.mjs';
import {previewReassignment,applyReassignment} from '../host/reassign.mjs';
import {approveFixturePlan,codeRequest} from './managed-code-fixture.mjs';

const available=['codex','deepseek','antigravity'];
const change={member:'M3',provider:'codex'};
function read(file,id){
  const db=new DatabaseSync(file,{readOnly:true});
  try{return JSON.parse(db.prepare('SELECT data FROM tasks WHERE id=?').get(id).data);}
  finally{db.close();}
}

test('consent is scoped to one pending member, provider, checkpoint and project',()=>{
  const plan={native:{},mode:'federated',team:available.map(id=>({id}))};
  const state={kind:'code',schema:4,phase:'work',root:'project',plan,
    run:{id:'batch',status:'paused'},jobs:{M3:{provider:'deepseek'}},pending:{M3:'again'},commits:[]};
  const preview=previewReassignment(state,change,available);
  assert.equal(preview.resumed,false);
  const confirmed={...change,confirm:preview.confirm};
  const original=structuredClone(state);
  for(const s of [{...state,root:'other'},{...state,commits:[{id:'M3',sha:'later'}]},
      {...state,run:{id:'other',status:'paused'}}]){
    assert.throws(()=>applyReassignment(s,confirmed,available),/确认码/);
  }
  assert.throws(()=>applyReassignment(state,{...confirmed,provider:'antigravity'},available),/确认码/);
  assert.throws(()=>previewReassignment(state,change,['deepseek']),/授权/);
  assert.throws(()=>previewReassignment({...state,plan:{...plan,mode:'homogeneous'}},change,available),/授权/);
  assert.throws(()=>previewReassignment({...state,jobs:{M3:{nativeChildren:1}}},change,available),/原生/);
  assert.throws(()=>previewReassignment({...state,phase:'review'},change,available),/待交付/);
  assert.deepEqual(state,original);
});

test('M3 can hand off rework to a Codex worker under a Codex lead without replacing M1 or M2',{timeout:90000},async t=>{
  const parent=await realpath(await mkdtemp(join(tmpdir(),'hivantoji-handoff-')));
  const root=join(parent,'repo'),file=join(parent,'chat.sqlite');
  t.after(()=>rm(parent,{recursive:true,force:true,maxRetries:4}));
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8',windowsHide:true}).trim();
  git('init','-q',root);
  git('-C',root,'config','user.name','Fixture');
  git('-C',root,'config','user.email','fixture@example.invalid');
  git('-C',root,'-c','commit.gpgSign=false','commit','--allow-empty','-qm','base');
  const config={...binding(['codex','--root',root,'--no-open']),file};
  const jobs=[
    {id:'M1',provider:'deepseek',task:'one',files:['one.mjs'],dependsOn:[]},
    {id:'M2',provider:'antigravity',task:'two',files:['two.mjs'],dependsOn:['M1']},
    {id:'M3',provider:'deepseek',task:'QA',model:'old-model',effort:'high',files:['check.test.mjs'],dependsOn:['M1','M2']}
  ];
  let reviews=0,initial=true;
  const probes=[],writes=[];
  const rt={list:available.map(id=>({id})),scrub:String,validate(){},
    async probe(id,model){probes.push({id,model});return {model:model||id+'-default'};},
    open(spec,onSession,worker){
      return {close(){},async ask(prompt){
        onSession();
        const {job,sha,checkpoint}=codeRequest(prompt);
        if(checkpoint)return '{"action":"keep"}';
        if(sha){
          const approved=++reviews>1;
          return JSON.stringify({sha,approved,issues:approved?[]:[{file:'check.test.mjs',reason:'test both'}]});
        }
        assert.ok(worker);
        const file=job.files[0];
        writes.push([file,spec.id]);
        if(job.task!=='QA')return JSON.stringify({files:{[file]:'export const value=1;'}});
        if(!initial&&spec.id==='deepseek')throw Error('test worker unavailable');
        const extra=initial?'':"import {value as two} from './two.mjs'; assert.equal(two,1);";
        initial=false;
        return JSON.stringify({files:{[file]:"import assert from 'node:assert/strict'; import {value} from './one.mjs'; assert.equal(value,1);"+extra}});
      }};
    }};
  const first=await controls(config,rt);
  let id;
  try{
    await first.explore({});
    await assert.rejects(first.start({goal:'test',jobs:jobs.map(j=>j.id==='M3'?{...j,provider:'codex'}:j),tests:jobs[2].files}),/厂商/);
    ({id}=await first.start({goal:'test',jobs,tests:jobs[2].files,adaptive:true}));
    await approveFixturePlan(first,file,id);
    const failed=await first.status({waitSeconds:35});
    assert.equal(failed.status,'failed',failed.result);
    assert.deepEqual(failed.pending,['M3']);
  }finally{await first.close();}
  const before=read(file,id),calls=writes.length,probeCount=probes.length;
  assert.equal(before.commits.length,3);
  const again=await controls(config,rt);
  try{
    const preview=await again.resume({id,reassign:change});
    assert.equal(preview.resumed,false);
    assert.deepEqual(preview.team.map(m=>[m.id,m.from,m.to,m.pending]),[
      ['M1','deepseek','deepseek',false],['M2','antigravity','antigravity',false],['M3','deepseek','codex',true]
    ]);
    assert.match(preview.billing,/费用/);
    await assert.rejects(again.resume({id,reassign:{member:'M1',provider:'codex'}}),/待交付/);
    await assert.rejects(again.resume({id,reassign:{...change,confirm:'wrong'}}),/确认码/);
    assert.equal(writes.length,calls);
    assert.equal(probes.length,probeCount);
    assert.deepEqual(read(file,id),before);
    const resumed=await again.resume({id,reassign:{...change,confirm:preview.confirm}});
    assert.equal(resumed.id,id);
    assert.ok(['ready','running','done'].includes(resumed.members.find(m=>m.id==='M3').status));
    const done=await again.status({waitSeconds:35});
    assert.equal(done.status,'done',done.result);
    assert.equal(done.reassignments[0].head,before.commits.at(-1).sha.slice(0,8));
    assert.deepEqual(done.members.filter(m=>m.id!=='lead').map(m=>m.provider),['deepseek','antigravity','codex']);
    assert.deepEqual(writes.slice(calls),[['check.test.mjs','codex']]);
    assert.equal(git('-C',root,'rev-parse',done.branch),done.checks.at(-1).sha);
  }finally{await again.close();}
  const after=read(file,id);
  assert.deepEqual(after.commits.slice(0,3),before.commits);
  assert.deepEqual(after.run.events.slice(0,before.run.events.length),before.run.events);
  assert.deepEqual(after.plan,before.plan);
  assert.equal(after.run.adaptive,false);
  assert.deepEqual(after.run.graph.map(j=>j.provider),['deepseek','antigravity','codex']);
  assert.deepEqual(after.models.M3,{id:'codex',model:'codex-default',effort:''});
  assert.equal(after.run.reassignments[0].head,before.commits.at(-1).sha);
  assert.equal(after.run.events[before.run.events.length].kind,'reassign');
  assert.equal(after.run.reassignments[0].afterCommits,3);
});

test('offline replacement cannot complete the former live worker’s unfinished receipt',()=>{
  const state={kind:'code',schema:4,phase:'work',root:'project',
    plan:{native:{},mode:'federated',team:available.map(id=>({id}))},
    run:{id:'batch',status:'paused',sequence:2,events:[],stages:[],agents:{'/root/M3':{}},
      reassignments:[{id:'M3',seq:2,live:true,units:2,completed:1}]},
    jobs:{M3:{provider:'antigravity'}},models:{},pending:{M3:'again'},commits:[],
    transfers:{M3:{seq:2,staged:{'x.js':'old'}}}};
  const {confirm}=previewReassignment(state,change,available);
  applyReassignment(state,{...change,confirm},available);
  assert.equal(state.transfers.M3,undefined);
  assert.equal(state.run.reassignments[0].completed,1);
});
