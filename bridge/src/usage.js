import { readFile, lstat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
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

export function acpUsage(provider, cwd, sessionId, onUsage) {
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
      if (provider === 'deepseek') {
        // The write to the local log can race the ACP completion.
        let snapshot;
        for (const delay of [0, 60, 180]) {
          if (delay) await sleep(delay);
          snapshot = await deepseekUsage(cwd, sessionId, turn).catch(() => undefined);
          if (snapshot && !snapshot.partial) break;
        }
        if (snapshot) sum = snapshot;
        partial = !snapshot || !!snapshot.partial;
      } else {
        const usage = tokens(response?.usage) ?? current;
        if (usage) sum = add(sum, usage);
        else partial = true;
      }
      publish(onUsage, { sessionId, ...sum, ...window, ...(partial && { partial: true }) });
      current = undefined;
      window = {};
    },
  };
}
