import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { runAcp } from '../src/acp.js';
import { resident } from '../src/resident.js';
import { acpUsage, codebuddyProjectKey, deepseekUsage, workbuddyUsage } from '../src/usage.js';

const acp = mode => ({
  id: 'antigravity', kind: 'acp', command: process.execPath,
  args: [fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url)), mode]
});

test('probe prefers a supplied advertised model and its efforts unless explicitly selected', async () => {
  const probe = (preferredModel, model) => runAcp({
    provider: acp('efforts'), cwd: process.cwd(), model, preferredModel, signal: AbortSignal.timeout(8000), event() {}
  }, { probe: true });
  const preferred = await probe('m2');
  assert.equal(preferred.model, 'm2');
  assert.deepEqual(preferred.efforts, ['low', 'high']);
  assert.equal((await probe('unavailable')).model, 'm1');
  assert.equal((await probe('m2', 'm1')).model, 'm1');
});

test('Antigravity counts identical turns independently but mirrored notifications only once', async t => {
  const snapshots = [];
  const session = resident({ provider: acp('usage'), onUsage: data => snapshots.push(data) });
  t.after(() => session.close());
  for (const prompt of ['one', 'two']) await session.ask(prompt, AbortSignal.timeout(8000));
  assert.deepEqual(snapshots, [1, 2].map(i => ({
    sessionId: 'fixture-01', total: 24 * i, input: 20 * i, output: 4 * i, cached: 10 * i, reasoning: 3 * i,
    used: 38, size: 1024, estimated: false
  })));
});

test('missing counts remain unknown, context is independent and partial totals stay marked', async () => {
  const snapshots = [];
  const meter = acpUsage('antigravity', '', 's', snapshot => snapshots.push(snapshot));
  meter.update({ used: 20, size: 40 });
  await meter.finish({});
  await meter.finish({ usage: { totalTokens: 12 } });
  assert.deepEqual(snapshots, [
    { sessionId: 's', partial: true, used: 20, size: 40, estimated: false },
    { sessionId: 's', partial: true, total: 12 }
  ]);
  const faulty = acpUsage('antigravity', '', 's', () => { throw Error('observer failed'); });
  await faulty.finish({});
});

test('Codex uses thread totals, excludes foreign updates and estimates context from last usage', async t => {
  const snapshots = [];
  const session = resident({
    provider: { kind: 'codex', id: 'codex', command: process.execPath,
      args: [fileURLToPath(new URL('./fixtures/meter-app.mjs', import.meta.url))] },
    onUsage: data => snapshots.push(data)
  });
  t.after(() => session.close());
  for (const prompt of ['one', 'two']) await session.ask(prompt, AbortSignal.timeout(8000));
  assert.deepEqual(snapshots, [1, 2].map(i => ({
    sessionId: 'current', total: 110 * i, input: 100 * i, output: 10 * i,
    cached: 85 * i, reasoning: 5 * i, used: 110, size: 512, estimated: true
  })));
});

test('DeepSeek only reads matching v4 sessions, deduplicates seq and ignores embedded stream usage', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-fixture-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = 'C:\\Users\\User Name\\Temp\\swarm-resident-sample';
  const id = '12345678-1234-4234-8234-123456789abc';
  const dir = join(root, 'sessions', '--C-Users-User~0020Name-Temp-swarm-resident-sample--', id);
  await mkdir(dir, { recursive: true });
  const file = join(dir, 'session.v4.jsonl' + (zlib.zstdCompressSync ? '.zstd' : ''));
  const usage = { totalTokens: 5793, inputTokens: 671, outputTokens: 2, cacheReadTokens: 5120 };
  const first = { type: 'assistant/message', seq: 5, data: { turn: 1, usage, stream: [{ usage }] } };
  async function write(sessionId, ...messages) {
    const rows = [{ type: 'session', version: 4, id: sessionId, cwd }, ...messages];
    const data = Buffer.from(rows.map(row => JSON.stringify(row)).join('\n'));
    await writeFile(file, zlib.zstdCompressSync?.(data) ?? data);
  }
  await write('wrong-session', first);
  assert.equal(await deepseekUsage(cwd, id, 1, root), undefined);
  assert.equal(await deepseekUsage(cwd, '../other', 1, root), undefined);
  await write(id, first, first);
  const sum = { total: 5793, input: 5791, output: 2, cached: 5120 };
  assert.deepEqual(await deepseekUsage(cwd, id, 1, root), sum);
  assert.deepEqual(await deepseekUsage(cwd, id, 2, root), { ...sum, partial: true });
  await write(id, first, { ...first, seq: 7, data: { turn: 2, usage } });
  assert.deepEqual(await deepseekUsage(cwd, id, 2, root),
    { total: 11586, input: 11582, output: 4, cached: 10240 });
});

test('WorkBuddy reads local CodeBuddy JSONL sessions, deduplicates messages and sums turns', async t => {
  const root = await mkdtemp(join(tmpdir(), 'wb-fixture-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = 'C:\\Users\\student\\AppData\\Local\\Temp\\swarm-resident-sample';
  assert.equal(codebuddyProjectKey(cwd), 'c-Users-student-AppData-Local-Temp-swarm-resident-sample');
  const id = '01a2ce1c-fd29-7779-a6fb-5ad7d324407c';
  const dir = join(root, 'projects', codebuddyProjectKey(cwd));
  await mkdir(dir, { recursive: true });
  const file = join(dir, id + '.jsonl');
  const turn1 = {
    id: 'msg-1', type: 'message', role: 'assistant', sessionId: id, cwd: cwd.toLowerCase(),
    providerData: {
      usage: { inputTokens: 6158, outputTokens: 25, totalTokens: 6183, inputTokensDetails: [{ cached_tokens: 4000 }], outputTokensDetails: [{ reasoning_tokens: 22 }] }
    }
  };
  const turn2 = {
    id: 'msg-2', type: 'message', role: 'assistant', sessionId: id, cwd: cwd.toLowerCase(),
    providerData: {
      usage: { inputTokens: 3000, outputTokens: 100, totalTokens: 3100, inputTokensDetails: [{ cached_tokens: 2500 }], outputTokensDetails: [{ reasoning_tokens: 40 }] }
    }
  };
  const ctx = { id: 'ctx-1', type: 'context-usage', contextTokens: 6158, cwd: cwd.toLowerCase() };
  await writeFile(file, [turn1, turn1, ctx].map(x => JSON.stringify(x)).join('\n') + '\n');
  assert.equal(await workbuddyUsage(cwd, '../escape', 1, root), undefined);
  assert.deepEqual(await workbuddyUsage(cwd, id, 1, root),
    { total: 6183, input: 6158, output: 25, cached: 4000, reasoning: 22, used: 6158 });
  assert.deepEqual(await workbuddyUsage(cwd, id, 2, root),
    { total: 6183, input: 6158, output: 25, cached: 4000, reasoning: 22, used: 6158, partial: true });
  await writeFile(file, [turn1, turn2, { ...ctx, contextTokens: 9200 }].map(x => JSON.stringify(x)).join('\n') + '\n');
  assert.deepEqual(await workbuddyUsage(cwd, id, 2, root),
    { total: 9283, input: 9158, output: 125, cached: 6500, reasoning: 62, used: 9200 });
});
