import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { home, locate, settings, win } from '../src/config.js';
import { createBridgeSessions } from '../src/native.js';

test('Bridge rejects a different fixed project and never opens whole-project controls for scoped registrations', async () => {
  const project = () => realpathSync.native(home);
  const sessions = createBridgeSessions({ project });
  await assert.rejects(sessions.get({ project: tmpdir() }), /不匹配/);
  await sessions.close();
  await assert.rejects(sessions.get({}), /正在关闭/);
  const limited = createBridgeSessions({ project, scope: ['src'] });
  await assert.rejects(limited.get({}), /scope/);
  await limited.close();
});

test('detect a user-installed Antigravity CLI without a config file, respecting the explicit override', t => {
  const dir = mkdtempSync(join(tmpdir(), 'hivantoji-bin-'));
  const saved = { HIVANTOJI_HOME: process.env.HIVANTOJI_HOME, SWARM_AGY: process.env.SWARM_AGY };
  t.after(() => {
    for (const [key,value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  const file = join(dir, 'bin', win ? 'agy.exe' : 'agy');
  mkdirSync(join(dir, 'bin'));
  writeFileSync(file, '', { mode: 0o700 });
  process.env.HIVANTOJI_HOME = dir;
  delete process.env.SWARM_AGY;
  assert.equal(settings().providers.get('antigravity').command, file);
  process.env.SWARM_AGY = process.execPath;
  assert.equal(settings().providers.get('antigravity').command, process.execPath);
});

const git = locate('git');
test('Hivantoji MCP serves both tool families and isolates Bridge state by project', {
  timeout: 30000, skip: !git && 'requires Git',
}, async t => {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'hivantoji-test-')));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(SWARM_|GIT_|HIVANTOJI_)/i.test(key)));
  env.SWARM_BRIDGE_CONFIG = join(dir, 'trusted.json');
  writeFileSync(env.SWARM_BRIDGE_CONFIG, JSON.stringify({
    agents: { fixture: { name: 'Test', command: process.execPath, args: [join(home, 'test', 'fixtures', 'agent.mjs')] } },
  }));
  const first = join(dir,'first'), second = join(dir,'second');
  let child;
  // Windows keeps a live process's working directory locked. Release it even
  // on assertion failure before the test attempts to remove the fixture.
  t.after(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const stopped = once(child,'exit');
      child.kill();
      await stopped;
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  for (const cwd of [first, second]) {
    mkdirSync(cwd);
    const run = (...args) => execFileSync(git, ['-c','core.hooksPath=',...args],
      { cwd, env, stdio: 'pipe', windowsHide: true, timeout: 5000 });
    run('init','-q');
    run('-c','user.name=Test','-c','user.email=test@example.invalid',
      '-c','commit.gpgSign=false','commit','--allow-empty','-m','seed');
  }
  child = spawn(process.execPath, [
    join(home,'..','host','native.mjs'), 'codex', '--registered', '--unified',
    '--allow-dir', dir, '--max-members','2',
  ], { cwd: dir, env, stdio:'pipe', windowsHide:true });
  const exit = once(child, 'exit');
  let stderr = '', seq = 0;
  child.stderr.on('data', data => stderr += data);
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = body => child.stdin.write(JSON.stringify({ jsonrpc:'2.0', ...body })+'\n');
  async function request(method, params) {
    send({ id:++seq, method, params });
    const { value, done } = await lines.next();
    assert.ok(!done, stderr);
    const message = JSON.parse(value);
    assert.equal(message.id,seq);
    assert.ok(message.result, JSON.stringify(message.error));
    return message.result;
  }
  const info = await request('initialize', {
    protocolVersion:'2025-06-18', capabilities:{}, clientInfo:{ name:'test',version:'1' },
  });
  assert.equal(info.serverInfo.name,'hivantoji');
  send({ method:'notifications/initialized' });
  const { tools } = await request('tools/list',{});
  assert.equal(tools.filter(t => t.name.startsWith('swarm_')).length, 14);
  const query = tools.find(t => t.name === 'swarm_query');
  assert.equal(query.annotations.readOnlyHint, true);
  assert.deepEqual(query.inputSchema.properties.scope.enum, ['current', 'authorized', 'all']);
  assert.deepEqual(tools.find(t=>t.name==='swarm_turn').inputSchema.required,['contextKey','intent']);
  const space = tools.find(t => t.name === 'swarm_space');
  assert.deepEqual(space.inputSchema.required, ['action']);
  assert.ok(space.inputSchema.properties.action.enum.includes('resolve'));
  assert.equal(space.inputSchema.additionalProperties, false);
  assert.equal(space.annotations.readOnlyHint, false);
  assert.deepEqual(tools.find(t => t.name === 'swarm_context').inputSchema.properties.space.enum, ['auto','outside','free']);
  const workspace=tools.find(t=>t.name==='swarm_workspace');
  assert.deepEqual(workspace.inputSchema.properties.action.enum,['open','status']);
  assert.deepEqual(workspace.inputSchema.properties.view.enum,['overview','current','delivery']);
  assert.equal(workspace.inputSchema.additionalProperties,false);
  assert.equal(workspace.annotations.readOnlyHint,false);
  const reader=tools.find(t=>t.name==='swarm_dot_read');
  assert.equal(reader.annotations.readOnlyHint,true);
  assert.deepEqual(reader.inputSchema.required,['feed']);
  const watcher=tools.find(t=>t.name==='swarm_watch');
  assert.deepEqual(watcher.inputSchema.required,['id','action']);
  assert.equal(watcher.inputSchema.additionalProperties,false);
  assert.equal(watcher.annotations.readOnlyHint,false);
  assert.equal(tools.find(t=>t.name==='swarm_context').annotations.readOnlyHint,true);
  assert.equal(tools.find(t=>t.name==='swarm_start').inputSchema.properties.inherit.type,'boolean');
  assert.equal(tools.filter(t => t.name.startsWith('bridge_')).length, 7);
  for (const tool of tools) assert.ok(tool.inputSchema.properties.project);
  const handoff = tools.find(t => t.name === 'swarm_handoff');
  assert.deepEqual(handoff.inputSchema.required, ['provider']);
  assert.deepEqual(handoff.inputSchema.properties.provider.enum, ['codex', 'antigravity', 'claude', 'kimi', 'opencode', 'local']);
  assert.equal(handoff.annotations.readOnlyHint, false);
  async function call(name, project, args = {}, error = false) {
    const result = await request('tools/call', { name, arguments: { project, ...args } });
    assert.equal(Boolean(result.isError),error,result.content[0].text);
    return error ? result.content[0].text : JSON.parse(result.content[0].text);
  }
  const background=await call('swarm_workspace',first,{action:'status'});
  assert.equal(background.running,false);
  assert.equal(background.active,false);
  await call('swarm_workspace', tmpdir(), {action:'status'}, true);
  const ticket = await call('swarm_context', first);
  assert.match(ticket.contextKey,/^[a-f0-9-]{36}$/);
  assert.match(await call('swarm_start', second, { mode:'solo',goal:'test',contextKey:ticket.contextKey,inherit:true }, true),/凭据/);
  await call('bridge_status', undefined, {}, true);
  await call('bridge_status', home, {}, true);
  assert.match(await call('swarm_handoff', home, { provider:'codex' }, true), /授权/);
  assert.match(await call('swarm_handoff', first, { provider:'antigravity' }, true), /原对话/);
  for (const extra of [{ member:'lead' }, { provider:'deepseek' }, { id:'latest' }, { confirm:true }]) {
    const error = await call('swarm_handoff', first, { provider:'codex', ...extra }, true);
    assert.match(error, /validation|invalid/i);
  }
  assert.deepEqual((await call('swarm_explore',first)).index,[]);
  const status = await call('bridge_status', first);
  assert.equal(status.project,first);
  assert.equal(status.limit,2);
  assert.equal(status.panelAvailable,true);
  const { url } = await call('bridge_panel',first);
  assert.match(await (await fetch(url)).text(), /Hivantoji/);
  const plan = { title:'Sum', provider:'fixture', prompt:'2 + 3' };
  const { id } = await call('bridge_start', first, { plan });
  const item = await call('bridge_read', first, { id, waitMs:5000 });
  assert.equal(item.output, 'reply m1 2 + 3');
  assert.deepEqual((await call('bridge_status',second)).roots,[]);
  await call('bridge_read',second,{ id },true);
  const original = await call('bridge_status',first);
  assert.equal(original.dashboard,status.dashboard);
  assert.equal(original.roots[0].id,id);
  child.stdin.end();
  assert.equal((await exit)[0], 0, stderr);
  await assert.rejects(fetch(url));
});
