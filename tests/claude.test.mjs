import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {providers} from '../host/providers.mjs';
import {runNative} from '../host/native-run.mjs';
import {configure,doctor,validate} from '../host/settings.mjs';
import {claudeConfig,claudeEntry,connection} from '../host/chat.mjs';
import {binding} from '../host/native.mjs';
import {chooseMode,policy} from '../host/modes.mjs';
import {lightSelection} from '../host/routing.mjs';
import {sessionKey} from '../host/sessions.mjs';
import {discoverSession} from '../host/session-discovery.mjs';
import {scanHistory} from '../host/history-scan.mjs';
import {readChatStream} from '../host/chat-stream.mjs';
import {createWatcher} from '../host/watch-claude.mjs';
import {claudeClient,settings} from '../bridge/src/config.js';
import {normalizeQuota,quotaClients} from '../host/quota.mjs';
import {checkPlan} from '../bridge/src/plan.js';
import {claudeArgs,runClaude} from '../bridge/src/claude.js';
import {Engine} from '../bridge/src/engine.js';

const home=process.env.HIVANTOJI_HOME,cli=join(home,'claude fixture.mjs'),profile=join(home,'claude profile');
copyFileSync(new URL('./claude-fixture.mjs',import.meta.url),cli);
Object.assign(process.env,{SWARM_CODEX:process.execPath,SWARM_BRIDGE_CONFIG:'',SWARM_CLAUDE:cli,CLAUDE_CONFIG_DIR:profile,CLAUDECODE:'1'});
const rt=await providers();
const spec={id:'claude',model:'demo/pro',effort:'high'};
const timeout=()=>AbortSignal.timeout(10000);
const temp=()=>mkdtempSync(join(home,'claude-'));

test('Claude Code lists models without account details and streams a restricted multi-turn chat',async t=>{
  assert.deepEqual([rt.client('claude').command,rt.client('claude').args],[process.execPath,[cli]]);
  const catalog=await rt.probe('claude');
  assert.deepEqual([catalog.models,catalog.model,catalog.efforts],[['default','demo/pro'],'default',['low']]);
  assert.doesNotMatch(JSON.stringify(catalog),/PRIVATE/);
  await assert.rejects(rt.probe('claude','unknown'),/下线/);
  assert.deepEqual((await rt.probe('claude',spec.model)).efforts,['low','high']);
  const text=[],usage=[],sessions=[];
  const chat=rt.open(spec,sid=>sessions.push(sid),false,u=>usage.push(u),{textOnly:true,onDelta:chunk=>text.push(chunk)});
  t.after(()=>chat.close());
  assert.equal(await chat.ask('first',timeout()),'demo/pro high true 1 first');
  assert.equal(await chat.ask('second',timeout()),'demo/pro high true 2 second');
  assert.equal(sessions.length,1);
  assert.deepEqual(text,['demo/pro high true 1 ','first','demo/pro high true 2 ','second']);
  assert.deepEqual(usage.map(({input,output,cached,total,used,size})=>[input,output,cached,total,used,size]),
    [[124,11,20,135,135,8192],[248,22,40,270,135,8192]]);
  await assert.rejects(chat.ask('empty',timeout()),/未返回结果/);
  const code=rt.open(spec,()=>{},true);
  t.after(()=>code.close());
  assert.equal(JSON.parse(await code.ask('code',timeout())).files['a.js'],'const password = 3;');
});

test('Claude Code failures never count as answers and cancellation ends the turn',async()=>{
  await rt.probe('claude',spec.model);
  for(const [prompt,error] of [['login',/需要登录/],['forbidden',/403/],['refuse',/refusal/],['die',/已断开/],['/clear',/斜杠/],['quota-loop',/429|额度/]]){
    const chat=rt.open(spec,()=>{},false,undefined,{textOnly:true});
    await assert.rejects(chat.ask(prompt,timeout()),e=>error.test(e.message)&&!/SECRET/.test(e.message));
    await chat.close();
  }
  const stop=new AbortController();
  const chat=rt.open(spec,()=>{},false,undefined,{textOnly:true,onDelta:()=>stop.abort(Error('stopped'))});
  await assert.rejects(chat.ask('hang',AbortSignal.any([stop.signal,timeout()])),/stopped/);
  await chat.close();
});

test('Claude Code project jobs expose only the needed tools and wait for dashboard approval',async t=>{
  const tools=ctx=>{const a=claudeArgs(ctx);return [a[a.indexOf('--tools')+1],a[a.indexOf('--permission-mode')+1]];};
  assert.deepEqual(tools({workspace:'scratch'}),['','default']);
  assert.deepEqual(tools({workspace:'project',textOnly:true}),['','default']);
  assert.deepEqual(tools({workspace:'worktree',permission:'read-only'}),['Read,Glob,Grep','default']);
  assert.match(tools({workspace:'project',permission:'default'})[0],/Edit,Write/);
  assert.equal(tools({workspace:'worktree',permission:'accept-edits'})[1],'acceptEdits');
  assert.throws(()=>claudeArgs({workspace:'project',permission:'accept-edits'}),/独立工作树/);
  assert.equal(claudeArgs({workspace:'scratch',model:'default'}).includes('--model'),false);
  const config=settings({root:home}),plan={title:'mock',provider:'claude',prompt:'edit'};
  assert.throws(()=>checkPlan({...plan,workspace:'worktree',permission:'edit-test'},config.providers),/不支持/);
  assert.throws(()=>checkPlan({...plan,prompt:'/clear'},config.providers),/斜杠/);
  checkPlan({...plan,workspace:'worktree',permission:'read-only'},config.providers);
  const engine=new Engine({...config,demo:true,timeoutMs:8000});
  t.after(()=>engine.stop());
  const settle=async(prompt,allow)=>{
    const key=await engine.start({...plan,prompt});
    while(!engine.get(key).approvals.length){await new Promise(ok=>engine.once('change',ok));}
    const request=structuredClone(engine.get(key).approvals[0]);
    try{engine.approve(key,request.id,allow);}catch(e){request.refused=e.message;engine.approve(key,request.id,false);}
    await engine.wait(key,9000);
    return [request,engine.get(key)];
  };
  const [request,task]=await settle('edit',true);
  assert.match(request.detail,/a\.js/);
  assert.doesNotMatch(JSON.stringify(request),/PRIVATE/);
  assert.deepEqual([task.status,task.output],['succeeded','Edit allow']);
  assert.equal(task.usage.total,135);
  assert.doesNotMatch(JSON.stringify(engine.snapshot()),/PRIVATE/);
  assert.equal((await settle('edit',false))[1].output,'Edit deny');
  assert.equal((await settle('noinput',true))[1].output,'Read allow object');
  const [long,denied]=await settle('long',true);
  assert.ok(long.refused,'a truncated command cannot be approved');
  assert.equal(denied.output,'Bash deny');
});

test('Claude Code native work settles every authorized member before accepting the final answer',async()=>{
  const opts={lead:'claude',goal:'example',limit:1};
  await assert.rejects(runNative(rt,{...opts,nested:true},timeout(),()=>{}),/单层/);
  for(const goal of ['example','background','quiet']){
    const events=[];
    const out=await runNative(rt,{...opts,goal},timeout(),e=>events.push(e));
    assert.deepEqual(out,{result:'result',count:1,allDone:true,missing:0});
    assert.deepEqual(events.filter(e=>['spawn','done'].includes(e.kind)),[{kind:'spawn',id:'M1',parent:'lead'},{kind:'done',id:'M1'}]);
    assert.equal(events.find(e=>e.kind==='usage'&&e.id==='M1').usage.total,goal==='quiet'?136:135);
    assert.doesNotMatch(JSON.stringify(events),/PRIVATE|a1b2c3/);
  }
  assert.deepEqual(readdirSync(join(profile,'projects')),[],'member metadata of private sessions is cleared');
  await assert.rejects(runNative(rt,{...opts,goal:'foreign'},timeout(),()=>{}),/未授权/);
  await assert.rejects(runNative(rt,{...opts,goal:'failed'},timeout(),()=>{}),/未确认/);
  await assert.rejects(runNative(rt,{...opts,goal:'task-error'},timeout(),()=>{}),/没有收到 claude 原生子智能体的创建回执/);
  const args=claudeArgs({native:{},workspace:'scratch'});
  assert.equal(args[args.indexOf('--tools')+1],'Agent,Read');
  assert.equal(args[args.indexOf('--disallowedTools')+1],'Read(//**)');
});

test('registration uses the Claude CLI, keeps other servers and refuses a custom entry',async t=>{
  const log=()=>{try{return readFileSync(join(home,'claude-mcp.log'),'utf8').trim().split('\n');}catch{return [];}};
  mkdirSync(profile,{recursive:true});
  writeFileSync(claudeConfig(),JSON.stringify({marker:'keep',mcpServers:{other:{command:'other'}}}));
  const config=validate({clients:['claude'],env:{SWARM_CLAUDE:cli,CLAUDE_CONFIG_DIR:profile}});
  await configure(config,[]);
  await configure(config,[],true);
  assert.deepEqual(log(),['add'],'an identical registration is not repeated');
  const read=()=>JSON.parse(readFileSync(claudeConfig(),'utf8'));
  const first=read();
  assert.equal(first.marker,'keep');
  assert.deepEqual(first.mcpServers.other,{command:'other'});
  assert.deepEqual(first.mcpServers.hivantoji.args.slice(1,3),['mcp','claude']);
  assert.ok(first.mcpServers.hivantoji.args.includes('--registered'));
  assert.match(readFileSync(join(profile,'skills','hivantoji','SKILL.md'),'utf8'),/managed by hivantoji init/);
  await configure(config,['--max-members','2']);
  assert.deepEqual(log(),['add','remove','add']);
  const updated=read();
  await assert.rejects(configure(config,['--max-members','7']),/客户端退出/);
  assert.deepEqual(read(),updated,'a failed update restores the previous entry');
  const print=t.mock.method(console,'log',()=>{});
  await doctor(config,'fixture');
  assert.ok(print.mock.calls.some(({arguments:[m]})=>m.startsWith('claude · 已检测到')&&m.includes('已安装唤醒技能')));
  for(const text of ['{','[]','{"mcpServers":{"hivantoji":{"command":"other"}}}'])assert.throws(()=>claudeEntry(text,{}));
});

test('Claude is selected by name and joins cross-provider work after established clients',()=>{
  const config={lead:'codex',max:4},available=['claude','codex','deepseek','kimi'];
  assert.deepEqual(policy({goal:'实现功能'},config,available).workers,['deepseek','claude','kimi']);
  assert.equal(policy({goal:'交给 Claude Code 审查'},config,available).workers[0],'claude');
  assert.equal(policy({goal:'不要用 claude'},config,available).workers.includes('claude'),false);
  assert.equal(chooseMode({goal:'只用 Claude Code 的多个子智能体'},'claude'),'homogeneous');
});

test('automatic lighter models never cross a Claude gateway upstream',async()=>{
  const pick=async(models,model)=>(await lightSelection({validate(){},probe:async(id,wanted)=>({models,model:wanted||models[0],efforts:['low']})},
    {id:'claude',model,automatic:true})).model;
  assert.equal(await pick(['default','opus','haiku'],''),'haiku');
  assert.equal(await pick(['default','a/opus','b/claude-haiku-5-5','haiku'],'a/opus'),'a/opus');
  assert.equal(await pick(['default','a/opus','b/claude-haiku-5-5','haiku'],''),'default');
  assert.equal(await pick(['a/claude-opus-5-5','b/claude-haiku-5-5','a/claude-haiku-5-5'],''),'a/claude-haiku-5-5');
});

test('a registered Claude lead receives the complete launch receipt as text',{timeout:30000},async t=>{
  const project=temp();
  const git=(...args)=>execFileSync('git',['-C',project,'-c','user.name=Test','-c','user.email=test@example.invalid','-c','commit.gpgSign=false',...args]);
  git('init','-q');
  git('commit','-qm','base','--allow-empty');
  for(const lead of ['claude','codex']){
    const {command,args}=connection(binding([lead,'--allow-dir',project,'--no-open']));
    const proc=spawn(command,[...args,'--registered'],{windowsHide:true});
    t.after(()=>proc.kill());
    const replies=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
    let id=0;
    const request=async(method,params)=>{
      proc.stdin.write(JSON.stringify({id:++id,jsonrpc:'2.0',method,params})+'\n');
      return JSON.parse((await replies.next()).value).result;
    };
    await request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'offline',version:'1'}});
    proc.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    const call=async(name,input)=>{
      const out=await request('tools/call',{name:'swarm_'+name,arguments:input});
      assert.ok(!out.isError,out.content[0].text);
      return {...out,data:JSON.parse(out.content[0].text)};
    };
    const {contextKey}=(await call('context',{project})).data;
    const out=await call('start',{project,contextKey,goal:'说明',mode:'solo'});
    assert.equal(!!out.structuredContent,lead!=='claude');
    assert.deepEqual([out.data.lead,out.data.mode,out.data.project],[lead,'solo',project]);
    assert.ok(out.data.id&&out.data.action);
    await call('observe',{project,id:out.data.id,status:'done'});
    proc.stdin.end();
  }
});

const usage={input_tokens:94,cache_creation_input_tokens:10,cache_read_input_tokens:20,output_tokens:11};
function transcript({background=false,finished=true}={}){
  const root=temp(),claude=temp(),id=randomUUID(),native=randomUUID(),start=Date.now()-50,mode='native';
  const dir=join(claude,'projects',root.replace(/[^a-zA-Z0-9]/g,'-'));
  mkdirSync(join(dir,native,'subagents'),{recursive:true});
  const line=(row,i)=>JSON.stringify({sessionId:native,cwd:root,isSidechain:false,timestamp:new Date(start+i).toISOString(),...row});
  const user=(content,extra)=>({type:'user',message:{role:'user',content},...extra});
  const reply=(mid,stop_reason,...content)=>({type:'assistant',message:{id:mid,role:'assistant',content,stop_reason,usage}});
  const data=JSON.stringify({project:root,lead:'claude',mode,id});
  const notice='<task-notification>\n<task-id>worker</task-id>\n<status>completed</status>\n</task-notification>';
  const partialUsage={...usage,output_tokens:1};
  const rows=[
    {type:'custom-title',customTitle:'Fixture'},
    user('<command-name>/clear</command-name>'),
    user([{type:'text',text:'question'}]),
    {type:'assistant',message:{id:'a',role:'assistant',content:[{type:'thinking',thinking:'PRIVATE'}],stop_reason:null,usage:partialUsage}},
    reply('a','tool_use',{type:'tool_use',id:'c',name:'mcp__hivantoji__swarm_start',input:{}}),
    user([{type:'tool_result',tool_use_id:'c',content:[{type:'text',text:data}]}]),
    {type:'assistant',message:{id:'b',role:'assistant',content:[{type:'thinking',thinking:'PRIVATE'}],stop_reason:null,usage:partialUsage}},
    reply('b','tool_use',{type:'tool_use',id:'d',name:'Agent',input:{prompt:'PRIVATE'}}),
    user([{type:'tool_result',tool_use_id:'d',content:[{type:'text',text:'PRIVATE'}]}],
      {toolUseResult:{status:background?'async_launched':'completed',agentId:'worker'}}),
    ...(background?[reply('w','end_turn',{type:'text',text:'waiting'})]:[]),
    ...(background&&finished?[{type:'queue-operation',operation:'enqueue',content:notice}]:[]),
    ...(finished?[reply('e','end_turn',{type:'text',text:'answer'}),
      reply('f','tool_use',{type:'tool_use',id:'g',name:'Agent',input:{}}),
      user([{type:'tool_result',tool_use_id:'g',content:'later'}],{toolUseResult:{status:'completed',agentId:'other'}})]:[])
  ];
  const path=join(dir,native+'.jsonl');
  const save=()=>writeFileSync(path,rows.map(line).join('\n')+'\n');
  save();
  writeFileSync(join(dir,native,'subagents','agent-worker.jsonl'),line({...reply('m','end_turn',{type:'text',text:'PRIVATE'}),isSidechain:true},6)+'\n');
  writeFileSync(join(dir,native,'subagents','agent-worker.meta.json'),JSON.stringify({toolUseId:'d',spawnDepth:1,finished}));
  return {root,home:claude,id,lead:'claude',mode,start,native,rows,save};
}

test('Claude transcripts require a genuine receipt from the same project',async()=>{
  const opts=transcript(),{rows,save,root,native,id}=opts;
  const call=rows[4].message.content[0],receipt=rows[5].message.content[0];
  call.name='mcp__unrelated__swarm_start';
  rows[2].message.content[0].text=receipt.content[0].text;
  save();
  assert.equal(await discoverSession(opts),undefined);
  const context={...opts,tool:'swarm_context'};
  call.name='mcp__hivantoji__swarm_context';
  receipt.content[0].text=JSON.stringify({lead:'claude',project:root,contextKey:id});
  receipt.is_error=true;
  save();
  assert.equal(await discoverSession(context),undefined);
  receipt.is_error=false;
  rows[5].forkedFrom={sessionId:'x'};
  save();
  assert.equal(await discoverSession(context),undefined);
  delete rows[5].forkedFrom;
  save();
  assert.equal(await discoverSession(context),native);
  // Distinct paths may share a folder name. Only the recorded cwd decides.
  for(const r of rows)r.cwd=root+'-other';
  save();
  const receiptOf={root,id,lead:'claude',tool:'swarm_context'};
  assert.equal(createWatcher({...opts,emit(){},receipt:receiptOf}).discover(),undefined);
});

for(const background of [false,true])
  test('Claude '+(background?'background':'foreground')+' members are observed for one turn without private text',async()=>{
    const opts=transcript({background}),{native,home:claude,root,id,mode}=opts;
    const homes={claude},chatId=sessionKey('claude',native),rows=[{lead:'claude',id,mode}];
    const index=await scanHistory({homes,root,rows,titles:true});
    assert.equal(index.links[id],chatId);
    assert.equal(index.names[chatId],'Fixture');
    const stream=await readChatStream({homes,root,chatId,batches:[{lead:'claude',id,mode,sessionId:chatId}]});
    assert.equal(stream.source,'native-log');
    assert.deepEqual(stream.items.filter(x=>x.kind==='message').map(x=>[x.role,x.text]),
      [['user','question'],...(background?[['assistant','waiting']]:[]),['assistant','answer']]);
    const events=[],watch=createWatcher({...opts,emit:e=>events.push(e),expectedSession:chatId});
    assert.equal((await watch.poll()).done,true);
    await watch.poll();
    assert.deepEqual(events.filter(e=>e.kind!=='usage'),[{kind:'spawn',id:'M1',parent:'lead'},{kind:'done',id:'M1'}]);
    assert.equal(events.find(e=>e.kind==='usage'&&e.id==='M1').usage.total,135);
    assert.equal(events.find(e=>e.kind==='usage'&&e.id==='lead').usage.output,background?33:22);
    assert.doesNotMatch(JSON.stringify(events),/PRIVATE|worker/);
    watch.close();
    assert.equal((await createWatcher({...opts,expectedSession:sessionKey('claude','other')}).poll()).bound,false);
  });

test('Claude batches stay open while a background member is running and stop on interruption',async()=>{
  const opts=transcript({background:true,finished:false});
  const events=[],watch=createWatcher({...opts,emit:e=>events.push(e)});
  const info=await watch.poll();
  assert.deepEqual([info.bound,info.done,info.failed],[true,false,false]);
  opts.rows.push({type:'user',message:{role:'user',content:[{type:'text',text:'[Request interrupted by user]'}]}});
  opts.save();
  assert.equal((await watch.poll()).stopped,true);
});

test('a missing Claude executable reports a clear error',async()=>{
  await assert.rejects(runClaude({provider:{name:'Claude Code',command:join(home,'absent')},cwd:home,signal:timeout(),
    workspace:'scratch',prompt:'x',event(){},session(){},write(){}}),/无法启动/);
});

test('claudeClient discovers npm installs under fnm default alias when PATH is absent',()=>{
  const appData=temp(),entry=join(appData,'fnm','aliases','default','node_modules','@anthropic-ai','claude-code','cli.js');
  mkdirSync(join(appData,'fnm','aliases','default','node_modules','@anthropic-ai','claude-code'),{recursive:true});
  writeFileSync(entry,'');
  const prev={SWARM_CLAUDE:process.env.SWARM_CLAUDE,APPDATA:process.env.APPDATA,PATH:process.env.PATH};
  try{
    delete process.env.SWARM_CLAUDE;
    process.env.APPDATA=appData;
    process.env.PATH='';
    const found=claudeClient();
    assert.ok(found.command);
    if(found.args[0]===entry)assert.equal(found.command,process.execPath);
  }finally{
    Object.assign(process.env,prev);
  }
});

test('claudeClient discovers Claude Desktop bundled binary in newest version order and quota normalizes Claude windows',()=>{
  assert.ok(quotaClients.includes('claude'));
  const normalized=normalizeQuota('claude',{
    plan:'Max',
    five_hour:{utilization:12.5,resets_at:'2027-01-02T15:00:00.000Z'},
    seven_day:{utilization:40,resets_at:'2027-01-08T00:00:00.000Z'},
    extra_usage:{is_enabled:true,used_credits:250,monthly_limit:5000,currency:'USD'}
  });
  assert.equal(normalized.plan,'Max');
  assert.deepEqual(normalized.windows.map(w=>[w.label,w.remaining]),[['5 小时',87.5],['每周',60],['加量包',95]]);
  assert.equal(normalized.windows[2].detail,'USD 47.50 / 50.00');
  if(process.platform==='win32'){
    const local=temp();
    const older=join(local,'Claude-Data','claude_pkg','claude-code','2.1.99','aaa','claude.exe');
    const newer=join(local,'Claude-Data','claude_pkg','claude-code','2.1.335','bbb','claude.exe');
    mkdirSync(join(local,'Claude-Data','claude_pkg','claude-code','2.1.99','aaa'),{recursive:true});
    mkdirSync(join(local,'Claude-Data','claude_pkg','claude-code','2.1.335','bbb'),{recursive:true});
    writeFileSync(older,'');writeFileSync(newer,'');
    const prev={SWARM_CLAUDE:process.env.SWARM_CLAUDE,LOCALAPPDATA:process.env.LOCALAPPDATA,APPDATA:process.env.APPDATA,PATH:process.env.PATH};
    try{
      delete process.env.SWARM_CLAUDE;
      process.env.LOCALAPPDATA=local;
      process.env.APPDATA=temp();
      process.env.PATH='';
      const found=claudeClient();
      assert.equal(found.command,newer);
    }finally{
      Object.assign(process.env,prev);
    }
  }
});
