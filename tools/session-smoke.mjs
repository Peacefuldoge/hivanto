/**
 * Opt-in real-client check. Each provider runs three turns in one conversation
 * and a fourth in a fresh conversation. Only synthetic solo tasks are requested.
 * Uses existing logins and quota. Clients retain their native conversation logs.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {binding,harnesses} from '../host/native.mjs';
import {providers,load} from '../host/providers.mjs';

const [flag,...requested]=process.argv.slice(2);
if(flag!=='--live'||requested.some(name=>!harnesses.includes(name))||new Set(requested).size!==requested.length)
  throw Error('Consumes model quota. Use node tools/session-smoke.mjs --live [codex] [antigravity] [deepseek]');
const rt=await providers();
const {launch}=await load('process');
const {runAcp}=await load('acp');
const root=fileURLToPath(new URL('../.swarm-local/',import.meta.url));
mkdirSync(root,{recursive:true});
const cwd=realpathSync.native(mkdtempSync(join(root,'session-smoke-')));
execFileSync('git',['init','--quiet'],{cwd,windowsHide:true});
const entry=fileURLToPath(new URL('../host/native.mjs',import.meta.url));
const tools=['swarm_context','swarm_start','swarm_observe'];
const env=['PATH','SystemRoot','USERPROFILE','LOCALAPPDATA','APPDATA','TEMP','TMP','HOME','DSH_HOME','CODEX_HOME']
  .filter(name=>process.env[name]).map(name=>({name,value:process.env[name]}));
const hash=id=>createHash('sha256').update(id).digest('hex').slice(0,24);
const summaries=['3+4=7','7+2=9','1+2=3','2+3=5'];
const prompts=['3+4','7+2','1+2','2+3'].map((expr,n)=>
  'This is a new solo Hivantoji workbench test task. Use only the hivantoji MCP server. '+
  'This headless test runs with --no-open. autoOpen disabled is expected. No UI is needed. '+
  'Call swarm_context({}) once. Then call swarm_start once with mode "solo", goal "Session test '+(n+1)+
  ' '+expr+'", contextKey copied from swarm_context. '+
  (n===1?'I explicitly request inheritance from the previous batch. Include inherit:true in swarm_start. ':'Omit the inherit field. ')+
  'Compute '+expr+
  ' mentally. You must finish the running batch by calling swarm_observe({"id":"<replace with returned run id>","status":"done","summary":"'+summaries[n]+
  '"}). No other tools, workers, file access or browsing. Use the id internally in swarm_observe. Only after swarm_observe succeeds, reply OK.');
const log=(lead,...parts)=>console.log(lead,...parts);

async function codex(provider,args,prompt,resume){
  const flags=['exec','--ignore-user-config','--sandbox','read-only',...(resume?[]:['--no-subagents']),'--json','--effort','low',
    '-c','mcp_servers.hivantoji.command='+JSON.stringify(process.execPath),
    '-c','mcp_servers.hivantoji.args='+JSON.stringify(args),
    '-c','mcp_servers.hivantoji.enabled_tools='+JSON.stringify(tools),
    ...tools.flatMap(name=>['-c','mcp_servers.hivantoji.tools.'+name+'.approval_mode="approve"']),
    ...(resume?['resume',resume]:[]),prompt];
  const child=launch(provider.command,flags,cwd,{standaloneCodex:true});
  let id;
  const timer=setTimeout(()=>void child.dispose(),150000);
  try{
    child.proc.stdin.end();
    createInterface({input:child.proc.stdout}).on('line',line=>{
      let event;
      try{event=JSON.parse(line);}catch{return;}
      if(event.type==='thread.started')id=event.thread_id;
      const item=event.item;
      if(event.type==='item.completed'&&item?.type==='mcp_tool_call'&&tools.includes(item.tool))
        log(provider.id,item.tool,item.status);
    });
    const {code}=await child.closed;
    if(code!==0||!id){
      const issue=child.diagnostic().match(/unknown (?:field|option)|not trusted|failed to start|permission denied|invalid value|unexpected argument|not logged in|timed out/i);
      log('codex','exit',code,issue?.[0]||'no thread');
      throw Error('Codex exec failed');
    }
    if(resume)assert.ok(id===resume,'Codex thread changed on resume');
    return id;
  }finally{
    clearTimeout(timer);
    await child.dispose();
  }
}

async function acp(provider,args,turns,onTurn){
  let id,index=0;
  const match=title=>title?.match(/^(?:MCP Tool |mcp__hivantoji__)(swarm_context|swarm_start|swarm_observe)$/)?.[1];
  await runAcp({
    provider,cwd,workspace:'project',signal:AbortSignal.timeout(turns.length*150000),
    model:provider.id==='deepseek'?process.env.SWARM_DSH_MODEL||'["deepseek-account","deepseek-flash"]':undefined,
    mcpServers:[{name:'hivantoji',command:process.execPath,args,env}],
    approve:async req=>!req.truncated&&!!match(req.title),
    onTool:u=>{if(match(u.title))log(provider.id,match(u.title),u.status);},
    session:sid=>{id=sid;},event(){},write(){},
    prompt:turns[0],next:async()=>{await onTurn(id); return turns[++index];}
  });
}

function read(file){
  if(!existsSync(file))return [];
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    db.exec('PRAGMA busy_timeout=2500');
    return db.prepare('SELECT data FROM tasks ORDER BY rowid').all().map(row=>JSON.parse(row.data));
  }finally{db.close();}
}

async function check(lead){
  let provider=rt.client(lead);
  assert.ok(provider?.available,'Client unavailable');
  if(lead==='antigravity')provider={...provider,args:[...provider.args,'--include-default-customizations=false']};
  const flags=[lead,'--root',cwd,'--unified','--no-open',...(lead==='antigravity'?['--registered']:[])];
  const args=[entry,...flags];
  const {file}=binding(flags);
  let first,count=0;
  const onTurn=async id=>{
    assert.ok(id,'Missing native ID');
    count++;
    let rows;
    for(let i=0;i<25;i++){
      rows=read(file);
      if(rows.length>=count&&rows.at(-1).run.sessionId)break;
      await sleep(200);
    }
    assert.equal(rows.length,count,'Unexpected number of Hivantoji runs');
    const {run,handover}=rows.at(-1);
    assert.ok(handover?.replace(/\s+/g,'').includes(summaries[count-1]),'Missing handover summary');
    assert.equal(run.status,'done');
    assert.equal(run.mode,'solo');
    assert.match(run.projectId,/^[a-f0-9]{24}$/);
    assert.ok(run.sessionId===lead+':'+hash(id),'Bound session differs from real client ID');
    if(count===1)first=run;
    assert.equal(run.projectId,first.projectId);
    if(count===2||count===3){
      assert.equal(run.sessionId,first.sessionId);
      assert.equal(run.previousRunId,rows[count-2].run.id);
      if(count===2)assert.equal(run.inheritedFrom,first.id);
      else assert.ok(!run.inheritedFrom,'Implicit inheritance must be disabled');
    }else{
      assert.ok(!run.previousRunId&&!run.inheritedFrom,'Fresh session inherited history');
      if(count===4)assert.notEqual(run.sessionId,first.sessionId);
    }
    log(lead,'turn',count,'run',run.id.slice(0,8),'verified');
  };
  for(const turns of [prompts.slice(0,3),prompts.slice(3)]){
    if(lead==='codex'){
      let id;
      for(const prompt of turns){
        id=await codex(provider,args,prompt,id);
        await onTurn(id);
      }
    }else await acp(provider,args,lead==='antigravity'?turns.map(p=>p+' Include project '+JSON.stringify(cwd)+' as an extra field in ALL three tool calls.'):turns,onTurn);
  }
  assert.equal(count,4);
  return first.projectId;
}

const results=await Promise.allSettled((requested.length?requested:harnesses).map(async lead=>{
  try{return await check(lead);}
  catch(e){
    if(e instanceof assert.AssertionError)log(lead,e.message);
    else log(lead,'client failed',e.code||e.name);
    throw e;
  }
}));
if(results.some(r=>r.status==='rejected'))process.exitCode=1;
else{
  assert.equal(new Set(results.map(r=>r.value)).size,1,'Providers disagree on the project');
  console.log('Session verification passed across',results.length,'provider(s)');
}
