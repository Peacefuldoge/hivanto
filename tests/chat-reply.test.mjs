import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {serve} from '../host/server.mjs';
import {manageProject} from '../host/projects.mjs';
import {projectId, sessionKey} from '../host/sessions.mjs';
import {runTextTurn} from '../host/providers.mjs';

test('Hub uses probe/open for explicit summaries and keeps desktop and local turns together', async t => {
  const dir = process.env.HIVANTOJI_HOME;
  const root = join(dir, 'project');
  const desktopDir = join(dir, 'desktop');
  const tasksFile = join(dir, 'tasks.sqlite');
  const previous = process.env.CODEX_HOME;
  process.env.CODEX_HOME = join(dir, 'codex');
  t.after(() => {
    if (previous === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = previous;
  });
  const day = join(process.env.CODEX_HOME, 'sessions', '2027', '01', '01');
  for (const path of [root, desktopDir, day]) mkdirSync(path, {recursive:true});
  await manageProject(['open',root], async () => ({}));

  const threadId = randomUUID();
  const chatId = sessionKey('codex',threadId);
  const wbChat = sessionKey('workbuddy', randomUUID());
  const db = new DatabaseSync(tasksFile);
  try {
    db.exec('CREATE TABLE tasks(id TEXT PRIMARY KEY, data TEXT NOT NULL)');
    for (const [sessionId,lead] of [[chatId,'codex'],[wbChat,'workbuddy']]) {
      const id = randomUUID();
      const run = {id,sessionId,start:10,end:50,mode:'solo',status:'done',result:'2 warnings resolved'};
      db.prepare('INSERT INTO tasks VALUES (?,?)').run(id, JSON.stringify({root,lead,goal:'review output',run}));
    }
  } finally {
    db.close();
  }
  const file = join(day,'rollout-'+threadId+'.jsonl');
  const rollout = [
    ['session_meta',{id:threadId,cwd:root}],
    ['response_item',{type:'message',role:'user',content:[{text:'remember prior turn'}]}],
    ['event_msg',{type:'user_message',message:'remember prior turn'}],
    ['event_msg',{type:'agent_message',message:'noted'}],
    ['response_item',{type:'message',role:'assistant',content:[{text:'noted'}]}],
    ['event_msg',{type:'agent_message',message:'noted'}]
  ].map(([type,payload],i) => JSON.stringify({type,payload,timestamp:new Date(1000+i).toISOString()})).join('\n');
  writeFileSync(file, rollout);
  const turns = [];
  let closed = 0;
  const runtime = {
    list:[{id:'codex'},{id:'workbuddy'}], scrub:String,
    async probe(){return {model:'synthetic'};},
    open(spec,onSession,sourceFiles,onUsage,opts){
      assert.equal(opts.textOnly,true);
      assert.equal(spec.model,'synthetic');
      return {
        async ask(prompt){
          turns.push({spec,prompt});
          return 'synthetic answer '+turns.length;
        },
        async close(){closed++;}
      };
    }
  };
  const host = await serve(runtime, ':memory:', null, null, null, null, desktopDir, {hubMode:true,tasksFile});
  t.after(() => host.close());
  const pid = projectId(root);
  const post = (route,body) => fetch(host.url+route, {
    method:'POST',headers:{origin:new URL(host.url).origin,'content-type':'application/json'},
    body:JSON.stringify({projectId:pid,...body})
  });
  const narrative = 'hub/project-bunny/narrative';
  assert.equal((await post(narrative,{})).status,400);
  assert.equal(turns.length,0);
  // No silently picking the first account when more than one is present.
  assert.equal((await post(narrative,{explicit:true})).status,503);
  assert.equal(turns.length,0);
  const summary = await post(narrative,{explicit:true,client:'workbuddy'});
  assert.equal(summary.status,200);
  assert.equal((await summary.json()).text,'synthetic answer 1');
  assert.equal(turns[0].spec.id,'workbuddy');
  assert.match(turns[0].prompt,/阶段汇报/);
  const request = {chatId,lead:'codex',origin:'native',nativeSessionId:threadId,supportsNativeResume:true};
  const first = await post('hub/chat-reply',{...request,prompt:'first follow-up'});
  assert.equal(first.status,200);
  assert.equal((await first.json()).prepared.mode,'handover_continuation');
  assert.match(turns[1].prompt,/remember prior turn/);
  assert.match(turns[1].prompt,/2 warnings resolved/);
  assert.equal((await post('hub/chat-reply',{...request,prompt:'second follow-up'})).status,200);
  assert.match(turns[2].prompt,/first follow-up/);
  assert.match(turns[2].prompt,/synthetic answer 2/);
  const query = new URLSearchParams({projectId:pid,chatId,origin:'native',lead:'codex'});
  const stream = await (await fetch(host.url+'hub/chat-stream?'+query)).json();
  assert.equal(stream.continuedFromNative,true);
  assert.deepEqual(stream.items.filter(i=>i.kind==='message').map(i=>i.text),[
    'remember prior turn','noted','noted','first follow-up','synthetic answer 2','second follow-up','synthetic answer 3'
  ]);
  assert.equal(readFileSync(file,'utf8'),rollout);
  const wb = await post('hub/chat-reply',{chatId:wbChat,origin:'native',lead:'workbuddy',prompt:'check again'});
  assert.equal(wb.status,200);
  assert.match(turns[3].prompt,/review output/);
  assert.match(turns[3].prompt,/2 warnings resolved/);
  assert.equal(closed,4);
});

test('a failed text turn closes the client and propagates its error', async () => {
  let closed = false;
  const runtime = {
    list:[{id:'codex'}],
    async probe(){return {model:'synthetic'};},
    open(){return {async ask(){throw Error('offline');},async close(){closed=true;}};}
  };
  await assert.rejects(runTextTurn(runtime,{id:'codex'},'fail'),/offline/);
  assert.equal(closed,true);
});
