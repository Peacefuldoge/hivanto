import { readFile, lstat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const count = n => Number.isSafeInteger(n) && n >= 0;
const inflate = zlib.zstdDecompress && promisify(zlib.zstdDecompress);
const maxBytes = 32 * 1024 * 1024;

// Output and input include their respective reasoning and cache subcounts.
function tokens(u, dsh = false) {
  if (!count(u?.totalTokens)) return;
  const out = { total: u.totalTokens };
  const cached = dsh ? u.cacheReadTokens : u.cachedReadTokens ?? u.cachedInputTokens;
  const reasoning = u.reasoningOutputTokens ?? u.thoughtTokens;
  if (count(u.outputTokens)) out.output = u.outputTokens;
  if (count(cached)) out.cached = cached;
  if (count(reasoning)) out.reasoning = reasoning;
  if (count(u.inputTokens)) {
    // Harness reports cache hits separately. Use the authoritative total even
    // if a future client changes which categories are included in input.
    out.input = dsh && count(out.output) && out.total >= out.output
      ? out.total - out.output : u.inputTokens;
  }
  return out;
}

export const deepseekTokens = usage => tokens(usage, true);
export { add as addUsage };

function add(previous, turn) {
  if (!previous) return turn;
  const result = {};
  for (const key of Object.keys(turn)) {
    if (count(previous[key]) && count(turn[key] + previous[key]))
      result[key] = previous[key] + turn[key];
  }
  return result;
}

function context(used, size, estimated = false) {
  return count(used) && count(size) && size > 0 ? { used, size, estimated } : {};
}

function publish(onUsage, snapshot) {
  // The read-only observer must never interrupt or retry an inference request.
  try { onUsage(snapshot); } catch {}
}

// Codex sends successive thread totals. Never add the notifications together.
export function codexUsage(sessionId, onUsage) {
  let previous;
  return u => {
    const total = tokens(u?.total);
    if (total && previous && total.total < previous.total) return;
    if (total) previous = total;
    const window = context(u?.last?.totalTokens, u?.modelContextWindow, true);
    publish(onUsage, { sessionId, ...previous, ...window, ...(!total && { partial: true }) });
  };
}

// Harness v4 project directory encoding. Never scan other conversations.
export function projectKey(cwd) {
  const slug = cwd.replace(/[\\/:]+/g, '-').replace(/[^A-Za-z0-9._-]/g,
    c => '~' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')).replace(/^-+/, '');
  return '--' + (slug || 'root').slice(0, 251) + '--';
}

export async function deepseekUsage(cwd, sessionId, turn, home = process.env.DSH_HOME || join(homedir(), '.dsh')) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(sessionId)) return;
  const path = join(home, 'sessions', projectKey(cwd), sessionId, 'session.v4.jsonl');
  let body;
  for (const file of [path + '.zstd', path]) {
    const info = await lstat(file).catch(() => null);
    if (!info?.isFile() || info.size > maxBytes) continue;
    const data = await readFile(file);
    if (file === path) body = data;
    else if (inflate) body = await inflate(data, { maxOutputLength: maxBytes });
    break;
  }
  if (!body) return;
  const [first, ...lines] = body.toString('utf8').trim().split('\n');
  const header = JSON.parse(first);
  if (header.type !== 'session' || header.version !== 4 || header.id !== sessionId || header.cwd !== cwd) return;
  let sum, partial = false;
  const seen = new Set(), turns = new Set();
  for (const line of lines) {
    const { type, seq, data } = JSON.parse(line);
    if (type !== 'assistant/message' || !count(seq) || seen.has(seq)) continue;
    seen.add(seq);
    // The embedded stream can repeat the same usage. Only the committed
    // message counts, even when the whole log is reread on a later turn.
    const usage = deepseekTokens(data?.usage);
    if (!usage) { partial = true; continue; }
    turns.add(data.turn);
    sum = add(sum, usage);
  }
  if (sum) return { ...sum, ...((partial || turns.size < turn) && { partial: true }) };
}

export function codebuddyProjectKey(cwd) {
  return cwd
    .replace(/^([A-Za-z]):/, (_, d) => d.toLowerCase())
    .replace(/[\\/:]+/g, '-')
    .replace(/[^A-Za-z0-9._-]/g, '-')
    .replace(/^-+/, '');
}

function workbuddyTokens(entry) {
  const u = entry?.providerData?.usage;
  const raw = entry?.providerData?.rawUsage;
  const msg = entry?.message?.usage;
  const total = u?.totalTokens ?? raw?.total_tokens ?? msg?.total_tokens;
  if (!count(total)) return;
  const out = { total };
  const input = u?.inputTokens ?? raw?.prompt_tokens ?? msg?.input_tokens;
  const output = u?.outputTokens ?? raw?.completion_tokens ?? msg?.output_tokens;
  const detailCached = Array.isArray(u?.inputTokensDetails)
    ? u.inputTokensDetails.reduce((n, d) => n + (count(d?.cached_tokens) ? d.cached_tokens : 0), 0)
    : undefined;
  const cached = count(detailCached) && detailCached > 0
    ? detailCached
    : (raw?.cache_read_input_tokens ?? raw?.prompt_cache_hit_tokens ?? raw?.cached_tokens ?? detailCached);
  const detailReasoning = Array.isArray(u?.outputTokensDetails)
    ? u.outputTokensDetails.reduce((n, d) => n + (count(d?.reasoning_tokens) ? d.reasoning_tokens : 0), 0)
    : undefined;
  const reasoning = count(detailReasoning) && detailReasoning > 0
    ? detailReasoning
    : (raw?.completion_thinking_tokens ?? raw?.completion_tokens_details?.reasoning_tokens ?? detailReasoning);
  if (count(input)) out.input = input;
  if (count(output)) out.output = output;
  if (count(cached)) out.cached = cached;
  if (count(reasoning)) out.reasoning = reasoning;
  return out;
}

export async function workbuddyUsage(cwd, sessionId, turn, homes) {
  if (!cwd || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(sessionId)) return;
  const roots = homes ? (Array.isArray(homes) ? homes : [homes]) : [
    process.env.CODEBUDDY_HOME,
    join(homedir(), '.codebuddy'),
    process.env.WORKBUDDY_HOME,
    join(homedir(), '.workbuddy'),
  ].filter(Boolean);
  const slug = codebuddyProjectKey(cwd);
  const slugs = [...new Set([slug, '-' + slug])];
  let body;
  for (const home of [...new Set(roots)]) {
    for (const dir of slugs) {
      const file = join(home, 'projects', dir, sessionId + '.jsonl');
      const info = await lstat(file).catch(() => null);
      if (!info?.isFile() || info.size > maxBytes) continue;
      body = await readFile(file, 'utf8');
      break;
    }
    if (body) break;
  }
  if (!body) return;
  const normCwd = cwd.toLowerCase();
  let sum, partial = false, messages = 0, used;
  const seen = new Set();
  for (const rawLine of body.split(/\r?\n/)) {
    if (!rawLine.trim()) continue;
    let line;
    try { line = JSON.parse(rawLine); } catch { continue; }
    if (typeof line.cwd === 'string' && line.cwd.toLowerCase() !== normCwd) continue;
    if (line.type === 'context-usage' && count(line.contextTokens)) {
      used = line.contextTokens;
      continue;
    }
    if (line.type !== 'message' || line.role !== 'assistant' || line.sessionId !== sessionId) continue;
    const dedup = line.id || line.providerData?.messageId;
    if (dedup && seen.has(dedup)) continue;
    if (dedup) seen.add(dedup);
    const usage = workbuddyTokens(line);
    if (!usage) { partial = true; continue; }
    messages++;
    sum = add(sum, usage);
  }
  if (sum) return { ...sum, ...(count(used) ? { used } : {}), ...((partial || messages < turn) && { partial: true }) };
}

function kimiTokens(u) {
  if (![u?.inputOther, u?.output, u?.inputCacheRead, u?.inputCacheCreation].every(count)) return;
  const input = u.inputOther + u.inputCacheRead + u.inputCacheCreation;
  return tokens({ inputTokens: input, outputTokens: u.output, cachedReadTokens: u.inputCacheRead,
    totalTokens: input + u.output });
}

// Kimi Code 2.x does not include token totals in its ACP prompt response.
// Use only the index entry for this newly created session and exact cwd.
export async function kimiUsage(cwd, sessionId, turn, home = process.env.KIMI_CODE_HOME || join(homedir(), '.kimi-code'), childUsage) {
  if (!cwd || !/^session_[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(sessionId)) return;
  const read = async file => {
    const info = await lstat(file);
    if (info.isFile() && info.size <= maxBytes) return readFile(file, 'utf8');
    return '';
  };
  const index = await read(join(home, 'session_index.jsonl'));
  let dir;
  for (const line of index.split('\n')) {
    if (!line.includes(sessionId)) continue;
    const entry = JSON.parse(line);
    if (entry.sessionId !== sessionId || entry.clientKind !== 'acp' ||
        relative(entry.workDir, cwd) !== '') continue;
    const path = resolve(entry.sessionDir);
    if (basename(path) === sessionId && relative(dirname(dirname(path)), join(home, 'sessions')) === '') dir = path;
  }
  if (!dir) return;
  const wire = await read(join(dir, 'agents', 'main', 'wire.jsonl'));
  let sum, partial = false;
  const turns = new Set();
  for (const line of wire.split('\n')) {
    if (!line.trim()) continue;
    const row = JSON.parse(line);
    if (row.type === 'subagent.completed' && childUsage) {
      const usage = kimiTokens(row.usage);
      if (usage) childUsage(row.subagentId, usage);
    }
    if (row.agentId !== 'main') continue;
    if (row.type === 'turn.ended' && count(row.turnId)) turns.add(row.turnId);
    // step.end and subagent.completed repeat usage already recorded elsewhere.
    if (row.type !== 'usage.record' || row.usageScope !== 'turn') continue;
    const usage = kimiTokens(row.usage);
    if (usage) sum = add(sum, usage);
    else partial = true;
  }
  if (sum) return { ...sum, ...((partial || turns.size < turn) && { partial: true }) };
}

export function acpUsage(provider, cwd, sessionId, onUsage, childUsage) {
  let sum, current, window = {}, partial = false, turn = 0;
  return {
    update(u) {
      window = context(u.used, u.size);
      // ACP v1 stable can omit response.usage. Agy mirrors it here, sometimes
      // more than once. Replace the pending turn and commit only at prompt end.
      const usage = tokens(u._meta?.antigravity?.turnUsage);
      if (usage) current = usage;
    },
    async finish(response) {
      turn++;
      if (provider === 'deepseek' || provider === 'workbuddy' ||
          (provider === 'kimi' && !tokens(response?.usage))) {
        // The write to the local log can race the ACP completion.
        const reader = provider === 'deepseek' ? deepseekUsage : provider === 'workbuddy' ? workbuddyUsage :
          (dir, sid, n) => kimiUsage(dir, sid, n, undefined, childUsage);
        let snapshot;
        for (const delay of [0, 60, 180]) {
          if (delay) await sleep(delay);
          snapshot = await reader(cwd, sessionId, turn).catch(() => undefined);
          if (snapshot && !snapshot.partial) break;
        }
        if (snapshot) sum = snapshot;
        partial = !snapshot || !!snapshot.partial;
      } else {
        const usage = tokens(response?.usage) ?? current;
        // OpenCode 2.x reports uncached input and cache reads separately.
        if (provider === 'opencode' && count(usage?.input) && count(usage.output) &&
            usage.total === usage.input + usage.output + usage.cached + (response?.usage?.cachedWriteTokens ?? 0))
          usage.input = usage.total - usage.output;
        if (usage) sum = add(sum, usage);
        else partial = true;
      }
      publish(onUsage, { sessionId, ...sum, ...window, ...(partial && { partial: true }) });
      current = undefined;
      window = {};
    },
  };
}
