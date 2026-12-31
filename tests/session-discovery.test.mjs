import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {zstdCompressSync} from 'node:zlib';
import {projectKey} from '../bridge/src/usage.js';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {sessionKey,projectId} from '../host/sessions.mjs';
import {scanHistory} from '../host/history-scan.mjs';
import {historyIndex} from '../host/history-index.mjs';
import {readFileSync} from 'node:fs';
import {discoverSession} from '../host/session-discovery.mjs';

function fixture(t,lead){
  const home=mkdtempSync(join(tmpdir(),'hivantoji-session-'));
  t.after(()=>rmSync(home,{recursive:true,force:true,maxRetries:3}));
  const root=join(home,'repo'),brain=join(home,'antigravity','brain'),now=new Date();
  const opts={lead,root,home,brain,start:+now,id:randomUUID()};
  function save(key,data,tool='swarm_start',child=false,seeded=false){
    const text=JSON.stringify(data);
    let folder,file,rows;
    if(lead==='codex'){
      folder=join(home,'sessions',String(now.getFullYear()),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0'));
      file='rollout-'+key+'.jsonl';
      rows=[{type:'session_meta',payload:{id:key,cwd:join(root,'src'),parent_thread_id:child?randomUUID():undefined}},
        {type:'event_msg',payload:{type:'item_completed',thread_id:key,item:{type:'McpToolCall',server:'hivantoji',
          tool,status:'completed',result:{content:[{type:'text',text}]}}}}];
    }else if(lead==='deepseek'){
      const cwd=join(root,'src');
      folder=join(home,'sessions',projectKey(cwd),key);
      file='session.v4.jsonl.zstd';
      rows=[{type:'session',id:key,cwd,version:4,origin:child?'subagent':undefined},
        {type:'tool/call',time:+now,seq:1,data:{callId:'test',name:'mcp__hivantoji__'+tool}},
        {type:'tool/result',time:+now,seq:2,data:{message:{source:{callId:'test'},content:[{type:'text',text}]}}}];
    }else{
      folder=join(brain,key,'.system_generated','logs');
      file='transcript.jsonl';
      rows=[{step_index:0,type:child?'SYSTEM_MESSAGE':'USER_INPUT',source:child?'SYSTEM_SDK':'USER_EXPLICIT'},
        {type:'PLANNER_RESPONSE',step_index:1,status:'DONE',source:'MODEL',tool_calls:[{name:'mcp_hivantoji_'+tool}]},
        {type:'GENERIC',step_index:2,status:'DONE',source:'MODEL',content:text}];
    }
    if(lead==='deepseek'){
      rows[0].isSeeded=seeded;
      rows.push({type:'session/title',seq:3,time:+now,data:{title:'Sample',source:{kind:'provider'}}},
        {type:'session/end-seed',seq:4,time:+now,data:{}});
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

for(const lead of ['codex','deepseek','antigravity']){
  test(lead+' history uses verified unique starts, never workers, seeds, other roots or names',async t=>{
    const {opts:{root,id,home},save}=fixture(t,lead);
    const key=randomUUID(),row={id,lead,mode:'native'},receipt={...row,project:root,status:'running'};
    const homes={codex:home,deepseek:home,gemini:home};
    const run=()=>scanHistory({root,rows:[row],homes,titles:true});
    save(randomUUID(),receipt,'swarm_start',true);
    save(randomUUID(),{...receipt,mode:'solo'});
    save(randomUUID(),{...receipt,project:home});
    if(lead==='deepseek')save(randomUUID(),receipt,'swarm_start',false,true);
    assert.deepEqual((await run()).links,{});
    save(key,receipt);
    if(lead==='codex'){
      for(let i=0;i<50;i++)save(randomUUID(),{...receipt,id:randomUUID()});
      writeFileSync(join(home,'session_index.jsonl'),['Earlier','Sample'].map(thread_name=>JSON.stringify({id:key,thread_name})).join('\n'));
    }else if(lead==='antigravity'){
      const db=new DatabaseSync(join(home,'antigravity','conversation_summaries.db'));
      db.exec('CREATE TABLE conversation_summaries(conversation_id,title,workspace_uris,nesting_depth)');
      db.prepare('INSERT INTO conversation_summaries VALUES(?,?,?,0)').run(key,'Sample',JSON.stringify([pathToFileURL(root).href]));
      db.close();
    }
    const sid=sessionKey(lead,key);
    const result=await run();
    assert.equal(result.links[id],sid);
    assert.equal(result.names[sid],'Sample');
    assert.ok(!JSON.stringify(result).includes(key));
    assert.deepEqual((await scanHistory({root,rows:[row],homes})).names,{});
    save(randomUUID(),receipt);
    const conflict=await run();
    assert.equal(conflict.links[id],'ambiguous');
    assert.deepEqual(conflict.names,{});
  });
}
test('workspace projects history and aliases across restarts without storing native names, ids or inheritance',async t=>{
  const {opts:{root,id,home,lead},save}=fixture(t,'codex');
  const key=randomUUID(),row={lead,id,status:'done',mode:'solo',start:10,end:50};
  const sid=sessionKey(lead,key),stored={...row,id:randomUUID(),sessionId:sid};
  save(key,{...row,project:root});
  const rename=thread_name=>writeFileSync(join(home,'session_index.jsonl'),JSON.stringify({id:key,thread_name}));
  rename('Native private title');
  const rows=()=>[{...stored},{...row}];
  let wake;
  const open=()=>historyIndex(home,root,()=>{if(!index.status().busy)wake?.();},{homes:{codex:home}});
  let index=open();
  const wait=()=>new Promise(resolve=>{wake=resolve;});
  assert.equal(index.projectRows(rows())[1].sessionId,undefined);
  await wait();
  const first=index.projectRows(rows())[1];
  assert.equal(first.sessionId,sid);
  assert.equal(first.sessionStats.batches,2);
  assert.equal(first.nativeTitle,undefined);
  assert.ok(first.recovered&&!first.previousRunId&&!first.inheritedFrom);
  assert.equal(index.configure({action:'alias',id:randomUUID(),value:'bad'},rows()),undefined);
  index.configure({action:'titles',value:true},rows());
  await wait();
  assert.equal(index.projectRows(rows())[1].nativeTitle,'Native private title');
  index.configure({action:'alias',id,value:'Nickname'},rows());
  await index.close();
  const data=readFileSync(join(home,'workspace-'+projectId(root)+'.json'),'utf8');
  assert.ok(!data.includes(key)&&!data.includes('Native private title'));
  rename('Renamed');
  index=open();
  assert.equal(index.projectRows(rows())[1].alias,'Nickname');
  await wait();
  assert.equal(index.projectRows(rows())[1].nativeTitle,'Renamed');
  index.configure({action:'titles',value:false},rows());
  assert.equal(index.projectRows(rows())[1].nativeTitle,undefined);
  assert.equal(index.projectRows(rows())[0].alias,'Nickname');
  await index.close();
});
