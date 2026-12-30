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
  const ticket=item({type:'McpToolCall',server:'hivanto',tool:'swarm_start',status:'completed',result:{content:[{text:JSON.stringify({id})}]}});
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
