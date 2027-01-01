import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {mkdirSync,writeFileSync,appendFileSync,readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {manageProject} from '../host/projects.mjs';

test('registered MCP: projectless receipt, live side panel, pending move, new project, same thread',{timeout:30000},async t=>{
  const home=process.env.HIVANTOJI_HOME,native=randomUUID(),client=join(home,'outside'),target=join(home,'repo');
  for(const p of [client,target])mkdirSync(p);
  await manageProject(['open',target],async()=>({}));
  const time=new Date(),folder=join(home,'sessions',String(time.getFullYear()),String(time.getMonth()+1).padStart(2,'0'),String(time.getDate()).padStart(2,'0'));
  mkdirSync(folder,{recursive:true});
  const file=join(folder,'rollout-'+native+'.jsonl');
  writeFileSync(file,JSON.stringify({type:'session_meta',payload:{id:native,cwd:client}})+'\n');
  const db=new DatabaseSync(join(home,'.codex-global-state.sqlite'));
  t.after(()=>db.close());
  db.exec('CREATE TABLE settings(scope TEXT,key TEXT PRIMARY KEY,value TEXT)');
  const move=(cwd,next)=>db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?,?)')
    .run('electron-owner-atoms:test','thread-workspace-state-v1:'+native,JSON.stringify({applied:{cwd},pending:next?{cwd:next}:null}));
  const proc=spawn(process.execPath,['host/native.mjs','codex','--registered','--projects','--schema','2.3.0'],
    {env:{...process.env,CODEX_HOME:home,SWARM_DB:join(home,'tasks.sqlite')},windowsHide:true});
  t.after(()=>proc.kill());
  const replies=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
  let id=0;
  const send=data=>proc.stdin.write(JSON.stringify({jsonrpc:'2.0',...data})+'\n');
  async function request(method,params){
    send({id:++id,method,params});
    const msg=JSON.parse((await replies.next()).value);
    assert.equal(msg.id,id);
    assert.ok(msg.result,JSON.stringify(msg.error));
    return msg.result;
  }
  async function call(tool,args){
    const result=await request('tools/call',{name:tool,arguments:args});
    assert.ok(!result.isError,result.content[0].text);
    appendFileSync(file,JSON.stringify({type:'event_msg',payload:{type:'item_completed',thread_id:native,
      item:{type:'McpToolCall',tool,server:'hivantoji',status:'completed',result}}})+'\n');
    return JSON.parse(result.content[0].text);
  }
  async function open(space,project){
    const receipt=await call('swarm_context',{space,project});
    return call('swarm_space',{action:'resolve',contextKey:receipt.contextKey});
  }
  await request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'offline',version:'1'}});
  send({method:'notifications/initialized'});
  assert.ok((await request('tools/list',{})).tools.some(t=>t.name==='swarm_space'));
  const start=await open('outside',client);
  assert.equal(start.space.temporary,false);
  const {spaceKey,contextKey}=start;
  const run=await call('swarm_start',{spaceKey,contextKey,mode:'solo',goal:'local test'});
  assert.equal(run.watch?.active,true);
  assert.equal(run.watch.delivery,undefined);
  assert.equal(run.watch.dot,undefined);
  const panel=async()=>await (await fetch(run.sideUrl+'snapshot')).json();
  assert.equal((await panel()).space.phase,'FREE');
  move(client,target);
  assert.equal((await panel()).space.phase,'PENDING');
  const output=await call('swarm_space',{spaceKey,action:'write',id:run.id,file:'report.txt',text:'delivered'});
  assert.equal(readFileSync(join(start.project,output.file),'utf8'),'delivered');
  await call('swarm_observe',{spaceKey,id:run.id,status:'done'});
  move(target);
  assert.equal((await panel()).space.phase,'CHANGED');
  const after=await open('auto',target);
  assert.equal(after.project,target);
  assert.equal(after.space.spaceId,start.space.spaceId);
  assert.equal(after.space.phase,'PROJECT');
  const next=await call('swarm_start',{spaceKey:after.spaceKey,contextKey:after.contextKey,mode:'solo',watch:false,goal:'without watch'});
  assert.equal(next.watch,undefined);
  await call('swarm_observe',{spaceKey:after.spaceKey,id:next.id,status:'done'});
});
