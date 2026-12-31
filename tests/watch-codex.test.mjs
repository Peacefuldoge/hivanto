import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,appendFileSync,rmSync,utimesSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createWatcher} from '../host/watch-codex.mjs';
import {controls} from '../host/native.mjs';
import {visual} from '../host/progress.mjs';

test('Codex binds exact start receipt, ignores inherited transcripts and follows child delivery to the end',async t=>{
  const home=mkdtempSync(join(tmpdir(),'watch-test-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const now=new Date(),start=+now,root=home,id=randomUUID(),thread=randomUUID(),child=randomUUID();
  const dir=join(home,'sessions',String(now.getFullYear()),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0'));
  mkdirSync(dir,{recursive:true});
  const file=key=>join(dir,'rollout-'+key+'.jsonl');
  const row=(type,payload)=>JSON.stringify({timestamp:now,type,payload})+'\n';
  const item=(data)=>row('event_msg',{type:'item_completed',turn_id:'t',thread_id:thread,item:data});
  const spawn=item({type:'SubAgentActivity',agent_path:'/root/c',agent_thread_id:child,kind:'started'});
  const msg=(author,recipient,kind)=>row('response_item',{type:'agent_message',id:kind,author,recipient,content:[{text:'Message Type: '+kind+'\nTask name: '+recipient+'\nSender: '+author+'\nPayload: secret'}]});
  const ticket=item({type:'McpToolCall',server:'hivantoji',tool:'swarm_start',status:'completed',result:{content:[{text:JSON.stringify({id})}]}});
  writeFileSync(file(thread),row('session_meta',{id:thread,cwd:root})+spawn+ticket.slice(0,-1));
  writeFileSync(file(child),row('session_meta',{id:child,cwd:root,parent_thread_id:thread,agent_path:'/root/c'})+ticket+msg('/root','/root/c','NEW_TASK')+msg('/root','/root/c','MESSAGE'));
  const seen=[],watch=createWatcher({root,id,home,start,emit:e=>seen.push(e)});
  assert.equal((await watch.poll()).bound,false);
  appendFileSync(file(thread),'\n'+spawn+msg('/root/c','/root','FINAL_ANSWER'));
  utimesSync(file(thread),new Date(0),new Date(0));
  const active=createWatcher({root,id,home,start,emit:e=>seen.push(e)});
  assert.equal((await active.poll()).bound,true);
  appendFileSync(file(thread),row('event_msg',{type:'task_complete',turn_id:'t'}));
  assert.equal((await active.poll()).done,true);
  assert.equal(seen.filter(e=>e.kind==='message').length,2);
  assert.equal(seen.filter(e=>e.kind==='done').length,1);
  assert.equal(seen.filter(e=>e.kind==='spawn').length,1);
  assert.doesNotMatch(JSON.stringify(seen),/secret|root\/c/);
});
test('native defaults to automatic foreground monitoring, never needs manual reports',async t=>{
  let cycle=0;
  const api=await controls({file:':memory:',root:process.cwd(),lead:'codex',max:2},{
    list:[],scrub:String,createWatcher({emit}){return {async poll(){
      if(!cycle++){emit({kind:'spawn',id:'M1'});return {bound:true};}
      emit({kind:'done',id:'M1'});
      emit({kind:'resume',id:'M1'});
      emit({kind:'done',id:'M1'});
      return {bound:true,done:true};
    }};}
  });
  t.after(()=>api.close());
  const result=await api.start({goal:'原生蜂群'});
  assert.equal(result.driver,'conversation');
  await assert.rejects(api.observe({id:result.id,status:'done'}));
  const deadline=Date.now()+4000;
  let latest;
  do{await new Promise(res=>setTimeout(res,80));latest=await api.status();}while(latest.status==='running'&&Date.now()<deadline);
  assert.equal(latest.status,'done');
  assert.equal(latest.capture,'closed');
  assert.deepEqual(latest.members.map(m=>[m.status,m.sent,m.received]),[['done',1,0],['done',0,1]]);
  assert.equal(latest.traffic.directions,1);
  assert.equal(latest.traffic.reciprocal,0);
  assert.equal(latest[visual].events.filter(e=>e.kind==='resume').length,1);
  assert.ok(latest[visual].events.every(e=>e.source==='native'));
});

test('Codex foreground totals exclude pre-receipt history, repeats and inherited child records',async t=>{
  const home=mkdtempSync(join(tmpdir(),'watch-usage-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const now=new Date(),start=+now,root=home,id=randomUUID(),thread=randomUUID(),child=randomUUID();
  const dir=join(home,'sessions',String(now.getFullYear()),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0'));
  mkdirSync(dir,{recursive:true});
  const file=key=>join(dir,'rollout-'+key+'.jsonl');
  const row=(type,payload)=>JSON.stringify({timestamp:now,type,payload})+'\n';
  const item=data=>row('event_msg',{type:'item_completed',turn_id:'t',thread_id:thread,item:data});
  const receipt=item({type:'McpToolCall',server:'hivantoji',tool:'swarm_start',status:'completed',
    result:{structuredContent:{card:{run:{id}}}}});
  const tokens=(n,extra={})=>row('event_msg',{type:'token_count',info:{
    total_token_usage:{total_tokens:100*n,input_tokens:90*n,output_tokens:10*n,cached_input_tokens:50*n,
      reasoning_output_tokens:4*n},last_token_usage:{total_tokens:100},model_context_window:512
  },rate_limits:{plan_type:'private'},...extra});
  writeFileSync(file(thread),row('session_meta',{id:thread,cwd:home})+tokens(14)+receipt+
    item({type:'SubAgentActivity',agent_path:'/root/worker',agent_thread_id:child,kind:'started'})+
    tokens(15)+tokens(15)+tokens(16)+tokens(999,{turn_id:'wrong'}));
  writeFileSync(file(child),row('session_meta',{id:child,cwd:home,parent_thread_id:thread,agent_path:'/root/worker'})+
    tokens(99)+row('response_item',{type:'agent_message',author:'/root',recipient:'/root/worker',
      content:[{text:'Message Type: NEW_TASK\nTask name: /root/worker\nSender: /root\nPayload: secret'}]})+tokens(1));
  const events=[],watch=createWatcher({root,id,start,home,emit:e=>events.push(e)});
  assert.equal((await watch.poll()).bound,true);
  appendFileSync(file(thread),tokens(16)+tokens(15));
  appendFileSync(file(child),tokens(1));
  await watch.poll();
  const expected=(id,n)=>({kind:'usage',id,usage:{total:100*n,input:90*n,output:10*n,cached:50*n,reasoning:4*n,
    used:100,size:512,estimated:true}});
  assert.deepEqual(events.filter(e=>e.kind==='usage'),[expected('lead',2),expected('M1',1)]);
  appendFileSync(file(thread),tokens(17)+row('event_msg',{type:'task_complete',turn_id:'t'})+tokens(999));
  assert.equal((await watch.poll()).done,true);
  assert.deepEqual(events.at(-1),expected('lead',3));
  assert.doesNotMatch(JSON.stringify(events),/secret|private|root\/worker/);
});

test('native Codex telemetry belongs only to registered child threads',async()=>{
  const {nativeEvents}=await import('../host/native-events.mjs');
  const events=[];
  const native=nativeEvents({provider:'codex',limit:1,emit:e=>events.push(e)});
  const data={total:{totalTokens:15,inputTokens:12,outputTokens:3},last:{totalTokens:15},modelContextWindow:512};
  native.usage('foreign',data);
  native.item({type:'subAgentActivity',kind:'started',agentThreadId:'private',agentPath:'/root/a'},'root','root');
  native.usage('private',data);
  native.usage('private',{total:{totalTokens:1}});
  assert.deepEqual(events,[{kind:'spawn',id:'M1',parent:'lead'},{kind:'usage',id:'M1',
    usage:{total:15,input:12,output:3,used:15,size:512,estimated:true}}]);
});
