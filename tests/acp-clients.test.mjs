import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {providers} from '../host/providers.mjs';
import {nativeEvents} from '../host/native-events.mjs';
import {runNative} from '../host/native-run.mjs';
import {settings} from '../bridge/src/config.js';
import {kimiUsage} from '../bridge/src/usage.js';
import {Engine} from '../bridge/src/engine.js';

const home=process.env.HIVANTOJI_HOME;
Object.assign(process.env,{SWARM_CODEX:process.execPath,SWARM_BRIDGE_CONFIG:'',
  KIMI_CODE_HOME:home,XDG_DATA_HOME:home,OPENCODE_CONFIG_CONTENT:'{}'});
for(const id of ['kimi','opencode']){
  const path=join(home,id+' fixture.mjs');
  copyFileSync(new URL('./acp-clients-fixture.mjs',import.meta.url),path);
  process.env['SWARM_'+id.toUpperCase()]=path;
}
const rt=await providers();
const timeout=()=>AbortSignal.timeout(10000);
for(const id of ['kimi','opencode']){
  const spec={id,model:'demo/pro',effort:'high'};
  test(id+' detects a CLI entry point, switches model before effort, and streams only public messages',async t=>{
    const client=rt.client(id);
    assert.equal(client.command,process.execPath);
    assert.deepEqual(client.args,[join(home,id+' fixture.mjs'),'acp']);
    await assert.rejects(rt.probe(id,'unknown'),/不支持/);
    const catalog=await rt.probe(id,spec.model);
    assert.deepEqual(catalog.models,['demo/basic','demo/pro']);
    assert.deepEqual(catalog.efforts,['low','high']);
    assert.throws(()=>rt.validate({...spec,effort:'bogus'}),/思考强度/);
    assert.equal(readFileSync(join(home,id+'-probe'),'utf8'),'fixture-'+id);
    const text=[],progress=[],usage=[],sessions=[];
    const chat=rt.open(spec,sid=>sessions.push(sid),false,u=>usage.push(u),{
      textOnly:true,onDelta:chunk=>text.push(chunk),onProgress:(kind,label)=>progress.push([kind,label])});
    t.after(()=>chat.close());
    assert.equal(await chat.ask('first',timeout()),'demo/pro high true 1 first');
    assert.equal(await chat.ask('second',timeout()),'demo/pro high true 2 second');
    assert.deepEqual(sessions,['fixture-'+id]);
    assert.deepEqual(text,['demo/pro high true 1 ','first','demo/pro high true 2 ','second']);
    assert.ok(progress.some(([,label])=>label.includes('1/1')));
    assert.deepEqual(usage.map(({input,output,cached,total,used})=>[input,output,cached,total,used]),
      [[124,11,20,135,135],[248,22,40,270,135]]);
    const code=rt.open(spec,()=>{},true);
    t.after(()=>code.close());
    assert.equal(JSON.parse(await code.ask('code',timeout())).files['a.js'],'const password = 3;');
  });
  test(id+' cancels an active turn on the correct ACP session',async()=>{
    await rt.probe(id,spec.model);
    const stop=new AbortController();
    const chat=rt.open(spec,()=>{},false,undefined,{textOnly:true,onDelta:()=>stop.abort(Error('stopped'))});
    try{await assert.rejects(chat.ask('hang',AbortSignal.any([stop.signal,timeout()])),/stopped/);}
    finally{await chat.close();}
    assert.equal(readFileSync(join(home,id+'-cancel'),'utf8'),'fixture-'+id);
  });
  test(id+' publishes bridge progress and usage without exposing private IDs',async t=>{
    const engine=new Engine({...settings({root:home}),demo:true,timeoutMs:8000});
    t.after(()=>engine.stop());
    const key=await engine.start({title:'mock',provider:id,prompt:'first',model:spec.model,effort:spec.effort});
    await engine.wait(key,9000);
    const row=engine.snapshot().tasks[0];
    assert.equal(row.status,'succeeded',row.error);
    assert.equal(row.usage.total,135);
    assert.doesNotMatch(JSON.stringify(row),/PRIVATE|fixture-kimi|fixture-opencode/);
  });
  test(id+' verifies foreground receipts and a final answer before completing native work',async()=>{
    const opts={lead:id,goal:'example',limit:1};
    await assert.rejects(runNative(rt,{...opts,nested:true},timeout(),()=>{}),/单层/);
    const events=[];
    const result=await runNative(rt,opts,timeout(),e=>events.push(e));
    assert.deepEqual(result,{result:'result',count:1,allDone:true,missing:0});
    assert.deepEqual(events.filter(e=>['spawn','done'].includes(e.kind)),[
      {kind:'spawn',id:'M1',parent:'lead'},{kind:'done',id:'M1'}]);
    assert.doesNotMatch(JSON.stringify(events),/PRIVATE|agent-0|ses_member/);
    if(id==='opencode')await assert.rejects(runNative(rt,{...opts,goal:'denied'},timeout(),()=>{}),/cancelled/);
  });
}

test('a running OpenCode background tool and a Kimi member summary cannot forge completion',()=>{
  for(const provider of ['opencode','kimi']){
    const events=nativeEvents({provider,limit:1,emit(){}});
    const call={toolCallId:'1',status:'completed',title:provider==='kimi'?'Agent':'subagent',
      rawOutput:provider==='kimi'?'agent_id: agent-0\nstatus: running\n\n[summary]\nstatus: completed\nstop_reason: completed':
        {metadata:{sessionID:'ses_member',status:'running'}}};
    events.tool(call);events.tool(call);
    assert.equal(events.count,1);
    assert.equal(events.allDone,false);
  }
});

test('Kimi usage is restricted to the ACP session, with no double-counted step or subagent totals',async()=>{
  const sessionId='session_'+randomUUID(),root=join(home,'root');
  const sessionDir=join(home,'sessions','wd_fixture',sessionId);
  mkdirSync(join(sessionDir,'agents','main'),{recursive:true});
  writeFileSync(join(home,'session_index.jsonl'),JSON.stringify({sessionId,sessionDir,workDir:root,clientKind:'acp'}));
  const usage={inputOther:104,inputCacheRead:20,inputCacheCreation:1,output:11};
  const log=[{type:'usage.record',agentId:'main',usageScope:'turn',usage},
    {type:'step.end',agentId:'main',usage},{type:'subagent.completed',subagentId:'agent-0',usage},
    {type:'turn.ended',agentId:'main',turnId:0}];
  writeFileSync(join(sessionDir,'agents','main','wire.jsonl'),log.map(x=>JSON.stringify(x)).join('\n'));
  const members=[];
  assert.deepEqual(await kimiUsage(root,sessionId,1,home,(id,u)=>members.push([id,u.total])),
    {input:125,output:11,cached:20,total:136});
  assert.deepEqual(members,[['agent-0',136]]);
  assert.equal((await kimiUsage(root,sessionId,2,home)).partial,true);
  assert.equal(await kimiUsage(home,sessionId,1,home),undefined);
  assert.equal(await kimiUsage(root,'../session',1,home),undefined);
});
