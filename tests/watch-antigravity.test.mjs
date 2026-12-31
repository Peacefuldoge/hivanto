import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWatcher,reconcileSession} from '../host/watch-antigravity.mjs';

const planning=(...tool_calls)=>({type:'PLANNER_RESPONSE',source:'MODEL',tool_calls,thinking:'never expose'});
const result=content=>({type:'GENERIC',source:'MODEL',content:'Created At: timestamp\nCompleted At: timestamp\n'+content});
const final={type:'PLANNER_RESPONSE',source:'MODEL',content:'private answer'};
const start=(id,project)=>[
  planning({name:'call_mcp_tool',args:{ServerName:'"hivantoji"',ToolName:'"swarm_start"'}}),
  result(JSON.stringify({id,mode:'native',driver:'conversation',status:'running',lead:'antigravity',project}))
];
const spawn=(child,type='self')=>[
  planning({name:'invoke_subagent',args:{TypeName:JSON.stringify(type),Prompt:'private'}}),
  result('Created the following subagent:\n'+JSON.stringify({conversationId:child,logAbsoluteUri:'file:///untrusted/path'}))
];
const message=to=>[planning({name:'send_message',args:{Recipient:JSON.stringify(to),Message:'secret'}}),result('Message sent to "'+to+'".')];
const receipt=child=>({type:'SYSTEM_MESSAGE',source:'SYSTEM',
  content:'<SYSTEM_MESSAGE>\n[Message] timestamp=now sender='+child+' priority=HIGH content=COMPLETED / TASK_COMPLETED\nprivate'});
const board=text=>[planning({name:'post_message',args:{text:JSON.stringify(text)}}),result('{"status":"posted","seq":2}')];

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'hivantoji-agy-'));
  const brain=join(dir,'brain');
  const write=(key,rows)=>{
    const folder=join(brain,key,'.system_generated','logs');
    mkdirSync(folder,{recursive:true});
    writeFileSync(join(folder,'transcript.jsonl'),rows.map((row,step_index)=>
      JSON.stringify({step_index,status:'DONE',created_at:new Date(1690000000000+1000*step_index),...row})).join('\n'));
  };
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const events=[],id=randomUUID(),root=dir,main=randomUUID(),first=randomUUID(),second=randomUUID();
  const opts={brain,root,id,start:Date.now()-3000,emit:e=>events.push(e)};
  return {opts,events,id,root,main,first,second,write};
}

test('App notices a growing transcript while the last-write time is stale',async t=>{
  const {main,opts,write}=fixture(t);
  const watcher=createWatcher({...opts,start:Date.now()+60000});
  write(main,[planning()]);
  assert.equal((await watcher.poll()).bound,false);
  write(main,start(opts.id,opts.root));
  assert.equal((await watcher.poll()).bound,true);
});

test('App binds the Hivantoji start receipt only, ignores the browser helper and replays nested worker traffic once',async t=>{
  const {opts,main,first,second,events,root,id,write}=fixture(t);
  const watcher=createWatcher(opts);
  write(randomUUID(),[...start(id,join(root,'other')),...spawn(randomUUID())]);
  write(randomUUID(),[...start(randomUUID(),root),result(id),...spawn(first)]);
  write(randomUUID(),[planning({name:'read_file'}),start(id,root)[1]]);
  assert.deepEqual(await watcher.poll(),{bound:false});
  const browser=randomUUID();
  const rows=[...spawn(randomUUID()),...start(id,root),...spawn(browser,'browser'),receipt(browser),...spawn(first)];
  write(main,rows);
  write(first,[...spawn(second),...message(main)]);
  write(second,[...message(first),final]);
  assert.equal((await watcher.poll()).bound,true);
  assert.deepEqual(events.filter(e=>e.kind==='spawn'),[
    {kind:'spawn',id:'M1',parent:'lead'},{kind:'spawn',id:'M2',parent:'M1'}]);
  assert.ok(events.some(e=>e.id==='M2'&&e.to==='M1'));
  assert.ok(events.some(e=>e.id==='M1'&&e.to==='lead'));
  const n=events.length;
  await watcher.poll();
  assert.equal(events.length,n);
  write(main,[...rows,receipt(first),final]);
  assert.equal((await watcher.poll()).done,true);
  assert.ok(events.some(e=>e.kind==='done'&&e.id==='M1'));
  assert.doesNotMatch(JSON.stringify(events),/private|secret|thinking|[0-9a-f]{8}-/);
  watcher.close();
  assert.equal((await watcher.poll()).bound,false);
});

test('A native message reactivates a completed member and no later user turn leaks into the batch',async t=>{
  const {opts,main,first,events,root,id,write}=fixture(t);
  const watcher=createWatcher(opts);
  const rows=[...start(id,root),...spawn(first)];
  write(main,rows);
  write(first,[final]);
  assert.equal((await watcher.poll()).done,false);
  write(main,[...rows,...message(first)]);
  await watcher.poll();
  assert.deepEqual(events.slice(-2),[{kind:'resume',id:'M1'},{kind:'message',id:'lead',to:'M1'}]);
  write(first,[final,...message(main),final]);
  write(main,[...rows,...message(first),final,{type:'USER_INPUT',source:'USER_EXPLICIT'},...spawn(randomUUID())]);
  assert.equal((await watcher.poll()).done,true);
  assert.equal(events.filter(e=>e.kind==='spawn').length,1);
  assert.equal(events.filter(e=>e.kind==='done').length,2);
});

test('A quiet lead can finish with an unconfirmed member, but no terminal is fabricated',async t=>{
  const {opts,main,first,events,root,id,write}=fixture(t);
  let time=0;
  const watcher=createWatcher({...opts,now:()=>time,graceMs:200});
  write(main,[...start(id,root),...spawn(first),final]);
  assert.equal((await watcher.poll()).done,false);
  time=201;
  const status=await watcher.poll();
  assert.equal(status.done,true);
  assert.equal(status.missing,1);
  assert.equal(events.length,1);
});

test('A lead yielding to a slower worker must not close the observation before it resumes',async t=>{
  const {opts,main,first,id,root,write}=fixture(t);
  const watcher=createWatcher(opts);
  const rows=[...start(id,root),...spawn(first),final];
  write(main,rows);
  write(first,[{...final,created_at:new Date(1690000005000)}]);
  assert.equal((await watcher.poll()).done,false);
  write(main,[...rows,receipt(first),final]);
  assert.equal((await watcher.poll()).done,true);
});

test('A desktop status list confirms terminal states but does not equate idle to completion',async t=>{
  const {opts,main,first,id,root,write,events}=fixture(t);
  const watcher=createWatcher(opts);
  const status=state=>[planning({name:'manage_subagents',args:{Action:'"list"'}}),
    result('You have 1 active subagent(s):\n'+JSON.stringify([{conversationId:first,state}]))];
  const rows=[...start(id,root),...spawn(first),...status('idle')];
  write(main,rows);
  assert.equal((await watcher.poll()).done,false);
  assert.equal(events.length,1);
  write(main,[...rows,...status('completed'),final]);
  assert.equal((await watcher.poll()).done,true);
  assert.deepEqual(events.at(-1),{kind:'done',id:'M1'});
});

test('CLI reconciliation requires matching creation count and structured board delivery',async t=>{
  const {opts,main,first,events,second,write}=fixture(t);
  const tool=key=>[planning({name:'swarm',args:{action:'"add"'}}),
    result(JSON.stringify({conversation_id:key,status:'added',name:key===first?'alpha':'beta'}))];
  write(main,[...tool(first),...tool(second),...board('private'),final]);
  write(first,board('@coordinator [done] tested private file'));
  write(second,[...board('this merely mentions [done]'),{type:'SYSTEM_MESSAGE',source:'SYSTEM',content:'@coordinator [done]'}]);
  const read=(expectedCount,expectedNames)=>reconcileSession({...opts,sessionId:main,expectedCount,expectedNames});
  assert.equal((await read(1)).matched,false);
  assert.equal((await read(2)).matched,false);
  assert.equal((await read(2,['alpha','Alpha'])).matched,false);
  assert.equal(events.length,0);
  assert.equal((await read(2,['@BETA','alpha'])).matched,true);
  assert.deepEqual(events,[{kind:'broadcast',id:'M1'},{kind:'broadcast',id:'M2'},
    {kind:'done',id:'M2',evidence:'declared'}]);
  assert.equal((await reconcileSession({...opts,sessionId:'../../etc',expectedCount:2})).matched,false);
});

const measured=(row,input_tokens,cache_read_tokens,output_tokens)=>
  ({...row,input_tokens,cache_read_tokens,output_tokens});
test('Antigravity accounts only confirmed native members, distinct model steps and the matched batch',async t=>{
  const {opts,main,first,events,root,id,write}=fixture(t);
  const watcher=createWatcher(opts);
  const [delegate,created]=spawn(first);
  const rows=[measured(final,900,0,100),...start(id,root),measured(delegate,3,40,2),created];
  write(main,rows);
  write(first,[measured(final,7,20,5)]);
  await watcher.poll();
  await watcher.poll();
  const usage=()=>events.filter(e=>e.kind==='usage');
  assert.deepEqual(usage(),[
    {kind:'usage',id:'lead',usage:{total:45,input:43,cached:40,output:2}},
    {kind:'usage',id:'M1',usage:{total:32,input:27,cached:20,output:5}}
  ]);
  write(main,[...rows,measured(final,1,200,3),{...measured(final,1,200,3),step_index:5},
    {type:'USER_INPUT',source:'USER_EXPLICIT'},measured(final,300,400,3)]);
  await watcher.poll();
  assert.equal(usage().length,3);
  assert.deepEqual(usage().at(-1),{kind:'usage',id:'lead',usage:{total:249,input:244,cached:240,output:5}});
  assert.doesNotMatch(JSON.stringify(events),/private|secret|thinking/);
});

test('Antigravity CLI uses child transcripts only and never re-adds the ACP lead usage',async t=>{
  const {opts,main,first,events,write}=fixture(t);
  write(main,[...spawn(first),measured(final,20,100,3)]);
  write(first,[planning({name:'send_message'}),measured(final,15,120,3)]);
  const result=await reconcileSession({...opts,sessionId:main,expectedCount:1});
  assert.ok(result.matched);
  assert.deepEqual(events.filter(e=>e.kind==='usage'),[
    {kind:'usage',id:'M1',usage:{total:138,input:135,cached:120,output:3,partial:true}}
  ]);
});
