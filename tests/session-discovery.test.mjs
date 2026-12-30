import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {zstdCompressSync} from 'node:zlib';
import {projectKey} from '../bridge/src/usage.js';
import {discoverSession} from '../host/session-discovery.mjs';

function fixture(t,lead){
  const home=mkdtempSync(join(tmpdir(),'hivanto-session-'));
  t.after(()=>rmSync(home,{recursive:true,force:true,maxRetries:3}));
  const root=join(home,'repo'),brain=join(home,'brain'),now=new Date();
  const opts={lead,root,home,brain,start:+now,id:randomUUID()};
  function save(key,data,tool='swarm_start',child=false){
    const text=JSON.stringify(data);
    let folder,file,rows;
    if(lead==='codex'){
      folder=join(home,'sessions',String(now.getFullYear()),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0'));
      file='rollout-'+key+'.jsonl';
      rows=[{type:'session_meta',payload:{id:key,cwd:join(root,'src'),parent_thread_id:child?randomUUID():undefined}},
        {type:'event_msg',payload:{type:'item_completed',thread_id:key,item:{type:'McpToolCall',server:'hivanto',
          tool,status:'completed',result:{content:[{type:'text',text}]}}}}];
    }else if(lead==='deepseek'){
      const cwd=join(root,'src');
      folder=join(home,'sessions',projectKey(cwd),key);
      file='session.v4.jsonl.zstd';
      rows=[{type:'session',id:key,cwd,version:4,origin:child?'subagent':undefined},
        {type:'tool/call',time:+now,seq:1,data:{callId:'test',name:'mcp__hivanto__'+tool}},
        {type:'tool/result',time:+now,seq:2,data:{message:{source:{callId:'test'},content:[{type:'text',text}]}}}];
    }else{
      folder=join(brain,key,'.system_generated','logs');
      file='transcript.jsonl';
      rows=[{step_index:0,type:child?'SYSTEM_MESSAGE':'USER_INPUT',source:child?'SYSTEM_SDK':'USER_EXPLICIT'},
        {type:'PLANNER_RESPONSE',step_index:1,status:'DONE',source:'MODEL',tool_calls:[{name:'mcp_hivanto_'+tool}]},
        {type:'GENERIC',step_index:2,status:'DONE',source:'MODEL',content:text}];
    }
    mkdirSync(folder,{recursive:true});
    const buf=Buffer.from(rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
    writeFileSync(join(folder,file),lead==='deepseek'?zstdCompressSync(buf):buf);
  }
  return {opts,save};
}
for(const lead of ['codex','deepseek','antigravity']){
  test(lead+' resolves independent starts in one conversation, never via a different receipt or project',async t=>{
    const {opts,save}=fixture(t,lead);
    const main=randomUUID(),other=randomUUID();
    for(const mode of ['solo','native','federated','homogeneous']){
      const id=randomUUID(),request={...opts,id,mode},data={lead,id,project:opts.root,mode,status:'running'};
      save(randomUUID(),data,'swarm_status');
      save(randomUUID(),{...data,project:join(opts.root,'other')});
      save(randomUUID(),{...data,lead:'wrong'});
      save(randomUUID(),data,'swarm_start',true);
      assert.equal(await discoverSession(request),undefined);
      save(main,data);
      assert.equal(await discoverSession(request),main);
      const second={...request,id:randomUUID()};
      save(other,{...data,id:second.id});
      assert.equal(await discoverSession(second),other);
    }
  });
  test(lead+' pairs exact context/explore receipts with their issued nonce and project',async t=>{
    const {opts,save}=fixture(t,lead);
    for(const tool of ['swarm_context','swarm_explore']){
      const id=randomUUID(),main=randomUUID(),request={...opts,tool,id},data={lead,contextKey:id,project:opts.root};
      save(randomUUID(),data);
      save(randomUUID(),{...data,project:join(opts.root,'other')},tool);
      save(randomUUID(),{...data,contextKey:randomUUID()},tool);
      assert.equal(await discoverSession(request),undefined);
      save(main,data,tool);
      assert.equal(await discoverSession(request),main);
    }
  });
}
