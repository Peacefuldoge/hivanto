import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdirSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {configure,doctor,validate} from '../host/settings.mjs';
import {kimiPatch,openCodePatch} from '../host/chat.mjs';
import {appendCliChatMessage,prepareChatReply,readChatStream} from '../host/chat-stream.mjs';
import {sessionKey} from '../host/sessions.mjs';

const home=process.env.HIVANTOJI_HOME;
const client=join(home,'test-client.mjs'),kimi=join(home,'kimi'),oc=join(home,'opencode');
Object.assign(process.env,{SWARM_KIMI:client,SWARM_OPENCODE:client,SWARM_BRIDGE_CONFIG:'',
  KIMI_CODE_HOME:kimi,XDG_CONFIG_HOME:home,XDG_DATA_HOME:home,SWARM_LOCAL_API_KEY:'fixture',swarm_local_api_key:'fixture'});
mkdirSync(kimi);
mkdirSync(oc);
writeFileSync(client,[
  "import {writeFileSync} from 'node:fs';",
  "import {join} from 'node:path';",
  "const [a,b,c,d,e,...command]=process.argv.slice(2);",
  "if(Object.keys(process.env).some(key=>key.toUpperCase()==='SWARM_LOCAL_API_KEY'))process.exit(4);",
  "if([a,b,c,d,e].join(' ')!=='mcp add --global hivantoji --')process.exit(3);",
  "writeFileSync(join(process.env.XDG_CONFIG_HOME,'opencode','opencode.json'),JSON.stringify({mcp:{servers:{hivantoji:{type:'local',command}}}}));"
].join('\n'));
const words=['hivantoji','Hi vantoji','vantoji','万朵叽','嗨万朵叽'];

test('client registration preserves existing services, recognizes the five greetings and is idempotent',async t=>{
  const file=join(kimi,'mcp.json');
  const original={marker:'keep',mcpServers:{other:{command:'other'}}};
  writeFileSync(file,JSON.stringify(original));
  const config=validate({clients:['kimi','opencode'],env:{SWARM_KIMI:client,SWARM_OPENCODE:client,SWARM_LOCAL_MODEL:'demo'}});
  await configure(config,[]);
  await configure(config,[],true);
  const data=JSON.parse(readFileSync(file,'utf8'));
  assert.equal(data.marker,'keep');
  assert.deepEqual(data.mcpServers.other,original.mcpServers.other);
  const {command,args,deferred}=data.mcpServers.hivantoji;
  assert.equal(deferred,false);
  assert.deepEqual(args.slice(1,3),['mcp','kimi']);
  assert.ok(args.includes('--registered')&&args.includes('--projects'));
  assert.equal(readdirSync(kimi).filter(x=>x.endsWith('.bak')).length,1);
  const expected=args.map(x=>x==='kimi'?'opencode':x);
  assert.deepEqual(JSON.parse(readFileSync(join(oc,'opencode.json'),'utf8')),openCodePatch({command,args:expected}));
  for(const dir of [kimi,oc]){
    const skill=readFileSync(join(dir,'skills','hivantoji','SKILL.md'),'utf8');
    for(const word of words)assert.ok(skill.split('---')[1].includes(word));
  }
  const log=t.mock.method(console,'log',()=>{});
  await doctor(config,'fixture');
  for(const id of config.clients)assert.ok(log.mock.calls.some(({arguments:[msg]})=>msg.startsWith(id+' · 已检测到')&&msg.includes('已安装唤醒技能')));
});

test('Kimi registration refuses malformed JSON and unrelated manually installed servers',()=>{
  const conn={command:'node',args:['bin/hivantoji.mjs','mcp','kimi']};
  for(const text of ['{','[]','{"mcpServers":[]}','{"mcpServers":{"hivantoji":{"command":"other"}}}'])
    assert.throws(()=>kimiPatch(text,conn));
});

test('local vLLM/Ollama replies retain the chosen model and context across chat reads',async()=>{
  const root=home,chatId=sessionKey('workspace','local'),storeDir=join(home,'transcripts');
  const meta={lead:'ollama',model:'demo:latest'};
  appendCliChatMessage({root,chatId,storeDir,role:'assistant',text:'the prior answer',meta});
  const stream=await readChatStream({root,chatId,lead:'vLLM',storeDir,batches:[]});
  assert.equal(stream.lead,'local');
  assert.equal(stream.items[0].model,meta.model);
  assert.equal(stream.items[0].lead,'local');
  const answer=prepareChatReply({chat:{chatId,...meta},prompt:'next question',stream});
  assert.equal(answer.resume.lead,'local');
  assert.equal(answer.resume.model,meta.model);
  assert.ok(answer.effectivePrompt.includes('the prior answer'));
});

test('adding clients retains grants and updates only managed skills on existing clients',async t=>{
  const before=process.env.CODEX_HOME;
  process.env.CODEX_HOME=join(home,'private-codex');
  t.after(()=>{if(before===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=before;});
  const file=join(process.env.CODEX_HOME,'skills','hivantoji');
  mkdirSync(file,{recursive:true});
  writeFileSync(join(file,'SKILL.md'),'<!-- managed by hivantoji init -->\nold');
  const prev={clients:['codex'],scope:['src'],maxMembers:3,allowDirs:[home],autoOpen:false};
  await configure(prev,['--add-client','kimi','--add-client','opencode']);
  const result=JSON.parse(readFileSync(join(home,'config.json'),'utf8'));
  assert.deepEqual(result.clients,['codex','kimi','opencode']);
  for(const k of ['scope','maxMembers','allowDirs','autoOpen'])assert.deepEqual(result[k],prev[k]);
  assert.match(readFileSync(join(file,'SKILL.md'),'utf8'),/嗨万朵叽/);
  assert.ok(readdirSync(file).some(n=>n.endsWith('.bak')));
  await assert.rejects(configure(prev,['--add-client','kimi','--scope','other']),/追加/);
});
