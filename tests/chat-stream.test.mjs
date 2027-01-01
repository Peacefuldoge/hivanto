import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {zstdCompressSync} from 'node:zlib';
import {
  KNOWN_LEADS,
  appendCliChatMessage,
  normalizeChatEntry,
  normalizeLead,
  normalizeOrigin,
  normalizeProjectChats,
  prepareChatReply,
  readChatStream,
  redactText,
  summarizeChatTitle
} from '../host/chat-stream.mjs';
import {load} from '../host/providers.mjs';
import {projectId, sessionKey} from '../host/sessions.mjs';

const {projectKey} = await load('usage');

function makeTempDir(t, prefix = 'hivantoji-chat-stream-') {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, {recursive: true, force: true, maxRetries: 5}));
  return dir;
}

test('normalizeLead and normalizeOrigin identify native clients and local CLI origins', () => {
  assert.deepEqual(KNOWN_LEADS, ['codex', 'antigravity', 'deepseek', 'workbuddy', 'claude', 'kimi', 'opencode', 'local']);
  assert.equal(normalizeLead('claude-code'), 'claude');
  assert.equal(normalizeLead('kimi-code'), 'kimi');
  assert.equal(normalizeLead('OpenCode'), 'opencode');
  assert.equal(normalizeLead('Ollama'), 'local');
  assert.equal(normalizeLead('vLLM'), 'local');
  assert.equal(normalizeLead('codex'), 'codex');
  assert.equal(normalizeLead('Antigravity-CLI'), 'antigravity');
  assert.equal(normalizeLead('dsh'), 'deepseek');
  assert.equal(normalizeLead('codebuddy'), 'workbuddy');
  assert.equal(normalizeLead('codex:' + 'a'.repeat(24)), 'codex');
  assert.equal(normalizeLead('mystery'), 'unknown');

  assert.equal(normalizeOrigin({sessionId: 'workspace:' + 'a'.repeat(24)}), 'cli');
  assert.equal(normalizeOrigin({desktop: true, sessionId: 'codex:' + 'b'.repeat(24)}), 'native');
  assert.equal(normalizeOrigin({sessionId: 'deepseek:' + 'c'.repeat(24)}), 'native');
  assert.equal(normalizeOrigin({origin: 'cli', desktop: true}), 'cli');
  assert.equal(normalizeOrigin({origin: 'native'}), 'native');
});

test('normalizeProjectChats groups batches, ranks active chats, redacts titles, and filters/paginates', () => {
  const cliSid = 'workspace:' + '1'.repeat(24);
  const codexSid = sessionKey('codex', randomUUID());
  const agySid = sessionKey('antigravity', randomUUID());
  const wbSid = 'workbuddy:' + '2'.repeat(24);

  const rows = [
    {
      id: randomUUID(),
      sessionId: codexSid,
      desktop: true,
      lead: 'codex',
      mode: 'native',
      status: 'done',
      start: 1000,
      end: 2000,
      activity: 2000,
      tokens: 150,
      title: 'Fix auth token=supersecret123'
    },
    {
      id: randomUUID(),
      sessionId: codexSid,
      desktop: true,
      lead: 'codex',
      mode: 'native',
      status: 'running',
      start: 3000,
      activity: 4000,
      tokens: null,
      title: 'Second batch'
    },
    {
      id: randomUUID(),
      sessionId: cliSid,
      lead: 'deepseek',
      mode: 'solo',
      status: 'done',
      start: 5000,
      end: 5500,
      activity: 5500,
      tokens: 420,
      workspaceTitle: 'Refactor search index'
    },
    {
      id: randomUUID(),
      sessionId: agySid,
      desktop: true,
      lead: 'antigravity',
      mode: 'native',
      status: 'done',
      start: 2500,
      end: 2900,
      activity: 2900,
      tokens: 300,
      nativeTitle: 'Design Hub UI'
    },
    {
      id: randomUUID(),
      sessionId: wbSid,
      desktop: true,
      lead: 'workbuddy',
      mode: 'solo',
      status: 'failed',
      start: 1500,
      end: 1800,
      activity: 1800,
      tokens: 80
    }
  ];

  const chats = normalizeProjectChats(rows, {
    aliases: {[codexSid]: 'Auth Hardening'}
  });
  assert.equal(chats.length, 4);

  // Active codex chat comes first even though cli chat has a newer timestamp.
  assert.equal(chats[0].chatId, codexSid);
  assert.equal(chats[0].lead, 'codex');
  assert.equal(chats[0].origin, 'native');
  assert.equal(chats[0].originLabel, '桌面原生');
  assert.equal(chats[0].active, true);
  assert.equal(chats[0].status, 'running');
  assert.equal(chats[0].alias, 'Auth Hardening');
  assert.equal(chats[0].title, 'Auth Hardening');
  assert.equal(chats[0].batchCount, 2);
  assert.equal(chats[0].stats.tokens, 150);
  assert.equal(chats[0].stats.partial, true);
  assert.doesNotMatch(JSON.stringify(chats[0]), /supersecret123/);

  // Next is newest inactive: cli deepseek chat.
  assert.equal(chats[1].chatId, cliSid);
  assert.equal(chats[1].origin, 'cli');
  assert.equal(chats[1].originLabel, 'CLI 托管');
  assert.equal(chats[1].lead, 'deepseek');
  assert.equal(chats[1].title, 'Refactor search index');

  // Filtering works for lead, origin, activeOnly, and pagination.
  assert.equal(normalizeProjectChats(rows, {leadFilter: 'antigravity'}).length, 1);
  assert.equal(normalizeProjectChats(rows, {originFilter: 'cli'}).length, 1);
  assert.equal(normalizeProjectChats(rows, {activeOnly: true}).length, 1);
  assert.equal(normalizeProjectChats(rows, {offset: 1, limit: 2}).length, 2);

  // Single-entry normalization also works cleanly.
  const single = normalizeChatEntry({lead: 'workbuddy', origin: 'cli', chatId: 'wb-1', title: 'Bearer abcdef123456'});
  assert.equal(single.lead, 'workbuddy');
  assert.doesNotMatch(single.title, /abcdef123456/);
});

test('redactText strips credentials, API keys, JWTs, AWS keys, PEM blocks and ANSI codes', () => {
  const sample = [
    '\x1b[31mError\x1b[0m',
    'Authorization: Bearer my-secret-bearer-token',
    'api_key=sk-1234567890abcdef1234',
    'access_token="tok_secret_value"',
    'github=ghp_1234567890abcdefghij1234567890',
    'aws=AKIAIOSFODNN7EXAMPLE',
    'jwt=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
    '-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEAsecret\n-----END RSA PRIVATE KEY-----',
    'Keep normal markdown **bold** and Chinese 正常中文'
  ].join('\n');
  const redacted = redactText(sample, 4000);
  assert.doesNotMatch(redacted, /my-secret-bearer-token|sk-1234567890|tok_secret_value|ghp_123456|AKIAIOSFODNN7EXAMPLE|dozjgNryP4J3|MIIEpAIBAAKCAQEAsecret|\x1b\[/);
  assert.match(redacted, /Keep normal markdown \*\*bold\*\* and Chinese 正常中文/);
  assert.match(redacted, /\[hidden\]/);
});

test('readChatStream reads CLI chat messages from local store and interleaves tasks.sqlite batch cards read-only', async t => {
  const root = makeTempDir(t, 'hivantoji-cli-root-');
  const storeDir = makeTempDir(t, 'hivantoji-cli-store-');
  const chatId = 'workspace:' + 'a'.repeat(24);
  const batchId = randomUUID();

  // Create a tasks.sqlite with one batch for this CLI chat (without creating .owner.sqlite).
  const tasksFile = join(root, 'tasks.sqlite');
  const db = new DatabaseSync(tasksFile);
  db.exec('CREATE TABLE tasks(id TEXT PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE bridge_runs(id TEXT PRIMARY KEY, data TEXT NOT NULL);');
  const state = {
    root,
    kind: 'code',
    lead: 'codex',
    goal: 'Implement feature with password=topsecret',
    target: 'swarm/abcdef012345',
    commits: [{sha: 'a'.repeat(40)}],
    checks: [{test: {passed: true}, review: {approved: true}}],
    handover: 'Completed cleanly, token=leakme',
    run: {
      id: batchId,
      projectId: projectId(root),
      sessionId: chatId,
      mode: 'solo',
      status: 'done',
      start: 2000,
      end: 2500,
      sessionUsage: {total: 640, partial: false},
      events: [{t: 2500}]
    }
  };
  db.prepare('INSERT INTO tasks VALUES(?, ?)').run(batchId, JSON.stringify(state));
  db.close();

  appendCliChatMessage({
    root,
    chatId,
    role: 'user',
    text: 'Please implement X using api_key=sk-abcdefghijklmnop',
    time: 1000,
    storeDir
  });
  appendCliChatMessage({
    root,
    chatId,
    role: 'assistant',
    text: 'Done! All tests pass.',
    time: 3000,
    storeDir
  });

  const stream = await readChatStream({
    root,
    chatId,
    origin: 'cli',
    lead: 'codex',
    tasksFile,
    storeDir,
    limit: 10
  });

  assert.equal(stream.source, 'cli-store');
  assert.equal(stream.messagesCount, 2);
  assert.equal(stream.batchCount, 1);
  assert.equal(stream.items.length, 3);
  assert.deepEqual(stream.items.map(i => i.kind === 'batch_card' ? 'batch_card' : i.role), [
    'user',
    'batch_card',
    'assistant'
  ]);
  assert.equal(stream.items[1].batchId, batchId);
  assert.equal(stream.items[1].delivery.hasDiff, true);
  assert.equal(stream.items[1].delivery.passed, true);
  assert.equal(stream.items[1].delivery.approved, true);
  assert.equal(stream.items[1].delivery.commitCount, 1);
  assert.doesNotMatch(JSON.stringify(stream), /topsecret|leakme|sk-abcdefghijklmnop/);

  // Pagination limit slices most recent items.
  const limited = await readChatStream({root, chatId, origin: 'cli', lead: 'codex', tasksFile, storeDir, limit: 2});
  assert.equal(limited.truncated, true);
  assert.equal(limited.total, 3);
  assert.equal(limited.items.length, 2);
  assert.equal(limited.items[0].kind, 'batch_card');
  assert.equal(limited.items[1].role, 'assistant');
});

test('readChatStream lazily reads Codex native rollout log, redacts secrets, skips subagent envelopes, and interleaves batch cards', async t => {
  const root = makeTempDir(t, 'hivantoji-codex-root-');
  const codexHome = makeTempDir(t, 'hivantoji-codex-home-');
  const threadId = randomUUID();
  const childId = randomUUID();
  const batchId = randomUUID();
  const chatId = sessionKey('codex', threadId);

  const dayDir = join(codexHome, 'sessions', '2027', '01', '01');
  mkdirSync(dayDir, {recursive: true});

  const line = (ts, type, payload) => JSON.stringify({timestamp: new Date(ts).toISOString(), type, payload}) + '\n';
  const rollout = [
    line(1000, 'session_meta', {id: threadId, cwd: root}),
    line(2000, 'response_item', {
      type: 'message',
      role: 'user',
      content: [{type: 'input_text', text: 'Inspect repo with Bearer secret-codex-token'}]
    }),
    line(2500, 'response_item', {
      type: 'agent_message',
      author: '/root',
      recipient: '/root/worker',
      content: [{text: 'Message Type: NEW_TASK\nTask name: /root/worker\nSender: /root\nPayload: internal-only'}]
    }),
    line(3000, 'event_msg', {
      type: 'item_completed',
      thread_id: threadId,
      item: {
        type: 'McpToolCall',
        server: 'hivantoji',
        tool: 'swarm_start',
        status: 'completed',
        result: {content: [{text: JSON.stringify({id: batchId, lead: 'codex'})}]}
      }
    }),
    line(4000, 'event_msg', {
      type: 'item_completed',
      thread_id: threadId,
      item: {type: 'agentMessage', text: 'Finished inspecting! Key sk-codexsecret1234567890 hidden.'}
    })
  ].join('');

  writeFileSync(join(dayDir, `rollout-${threadId}.jsonl`), rollout);
  // Write a subagent rollout that must be ignored.
  writeFileSync(
    join(dayDir, `rollout-${childId}.jsonl`),
    line(1000, 'session_meta', {id: childId, cwd: root, parent_thread_id: threadId}) +
      line(2000, 'event_msg', {type: 'agent_message', message: 'subagent private'})
  );

  const stream = await readChatStream({
    root,
    chatId,
    origin: 'native',
    lead: 'codex',
    homes: {codex: codexHome},
    batches: [{
      id: batchId,
      lead: 'codex',
      mode: 'native',
      status: 'done',
      start: 9999, // receipt anchor at 3000 should place this card between user (2000) and assistant (4000)
      goal: 'Codex batch',
      result: 'Delivered successfully'
    }]
  });

  assert.equal(stream.source, 'native-log');
  assert.equal(stream.nativeSessionId, threadId);
  assert.equal(stream.messagesCount, 2);
  assert.equal(stream.batchCount, 1);
  assert.deepEqual(stream.items.map(i => i.kind === 'batch_card' ? 'batch_card' : i.role), [
    'user',
    'batch_card',
    'assistant'
  ]);
  assert.equal(stream.items[1].time, 3000);
  assert.doesNotMatch(JSON.stringify(stream), /secret-codex-token|sk-codexsecret1234567890|internal-only|subagent private/);
  const unrelated = await readChatStream({root, chatId, origin:'native', lead:'codex', homes:{codex:codexHome}, batches:[]});
  assert.equal(unrelated.messagesCount, 0);
  await assert.rejects(readChatStream({root, chatId, origin:'native', lead:'codex', nativeSessionId:childId,
    homes:{codex:codexHome}}), /Invalid nativeSessionId/);
});

test('refreshing the CLI transcript preserves accepted long questions and answers', async t => {
  const root = makeTempDir(t);
  const chat = {root,chatId:'test',origin:'cli',storeDir:join(root,'store')};
  const user = 'u'.repeat(16000);
  const answer = 'a'.repeat(64000);
  appendCliChatMessage({...chat,role:'user',text:user,time:1});
  appendCliChatMessage({...chat,role:'assistant',text:answer,time:2});
  const stream = await readChatStream(chat);
  assert.deepEqual(stream.items.map(item=>item.text), [user,answer]);
});

test('readChatStream lazily reads Antigravity native transcript, hides thinking, redacts tokens, and interleaves batch cards', async t => {
  const root = makeTempDir(t, 'hivantoji-agy-root-');
  const geminiHome = makeTempDir(t, 'hivantoji-gemini-home-');
  const convId = randomUUID();
  const batchId = randomUUID();
  const chatId = sessionKey('antigravity', convId);

  const logDir = join(geminiHome, 'antigravity', 'brain', convId, '.system_generated', 'logs');
  mkdirSync(logDir, {recursive: true});

  const rows = [
    {
      step_index: 0,
      type: 'USER_INPUT',
      source: 'USER_EXPLICIT',
      status: 'DONE',
      created_at: new Date(10000).toISOString(),
      content: 'Created At: 10000\nBuild search engine password=agy-secret'
    },
    {
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      status: 'DONE',
      created_at: new Date(11000).toISOString(),
      thinking: 'PRIVATE_THINKING_MUST_NOT_LEAK',
      tool_calls: [{name: 'call_mcp_tool', args: {ServerName: '"hivantoji"', ToolName: '"swarm_start"'}}]
    },
    {
      step_index: 2,
      type: 'GENERIC',
      source: 'MODEL',
      status: 'DONE',
      created_at: new Date(12000).toISOString(),
      content: 'Created At: 12000\n' + JSON.stringify({id: batchId, lead: 'antigravity', mode: 'native', status: 'running'})
    },
    {
      step_index: 3,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      status: 'DONE',
      created_at: new Date(15000).toISOString(),
      thinking: 'ANOTHER_PRIVATE_THOUGHT',
      content: 'Search engine ready! Token ghp_1234567890abcdefghij1234567890 redacted.'
    }
  ];
  writeFileSync(join(logDir, 'transcript.jsonl'), rows.map(r => JSON.stringify(r)).join('\n'));

  const stream = await readChatStream({
    root,
    chatId,
    origin: 'native',
    lead: 'antigravity',
    homes: {gemini: geminiHome},
    batches: [{
      id: batchId,
      lead: 'antigravity',
      mode: 'native',
      status: 'done',
      start: 50000,
      goal: 'Search index batch',
      result: 'Indexed 12 files'
    }]
  });

  assert.equal(stream.source, 'native-log');
  assert.equal(stream.nativeSessionId, convId);
  assert.equal(stream.messagesCount, 2);
  assert.equal(stream.batchCount, 1);
  assert.deepEqual(stream.items.map(i => i.kind === 'batch_card' ? 'batch_card' : i.role), [
    'user',
    'batch_card',
    'assistant'
  ]);
  assert.equal(stream.items[1].time, 12000);
  assert.doesNotMatch(JSON.stringify(stream), /PRIVATE_THINKING_MUST_NOT_LEAK|ANOTHER_PRIVATE_THOUGHT|agy-secret|ghp_123456/);
});

test('readChatStream lazily reads DeepSeek zstd session journal, strips pre-seed and internal relays, and interleaves batch cards', async t => {
  const root = makeTempDir(t, 'hivantoji-dsh-root-');
  const dshHome = makeTempDir(t, 'hivantoji-dsh-home-');
  const dshSession = 'dsh-chat-001';
  const batchId = randomUUID();
  const chatId = sessionKey('deepseek', dshSession);

  const sessionDir = join(dshHome, 'sessions', projectKey(root), dshSession);
  mkdirSync(sessionDir, {recursive: true});

  const header = {type: 'session', version: 4, id: dshSession, cwd: root, createdAt: 100, isSeeded: true};
  const events = [
    {type: 'user/message', seq: 1, time: 100, data: {content: [{type: 'text', text: 'STALE_PRE_SEED_MESSAGE'}]}},
    {type: 'session/end-seed', seq: 2, time: 200, data: {}},
    {type: 'user/message', seq: 3, time: 1000, data: {id: 'u1', content: [{type: 'text', text: 'Optimize SQL query with token=dsh-secret-999'}]}},
    {type: 'user/message', seq: 4, time: 1500, data: {id: 'relay', source: {kind: 'agent-message', senderSessionId: 'child'}, content: [{type: 'text', text: 'INTERNAL_RELAY_DO_NOT_SHOW'}]}},
    {type: 'tool/call', seq: 5, time: 2000, data: {callId: 'c1', name: 'mcp__hivantoji__swarm_start'}},
    {type: 'tool/result', seq: 6, time: 2100, data: {message: {source: {callId: 'c1'}, content: [{type: 'text', text: JSON.stringify({id: batchId, lead: 'deepseek'})}]}}},
    {type: 'assistant/message', seq: 7, time: 3000, data: {id: 'a1', content: [{type: 'text', text: 'Query optimized!'}]}}
  ];
  const lines = [header, ...events].map(e => Buffer.from(JSON.stringify(e) + '\n'));
  const compressed = Buffer.concat(lines.map(b => zstdCompressSync(b)));
  writeFileSync(join(sessionDir, 'session.v4.jsonl.zstd'), compressed);

  const stream = await readChatStream({
    root,
    chatId,
    origin: 'native',
    lead: 'deepseek',
    homes: {deepseek: dshHome},
    batches: [{
      id: batchId,
      lead: 'deepseek',
      mode: 'native',
      status: 'done',
      start: 99999,
      goal: 'SQL optimization'
    }]
  });

  assert.equal(stream.source, 'native-log');
  assert.equal(stream.nativeSessionId, dshSession);
  assert.equal(stream.messagesCount, 2);
  assert.equal(stream.batchCount, 1);
  assert.deepEqual(stream.items.map(i => i.kind === 'batch_card' ? 'batch_card' : i.role), [
    'user',
    'batch_card',
    'assistant'
  ]);
  assert.equal(stream.items[1].time, 2100);
  assert.doesNotMatch(JSON.stringify(stream), /STALE_PRE_SEED_MESSAGE|INTERNAL_RELAY_DO_NOT_SHOW|dsh-secret-999/);
});

test('readChatStream degrades gracefully for WorkBuddy and missing native logs, and rejects invalid paths', async t => {
  const root = makeTempDir(t, 'hivantoji-wb-root-');
  const wbStream = await readChatStream({
    root,
    chatId: 'workbuddy:' + 'f'.repeat(24),
    origin: 'native',
    lead: 'workbuddy',
    batches: [{id: randomUUID(), lead: 'workbuddy', status: 'done', start: 500, goal: 'WB task'}]
  });
  assert.equal(wbStream.source, 'batches-only');
  assert.equal(wbStream.batchCount, 1);
  assert.ok(wbStream.warning);

  await assert.rejects(
    readChatStream({root: 'relative/path', chatId: 'x', origin: 'cli', lead: 'codex'}),
    /absolute/
  );
  await assert.rejects(
    readChatStream({root, chatId: 'codex:' + 'a'.repeat(24), origin: 'native', lead: 'codex', nativeSessionId: '../etc/passwd'}),
    /Invalid nativeSessionId/
  );
});

test('prepareChatReply requires a capable adapter for native resume and otherwise keeps context', () => {
  // 1) CLI-hosted chat -> direct session resume
  const cliReply = prepareChatReply({
    chat: {
      chatId: 'workspace:' + '1'.repeat(24),
      origin: 'cli',
      lead: 'deepseek',
      model: 'deepseek-chat',
      effort: 'high'
    },
    prompt: 'Add pagination support'
  });
  assert.equal(cliReply.mode, 'direct_resume');
  assert.equal(cliReply.strategy, 'cli_session');
  assert.equal(cliReply.continuedFromNative, false);
  assert.equal(cliReply.canDirectInject, true);
  assert.equal(cliReply.resume.conversationId, 'workspace:' + '1'.repeat(24));
  assert.equal(cliReply.effectivePrompt, 'Add pagination support');

  // 2) A thread ID alone does not mean the adapter can attach to a desktop session.
  const threadId = randomUUID();
  const defaultReply = prepareChatReply({
    chat: {chatId: sessionKey('codex', threadId), origin: 'native', lead: 'codex', nativeSessionId: threadId},
    stream: {items: [{kind:'message',role:'user',text:'previous turn'}]},
    prompt: 'Continue refactoring tests'
  });
  assert.equal(defaultReply.mode, 'handover_continuation');
  assert.equal(defaultReply.canDirectInject, false);
  assert.match(defaultReply.effectivePrompt, /previous turn/);
  const codexReply = prepareChatReply({
    chat: {
      chatId: sessionKey('codex', threadId),
      origin: 'native',
      lead: 'codex',
      nativeSessionId: threadId,
      supportsNativeResume: true,
      root: '/repo'
    },
    prompt: 'Continue refactoring tests'
  });
  assert.equal(codexReply.mode, 'direct_resume');
  assert.equal(codexReply.strategy, 'native_thread_resume');
  assert.equal(codexReply.continuedFromNative, false);
  assert.equal(codexReply.canDirectInject, true);
  assert.equal(codexReply.resume.threadId, threadId);
  assert.equal(codexReply.resume.protocol, 'codex-app-server');

  // 3) Antigravity desktop-native chat -> handover-summary continuation (continuedFromNative: true)
  const agyChatId = sessionKey('antigravity', randomUUID());
  const agyReply = prepareChatReply({
    chat: {
      chatId: agyChatId,
      origin: 'native',
      lead: 'antigravity',
      title: 'Workspace Hub',
      batches: [{
        id: randomUUID(),
        mode: 'native',
        status: 'done',
        goal: 'Implement hub backend',
        result: 'Ready with token=should-be-redacted',
        delivery: {branch: 'swarm/1234567890ab'}
      }]
    },
    stream: {
      items: [
        {kind: 'message', role: 'user', text: 'Use Bearer secret-in-history'},
        {kind: 'message', role: 'assistant', text: 'Implemented backend APIs.'}
      ]
    },
    prompt: 'Now wire up the frontend panel'
  });
  assert.equal(agyReply.mode, 'handover_continuation');
  assert.equal(agyReply.strategy, 'cli_handover');
  assert.equal(agyReply.continuedFromNative, true);
  assert.equal(agyReply.canDirectInject, false);
  assert.equal(agyReply.badge, '已从原生对话续接');
  assert.equal(agyReply.targetOrigin, 'cli');
  assert.equal(agyReply.resume.continuedFromNative, true);
  assert.match(agyReply.handoverSummary, /Implement hub backend/);
  assert.match(agyReply.handoverSummary, /Implemented backend APIs/);
  assert.doesNotMatch(agyReply.handoverSummary, /should-be-redacted|secret-in-history/);
  assert.match(agyReply.effectivePrompt, /已从原生对话续接/);
  assert.match(agyReply.effectivePrompt, /Now wire up the frontend panel/);

  // 4) Codex native chat WITHOUT threadId falls back to handover continuation
  const codexNoThread = prepareChatReply({
    chat: {chatId: sessionKey('codex', randomUUID()), origin: 'native', lead: 'codex'},
    prompt: 'Follow up question'
  });
  assert.equal(codexNoThread.mode, 'handover_continuation');
  assert.equal(codexNoThread.continuedFromNative, true);

  // 5) Validation errors
  assert.throws(() => prepareChatReply({chat: null, prompt: 'hi'}), /chat descriptor/);
  assert.throws(() => prepareChatReply({chat: {chatId: 'c1'}, prompt: '   '}), /non-empty/);
});

test('the latest terminal batch determines status, while unresolved decisions take priority', () => {
  const chatId = sessionKey('codex', randomUUID());
  const chat = statuses => normalizeChatEntry({chatId, batches: statuses.map((status, i) => ({
    id: randomUUID(), start: i+1, status
  }))});
  assert.equal(chat(['failed', 'done']).status, 'done');
  assert.equal(chat(['done', 'failed']).status, 'failed');
  assert.equal(chat(['running', 'done']).status, 'running');
  assert.equal(chat(['needs_input', 'running']).status, 'needs_input');
});

test('a batch-only chat keeps the last goal and result in both CLI and native fallback prompts', () => {
  const stream = {items:[{kind:'batch_card', goal:'fix the importer', summary:'found 2 invalid rows'}]};
  for (const origin of ['cli','native']) {
    const chat = {chatId:'chat', origin, lead:'workbuddy'};
    const reply = prepareChatReply({chat, stream, prompt:'summarize'});
    assert.match(reply.effectivePrompt,/fix the importer/);
    assert.match(reply.effectivePrompt,/found 2 invalid rows/);
  }
});

test('summarizeChatTitle produces concise stable conversation titles across multi-batch runs', () => {
  // Strips command preambles, subordinate member clauses, and colon details
  assert.equal(
    summarizeChatTitle({
      batches: [{start: 1000, goal: '简单加法协作测试：计算 789 + 654。M1（antigravity）负责计算，M2负责复核'}]
    }),
    '简单加法协作测试'
  );
  assert.equal(
    summarizeChatTitle({
      batches: [{start: 1000, goal: '请帮我用 Hivantoji 启动蜂群：重构支付网关。要求：不能破坏兼容'}]
    }),
    '重构支付网关'
  );

  // Stability: adding newer batches does not change the earliest/root conversation title
  const b1 = {id: randomUUID(), start: 1000, activity: 1000, goal: '简单加法协作测试：计算 789 + 654。M1（antigravity）负责...'};
  const b2 = {id: randomUUID(), start: 5000, activity: 5000, goal: '第二批完全不同的追加任务说明'};
  const c1 = normalizeChatEntry({chatId: 'workspace:' + '1'.repeat(24), lead: 'codex', batches: [b1]});
  const c2 = normalizeChatEntry({chatId: 'workspace:' + '1'.repeat(24), lead: 'codex', batches: [b1, b2]});
  assert.equal(c1.title, '简单加法协作测试');
  assert.equal(c2.title, '简单加法协作测试');

  // Alias and nativeTitle take precedence over batch goal
  assert.equal(summarizeChatTitle({alias: '自定义别名', nativeTitle: '原生标题', batches: [b1]}), '自定义别名');
  assert.equal(summarizeChatTitle({nativeTitle: '原生标题：详情', batches: [b1]}), '原生标题');
});
