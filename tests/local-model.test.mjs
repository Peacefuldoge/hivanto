import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {localApi,localModels} from '../host/local-model.mjs';
import {wakeGoal} from '../host/wake.mjs';
import {policy,chooseMode} from '../host/modes.mjs';

test('wake words start a request and never turn filenames or copied prose into invocations',()=>{
  for(const prefix of ['hivantoji','Hi vantoji','vantoji','万朵叽','嗨万朵叽','@HI  VANTOJI']){
    assert.equal(wakeGoal(prefix+'，请独立完成'), '请独立完成');
    assert.equal(chooseMode({goal:prefix+'，请独立完成'},'kimi'),'solo');
    assert.equal(wakeGoal(prefix),'');
  }
  for(const text of ['read hivantoji','"万朵叽"','vantoji.md','hivantoji-cli','vantoji2','Hi everyone'])assert.equal(wakeGoal(text),null);
  assert.equal(chooseMode({goal:'local only',mode:'solo'},'codex'),'solo');
  assert.throws(()=>chooseMode({goal:'只用 Kimi Code'},'opencode'),/主控/);
  assert.equal(chooseMode({goal:'只用 vLLM'},'local'),'solo');
  const lead={lead:'kimi',max:3},providers=['kimi','local','opencode'];
  assert.deepEqual(policy({goal:'讨论'},lead,providers).workers,['opencode']);
  assert.ok(policy({goal:'讨论',taskType:'discussion',members:[{provider:'local'}]},lead,providers).workers.includes('local'));
});

async function fixture(t){
  const requests=[];
  const server=createServer(async(req,res)=>{
    assert.equal(req.headers.authorization,'Bearer placeholder');
    if(req.url==='/v1/models')return res.end(JSON.stringify({data:[{id:'one'},{id:'qwen4',max_model_len:16384},{id:'remote:cloud'}]}));
    assert.equal(req.url,'/v1/chat/completions');
    let data='';
    for await(const buf of req)data+=buf;
    const body=JSON.parse(data);
    requests.push(body);
    const prompt=body.messages.at(-1).content;
    if(prompt==='redirect'){res.writeHead(307,{Location:'/unexpected'});return res.end();}
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    const sse=obj=>'data: '+JSON.stringify(obj)+'\r\n\r\n';
    const bytes=Buffer.from(sse({choices:[{delta:{content:'兔',reasoning_content:'hidden'}}]}));
    const cut=bytes.indexOf(Buffer.from('兔'))+1;
    res.write(bytes.subarray(0,cut));
    res.write(bytes.subarray(cut));
    if(prompt==='wait')return;
    if(prompt==='partial')return res.end();
    res.write(sse({choices:[{delta:{content:'花'},finish_reason:'stop'}]}));
    res.end(sse({choices:[],usage:{prompt_tokens:18,completion_tokens:2,total_tokens:20,
      prompt_tokens_details:{cached_tokens:3},completion_tokens_details:{reasoning_tokens:1}}})+'data: [DONE]\n\n');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  const local=localModels({SWARM_LOCAL_URL:'http://localhost:'+server.address().port,SWARM_LOCAL_API_KEY:'placeholder',
    SWARM_LOCAL_EFFORTS:'{"qwen4":["low","high"]}'});
  return {requests,local};
}

test('vLLM detects Qwen, streams content only, preserves history and reports cumulative usage',async t=>{
  const {local,requests}=await fixture(t);
  const {models,model,efforts}=await local.probe();
  assert.deepEqual(models,['one','qwen4']);
  assert.equal(model,'qwen4');
  assert.deepEqual(efforts,['low','high']);
  await assert.rejects(local.probe('remote:cloud'));
  const chunks=[],usage=[];
  const session=local.open({model,effort:'low'},{scrub:String,onDelta:t=>chunks.push(t),timeoutMs:3000,onUsage:u=>usage.push(u)});
  t.after(()=>session.close());
  for(const p of ['one','two'])assert.equal(await session.ask(p),'兔花');
  assert.deepEqual(chunks,['兔','花','兔','花']);
  assert.equal(requests[1].messages.length,3);
  assert.equal(requests[1].reasoning_effort,'low');
  assert.equal(requests[1].stream_options.include_usage,true);
  assert.deepEqual(usage[1],{input:36,output:4,cached:6,reasoning:2,total:40,used:20,size:16384,partial:false});
});

test('loopback-only local transport rejects redirects, aborted turns and truncated streams without advancing history',async t=>{
  for(const url of ['https://example.com','http://127.0.0.1@elsewhere/','http://192.168.1.1','http://127.0.0.1/?secret']){
    assert.throws(()=>localApi(url));
  }
  const {local,requests}=await fixture(t);
  const {model}=await local.probe();
  const ctrl=new AbortController();
  const session=local.open({model},{scrub:String,timeoutMs:3000,onDelta:()=>ctrl.abort()});
  await assert.rejects(session.ask('redirect'));
  await assert.rejects(session.ask('partial'),/中断/);
  await assert.rejects(session.ask('wait',ctrl.signal),{name:'AbortError'});
  assert.equal(await session.ask('ok'),'兔花');
  assert.ok(requests.every(r=>r.messages.length===1));
  await session.close();
  await assert.rejects(session.ask('closed'),{name:'AbortError'});
});

test('routing honors local-only constraints, negative and positive client selections',()=>{
  const cfg={lead:'codex',max:2},ids=['codex','antigravity','opencode','kimi','local'];
  const select=goal=>policy({goal,taskType:'discussion'},cfg,ids).workers;
  assert.equal(select('请用 vLLM 参与讨论')[0],'local');
  assert.equal(select('请用 OpenCode 复核')[0],'opencode');
  assert.ok(!select('不要用本机模型').includes('local'));
  assert.ok(!select('不要用 Kimi Code').includes('kimi'));
  for(const goal of ['仅在本地处理','local-only model','only use local','local models only'])assert.throws(()=>select(goal),/本机模型/);
});

test('lightweight routing cannot switch from a local catalog to another upstream',async()=>{
  const {lightSelection}=await import('../host/routing.mjs');
  for(const id of ['kimi','local','opencode']){
    const rt={probe:async(_id,model)=>({model:model||'ollama/qwen4',models:['ollama/qwen4','cloud/paid-flash'],efforts:['low']}),validate(){}};
    const choice=await lightSelection(rt,{id});
    assert.equal(choice.model,'ollama/qwen4');
    assert.equal(choice.effort,'low');
  }
});

test('local model receives the original image in a multimodal request',async t=>{
  const {local,requests}=await fixture(t);
  const {model}=await local.probe();
  const url='data:image/png;base64,abc';
  const session=local.open({model},{scrub:String,images:[url],timeoutMs:3000});
  t.after(()=>session.close());
  await session.ask('describe');
  assert.deepEqual(requests[0].messages[0].content,[{type:'text',text:'describe'},{type:'image_url',image_url:{url}}]);
});
