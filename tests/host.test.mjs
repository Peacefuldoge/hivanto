import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {mkdtemp,readFile,writeFile,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {localApi,providers,bridge} from '../host/providers.mjs';
import {startTeam} from '../host/team.mjs';
import {policy} from '../host/modes.mjs';
import {workbuddyPatch} from '../host/chat.mjs';
import {validate as validateSettings} from '../host/settings.mjs';
import {binding} from '../host/native.mjs';
import {progress} from '../host/progress.mjs';
import {serve} from '../host/server.mjs';
import {store} from '../host/store.mjs';
import {EventEmitter} from 'node:events';

const plan={goal:'检查',team:['deepseek','local','codex','antigravity'].map(id=>({id,role:id}))};
const runtime={validate(){},scrub:String};
const decode=prompt=>JSON.parse(prompt.split('\n').at(-1));
test('Bridge can archive while Workstation owns the scheduler, without exposing prompts or enabling resume',async t=>{
  const {archive}=await import(pathToFileURL(join(bridge,'src/archive.js')));
  const dir=await mkdtemp(join(tmpdir(),'shared-team-'));
  const file=join(dir,'shared.sqlite');
  const host=await serve(runtime,file);
  t.after(async()=>{await host.close();await unlink(file);await unlink(file+'.owner.sqlite');await rmdir(dir);});
  const engine=Object.assign(new EventEmitter(),{config:{},tasks:new Map([['root',{
    id:'root',title:'公开任务',provider:'codex',prompt:'PRIVATE_BODY',output:'PRIVATE_RESULT',
    status:'failed',createdAt:100,endedAt:300,events:[{at:100,kind:'start',seq:1}]
  }]])});
  const stop=archive(engine,file);
  engine.emit('change');
  stop();
  const [row]=await (await fetch(host.url+'history')).json();
  assert.equal(row.status,'archive');
  const view=await fetch(host.url+'panel/state?id='+row.id,{headers:{'X-Swarm-View':'1'}});
  const text=await view.text();
  assert.match(text,/公开任务/);
  assert.doesNotMatch(text,/PRIVATE/);
  const retry=await fetch(host.url+'resume',{method:'POST',headers:{Origin:new URL(host.url).origin,
    'Content-Type':'application/json'},body:JSON.stringify({id:row.id})});
  assert.equal(retry.status,400);
});
test('an idle recipient works while an unrelated provider is still busy', {timeout:3000},async()=>{
  const slow=Promise.withResolvers();
  const opened=[],closed=[];
  const batch=startTeam(plan,{...runtime,open(spec,connected){
    opened.push(spec.id);
    connected();
    return {async ask(p){
      const data=decode(p);
      if(data.members)return '{"M1":"A","M2":"B","M3":"C"}';
      if(data.reports)return 'final';
      if(data.job==='C')await slow.promise;
      if(data.job==='B'&&data.previous)slow.resolve();
      const messages=data.job==='A'?[{to:'M2',text:'now'}]:[];
      return JSON.stringify({report:'ok',messages});
    },close(){closed.push(spec.id);}};
  }});
  await batch.finished;
  assert.equal(batch.run.status,'done');
  assert.equal(opened.length,4);
  assert.deepEqual(opened,closed);
  const log=batch.run.events;
  assert.ok(log.find(e=>e.who==='/root/M2'&&e.kind==='resume').seq <
    log.find(e=>e.who==='/root/M3'&&e.kind==='done').seq);
});

test('pause, reopen SQLite and resume only unacknowledged deliveries', {timeout:6000},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'team-restart-'));
  const file=join(dir,'tasks.sqlite');
  let host,attempt=0,processed=[];
  const rt={...runtime,probe:async()=>{},async turn(spec,p,signal){
    const data=decode(p);
    if(data.members)return '{"M1":"A","M2":"B","M3":"C"}';
    if(data.reports)return 'restored';
    processed.push(data.job);
    if(data.job==='B'&&!attempt++)await new Promise((_,fail)=>signal.addEventListener('abort',()=>fail(signal.reason)));
    return '{"report":"ok","messages":[]}';
  }};
  const post=async(path,data)=>{
    const r=await fetch(host.url+path,{method:'POST',headers:{Origin:new URL(host.url).origin,
      'Content-Type':'application/json'},body:JSON.stringify(data)});
    assert.equal(r.status,200);
    return r.json();
  };
  t.after(async()=>{await host?.close();await unlink(file);await unlink(file+'.owner.sqlite');await rmdir(dir);});
  host=await serve(rt,file);
  const events=await fetch(host.url+'events');
  const reader=events.body.getReader();
  await reader.read();
  const {id}=await post('start',plan);
  assert.match(new TextDecoder().decode((await reader.read()).value),/data: /);
  await reader.cancel();
  await post('pause',{id});
  await host.close();
  const saved=store(file);
  const state=saved.read(id);
  assert.equal(state.run.status,'paused');
  assert.deepEqual(state.pending.map(m=>m.to),['M2']);
  assert.throws(()=>store(file),/locked/);
  // Reproduce a crash after the last checkpoint, before receiving an acknowledgement.
  state.run.status='running';
  saved.save(state);
  saved.close();
  host=await serve(rt,file);
  const history=await (await fetch(host.url+'history')).json();
  assert.equal(history[0].status,'paused');
  assert.deepEqual(processed,['A','B','C']);
  await post('resume',{id});
  const status=await (await fetch(host.url+'status')).json();
  assert.equal(status.result,'restored');
  assert.deepEqual(processed,['A','B','C','B']);
  await host.close();
  const records=store(file);
  assert.equal(records.read(id).pending.length,0);
  assert.equal(records.read(id).run.events.filter(e=>e.messageId).length,3);
  records.close();
});
test('peer replies bypass the coordinator and third parties, with a hard round limit',async()=>{
  const calls=[];
  const batch=startTeam(plan,{...runtime,async turn(spec,prompt){
    const data=decode(prompt);
    calls.push([spec.id,data]);
    if(data.members)return '{"M1":"A","M2":"B","M3":"C"}';
    if(data.reports)return 'final';
    if(data.job==='C')return '{"report":"ok","messages":[]}';
    const to=data.job==='A'?'M2':'M1';
    return JSON.stringify({report:'ok',messages:data.peers.length?[{from:'lead',to,text:'peer-only'}]:[]});
  }});
  await batch.finished;
  assert.equal(batch.run.status,'done');
  assert.equal(calls.length,9);
  assert.ok(calls.filter(([id])=>['deepseek','antigravity'].includes(id))
    .every(call=>!JSON.stringify(call).includes('peer-only')));
  const events=batch.run.events.filter(e=>e.text==='peer-only');
  assert.equal(events.length,4);
  assert.ok(events.some(e=>e.who==='/root/M2' && e.to==='/root/M1'));
  assert.ok(events.every(e=>e.ack));
  assert.equal(calls.find(([id,d])=>id==='codex' && d.previous)[1].received[0].from,'M1');
});
test('concurrent recipient turn exhaustion skips stale peer delivery instead of failing the batch',{timeout:3000},async()=>{
  const m1Turn2=Promise.withResolvers();
  const m1Turn3Started=Promise.withResolvers();
  const m2Turn2Started=Promise.withResolvers();
  const m2Turn2Release=Promise.withResolvers();
  const turns={A:0,B:0,C:0};
  const batch=startTeam(plan,{...runtime,async turn(spec,prompt){
    const data=decode(prompt);
    if(data.members)return '{"M1":"A","M2":"B","M3":"C"}';
    if(data.reports)return 'final-ok';
    const t=++turns[data.job];
    if(data.job==='C'){
      return JSON.stringify({report:'c'+t,messages:t===1?[{to:'M1',text:'c-to-m1'},{to:'M2',text:'c-to-m2'}]:[]});
    }
    if(data.job==='A'){
      if(t===1)return JSON.stringify({report:'a1',messages:[{to:'M2',text:'a1-to-m2'}]});
      if(t===2){
        await m2Turn2Started.promise;
        m1Turn2.resolve();
        return JSON.stringify({report:'a2',messages:[]});
      }
      if(t===3){
        m1Turn3Started.resolve();
        m2Turn2Release.resolve();
        return JSON.stringify({report:'a3',messages:[]});
      }
    }
    if(data.job==='B'){
      if(t===1)return JSON.stringify({report:'b1',messages:[{to:'M1',text:'b1-to-m1'}]});
      if(t===2){
        assert.ok(data.peers.includes('M1'));
        m2Turn2Started.resolve();
        await m1Turn3Started.promise;
        await m2Turn2Release.promise;
        return JSON.stringify({report:'b2',messages:[{to:'M1',text:'stale-after-m1-turn3'}]});
      }
    }
    return JSON.stringify({report:'ok',messages:[]});
  }});
  await batch.finished;
  assert.equal(batch.run.status,'done');
  assert.equal(batch.run.result,'final-ok');
  assert.equal(turns.A,3);
  assert.ok(!batch.run.events.some(e=>e.text==='stale-after-m1-turn3'));
  assert.ok(batch.run.events.some(e=>e.who==='/root/M2'&&e.kind==='done'&&/跳过 1 条（收件人已达轮次上限）/.test(e.text)));
  const view=progress({kind:'discussion',run:batch.run,team:plan.team});
  assert.ok(view.events.some(e=>e.who==='/root/M2'&&/跳过 1 条（收件人已达轮次上限）/.test(e.text)));
});
test('progress exposes allowlisted failure reasons to the panel while redacting private errors',()=>{
  const base={id:'r1',title:'联合协作',status:'failed',start:1,end:2,
    agents:{'/root':{name:'antigravity'},'/root/M1':{name:'antigravity'},'/root/M2':{name:'antigravity'}}};
  const known=progress({kind:'discussion',run:{...base,result:'M2 · 模型未返回要求的 JSON，未派发消息',
    events:[{who:'/root',kind:'failed',text:'M2 · 模型未返回要求的 JSON，未派发消息',t:2}]}});
  assert.equal(known.failure,'M2 · 模型未返回要求的 JSON，未派发消息');
  assert.equal(known.events[0].text,'执行失败：M2 · 模型未返回要求的 JSON，未派发消息');
  const unknown=progress({kind:'discussion',run:{...base,result:'private secret stacktrace',
    events:[{who:'/root',kind:'failed',text:'private secret stacktrace',t:2}]}});
  assert.equal(unknown.failure,undefined);
  assert.equal(unknown.events[0].text,'执行失败，请在主控对话查看原因');
  assert.doesNotMatch(JSON.stringify(unknown),/private|secret/);
  const mapped=[
    ['M1 · 429 rate limit exceeded at C:/secret/key.txt','M1 · 模型额度不足或请求频率受限'],
    ['M2 · 401 unauthorized token=sk-secret','M2 · 客户端未登录或鉴权失效'],
    ['ETIMEDOUT connecting to /private/host','模型请求或执行超时'],
    ['fetch failed: ECONNREFUSED 127.0.0.1:9999','模型服务连接失败或暂不可用'],
    ['M3 · context_length_exceeded for secret prompt','M3 · 模型上下文长度超限']
  ];
  for(const [raw,expected] of mapped){
    const view=progress({kind:'discussion',run:{...base,result:raw,events:[{who:'/root',kind:'failed',text:raw,t:2}]}});
    assert.equal(view.failure,expected);
    assert.equal(view.events[0].text,'执行失败：'+expected);
    assert.doesNotMatch(JSON.stringify(view),/secret|private|9999/i);
  }
});
test('optional maxTurns customizes discussion round limit (1-6) and rejects invalid values',async()=>{
  assert.throws(()=>startTeam({...plan,maxTurns:0},runtime),/1–6/);
  assert.throws(()=>startTeam({...plan,maxTurns:7},runtime),/1–6/);
  assert.throws(()=>startTeam({...plan,maxTurns:2.5},runtime),/1–6/);
  assert.throws(()=>policy({goal:'x',mode:'homogeneous',taskType:'code',maxTurns:4},{lead:'codex',max:4},['codex']),/maxTurns/);
  assert.throws(()=>policy({goal:'x',mode:'homogeneous',taskType:'discussion',maxTurns:7},{lead:'codex',max:4},['codex']),/1–6/);
  const calls=[];
  const batch=startTeam({...plan,maxTurns:5},{...runtime,async turn(spec,prompt){
    const data=decode(prompt);
    calls.push([spec.id,data]);
    if(data.members)return '{"M1":"A","M2":"B","M3":"C"}';
    if(data.reports)return 'final-5';
    if(data.job==='C')return '{"report":"ok","messages":[]}';
    const to=data.job==='A'?'M2':'M1';
    return JSON.stringify({report:'ok',messages:data.peers.length?[{to,text:'ping'}]:[]});
  }});
  await batch.finished;
  assert.equal(batch.run.status,'done');
  assert.equal(batch.run.result,'final-5');
  // lead plan (1) + M3 (1) + M1 (5) + M2 (5) + lead summary (1) = 13 calls
  assert.equal(calls.length,13);
  assert.equal(batch.run.events.filter(e=>e.text==='ping').length,8);
});
test('workbuddy is supported as lead, federated worker, settings client, and MCP config patch target',()=>{
  const patched=JSON.parse(workbuddyPatch('{"mcpServers":{"other":{"url":"https://example.com"}}}',{command:'node',args:['bin/hivantoji.mjs','mcp','workbuddy']}));
  assert.deepEqual(patched.mcpServers.other,{url:'https://example.com'});
  assert.deepEqual(patched.mcpServers.hivantoji,{type:'stdio',command:'node',args:['bin/hivantoji.mjs','mcp','workbuddy']});
  assert.throws(()=>workbuddyPatch('[]',{command:'node',args:[]}),/JSON 对象/);
  const cfg=binding(['workbuddy','--projects']);
  assert.equal(cfg.lead,'workbuddy');
  const fed=policy({goal:'review',mode:'federated',taskType:'discussion'},{lead:'workbuddy',max:4},['workbuddy','codex','antigravity']);
  assert.deepEqual(fed.workers,['codex','antigravity']);
  const asWorker=policy({goal:'review',mode:'federated',taskType:'discussion'},{lead:'antigravity',max:4},['antigravity','workbuddy']);
  assert.deepEqual(asWorker.workers,['workbuddy']);
  assert.deepEqual(validateSettings({clients:['workbuddy'],env:{SWARM_WORKBUDDY:'C:\\codebuddy',HIVANTOJI_PHONE_CERT:'C:\\cert.pem',HIVANTOJI_PHONE_KEY:'C:\\key.pem',HIVANTOJI_PHONE_HOST:'dev.ts.net'}}).clients,['workbuddy']);
});
test('invalid recipients and malformed replies stop synthesis',async()=>{
  for(const value of ['not json','{"report":"ok","messages":[{"to":"unknown","text":"x"}]}']){
    const b=startTeam(plan,{...runtime,async turn(_,p){
      return decode(p).members?'{"M1":"A","M2":"B","M3":"C"}':value;
    }});
    await b.finished;
    assert.equal(b.run.status,'failed');
    assert.ok(!b.run.events.some(e=>e.text==='x'));
  }
});
test('cancellation aborts the active provider',async()=>{
  const b=startTeam(plan,{...runtime,turn:(_,p,signal)=>new Promise((_,fail)=>{
    signal.addEventListener('abort',()=>fail(Error('aborted')));
  })});
  b.cancel();
  await b.finished;
  assert.equal(b.run.status,'stop');
});
test('only loopback, private path and same-origin JSON can start teams',async t=>{
  assert.throws(()=>localApi('http://example.com/v1'));
  const host=await serve({...runtime,list:[]});
  t.after(host.close);
  assert.equal((await fetch(new URL('/',host.url))).status,403);
  const r=await fetch(host.url+'start',{method:'POST',headers:{Origin:'https://example.com','Content-Type':'application/json'},body:'{}'});
  assert.equal(r.status,403);
});
test('Bridge engine, bidirectional local HTTP and ACP relay and panel snapshot',async t=>{
  const fake=createServer(async(req,res)=>{
    if(req.url==='/v1/models')return res.end('{"data":[{"id":"qwen-test"}]}');
    assert.equal(req.url,'/v1/chat/completions');
    let body='';
    for await(const part of req)body+=part;
    const data=decode(JSON.parse(body).messages.at(-1).content);
    const content=data.members?'{"M1":"A","M2":"B","M3":"C"}':data.reports?'summary':
      JSON.stringify({report:'checked',messages:data.job==='A'&&!data.previous?[{to:'M2',text:'verify'}]:[]});
    res.end(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}));
  });
  await new Promise(ok=>fake.listen(0,'127.0.0.1',ok));
  t.after(()=>fake.close());
  const old=process.env.SWARM_LOCAL_URL;
  const folder=await mkdtemp(join(tmpdir(),'host-test-'));
  const file=join(folder,'config.json');
  await writeFile(file,JSON.stringify({agents:{peer:{name:'Offline ACP',command:process.execPath,
    args:[fileURLToPath(new URL('./host-peer.mjs',import.meta.url))]}}}));
  const previous=process.env.SWARM_BRIDGE_CONFIG;
  process.env.SWARM_BRIDGE_CONFIG=file;
  t.after(async()=>{
    if(previous)process.env.SWARM_BRIDGE_CONFIG=previous;else delete process.env.SWARM_BRIDGE_CONFIG;
    await unlink(file);
    await rmdir(folder);
  });
  process.env.SWARM_LOCAL_URL='http://127.0.0.1:'+fake.address().port+'/v1';
  t.after(()=>{if(old)process.env.SWARM_LOCAL_URL=old;else delete process.env.SWARM_LOCAL_URL;});
  const services=await providers();
  const host=await serve(services);
  t.after(host.close);
  const post=async(route,data)=>{
    const res=await fetch(host.url+route,{method:'POST',headers:{Origin:new URL(host.url).origin,
      'Content-Type':'application/json'},body:JSON.stringify(data)});
    return res.json();
  };
  const info=await post('probe',{id:'local'});
  assert.equal(info.model,'qwen-test');
  assert.throws(()=>services.validate({id:'local',model:info.model,effort:'high'}));
  const team=plan.team.map(x=>({...x,id:'local',model:info.model,effort:''}));
  const peer=await post('probe',{id:'peer'});
  assert.equal(peer.model,'test');
  team[2]={...team[2],id:'peer',model:peer.model};
  const started=await post('start',{goal:'test',team});
  assert.ok(started.id,JSON.stringify(started));
  let status;
  for(let i=0;i<120;i++){
    status=await (await fetch(host.url+'status')).json();
    if(status.status!=='running')break;
    await new Promise(ok=>setTimeout(ok,100));
  }
  assert.equal(status.result,'summary');
  const state=await (await fetch(host.url+'panel/state',{headers:{'X-Swarm-View':'1'}})).json();
  assert.equal(state.runs[0].id,started.id);
  assert.ok(state.runs[0].events.some(e=>e.text==='verify' && e.to==='/root/M2'));
  assert.ok(state.runs[0].events.some(e=>e.text==='verified' && e.to==='/root/M1'));
});
