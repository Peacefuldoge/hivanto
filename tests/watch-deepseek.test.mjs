import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {zstdCompressSync} from 'node:zlib';
import {createWatcher} from '../host/watch-deepseek.mjs';

const launch='mcp__hivantoji__swarm_start';
const id='fef26b77-86fe-4912-8b01-3727dc77220a';
const result={type:'text',text:JSON.stringify({id,lead:'deepseek',sideUrl:'private-token'})};
const start=[
  [1,'turn/start',{}],
  [2,'tool/call',{callId:'abc',name:launch}],
  [3,'tool/result',{message:{source:{callId:'abc'},content:[result]}}],
];
const create=(t,childId)=>[t,'subagent/catalog',{childId,childCreatedAt:42,label:'private'}];
const end=(t,kind='completed')=>[t,'turn/end',{reason:{kind}}];
const begin=t=>[t,'turn/start',{}];
const delivery=(t,senderSessionId,id,stopReason)=>{
  const source={senderSessionId,kind:stopReason?'subagent-settled':'agent-message',stopReason};
  const message={id,source,content:[{type:'text',text:'private content'}]};
  return [[t,'agent/inbox/spliced',{inserted:[message]}],[t,'user/message',message]];
};
function setup(t,options={}){
  const home=mkdtempSync(join(tmpdir(),'dsh-observer-'));
  const root=resolve('/test workspace/项目');
  const disk=process.platform==='win32'?root[0]+'-':'';
  const base=join(home,'sessions','--'+disk+'test~0020workspace-~9879~76EE--');
  const seen=[];
  const watcher=createWatcher({home,root,id,start:0,emit:e=>seen.push(e),...options});
  t.after(()=>{watcher.close();rmSync(home,{recursive:true,force:true,maxRetries:3});});
  function save(key,events,parent,extra={},plain=false){
    const dir=join(base,key);
    mkdirSync(dir,{recursive:true});
    const header={type:'session',version:4,id:key,cwd:root,createdAt:42,parentSession:parent,
      origin:parent?'subagent':undefined,...extra};
    const records=[header,...events.map(([time,type,data],seq)=>({type,time,seq,data}))];
    const data=records.map(e=>Buffer.from(JSON.stringify(e)+'\n'));
    // DSH appends independent zstd frames to the public journal.
    const bytes=Buffer.concat(plain?data:data.map(b=>zstdCompressSync(b)));
    const path=join(dir,'session.v4.jsonl'+(plain?'':'.zstd'));
    writeFileSync(path,bytes);
    return {bytes,path};
  }
  return {save,watcher,seen};
}

test('DeepSeek notices journal growth even when the file time predates this turn',async t=>{
  const {save,watcher}=setup(t,{start:Date.now()+60000});
  save('current',[begin(1)]);
  assert.equal((await watcher.poll()).bound,false);
  save('current',start);
  assert.equal((await watcher.poll()).bound,true);
});

test('DeepSeek binds the actual MCP result only, then tracks nested delivery and repeated child turns',async t=>{
  const {save,watcher,seen}=setup(t);
  save('a',[...start,create(4,'unrelated')],undefined,{cwd:resolve('/other')});
  save('b',[...start,create(4,'unrelated')],'other');
  save('c',[...start,[4,'session/end-seed',{}],create(5,'inherited')],undefined,{isSeeded:true});
  save('d',[[1,'user/message',{content:[result]}],start[2]]);
  save('e',[start[0],[2,'tool/call',{callId:'abc',name:'mcp__hivantoji__swarm_status'}],start[2]]);
  assert.deepEqual(await watcher.poll(),{bound:false});
  const parent=[create(0,'old-child'),...start,create(6,'child')];
  const child=[...delivery(4,'main','assigned'),begin(5),create(7,'grandchild')];
  save('main',parent);
  save('child',child,'main');
  save('grandchild',[begin(8),[9,'tool/call',{name:'edit',arguments:'private'}]],'child');
  const first=await watcher.poll();
  assert.ok(first.bound&&!first.done&&!first.missing);
  assert.deepEqual(seen,[{kind:'spawn',id:'M1',parent:'lead'},{kind:'spawn',id:'M2',parent:'M1'},
    {kind:'progress',id:'M2',step:'implement'}]);
  save('grandchild',[begin(8),[9,'tool/call',{name:'edit'}],end(11)],'child');
  save('child',[...child,...delivery(10,'grandchild','report'),end(12),...delivery(14,'main','retry'),begin(15),end(16),
    ...delivery(55,'main','unrelated'),begin(56),end(57)],'main');
  save('main',[...parent,...delivery(13,'child','notice','completed'),...delivery(17,'child','notice2','completed'),
    end(18),begin(50),create(51,'new-child')]);
  const final=await watcher.poll();
  assert.deepEqual(final,{bound:true,done:true,failed:false,missing:0});
  await watcher.poll();
  assert.deepEqual(seen.slice(3),[
    {kind:'message',id:'M2',to:'M1'},{kind:'done',id:'M2'},{kind:'done',id:'M1'},
    {kind:'message',id:'lead',to:'M1'},{kind:'resume',id:'M1'},{kind:'done',id:'M1'}
  ]);
  assert.doesNotMatch(JSON.stringify({final,seen}),/private|child|main|token/);
});

test('DeepSeek supports owned ACP sessions and does not consume unrelated child journals',async t=>{
  const {save,watcher,seen}=setup(t,{sessionId:'owned'});
  save('other',[...start,create(6,'child'),end(8)]);
  assert.equal((await watcher.poll()).bound,false);
  save('owned',[begin(1),create(2,'child')],undefined,{},true);
  save('child',[begin(3),end(4)],'other');
  assert.equal((await watcher.poll()).done,false);
  assert.deepEqual(seen,[{kind:'spawn',id:'M1',parent:'lead'}]);
  save('owned',[begin(1),create(2,'child'),...delivery(5,'child','failed','error'),end(6)],undefined,{},true);
  const outcome=await watcher.poll();
  assert.ok(outcome.failed&&!outcome.done);
  assert.deepEqual(seen[1],{kind:'failed',id:'M1'});
  assert.equal(seen.length,2);
});

test('DeepSeek pairs nested run_code tool dispatch, tolerates partial zstd writes and rejects imaginary success',async t=>{
  const {save,watcher,seen}=setup(t);
  const key={name:launch,parentCallId:'ptc',subCallId:0};
  const data=[begin(1),[2,'tool/ptc-dispatch-start',key],[3,'tool/ptc-dispatch',{...key,content:[result]}],end(5)];
  const {path,bytes}=save('current',data);
  writeFileSync(path,bytes.subarray(0,bytes.length-6));
  const broken=await watcher.poll();
  assert.ok(!broken.done);
  writeFileSync(path,bytes);
  const view=await watcher.poll();
  assert.ok(view.bound&&view.failed&&!view.done);
  assert.equal(seen.length,0);
});

test('DeepSeek honors stops and allows a late journal without claiming an invisible child finished',async t=>{
  const {save,watcher,seen}=setup(t);
  t.mock.timers.enable({apis:['Date'],now:100});
  save('main',[...start,create(4,'external'),end(6)]);
  assert.equal((await watcher.poll()).done,false);
  t.mock.timers.tick(5000);
  assert.equal((await watcher.poll()).done,true);
  assert.deepEqual(seen,[{kind:'spawn',id:'M1',parent:'lead'}]);
  const other=setup(t);
  other.save('main',[...start,create(4,'waiting'),end(6)]);
  other.save('waiting',[begin(5)],'main');
  await other.watcher.poll();
  t.mock.timers.tick(6000);
  assert.equal((await other.watcher.poll()).done,false);
  other.save('waiting',[begin(5),end(9)],'main');
  assert.equal((await other.watcher.poll()).done,true);
  const aborted=setup(t);
  aborted.save('main',[...start,create(4,'waiting'),end(6,'aborted')]);
  assert.equal((await aborted.watcher.poll()).stopped,true);
});

const context=(time,size)=>[time,'request/context',{contextWindow:size}];
function message(time,totalTokens){
  const usage={inputTokens:1,cacheReadTokens:totalTokens-3,outputTokens:2,totalTokens};
  return [time,'assistant/message',{usage,stream:[{usage}],message:'DO NOT EXPOSE'}];
}
test('DeepSeek accumulates each post-receipt message once per native session and keeps only its latest window',async t=>{
  const {save,watcher,seen}=setup(t);
  const lead=[context(0,100),message(0,30),...start,create(4,'child'),message(6,15)];
  const child=[begin(5),context(5,200),message(6,20)];
  save('lead',lead);
  save('child',child,'lead');
  await watcher.poll();
  await watcher.poll();
  const usage=()=>seen.filter(e=>e.kind==='usage');
  assert.deepEqual(usage(),[
    {kind:'usage',id:'lead',usage:{total:15,input:13,cached:12,output:2,size:100,used:15,estimated:true}},
    {kind:'usage',id:'M1',usage:{total:20,input:18,cached:17,output:2,size:200,used:20,estimated:true}}
  ]);
  save('lead',[...lead,end(10),begin(11),message(12,60)]);
  save('child',[...child,message(7,25),end(8),message(13,60)],'lead');
  await watcher.poll();
  assert.equal(usage().length,3);
  assert.deepEqual(usage().at(-1),{kind:'usage',id:'M1',
    usage:{total:45,input:41,cached:39,output:4,size:200,used:25,estimated:true}});
  assert.doesNotMatch(JSON.stringify(seen),/DO NOT EXPOSE/);
});

test('DeepSeek owned ACP session excludes seeded history and marks missing usage',async t=>{
  const {save,watcher,seen}=setup(t,{sessionId:'owned'});
  save('owned',[message(0,100),[1,'session/end-seed',{}],begin(1),[2,'assistant/message',{}],
    message(3,12),end(4)],undefined,{isSeeded:true},true);
  await watcher.poll();
  assert.deepEqual(seen,[{kind:'usage',id:'lead',usage:{total:12,input:10,cached:9,output:2,partial:true}}]);
});
