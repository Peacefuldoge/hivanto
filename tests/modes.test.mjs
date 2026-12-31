import './isolated-home.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,realpathSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {chooseMode,policy,hierarchy} from '../host/modes.mjs';
import {nativeEvents} from '../host/native-events.mjs';
import {nativeAnswer} from '../host/native-run.mjs';
import {controls,binding} from '../host/native.mjs';
import {visual} from '../host/progress.mjs';

const config={lead:'codex',max:4};
import {postDecision} from '../host/guard.mjs';
import {DatabaseSync as CheckpointReader} from 'node:sqlite';
test('managed MCP discussion checkpoints on budget and resumes only on explicit increase',async t=>{
  const {api}=await fixture(t,{...only,validate(){},async probe(){return {model:'m'};},
    async turn(spec,text){
      if(text.includes('给每名成员'))return '{"M1":"A","M2":"B"}';
      return text.includes('received')?'{"report":"ok","messages":[]}':'OK';
    }});
  const {id}=await api.start({...api.context(),goal:'同厂商讨论',taskType:'discussion',decisions:false,limits:{calls:1}});
  const stopped=await api.status({waitSeconds:3});
  assert.equal(stopped.status,'paused');
  assert.equal(stopped.execution.reason,'calls');
  await assert.rejects(api.resume({id}));
  await api.resume({id,limits:{calls:4}});
  const last=await api.status({waitSeconds:3});
  assert.equal(last.id,id);
  assert.equal(last.status,'done',last.result);
  assert.equal(last.execution.used.calls,4);
});

test('MCP plan approval then direct supervisor selects a low-effort model for one child',{timeout:50000},async t=>{
  const calls=[];
  const {rt,dir,cfg}=await fixture(t,{...only,validate(){},async probe(id,m){return {model:m||'main',models:['main','main-mini'],efforts:['low','high']};},
    open(spec){
      calls.push(spec);
      return {async ask(text){
        if(text.includes('你是上级成员'))return '{"brief":"verify","simple":true}';
        if(text.includes('核对下级提交'))return '{"received":["M2"]}';
        if(text.includes('独立审查 diff'))return JSON.stringify({sha:JSON.parse(text.split('\n').at(-2)).sha,approved:true,issues:[]});
        if(text.includes('作为 M1'))return '{"files":{"answer.mjs":"export const x=42;"}}';
        return JSON.stringify({files:{'x.test.mjs':"import test from 'node:test';import assert from 'node:assert/strict';import {x} from './answer.mjs';test('answer',()=>assert.equal(x,42));"}});
      },async close(){}};
    }});
  const root=join(dir,'code');
  execFileSync('git',['init','-q',root]);
  const git=(...args)=>execFileSync('git',['-C',root,...args]);
  git('config','user.name','Test');git('config','user.email','test@example.invalid');
  writeFileSync(join(root,'doc.md'),'demo');git('add','.');git('-c','commit.gpgSign=false','commit','-qm','start');
  cfg.root=realpathSync.native(root);
  const api=await controls(cfg,rt);
  try{
    const {contextKey}=await api.explore({});
    const {id}=await api.start({contextKey,goal:'同厂商蜂群开发',nested:true,decisions:true,
      jobs:[{id:'M1',provider:'codex',task:'answer',files:['answer.mjs'],dependsOn:[],model:'main',effort:'high'},
        {id:'M2',provider:'codex',task:'test',files:['x.test.mjs'],dependsOn:['M1'],parent:'M1'}],tests:['x.test.mjs']});
    const wait=await api.status({waitSeconds:8});
    assert.equal(wait.execution.pending,1);
    const db=new CheckpointReader(cfg.file,{readOnly:true});
    const {run}=JSON.parse(db.prepare('SELECT data FROM tasks WHERE id=?').get(id).data);
    db.close();
    const data={epoch:run.guard.epoch,request:run.guard.pending[0].id,action:'continue'};
    postDecision(cfg.file,run,data);
    assert.throws(()=>postDecision(cfg.file,run,data));
    await new Promise(r=>setTimeout(r,650));
    const result=await api.status({waitSeconds:30});
    assert.equal(result.status,'done',result.result);
    assert.equal(result.execution.routing.M2.by,'M1');
    assert.ok(calls.some(s=>s.model==='main-mini'&&s.effort==='low'));
    assert.ok(calls.some(s=>s.model==='main'&&s.effort==='high'));
  }finally{await api.close();}
});

const only={list:[{id:'codex'}],scrub:String};
test('intent defaults are per-call and fail closed on vendor conflicts',()=>{
  const choose=goal=>chooseMode({goal},'codex');
  assert.equal(choose('这次只用 Codex，不用其他协作'),'solo');
  assert.equal(choose('我这次只想用codex'),'solo');
  assert.equal(choose('不要跨厂商，用两个成员并行开发'),'homogeneous');
  assert.equal(choose('请用 Codex 原生蜂群'),'native');
  assert.equal(choose('只用多个 Codex 同厂商并行开发'),'homogeneous');
  assert.equal(choose('只用两个 Codex 并行开发'),'homogeneous');
  assert.equal(chooseMode({mode:'homogeneous',goal:"同厂商开发，输入为 'solo' 时返回 true"},'codex'),'homogeneous');
  assert.equal(choose('纯 Codex 团队'),'homogeneous');
  assert.equal(choose('跨厂商开发，M2 用原生子智能体复核'),'federated');
  assert.equal(choose('同厂商蜂群，给测试员加原生子智能体'),'homogeneous');
  assert.equal(choose('独立模式，打开工作台'),'solo');
  assert.equal(choose('独立审查并跨厂商开发'),'federated');
  assert.equal(choose('新增空输入测试'),'federated');
  assert.throws(()=>choose('只用 DeepSeek'),/主控/);
  assert.throws(()=>chooseMode({goal:'只用 Codex',mode:'federated'},'codex'),/厂商/);
  assert.throws(()=>policy({goal:'不要子智能体',mode:'native'},config,['codex']),/单智能体/);
  assert.throws(()=>policy({mode:'federated',goal:'开发'},config,['codex']),/其他客户端/);
  assert.deepEqual(policy({mode:'homogeneous',goal:'开发'},config,['codex']).workers,['codex']);
  assert.throws(()=>policy({mode:'solo',goal:'开发',nested:true},config,['codex']),/独立/);
  assert.throws(()=>policy({mode:'solo',goal:'开发',jobs:[]},config,['codex']),/不接收/);
});
test('supervision is separate from the dependency DAG and consumes a global budget',()=>{
  const plan={nested:true,mode:'homogeneous',team:[{id:'codex'}]};
  const job={provider:'codex'};
  const valid={M1:job,M2:{...job,parent:'M1',nativeChildren:2}};
  assert.equal(hierarchy(valid,plan,4),valid);
  assert.throws(()=>hierarchy(valid,plan,3),/超过/);
  assert.throws(()=>hierarchy({M1:{...job,parent:'M2'},M2:{...job,parent:'M1'}},plan,3),/有环/);
  assert.throws(()=>hierarchy({M1:{...job,parent:'M1'}},plan,3),/父成员/);
  assert.throws(()=>hierarchy({M1:{provider:'deepseek'}},plan,3),/同厂商/);
  assert.throws(()=>hierarchy(valid,{...plan,nested:false},4),/嵌套/);
});
test('native events retain real parents, deduplicate callbacks and suppress private fields',()=>{
  const seen=[],e=nativeEvents({provider:'codex',limit:2,nested:true,emit:x=>seen.push(x)});
  const root='thread-root';
  const activity=(id,kind,agentThreadId,agentPath,thread=root)=>e.item({
    type:'subAgentActivity',id,kind,agentThreadId,agentPath,text:'private content'},thread,root);
  activity('1','started','thread-1','/root/a');
  activity('1','started','thread-1','/root/a');
  activity('2','started','thread-2','/root/a/b','thread-1');
  activity('3','interacted','thread-1','/root/a');
  activity('4','completed','thread-2','/root/a/b','thread-1');
  activity('5','completed','thread-1','/root/a');
  assert.deepEqual(seen.map(x=>x.kind),['spawn','spawn','message','done','done']);
  assert.equal(seen[1].parent,'M1');
  assert.equal(e.allDone,true);
  assert.doesNotMatch(JSON.stringify(seen),/thread|private/);
  assert.throws(()=>activity('6','started','thread-3','/root/c'),/上限/);
});
test('ACP partial notifications require success and addressable recipients',()=>{
  const seen=[],e=nativeEvents({provider:'deepseek',limit:2,emit:x=>seen.push(x)});
  e.tool({toolCallId:'a',title:'subagent',rawInput:{name:'secret',prompt:'secret'}});
  e.tool({toolCallId:'a',status:'completed'});
  e.tool({toolCallId:'a',status:'completed'});
  e.tool({toolCallId:'b',title:'send_message',rawInput:{agent:'secret',message:'secret'}});
  e.tool({toolCallId:'b',status:'completed'});
  e.tool({toolCallId:'c',title:'Run swarm',rawInput:{name:'a',action:'add'},status:'failed'});
  e.tool({toolCallId:'d',title:'Run send_message',rawInput:{Recipient:'unknown'},status:'completed'});
  e.tool({toolCallId:'e',title:'Run invoke_subagent',rawInput:{Role:'tester'},status:'completed'});
  assert.deepEqual(seen.map(x=>x.kind),['spawn','message','spawn']);
  assert.equal(e.missing,1);
  assert.doesNotMatch(JSON.stringify(seen),/secret/);
});
test('a coordinator progress note or a failed native worker cannot certify successful delivery',()=>{
  assert.equal(nativeAnswer('成员仍在处理'), '');
  assert.equal(nativeAnswer('稍后我将用 HIVANTOJI_FINAL 报告'), '');
  assert.equal(nativeAnswer('HIVANTOJI_FINAL：  '), '');
  assert.equal(nativeAnswer('正在核对\n**HIVANTOJI_FINAL**： 一致'), '一致');
  const e=nativeEvents({provider:'codex',limit:1,emit(){}});
  e.item({type:'subAgentActivity',agentThreadId:'x',kind:'started'},'main','main');
  e.item({type:'subAgentActivity',agentThreadId:'x',kind:'failed'},'main','main');
  assert.match(e.failed,/执行失败/);
});
test('ACP board posts are separate from direct routes and ambiguous agent names do not fabricate a recipient',()=>{
  const seen=[];
  const e=nativeEvents({provider:'antigravity',limit:2,emit:x=>seen.push(x)});
  const send=(toolCallId,name,rawInput)=>e.tool({toolCallId,name,rawInput,status:'completed'});
  send('1','swarm',{action:'add',name:'Reviewer'});
  send('2','send_message',{Recipient:'@reviewer',Message:'private direct message'});
  send('3','post_message',{text:'private board message'});
  send('3','post_message',{text:'duplicate'});
  send('4','swarm',{action:'add',name:'reviewer'});
  send('5','send_message',{Recipient:'reviewer'});
  assert.deepEqual(seen.map(x=>x.kind),['spawn','message','broadcast','spawn']);
  assert.equal(seen[1].to,'M1');
  assert.equal(e.missing,1);
  assert.equal(e.count,2);
  assert.doesNotMatch(JSON.stringify(seen),/private|reviewer|duplicate/i);
});
async function fixture(t,rt=only){
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-modes-')));
  const cfg={...binding(['codex','--root',dir]),file:join(dir,'db.sqlite')};
  rt={...rt,discoverSession:async()=>'modes-fixture'};
  const api=await controls(cfg,rt);
  t.after(async()=>{await api.close();rmSync(dir,{force:true,recursive:true,maxRetries:4});});
  return {api,dir,cfg,rt};
}
test('solo tracks the current conversation only, observing cannot dispatch or leak text',async t=>{
  const {api,cfg}=await fixture(t);
  const start=await api.start({...api.context(),goal:'只用 Codex 分析 secret'});
  assert.equal(start.mode,'solo');
  assert.equal(start.watch?.active,true);
  assert.equal(start.driver,'conversation');
  assert.equal(start.metrics.members,0);
  assert.match(start.panelAction,/swarm_observe/);
  await assert.rejects(api.observe({id:start.id,events:[{kind:'spawn',id:'M1'}]}),/独立/);
  await assert.rejects(api.observe({id:start.id,events:[{kind:'broadcast',id:'lead'}]}),/无效/);
  await assert.rejects(api.observe({id:'no',status:'done'}),/匹配/);
  await assert.rejects(api.observe({id:start.id,status:'done',sequence:3}),/序号/);
  const end=await api.observe({id:start.id,events:[{id:'lead',kind:'progress',step:'verify'}],status:'done'});
  assert.equal(end.sequence,3);
  assert.equal(end.watch?.health,'done');
  const snap=await (await fetch(start.sideUrl+'snapshot')).json();
  assert.equal(snap.run.status,'done');
  assert.doesNotMatch(JSON.stringify(snap),/secret/);
  const viewer=await controls(cfg,only);
  try{assert.equal((await viewer.panel()).id,start.id);}finally{await viewer.close();}
});
test('conversation driver: reject imaginary completion, enforce IDs and persist nested routes atomically',async t=>{
  const {api}=await fixture(t);
  const {id}=await api.start({goal:'原生多智能体',driver:'reported',nested:true,maxMembers:2});
  await assert.rejects(api.observe({id,status:'done'}),/尚未观察/);
  await assert.rejects(api.observe({id,events:[{kind:'spawn',id:'M1'}],status:'done'}),/下级委派/);
  await assert.rejects(api.observe({id,events:[{kind:'spawn',id:'M1'},{kind:'message',id:'M1',to:'M3'}]}),/无效/);
  const res=await api.observe({id,events:[{kind:'spawn',id:'M1'},{kind:'spawn',id:'M2',parent:'M1'},
    {kind:'message',id:'M2',to:'M1'},{kind:'broadcast',id:'M1'},{kind:'done',id:'M2'},{kind:'done',id:'M1'}],status:'done'});
  assert.equal(res.metrics.members,2);
  assert.equal(res.metrics.messages,4);
  assert.equal(res.metrics.peerMessages,2);
  assert.equal(res[visual].events.filter(e=>e.board).length,1);
  assert.equal(res[visual].agents['/root/M2'].parent,'/root/M1');
  assert.equal(res[visual].events.at(-1).source,'reported');
});
test('isolated native driver does not invoke other vendors',async t=>{
  const {api}=await fixture(t,{...only,async native(rt,{lead},signal,emit){
    assert.equal(lead,'codex');
    emit({kind:'spawn',id:'M1',parent:'lead'});emit({kind:'done',id:'M1'});
    return {result:'secret answer',missing:0};
  }});
  const first=await api.start({...api.context(),goal:'原生蜂群',driver:'session'});
  const last=await api.status({waitSeconds:1});
  assert.equal(last.watch?.health,'done');
  assert.equal(last.result,'secret answer');
  assert.equal(last.metrics.members,1);
  assert.equal(last.status,'done');
  assert.doesNotMatch(JSON.stringify(await (await fetch(first.sideUrl+'snapshot')).json()),/secret/);
});
test('same vendor discussion uses independent roles with no cross-vendor probing',async t=>{
  const calls=[];
  const {api}=await fixture(t,{...only,validate(){},async probe(id){calls.push(id);return {model:'m'};},
    async turn(spec,text){
      const data=JSON.parse(text.split('\n').at(-1));
      return data.members?'{"M1":"A","M2":"B"}':data.job?'{"report":"OK","messages":[]}':'OK';
    }});
  const first=await api.start({...api.context(),goal:'同厂商讨论',taskType:'discussion',decisions:false});
  const result=await api.status({waitSeconds:2});
  assert.equal(result.watch?.health,'done');
  assert.equal(result.id,first.id);
  assert.equal(result.metrics.messages,4);
  assert.deepEqual(calls,['codex','codex','codex']);
});
test('same vendor nested code task delegates, checks handoff, integrates, preserves native assistance',{timeout:60000},async t=>{
  const calls=[];
  const {rt,dir,cfg}=await fixture(t,{...only,validate(){},async probe(id,model){assert.equal(id,'codex');return {model:model||'m'};},
    async native(rt,opt,signal,emit){
      assert.equal(opt.limit,1);
      emit({kind:'spawn',id:'M1',parent:'lead'});
      return {result:'check zero',missing:0,count:1};
    },
    open(spec){
      calls.push(spec);
      return {async ask(text){
        const d=JSON.parse(text.split('\n').at(-1));
        if(d.child)return '{"brief":"verify 42"}';
        if(d.handoffs)return '{"received":["M2"]}';
        if(d.sha)return JSON.stringify({sha:d.sha,approved:true,issues:[]});
        if(d.job.files[0]==='answer.mjs')return '{"files":{"answer.mjs":"export const x=42;"}}';
        assert.equal(d.supervisorBrief,'verify 42');
        assert.equal(d.advice,'check zero');
        return JSON.stringify({files:{'x.test.mjs':"import test from 'node:test';import assert from 'node:assert/strict';import {x} from './answer.mjs';test('answer',()=>assert.equal(x,42));"}});
      },async close(){}};
    }
  });
  const repo=join(dir,'repo');
  const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8'}).trim();
  execFileSync('git',['init','-q',repo]);
  git('config','user.name','Test');git('config','user.email','test@example.invalid');
  writeFileSync(join(repo,'index.md'),'example');git('add','.');git('-c','commit.gpgSign=false','commit','-qm','first');
  cfg.root=realpathSync.native(repo);
  const api=await controls(cfg,rt);
  try{
    const base=git('rev-parse','HEAD');
    const {contextKey}=await api.explore({});
    const start=await api.start({contextKey,goal:'同厂商蜂群开发',nested:true,decisions:false,maxMembers:3,
      jobs:[{id:'M1',provider:'codex',task:'answer',files:['answer.mjs'],dependsOn:[],model:'writer',effort:'high'},
        {id:'M2',provider:'codex',task:'test',files:['x.test.mjs'],dependsOn:['M1'],parent:'M1',nativeChildren:1}],
      tests:['x.test.mjs']});
    assert.equal(start.watch?.enabled,true);
    const result=await api.status({waitSeconds:35});
    assert.equal(result.status,'done',result.result);
    assert.equal(result.metrics.members,3);
    assert.equal(result.members[3].parent,'M2');
    assert.equal(result.checks[0].approved,true);
    assert.equal(git('rev-parse','HEAD'),base);
    assert.equal(git('rev-parse',result.branch),result.checks[0].sha);
    assert.ok(calls.some(x=>x.model==='writer'&&x.effort==='high'));
    const data=await (await fetch(start.sideUrl+'snapshot')).json();
    assert.doesNotMatch(JSON.stringify(data),/check zero|verify 42/);
    assert.equal(data.run.agents['/root/M3'].parent,'/root/M2');
  }finally{await api.close();}
});
