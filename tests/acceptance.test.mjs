import './isolated-home.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,realpathSync,rmSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {develop} from '../host/code.mjs';
import {loadAcceptance,checkScope,coverage} from '../host/acceptance.mjs';
import {progress,cardData,visual} from '../host/progress.mjs';
import {delivery} from '../host/providers.mjs';
import {beginDelivery,resumeWorktree} from '../bridge/src/workspace.js';

const hash=s=>createHash('sha256').update(s).digest('hex');
const body='{"type":"alternate"}';
const signal=new AbortController().signal;

function fixture(t){
  const root=realpathSync.native(mkdtempSync(join(tmpdir(),'evidence-')));
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:4}));
  const git=(...args)=>execFileSync('git',['-c','core.hooksPath=','-c','commit.gpgSign=false',
    '-c','user.name=Fixture','-c','user.email=test@example.invalid',...args],{cwd:root,encoding:'utf8',stdio:'pipe'}).trim();
  git('init','-q');
  const put=(file,text)=>writeFileSync(join(root,file),text);
  const test=ops=>"import test from 'node:test'; import assert from 'node:assert/strict'; import {valid} from './check.mjs'; "+
    "import {readFileSync} from 'node:fs'; test('contract',()=>{"+ops+"});";
  put('valid.test.mjs',test("assert.ok(valid('alternate'))"));
  put('invalid.test.mjs',test("assert.equal(valid('wrong'),false)"));
  put('reference.test.mjs',test("assert.ok(valid(JSON.parse(readFileSync('sample.json')).type))"));
  put('sample.json',body);
  git('add','.');git('commit','-qm','baseline');
  // This entry exists in the authorized user's workspace only.
  put('launch.bat','ENTRY_PRIVATE_TEXT');
  const rules='Include alternate records in this format';
  const family={name:'alternate',positive:'valid.test.mjs',negative:'invalid.test.mjs',
    artifact:{test:'reference.test.mjs',fixture:'sample.json',sha256:hash(body)}};
  const plan={goal:'implement validation',team:[{id:'lead'},{id:'builder'},{id:'qa'}],
    files:['check.mjs','check.test.mjs'],tests:['check.test.mjs'],
    acceptance:{rules,entries:[{path:'launch.bat',sha256:hash('ENTRY_PRIVATE_TEXT')}],families:[family]}};
  return {root,plan,git,put,family,test};
}

test('independent positive, negative and artifact cases prevent false acceptance, including after resume',async t=>{
  const {root,git,plan,test,put}=fixture(t);
  let attempts=0;
  const rt={validate(){},scrub:String,probe:()=>({model:'offline'}),open(spec){return {close(){},ask(prompt){
    const input=JSON.parse(prompt.split('\n').at(-1));
    assert.equal(input.acceptance.rules,plan.acceptance.rules);
    assert.ok(!prompt.includes('ENTRY_PRIVATE_TEXT'));
    if(spec.id==='builder')return JSON.stringify({files:{'check.mjs':++attempts===1?
      "export const valid=x=>x==='basic';":"export const valid=x=>x==='basic'||x==='alternate';"}});
    if(spec.id==='qa')return JSON.stringify({files:{'check.test.mjs':test("assert.ok(valid('basic'))")}});
    if(input.sha)return JSON.stringify({sha:input.sha,approved:input.test.passed,issues:input.test.passed?[]:
      [{file:'check.mjs',reason:'include alternate records'}]});
    return JSON.stringify({M1:{files:['check.mjs'],task:'build'},M2:{files:plan.tests,task:'test'}});
  }};}};
  let s=await develop(plan,rt,()=>{},signal,root,null,'review');
  assert.equal(s.checks[0].test.suites[0].passed,true);
  assert.equal(s.checks[0].test.passed,false);
  assert.deepEqual(s.checks[0].test.acceptance.results.map(x=>x.passed),[false,true,false]);
  assert.equal(coverage(s).artifacts,'failed');
  const base=git('rev-parse','HEAD');
  assert.equal(git('rev-parse',s.target),base);
  s=await develop(plan,rt,()=>{},signal,root,s,'review');
  assert.equal(coverage(s).passed,true);
  assert.equal(coverage(s).merged,false);
  put('launch.bat','drift');
  await assert.rejects(develop(plan,rt,()=>{},signal,root,s),/验收依据/);
  assert.equal(git('rev-parse',s.target),base);
  put('launch.bat','ENTRY_PRIVATE_TEXT');
  s=await develop(plan,rt,()=>{},signal,root,s);
  assert.equal(attempts,2);
  const card=cardData({[visual]:progress(s)});
  assert.deepEqual(card.acceptance,{contract:true,families:1,passed:true,artifacts:'verified',merged:true});
  assert.doesNotMatch(JSON.stringify(card),/sample\.json|ENTRY_PRIVATE_TEXT|launch\.bat/);
  assert.equal(git('rev-parse',s.target),s.checks[1].sha);
  assert.equal(git('rev-parse','HEAD'),base);
});

test('reject missing evidence, scope escapes and attempts to replace an independent suite',async t=>{
  const {root,plan,family}=fixture(t);
  const bridge=await delivery();
  const state={plan,run:{}};
  const a=await loadAcceptance(state,bridge,root);
  assert.throws(()=>checkScope(a,['VALID.test.mjs']),/不能改写/);
  assert.throws(()=>checkScope(a,['sample.json']),/不能改写/);
  assert.equal(bridge.inScope('launch.bat',['launch.txt'],{entry:true}),false);
  assert.equal(bridge.inScope('launch.bat',['launch.bat'],{entry:true}),true);
  assert.equal(bridge.inScope('launch.bat',['.']),false);
  await assert.rejects(bridge.repository(root,plan.files,plan.tests,signal,null,null,{...a,base:'different'}),/验收基线/);
  plan.scope=['src'];
  await assert.rejects(loadAcceptance(state,bridge,root),/验收契约/);
  plan.scope=['.'];
  family.negative=family.positive;
  await assert.rejects(loadAcceptance(state,bridge,root),/验收契约/);
  family.negative='missing.test.mjs';
  await assert.rejects(loadAcceptance(state,bridge,root),/验收契约/);
  family.negative='invalid.test.mjs';
  plan.acceptance.entries[0].path='../launch.bat';
  await assert.rejects(loadAcceptance(state,bridge,root),/验收契约/);
  assert.equal(coverage({run:{status:'done'}}).artifacts,'unverified');
});

test('an old removed sibling can be recreated only from its exact checkpoint on resume',async t=>{
  const {root,git}=fixture(t);
  const lifecycle=await beginDelivery(root,'previous');
  const head=git('rev-parse','HEAD'),id='010101010101';
  git('branch','swarm/'+id,head);
  await assert.rejects(resumeWorktree(root,id,lifecycle,'1'.repeat(40)),/提交已移动/);
  const tree=await resumeWorktree(root,id,lifecycle,head);
  assert.equal(git('-C',tree.cwd,'rev-parse','HEAD'),head);
  assert.ok(!existsSync(root+'.swarm-'+id));
  await lifecycle.finish('done');
  assert.ok(!existsSync(tree.cwd));
  assert.equal(git('rev-parse',tree.branch),head);
});

test('projected legacy receipts keep their event count and identify a known rejected member without guessing why',()=>{
  const run={id:'legacy',kind:'code',status:'failed',result:'无效文件或越权交付 M3',
    agents:{'/root':{name:'codex'},'/root/M3':{name:'deepseek'}},events:[
      {seq:71,who:'/root/M3',kind:'resume',t:1000},{seq:72,who:'/root',kind:'failed',t:2000}]};
  const state={run,kind:'code',pending:{M3:'private'}};
  const view=progress(state);
  assert.equal(view.events.length,2);
  assert.equal(view.events.at(-1).rejection.code,'DELIVERY_UNKNOWN');
  assert.equal(view.events.at(-1).seq,72);
  assert.deepEqual(view.pendingJobs,['M3']);
  assert.equal(view.metrics.pending,0);
  const branch={who:'/root',kind:'progress',text:'集成分支 swarm/abcdef123456 · '+'a'.repeat(40)};
  run.events.unshift(branch,{who:'/root',kind:'resume'},branch);
  assert.equal(progress(state).events[2].text,'复用原集成分支');
  run.events[2]={...branch,text:branch.text.replace('abcdef','123456')};
  assert.equal(progress(state).events[2].text,'创建独立集成分支');
  run.result='other failure M3';
  assert.equal(progress(state).rejections.length,0);
  const card=cardData({[visual]:view,checks:[{sha:'1'.repeat(40),suites:[{kind:'node',passed:false,
    failures:[{id:1,code:'private input',location:'C:/private'}]}]}]});
  assert.doesNotMatch(JSON.stringify(card),/private/);
});
