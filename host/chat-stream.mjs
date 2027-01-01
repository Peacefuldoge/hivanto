// Unified Chat Interaction Stream & In-Page Reply/Resume for CLI-hosted and Desktop-native Chats.
// Strictly read-only on native logs and task stores (never acquires .owner.sqlite scheduler locks).
import {createHash} from 'node:crypto';
import {
  appendFileSync,
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  realpathSync
} from 'node:fs';
import {lstat, open, readdir, readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {isAbsolute, join, relative, resolve, sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {promisify} from 'node:util';
import {zstdDecompress} from 'node:zlib';
import {desktopHistory, workspaceHistory} from './desktop-history.mjs';
import {clientSessions} from './client-history.mjs';
import {load} from './providers.mjs';
import {isWorkspaceSession, projectId, sessionKey} from './sessions.mjs';

const {projectKey} = await load('usage');
const {scrub} = await load('process');
const decompress = promisify(zstdDecompress);

const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const NATIVE_SESSION_RE = /^(codex|antigravity|deepseek|workbuddy|claude|kimi|opencode):[a-f0-9]{24}$/;
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_.:-]{1,128}$/;
const DSH_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const MAX_TAIL_BYTES = 8 * 1024 * 1024;
const MAX_LINE_BYTES = 2 * 1024 * 1024;
const MAX_ZSTD_BYTES = 32 * 1024 * 1024;
const DEFAULT_LIMIT = 200;
const MAX_PROMPT_LENGTH = 16000;
const MAX_REPLY_LENGTH = 64000;

export const KNOWN_LEADS = Object.freeze(['codex', 'antigravity', 'deepseek', 'workbuddy', 'claude', 'kimi', 'opencode', 'local']);

const LEAD_LABELS = Object.freeze({
  codex: 'Codex',
  antigravity: 'Antigravity',
  deepseek: 'DeepSeek Harness',
  workbuddy: 'WorkBuddy',
  claude: 'Claude Code',
  kimi: 'Kimi Code',
  opencode: 'OpenCode',
  local: '本机模型',
  unknown: '未知主控'
});

const LEAD_ALIASES = Object.freeze({
  codex: 'codex',
  antigravity: 'antigravity',
  'antigravity-cli': 'antigravity',
  agy: 'antigravity',
  deepseek: 'deepseek',
  'deepseek-harness': 'deepseek',
  dsh: 'deepseek',
  workbuddy: 'workbuddy',
  codebuddy: 'workbuddy',
  claude: 'claude',
  'claude-code': 'claude',
  kimi: 'kimi',
  'kimi-code': 'kimi',
  opencode: 'opencode',
  'open-code': 'opencode',
  vllm: 'local',
  ollama: 'local',
  local: 'local'
});

const ACTIVE_STATUSES = new Set(['running', 'needs_input', 'paused']);
const STATUS_PRIORITY = Object.freeze({
  needs_input: 5,
  running: 4,
  paused: 3,
  failed: 2,
  done: 1,
  stop: 1,
  archive: 0,
  idle: 0
});

// ---------------------------------------------------------------------------
// Redaction & Path Safety Helpers
// ---------------------------------------------------------------------------

export function redactText(value, limit = 8000) {
  if (value == null) return '';
  let text = String(value);
  // Strip private key blocks before line/token patterns.
  text = text.replace(
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    '[hidden]'
  );
  // Strip JWTs and AWS access key IDs.
  text = text.replace(/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[hidden]');
  text = text.replace(/\bAKIA[0-9A-Z]{16}\b/g, '[hidden]');
  // Extended key/value credential redaction (access_token, refresh_token, etc.).
  text = text.replace(
    /((?:access|refresh|auth|session|client|api|private)[_-]?(?:token|secret|key)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi,
    '$1[hidden]'
  );
  // Apply standard Hivantoji process scrub (bearer, token/password/secret/api_key, sk-, ya29., AIza, gh*, ANSI, ctrl).
  return scrub(text, limit);
}

function redactTitle(value, maxLen = 96) {
  const cleaned = redactText(value, maxLen * 2)
    .replace(/[\p{C}\s]+/gu, ' ')
    .trim();
  if (!cleaned) return '';
  return [...cleaned].slice(0, maxLen).join('');
}

function parseJson(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function canonicalPath(p) {
  const resolved = resolve(String(p || '').replace(/^\\\\\?\\/, '') || '.');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function samePath(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  try {
    return relative(resolve(a.replace(/^\\\\\?\\/, '') || '.'), resolve(b)) === '';
  } catch {
    return false;
  }
}

function isInsideRoot(candidate, root) {
  if (typeof candidate !== 'string' || !isAbsolute(candidate)) return false;
  if (canonicalPath(candidate) === canonicalPath(root)) return true;
  const rel = relative(root, candidate);
  return Boolean(rel) && !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep);
}

function regularFileSync(path) {
  const stat = lstatSync(path, {throwIfNoEntry: false});
  if (stat?.isFile() && stat.nlink === 1) return stat;
  return null;
}

function childNamesSync(dir, wantDirs = true) {
  try {
    if (!lstatSync(dir).isDirectory()) return [];
    return readdirSync(dir, {withFileTypes: true})
      .filter(e => (wantDirs ? e.isDirectory() : e.isFile()))
      .map(e => e.name);
  } catch {
    return [];
  }
}

function safeChatFileKey(chatId) {
  const raw = String(chatId || '').trim();
  if (!raw || raw.includes('..') || raw.includes('/') || raw.includes('\\')) {
    return createHash('sha256').update(raw).digest('hex').slice(0, 32);
  }
  if (/^[a-zA-Z0-9_-]{1,64}$/.test(raw)) return raw;
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) + '-' +
    createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

function defaultCliStoreDir(root, storeDir) {
  if (storeDir) return join(storeDir, projectId(root));
  const home = process.env.HIVANTOJI_HOME || join(homedir(), '.hivantoji');
  return join(home, 'chat-streams', projectId(root));
}

function extractTextBlocks(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (typeof block === 'string') {
      parts.push(block);
    } else if (block && typeof block === 'object') {
      if (typeof block.text === 'string') parts.push(block.text);
      else if (typeof block.content === 'string') parts.push(block.content);
    }
  }
  return parts.join('\n');
}

function trimAntigravityHeader(s) {
  return String(s ?? '')
    .replace(/^(?:Created At: [^\n]+\n)?(?:Completed At: [^\n]+\n)?/, '')
    .trim();
}

// ---------------------------------------------------------------------------
// 1. Chat Metadata Normalization for Project Chat Lists
// ---------------------------------------------------------------------------

export function normalizeLead(value) {
  if (typeof value !== 'string') return 'unknown';
  const key = value.trim().toLowerCase();
  if (Object.hasOwn(LEAD_ALIASES, key)) return LEAD_ALIASES[key];
  const prefix = key.split(':')[0];
  if (Object.hasOwn(LEAD_ALIASES, prefix)) return LEAD_ALIASES[prefix];
  return 'unknown';
}

export function normalizeOrigin(row) {
  if (!row || typeof row !== 'object') return 'cli';
  if (row.origin === 'native' || row.origin === 'cli') return row.origin;
  if (isWorkspaceSession(row.sessionId) || isWorkspaceSession(row.chatId)) return 'cli';
  if (row.desktop === true) return 'native';
  const id = row.sessionId || row.chatId;
  if (typeof id === 'string' && NATIVE_SESSION_RE.test(id)) return 'native';
  return 'cli';
}

function normalizeBatchStatus(row) {
  if (row?.needsInput || (Array.isArray(row?.guard?.pending) && row.guard.pending.length > 0)) {
    return 'needs_input';
  }
  const s = String(row?.status || 'idle').toLowerCase();
  if (['running', 'done', 'failed', 'paused', 'stop', 'archive', 'needs_input'].includes(s)) return s;
  return 'idle';
}

function normalizeBatchRow(row) {
  const start = Number.isFinite(row.start) ? row.start : 0;
  const end = Number.isFinite(row.end) ? row.end : null;
  const activity = Number.isFinite(row.activity) ? row.activity : (end ?? start);
  const status = normalizeBatchStatus(row);
  const tokens = Number.isSafeInteger(row.tokens) && row.tokens >= 0
    ? row.tokens
    : (Number.isSafeInteger(row.sessionUsage?.total) && row.sessionUsage.total >= 0
      ? row.sessionUsage.total
      : null);
  return {
    id: row.id,
    mode: row.mode || 'solo',
    status,
    start,
    end,
    activity,
    title: redactTitle(row.title || row.goal || '', 96) || (row.id ? '批次 ' + String(row.id).slice(0, 8) : '未命名批次'),
    goal: row.goal ? redactText(row.goal, 300) : undefined,
    result: row.result ? redactText(row.result, 600) : undefined,
    tokens,
    partial: Boolean(row.partial || row.sessionUsage?.partial),
    previousRunId: row.previousRunId || null,
    inheritedFrom: row.inheritedFrom || null,
    needsDecision: status === 'needs_input',
    delivery: row.delivery || (row.commits || row.target ? {
      hasDiff: Boolean(row.commits?.length || row.target),
      branch: row.target || null,
      commitCount: Array.isArray(row.commits) ? row.commits.length : 0
    } : undefined)
  };
}

function compactTopicText(raw, maxCjk = 18, maxChars = 32) {
  let s = redactTitle(raw || '', 200);
  if (!s) return '';
  // Strip common command preambles
  s = s.replace(/^(?:(?:请(?:你)?(?:帮我)?|帮我|麻烦|用\s*hivantoji\s*|通过\s*hivantoji\s*|启动(?:蜂群|协作|任务)?|开启(?:蜂群|协作)?|执行(?:一次)?|做一个)\s*[：:，,]?\s*)+/i, '').trim();
  // Cut at first sentence/clause boundary or member assignment preamble
  s = s.split(/[\r\n。；;]|(?:M\d+\s*[（(])|(?:要求|注意|步骤|分工)\s*[：:]/)[0].trim();
  // If there is a concise topic label before colon (e.g. "简单加法协作测试：计算 789 + 654"), prefer the topic label
  const colonMatch = /^([^：:]{2,22})[：:]/.exec(s);
  if (colonMatch) {
    s = colonMatch[1].trim();
  }
  s = s.replace(/[，,、\s]+$/, '').trim();
  if (!s) return '';
  // Clamp smoothly by visual width (CJK = 1.6x ASCII)
  let width = 0;
  let out = '';
  const limit = maxCjk * 1.6;
  for (const ch of s) {
    const w = /[\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? 1.6 : 1;
    if (width + w > limit || out.length >= maxChars) {
      return out.trimEnd() + '…';
    }
    out += ch;
    width += w;
  }
  return out;
}

export function summarizeChatTitle({alias, nativeTitle, workspaceTitle, batches = [], title, lead = 'unknown', chatId = ''} = {}) {
  const cleanAlias = redactTitle(alias || '', 48);
  if (cleanAlias) return cleanAlias;
  const cleanNative = redactTitle(nativeTitle || '', 96);
  if (cleanNative) return compactTopicText(cleanNative, 20, 36) || cleanNative;

  // Pick earliest/root batch so sidebar title stays stable when new batches are added or switched
  let rootGoal = '';
  if (Array.isArray(batches) && batches.length) {
    const sorted = [...batches].sort((a, b) => ((a.start || a.activity || 0) - (b.start || b.activity || 0)));
    const isSynthetic = t => !t || /^(?:批次 [a-f0-9]{8}|未命名批次)$/i.test(String(t).trim());
    const firstWithText = sorted.find(b => b && ((b.goal && !isSynthetic(b.goal)) || (b.title && !isSynthetic(b.title))));
    if (firstWithText) rootGoal = firstWithText.goal || firstWithText.title || '';
  }
  const candidate = rootGoal || workspaceTitle || title || '';
  const topic = compactTopicText(candidate);
  if (topic) return topic;
  const label = LEAD_LABELS[lead] || lead || 'Hivantoji';
  return `${label} · ${String(chatId || 'chat').slice(-8)}`;
}

export function normalizeChatEntry(chat, options = {}) {
  const origin = normalizeOrigin(chat);
  const lead = normalizeLead(chat.lead || chat.sessionId || chat.chatId);
  const chatId = chat.chatId || chat.sessionId || `${origin}:${lead}:${chat.id || 'default'}`;
  const alias = redactTitle(options.aliases?.[chatId] ?? chat.alias ?? '', 48) || null;
  const nativeTitle = redactTitle(options.titles?.[chatId] ?? chat.nativeTitle ?? '', 96) || null;
  const workspaceTitle = redactTitle(chat.workspaceTitle ?? '', 96) || null;
  const batches = Array.isArray(chat.batches) ? chat.batches.map(normalizeBatchRow) : [];
  batches.sort((a, b) => (b.activity - a.activity) || (b.start - a.start));
  const fullTitle = alias || nativeTitle || workspaceTitle || redactTitle(chat.title ?? '', 96) || batches.at(-1)?.goal || batches.at(-1)?.title || `${LEAD_LABELS[lead] || lead} · ${chatId.slice(-8)}`;
  const title = summarizeChatTitle({alias, nativeTitle, workspaceTitle, batches, title: chat.title, lead, chatId});

  const now = Date.now();
  const explicitStatus = normalizeBatchStatus(chat);
  // Batches are newest first. Only active states outrank the last finished batch.
  let status = ACTIVE_STATUSES.has(explicitStatus) ? explicitStatus : (batches[0]?.status ?? explicitStatus);
  let lastActivity = Number.isFinite(chat.lastActivity) ? chat.lastActivity : 0;
  let createdAt = Number.isFinite(chat.createdAt) ? chat.createdAt : Infinity;
  let tokens = 0;
  let measured = 0;
  let partial = false;
  let durationMs = 0;

  for (const b of batches) {
    if (ACTIVE_STATUSES.has(b.status) && STATUS_PRIORITY[b.status] > STATUS_PRIORITY[status]) status = b.status;
    if (b.activity > lastActivity) lastActivity = b.activity;
    if (b.start > 0 && b.start < createdAt) createdAt = b.start;
    durationMs += Math.max(0, (b.end ?? (b.status === 'running' ? now : b.start)) - b.start);
    if (b.tokens !== null) {
      tokens += b.tokens;
      measured++;
    } else {
      partial = true;
    }
    if (b.partial) partial = true;
  }
  if (!Number.isFinite(createdAt)) createdAt = lastActivity || 0;

  const active = Boolean(chat.active) || ACTIVE_STATUSES.has(status) || batches.some(b => ACTIVE_STATUSES.has(b.status));
  const nativeSessionId = chat.nativeSessionId || options.nativeIds?.[chatId] || null;
  const continuedFromNative = Boolean(chat.continuedFromNative);

  return {
    chatId,
    lead,
    leadLabel: LEAD_LABELS[lead] || lead,
    origin,
    originLabel: origin === 'native' ? '桌面原生' : 'CLI 托管',
    nativeSessionId,
    title,
    fullTitle,
    alias,
    nativeTitle,
    active,
    status,
    lastActivity,
    createdAt,
    continuedFromNative,
    batchCount: batches.length,
    batches,
    stats: {
      batches: batches.length,
      tokens,
      measured,
      partial,
      durationMs
    }
  };
}

export function normalizeProjectChats(rows = [], options = {}) {
  const {aliases = {}, titles = {}, nativeIds = {}, leadFilter, originFilter, activeOnly = false, offset = 0, limit} = options;
  const groups = new Map();

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const origin = normalizeOrigin(row);
    const lead = normalizeLead(row.lead || row.sessionId || row.chatId);
    const chatId = row.chatId || row.sessionId || (row.id ? `${origin}:${lead}:${row.id}` : null);
    if (!chatId) continue;

    let group = groups.get(chatId);
    if (!group) {
      group = {
        chatId,
        lead,
        origin,
        nativeSessionId: row.nativeSessionId || nativeIds[chatId] || null,
        alias: aliases[chatId] ?? row.alias ?? null,
        nativeTitle: titles[chatId] ?? row.nativeTitle ?? null,
        workspaceTitle: row.workspaceTitle ?? null,
        title: row.title ?? null,
        continuedFromNative: Boolean(row.continuedFromNative),
        batches: []
      };
      groups.set(chatId, group);
    } else {
      if (group.lead === 'unknown' && lead !== 'unknown') group.lead = lead;
      if (!group.nativeSessionId && row.nativeSessionId) group.nativeSessionId = row.nativeSessionId;
      if (!group.alias && row.alias) group.alias = row.alias;
      if (!group.nativeTitle && row.nativeTitle) group.nativeTitle = row.nativeTitle;
      if (!group.workspaceTitle && row.workspaceTitle) group.workspaceTitle = row.workspaceTitle;
      if (row.continuedFromNative) group.continuedFromNative = true;
    }

    if (row.id) group.batches.push(row);
  }

  let list = [...groups.values()].map(g => normalizeChatEntry(g, {aliases, titles, nativeIds}));

  if (leadFilter && leadFilter !== 'all') {
    const targetLead = normalizeLead(leadFilter);
    list = list.filter(c => c.lead === targetLead);
  }
  if (originFilter && originFilter !== 'all') {
    list = list.filter(c => c.origin === originFilter);
  }
  if (activeOnly) {
    list = list.filter(c => c.active);
  }

  list.sort((a, b) =>
    Number(b.active) - Number(a.active) ||
    (b.lastActivity - a.lastActivity) ||
    a.chatId.localeCompare(b.chatId)
  );

  const start = Math.max(0, Number.isInteger(offset) ? offset : 0);
  if (Number.isInteger(limit) && limit >= 0) {
    return list.slice(start, start + limit);
  }
  return start > 0 ? list.slice(start) : list;
}

// ---------------------------------------------------------------------------
// 2. Local CLI Chat Transcript Store & On-Demand Native Log Readers
// ---------------------------------------------------------------------------

export function appendCliChatMessage({root, chatId, role, text, time = Date.now(), meta = {}, storeDir}) {
  if (typeof root !== 'string' || !isAbsolute(root)) throw Error('Project root must be an absolute path');
  if (typeof chatId !== 'string' || !chatId.trim()) throw Error('chatId is required');
  if (!['user', 'assistant', 'system'].includes(role)) throw Error('Invalid message role');
  const dir = defaultCliStoreDir(root, storeDir);
  mkdirSync(dir, {recursive: true, mode: 0o700});
  const file = join(dir, safeChatFileKey(chatId) + '.jsonl');
  const existing = lstatSync(file, {throwIfNoEntry: false});
  if (existing && (!existing.isFile() || existing.nlink !== 1)) {
    throw Error('Refusing to write to non-regular CLI chat log');
  }
  const record = {
    id: meta.id || `msg-${time}-${Math.random().toString(36).slice(2, 8)}`,
    role,
    text: redactText(text, role === 'assistant' ? MAX_REPLY_LENGTH : MAX_PROMPT_LENGTH),
    time: Number.isFinite(time) ? time : Date.now(),
    ...(meta.filesRead?.length ? {filesRead:meta.filesRead} : {}),
    ...(meta.skills?.length ? {skills:meta.skills} : {}),
    ...(meta.batchId ? {batchId: meta.batchId} : {}),
    ...(meta.lead && normalizeLead(meta.lead) !== 'unknown' ? {lead: normalizeLead(meta.lead)} : {}),
    ...(typeof meta.model === 'string' && meta.model ? {model: redactText(meta.model, 160)} : {}),
    ...(typeof meta.effort === 'string' ? {effort: redactText(meta.effort, 80)} : {}),
    ...(meta.continuedFromNative ? {continuedFromNative: true} : {}),
    ...(meta.handoverSummary ? {handoverSummary: redactText(meta.handoverSummary, 2000)} : {})
  };
  appendFileSync(file, JSON.stringify(record) + '\n', {encoding: 'utf8', mode: 0o600});
  return record;
}

function readCliStoreMessages({root, chatId, storeDir, transcriptFile}) {
  const file = transcriptFile || join(defaultCliStoreDir(root, storeDir), safeChatFileKey(chatId) + '.jsonl');
  const stat = regularFileSync(file);
  if (!stat) return {messages: [], found: false};
  const fd = openSync(file, 'r');
  try {
    const size = Math.min(MAX_TAIL_BYTES, stat.size);
    const buf = Buffer.alloc(size);
    const read = readSync(fd, buf, 0, size, stat.size - size);
    const raw = buf.toString('utf8', 0, read);
    const lines = stat.size > size ? raw.split('\n').slice(1) : raw.split('\n');
    const messages = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      const row = parseJson(line);
      if (!row || !['user', 'assistant', 'system'].includes(row.role)) continue;
      const text = redactText(row.text ?? '', row.role === 'assistant' ? MAX_REPLY_LENGTH : MAX_PROMPT_LENGTH).trim();
      if (!text) continue;
      messages.push({
        kind: 'message',
        id: row.id || `cli-${messages.length}`,
        role: row.role,
        text,
        time: Number.isFinite(row.time) ? row.time : 0,
        source: 'cli-store',
        redacted: true,
        ...(row.batchId ? {batchId: row.batchId} : {}),
        ...(row.lead && normalizeLead(row.lead) !== 'unknown' ? {lead: normalizeLead(row.lead)} : {}),
        ...(typeof row.model === 'string' && row.model ? {model: redactText(row.model, 160)} : {}),
        ...(Array.isArray(row.filesRead) ? {filesRead:row.filesRead.filter(s=>typeof s==='string')} : {}),
        ...(Array.isArray(row.skills) ? {skills:row.skills.filter(s=>typeof s==='string')} : {}),
        ...(typeof row.effort === 'string' ? {effort: redactText(row.effort, 80)} : {}),
        ...(row.continuedFromNative ? {continuedFromNative: true} : {}),
        ...(row.handoverSummary ? {handoverSummary: redactText(row.handoverSummary, 2000)} : {})
      });
    }
    return {messages, found: true};
  } finally {
    closeSync(fd);
  }
}

// --- Codex Native Session Reader (~/.codex/sessions & archived_sessions) ---

function readCodexHeader(path) {
  const stat = regularFileSync(path);
  if (!stat) return null;
  const fd = openSync(path, 'r');
  try {
    const buf = Buffer.alloc(Math.min(MAX_LINE_BYTES, stat.size));
    const n = readSync(fd, buf, 0, buf.length, 0);
    const end = buf.indexOf(10);
    const slice = end >= 0 && end < n ? buf.subarray(0, end) : buf.subarray(0, n);
    const obj = parseJson(slice.toString('utf8'));
    if (obj?.type === 'session_meta' && obj.payload && UUID_RE.test(obj.payload.id)) {
      return obj.payload;
    }
  } finally {
    closeSync(fd);
  }
  return null;
}

function locateCodexRollout({base, root, chatId, nativeSessionId}) {
  const matchesId = id => {
    if (!UUID_RE.test(id)) return false;
    if (nativeSessionId && id.toLowerCase() === nativeSessionId.toLowerCase()) return true;
    return sessionKey('codex', id) === chatId;
  };
  let baseReal;
  try { baseReal = realpathSync.native(base); } catch { return null; }
  function inspect(file) {
    try {
      const stat = regularFileSync(file);
      if (!stat) return null;
      const rel = relative(baseReal, realpathSync.native(file));
      if (isAbsolute(rel) || rel.startsWith('..')) return null;
      const header = readCodexHeader(file);
      if (!header || header.parent_thread_id || header.source?.subagent || !matchesId(header.id)) return null;
      if (header.cwd && !samePath(header.cwd, root) && !isInsideRoot(header.cwd, root)) return null;
      return {file, stat, nativeId: header.id};
    } catch {
      return null;
    }
  }

  // 1) Optional read-only SQLite index lookup (never writes, never locks).
  const dbPath = join(base, 'state_5.sqlite');
  if (regularFileSync(dbPath)) {
    let db;
    try {
      db = new DatabaseSync(dbPath, {readOnly: true});
      db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
      const rows = nativeSessionId && UUID_RE.test(nativeSessionId)
        ? db.prepare('SELECT id, rollout_path, cwd FROM threads WHERE id=?').all(nativeSessionId)
        : db.prepare('SELECT id, rollout_path, cwd FROM threads WHERE rollout_path IS NOT NULL').all();
      for (const r of rows) {
        if (matchesId(r.id) && typeof r.rollout_path === 'string') {
          const located = inspect(r.rollout_path);
          if (located) return located;
        }
      }
    } catch {
      // Optional versioned index.
    } finally {
      db?.close();
    }
  }

  // 2) Fall back to filesystem discovery. Standard rollout names end in
  // the thread ID, so unrelated sessions need no header reads.
  function findIn(dir) {
    for (const name of childNamesSync(dir, false)) {
      if (!/^rollout-.*\.jsonl$/.test(name)) continue;
      const suffix = /-([a-f0-9-]{36})\.jsonl$/i.exec(name)?.[1];
      if (UUID_RE.test(suffix) && !matchesId(suffix)) continue;
      const located = inspect(join(dir, name));
      if (located) return located;
    }
    return null;
  }
  const archived = findIn(join(base, 'archived_sessions'));
  if (archived) return archived;
  const sessions = join(base, 'sessions');
  for (const year of childNamesSync(sessions).filter(x => /^\d{4}$/.test(x))) {
    for (const month of childNamesSync(join(sessions, year)).filter(x => /^\d\d$/.test(x))) {
      for (const day of childNamesSync(join(sessions, year, month)).filter(x => /^\d\d$/.test(x))) {
        const located = findIn(join(sessions, year, month, day));
        if (located) return located;
      }
    }
  }

  return null;
}

// Only inspect structured tool calls; never infer usage from ordinary chat text.
function observedSkill(tool,raw){
  const args=typeof raw==='string'?parseJson(raw):raw;
  const valid=s=>typeof s==='string'&&/^[\p{L}\p{N}_.:-]{1,100}$/u.test(s)?s:null;
  if(['skill','Skill','use_skill','load_skill','skills.read','skills__read','read_skill'].includes(tool))
    return valid(args?.package||args?.name||args?.skill||args?.skill_name);
  if(tool==='exec'&&typeof raw==='string'){
    const call=/(?:^|[=;(])\s*(?:await\s+)?tools\.skills__read\(\s*\{\s*["']?package["']?\s*:\s*["']([^"']+)["']/.exec(raw);
    return valid(call?.[1]);
  }
  let path;
  if(['read_file','view_file','Read','read'].includes(tool))path=args?.path||args?.file_path||args?.AbsolutePath;
  if(['shell_command','exec_command','shell'].includes(tool)){
    const command=args?.cmd||args?.command;
    const line=Array.isArray(command)?command.at(-1):command;
    if(typeof line==='string'&&/^\s*(?:Get-Content|cat|type|head|sed)\s/i.test(line))path=line;
  }
  if(typeof path!=='string')return null;
  return valid(/(?:^|[\\/])skills[\\/](?:\.system[\\/])?([^\\/]+)[\\/]SKILL\.md(?:["'\s]|$)/i.exec(path)?.[1]);
}

function trackSkills(){
  const all=new Set(),pending=new Set();
  return {
    observe(tool,args){
      const name=observedSkill(tool,args);
      if(name&&all.size<128){all.add(name);pending.add(name);}
    },
    next(role){
      if(role==='user')pending.clear();
      if(!pending.size)return {};
      const nativeSkills=[...pending];pending.clear();
      return {nativeSkills};
    },
    names:()=>[...all]
  };
}

function readCodexTranscript({root, chatId, nativeSessionId, homes}) {
  const base = homes?.codex || process.env.CODEX_HOME || join(homedir(), '.codex');
  const located = locateCodexRollout({base, root, chatId, nativeSessionId});
  if (!located) return {messages: [], batchAnchors: new Map(), nativeId: null, found: false};

  const {file, stat, nativeId} = located;
  const fd = openSync(file, 'r');
  const messages = [];
  const batchAnchors = new Map();
  const skills=trackSkills();
  try {
    const size = Math.min(MAX_TAIL_BYTES, stat.size);
    const buf = Buffer.alloc(size);
    const read = readSync(fd, buf, 0, size, stat.size - size);
    const raw = buf.toString('utf8', 0, read);
    const lines = stat.size > size ? raw.split('\n').slice(1) : raw.split('\n');
    let idx = 0;
    let lastMessage;
    for (const line of lines) {
      if (!line.trim() || line.length > MAX_LINE_BYTES) continue;
      const row = parseJson(line);
      if (!row?.payload) continue;
      const time = Date.parse(row.timestamp) || 0;
      const p = row.payload;

      if(row.type==='response_item'&&['function_call','custom_tool_call'].includes(p.type)&&p.status!=='failed')
        skills.observe(p.name,p.arguments??p.input);
      if(row.type==='event_msg'&&p.type==='item_completed'&&p.item?.status!=='failed'){
        const item=p.item;
        if(item?.type==='McpToolCall')skills.observe(item.tool,item.arguments);
        if(item?.type==='CommandExecution')skills.observe('shell',{command:item.command});
        if(item?.type==='SkillCall')skills.observe('skill',{name:item.name});
      }

      // Capture Hivantoji swarm_start MCP receipt anchor timestamp.
      if (row.type === 'event_msg' && p.type === 'item_completed' && p.item?.type === 'McpToolCall' &&
          p.item.server === 'hivantoji' && p.item.tool === 'swarm_start' && p.item.status === 'completed') {
        const out = parseJson(p.item.result?.content?.[0]?.text);
        const batchId = p.item.result?.structuredContent?.card?.run?.id || out?.id;
        if (batchId) batchAnchors.set(batchId, time);
        continue;
      }

      // Skip internal subagent envelope messages.
      if (row.type === 'response_item' && p.type === 'agent_message') {
        const firstText = p.content?.[0]?.text || '';
        if (/^Message Type: (MESSAGE|NEW_TASK|FINAL_ANSWER)\r?\n/.test(firstText)) continue;
      }

      let role = null;
      let text = '';
      if (row.type === 'response_item' && p.type === 'message' && (p.role === 'user' || p.role === 'assistant')) {
        role = p.role;
        text = extractTextBlocks(p.content);
      } else if (row.type === 'event_msg' && p.type === 'user_message') {
        role = 'user';
        text = typeof p.message === 'string' ? p.message : (typeof p.text === 'string' ? p.text : '');
      } else if (row.type === 'event_msg' && p.type === 'agent_message') {
        role = 'assistant';
        text = typeof p.message === 'string' ? p.message : (typeof p.text === 'string' ? p.text : '');
      } else if (row.type === 'event_msg' && p.type === 'item_completed' && p.item?.type === 'agentMessage') {
        role = 'assistant';
        text = typeof p.item.text === 'string' ? p.item.text : '';
      } else if (row.type === 'event_msg' && p.type === 'item_completed' && p.item?.type === 'userMessage') {
        role = 'user';
        text = typeof p.item.text === 'string' ? p.item.text : extractTextBlocks(p.item.content);
      }

      if (role && text.trim()) {
        // A rollout can report one turn as both a response item and an event.
        // Pair adjacent representations only, keeping repeated real messages.
        const representation = row.type === 'response_item' ? row.type : p.type;
        const body = text.trim();
        if (lastMessage?.role === role && lastMessage.body === body &&
            Math.abs(time - lastMessage.time) <= 2000 && !lastMessage.forms.has(representation)) {
          lastMessage.forms.add(representation);
          continue;
        }
        lastMessage = {role, body, time, forms: new Set([representation])};
        messages.push({
          kind: 'message',
          id: p.id || `codex-${idx++}`,
          role,
          text: redactText(body, 8000),
          time,
          source: 'native-codex',
          ...skills.next(role),
          redacted: true
        });
      }
    }
  } finally {
    closeSync(fd);
  }
  return {messages, batchAnchors, nativeSkills:skills.names(), nativeId, found: true};
}

// --- Antigravity Native Session Reader (~/.gemini/antigravity/brain) ---

async function locateAntigravityTranscript(brain, key) {
  if (!UUID_RE.test(key)) return null;
  try {
    let dir = brain;
    for (const part of [key, '.system_generated', 'logs']) {
      dir = join(dir, part);
      if (!(await lstat(dir)).isDirectory()) return null;
    }
    const file = join(dir, 'transcript.jsonl');
    const stat = await lstat(file);
    if (stat.isFile() && stat.nlink === 1) return {file, stat};
  } catch {
    // Missing or inaccessible.
  }
  return null;
}

async function readAntigravityTranscript({chatId, nativeSessionId, homes}) {
  const geminiBase = homes?.gemini || join(homedir(), '.gemini');
  const brains = homes?.antigravityBrain
    ? [homes.antigravityBrain]
    : [join(geminiBase, 'antigravity', 'brain'), join(geminiBase, 'antigravity-cli', 'brain')];

  const matchesId = key => {
    if (!UUID_RE.test(key)) return false;
    if (nativeSessionId && key.toLowerCase() === nativeSessionId.toLowerCase()) return true;
    return sessionKey('antigravity', key) === chatId;
  };

  let located = null;
  let resolvedId = null;

  for (const brain of brains) {
    if (nativeSessionId && UUID_RE.test(nativeSessionId)) {
      const info = await locateAntigravityTranscript(brain, nativeSessionId);
      if (info) {
        located = info;
        resolvedId = nativeSessionId;
        break;
      }
    }
    const entries = await readdir(brain, {withFileTypes: true}).catch(() => []);
    for (const entry of entries) {
      if (!entry.isDirectory() || !matchesId(entry.name)) continue;
      const info = await locateAntigravityTranscript(brain, entry.name);
      if (info) {
        located = info;
        resolvedId = entry.name;
        break;
      }
    }
    if (located) break;
  }

  if (!located) return {messages: [], batchAnchors: new Map(), nativeId: null, found: false};

  const size = Math.min(MAX_TAIL_BYTES, located.stat.size);
  const fd = await open(located.file, 'r').catch(() => null);
  if (!fd) return {messages: [], batchAnchors: new Map(), nativeId: resolvedId, found: false};

  const messages = [];
  const batchAnchors = new Map();
  const skills=trackSkills();
  try {
    const buf = Buffer.alloc(size);
    const {bytesRead} = await fd.read(buf, 0, size, located.stat.size - size);
    const raw = buf.toString('utf8', 0, bytesRead);
    const lines = located.stat.size > size ? raw.split('\n').slice(1) : raw.split('\n');
    let pendingTools = [];

    for (const line of lines) {
      if (!line.trim()) continue;
      const row = parseJson(line);
      if (!row || !Number.isInteger(row.step_index)) continue;
      const time = Date.parse(row.created_at) || 0;

      if (row.type === 'USER_INPUT' && row.source !== 'SYSTEM') {
        const text = trimAntigravityHeader(row.content);
        if (text) {
          messages.push({
            kind: 'message',
            id: `agy-${row.step_index}`,
            role: 'user',
            text: redactText(text, 8000),
            time,
            source: 'native-antigravity',
            ...skills.next('user'),
            redacted: true
          });
        }
      } else if (row.type === 'PLANNER_RESPONSE' && row.source === 'MODEL') {
        pendingTools = Array.isArray(row.tool_calls) ? [...row.tool_calls] : [];
        // Never expose row.thinking — only public assistant content.
        if (typeof row.content === 'string' && row.content.trim() && row.status === 'DONE') {
          messages.push({
            kind: 'message',
            id: `agy-${row.step_index}`,
            role: 'assistant',
            text: redactText(row.content.trim(), 8000),
            time,
            source: 'native-antigravity',
            ...skills.next('assistant'),
            redacted: true
          });
        }
      } else if (row.type === 'GENERIC' && row.source === 'MODEL') {
        const call = pendingTools.shift();
        if (!call || row.status !== 'DONE') continue;
        skills.observe(call.name,call.args);
        const isStart = call.name === 'mcp_hivantoji_swarm_start' ||
          (call.name === 'call_mcp_tool' &&
            String(call.args?.ServerName || '').replace(/^"|"$/g, '') === 'hivantoji' &&
            String(call.args?.ToolName || '').replace(/^"|"$/g, '') === 'swarm_start');
        if (isStart) {
          const out = parseJson(trimAntigravityHeader(row.content));
          if (out?.id) batchAnchors.set(out.id, time);
        }
      }
    }
  } finally {
    await fd.close();
  }
  return {messages, batchAnchors, nativeSkills:skills.names(), nativeId: resolvedId, found: true};
}

// --- DeepSeek Harness Native Session Reader (~/.dsh/sessions) ---

async function readDeepSeekTranscript({root, chatId, nativeSessionId, homes}) {
  const dshHome = homes?.deepseek || process.env.DSH_HOME || join(homedir(), '.dsh');
  const sessionsBase = join(dshHome, 'sessions');
  const slug = projectKey(root);
  const prefix = slug.slice(0, -2).toLowerCase() + '-';

  const matchesId = key => {
    if (!DSH_ID_RE.test(key)) return false;
    if (nativeSessionId && key === nativeSessionId) return true;
    return sessionKey('deepseek', key) === chatId;
  };

  const folders = await readdir(sessionsBase, {withFileTypes: true}).catch(() => []);
  let rawBytes = null;
  let resolvedId = null;

  for (const folder of folders) {
    if (!folder.isDirectory()) continue;
    if (folder.name !== slug && !folder.name.toLowerCase().startsWith(prefix)) continue;
    const projectDir = join(sessionsBase, folder.name);
    const sessions = await readdir(projectDir, {withFileTypes: true}).catch(() => []);
    for (const entry of sessions) {
      if (!entry.isDirectory() || !matchesId(entry.name)) continue;
      const sessionDir = join(projectDir, entry.name);
      if (!(await lstat(sessionDir).catch(() => null))?.isDirectory()) continue;

      for (const suffix of ['.zstd', '']) {
        const file = join(sessionDir, 'session.v4.jsonl' + suffix);
        const info = await lstat(file).catch(() => null);
        if (!info?.isFile() || info.nlink !== 1 || info.size > MAX_ZSTD_BYTES) continue;
        try {
          const bytes = await readFile(file);
          rawBytes = suffix ? await decompress(bytes, {maxOutputLength: MAX_ZSTD_BYTES}) : bytes;
          resolvedId = entry.name;
          break;
        } catch {
          // Incomplete or unreadable frame.
        }
      }
      if (rawBytes) break;
    }
    if (rawBytes) break;
  }

  if (!rawBytes) return {messages: [], batchAnchors: new Map(), nativeId: null, found: false};

  const lines = rawBytes.toString('utf8').split('\n');
  const header = parseJson(lines[0]);
  if (!header || header.type !== 'session' || header.version !== 4 || header.id !== resolvedId ||
      header.origin === 'subagent' || header.parentSession ||
      (header.cwd && !isInsideRoot(header.cwd, root))) {
    return {messages: [], batchAnchors: new Map(), nativeId: null, found: false};
  }

  const messages = [];
  const batchAnchors = new Map();
  const skills=trackSkills();
  const launchCalls = new Set();
  let seeding = Boolean(header.isSeeded);

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const event = parseJson(line);
    if (!event || !event.data) continue;
    const {type, seq, time, data: d} = event;

    if (type === 'session/end-seed' && header.isSeeded) {
      messages.length = 0;
      batchAnchors.clear();
      launchCalls.clear();
      seeding = false;
      continue;
    }
    if (seeding) continue;
    if(type==='tool/call')skills.observe(d.name,d.arguments??d.args??d.input);

    if (type === 'tool/call' && d.name === 'mcp__hivantoji__swarm_start' && d.callId) {
      launchCalls.add(d.callId);
    } else if (type === 'tool/result' && launchCalls.delete(d.message?.source?.callId)) {
      const text = extractTextBlocks(d.message?.content);
      const out = parseJson(text);
      if (out?.id) batchAnchors.set(out.id, Number.isFinite(time) ? time : 0);
    } else if (type === 'user/message') {
      const sourceKind = d.source?.kind;
      if (sourceKind === 'agent-message' || sourceKind === 'subagent-settled') continue;
      const text = extractTextBlocks(d.content ?? d.text ?? '');
      if (text.trim()) {
        messages.push({
          kind: 'message',
          id: d.id || `dsh-${seq ?? i}`,
          role: 'user',
          text: redactText(text.trim(), 8000),
          time: Number.isFinite(time) ? time : 0,
          source: 'native-deepseek',
          ...skills.next('user'),
          redacted: true
        });
      }
    } else if (type === 'assistant/message') {
      // Never expose private reasoning/thinking; only public assistant content.
      const text = extractTextBlocks(d.content ?? d.message ?? d.text ?? '');
      if (text.trim()) {
        messages.push({
          kind: 'message',
          id: d.id || `dsh-${seq ?? i}`,
          role: 'assistant',
          text: redactText(text.trim(), 8000),
          time: Number.isFinite(time) ? time : 0,
          source: 'native-deepseek',
          ...skills.next('assistant'),
          redacted: true
        });
      }
    }
  }

  return {messages, batchAnchors, nativeSkills:skills.names(), nativeId: resolvedId, found: true};
}

// --- Batch Progress / Delivery Card Builder ---

function buildBatchCard(batch, anchorTime) {
  const status = normalizeBatchStatus(batch);
  const lastCheck = Array.isArray(batch.checks) ? batch.checks.at(-1) : null;
  const time = Number.isFinite(anchorTime) && anchorTime > 0
    ? anchorTime
    : (Number.isFinite(batch.start) ? batch.start : (Number.isFinite(batch.activity) ? batch.activity : 0));
  const pendingCount = Array.isArray(batch.guard?.pending) ? batch.guard.pending.length : (batch.pendingDecisions || 0);

  return {
    kind: 'batch_card',
    id: 'batch:' + batch.id,
    batchId: batch.id,
    time,
    status,
    mode: batch.mode || 'solo',
    lead: normalizeLead(batch.lead),
    goal: redactText(batch.goal || batch.title || '', 300),
    summary: redactText(batch.handover || batch.result || '', 600),
    needsDecision: status === 'needs_input' || pendingCount > 0,
    pendingDecisions: pendingCount,
    delivery: {
      hasDiff: Boolean(batch.delivery?.hasDiff || batch.commits?.length || batch.target),
      branch: batch.delivery?.branch || batch.target || null,
      commitCount: batch.delivery?.commitCount ?? (Array.isArray(batch.commits) ? batch.commits.length : 0),
      passed: batch.delivery?.passed ?? lastCheck?.test?.passed ?? null,
      approved: batch.delivery?.approved ?? lastCheck?.review?.approved ?? null
    },
    tokens: Number.isSafeInteger(batch.tokens) ? batch.tokens : (Number.isSafeInteger(batch.sessionUsage?.total) ? batch.sessionUsage.total : null),
    partial: Boolean(batch.partial ?? batch.sessionUsage?.partial),
    inheritedFrom: batch.inheritedFrom || null
  };
}

function loadBatchesForChat({root, chatId, origin, batches, tasksFile, desktopDir}) {
  const seen = new Map();
  if (Array.isArray(batches)) {
    for (const b of batches) {
      if (b?.id) seen.set(b.id, b);
    }
  }
  if (origin === 'cli' && tasksFile) {
    try {
      const hist = workspaceHistory(tasksFile, root, redactText);
      for (const row of hist.list()) {
        if (row.sessionId !== chatId && `cli:${normalizeLead(row.lead)}:${row.id}` !== chatId) continue;
        if (seen.has(row.id)) continue;
        const full = hist.read(row.id);
        seen.set(row.id, full ? {...row, ...full.run, goal: full.goal, handover: full.handover, commits: full.commits, checks: full.checks, target: full.target} : row);
      }
    } catch {
      // Read-only fallback.
    }
  }
  if (origin === 'native' && desktopDir) {
    try {
      const hist = desktopHistory(desktopDir, root);
      for (const row of hist.list()) {
        if (row.sessionId !== chatId && `native:${normalizeLead(row.lead)}:${row.id}` !== chatId) continue;
        if (seen.has(row.id)) continue;
        const full = hist.read(row.id);
        seen.set(row.id, full ? {...row, ...full.run, goal: full.goal, handover: full.handover, commits: full.commits, checks: full.checks, target: full.target} : row);
      }
    } catch {
      // Read-only fallback.
    }
  }
  return [...seen.values()];
}

const ITEM_ORDER = Object.freeze({
  user: 0,
  batch_card: 1,
  assistant: 2,
  system: 3
});

function itemTieOrder(item) {
  if (item.kind === 'batch_card') return ITEM_ORDER.batch_card;
  return ITEM_ORDER[item.role] ?? 4;
}

export async function readChatStream({
  root,
  chatId,
  origin,
  lead,
  nativeSessionId,
  limit = DEFAULT_LIMIT,
  batches,
  tasksFile,
  desktopDir,
  homes,
  storeDir,
  transcriptFile
} = {}) {
  if (typeof root !== 'string' || !isAbsolute(root)) {
    throw Error('Project root must be an absolute path');
  }
  if (typeof chatId !== 'string' || !chatId.trim()) {
    throw Error('chatId is required');
  }
  if (nativeSessionId !== undefined && nativeSessionId !== null &&
      (typeof nativeSessionId !== 'string' || !SAFE_SEGMENT_RE.test(nativeSessionId) || nativeSessionId.includes('..'))) {
    throw Error('Invalid nativeSessionId');
  }

  const resolvedOrigin = origin === 'native' || origin === 'cli'
    ? origin
    : normalizeOrigin({chatId, sessionId: chatId});
  const resolvedLead = normalizeLead(lead || chatId);
  if (resolvedOrigin === 'native' && nativeSessionId && sessionKey(resolvedLead, nativeSessionId) !== chatId) {
    throw Error('Invalid nativeSessionId for this chat');
  }
  const maxItems = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 2000) : DEFAULT_LIMIT;

  let messages = [];
  let batchAnchors = new Map();
  let nativeSkills=[];
  let resolvedNativeId = nativeSessionId || null;
  let source = 'batches-only';
  let warning = null;

  if (resolvedOrigin === 'cli') {
    const cli = readCliStoreMessages({root, chatId, storeDir, transcriptFile});
    messages = cli.messages;
    if (cli.found) source = 'cli-store';
  } else {
    let result = {messages: [], batchAnchors: new Map(), nativeId: null, found: false};
    // Hub passes the matching project rows. An unassociated chat has no
    // desktop history in that project, even if its client knows a thread ID.
    if (Array.isArray(batches) && !batches.length) {
      warning = '当前项目没有关联的原生批次，仅展示页内回复';
    } else if (resolvedLead === 'codex') {
      result = readCodexTranscript({root, chatId, nativeSessionId, homes});
    } else if (resolvedLead === 'antigravity') {
      result = await readAntigravityTranscript({chatId, nativeSessionId, homes});
    } else if (resolvedLead === 'deepseek') {
      result = await readDeepSeekTranscript({root, chatId, nativeSessionId, homes});
    } else if (['claude', 'kimi', 'opencode'].includes(resolvedLead)) {
      const filter = key => sessionKey(resolvedLead, key) === chatId;
      for (const row of clientSessions({root, lead: resolvedLead, home: homes?.[resolvedLead], filter,
        sessionId: nativeSessionId, messages: true})) {
        result.found = true;
        result.nativeId = row.id;
        for (const {role, text, time} of row.messages) {
          result.messages.push({kind: 'message', id: resolvedLead + '-' + result.messages.length,
            role, text: redactText(text), time, source: 'native-' + resolvedLead, redacted: true});
        }
        for (const {tool, data, time} of row.receipts) {
          if (tool === 'swarm_start' && data.lead === resolvedLead && UUID_RE.test(data.id) &&
              typeof data.project === 'string' && isAbsolute(data.project) && !relative(root, data.project)) {
            result.batchAnchors.set(data.id, time);
          }
        }
        break;
      }
    } else if (resolvedLead === 'workbuddy') {
      warning = 'WorkBuddy 原生会话日志暂不支持只读解析，仅展示 Hivantoji 批次和页内回复';
    } else {
      warning = '未知客户端主控，仅展示 Hivantoji 批次和页内回复';
    }
    nativeSkills=result.nativeSkills||[];
    messages = result.messages;
    batchAnchors = result.batchAnchors;
    if (result.nativeId) resolvedNativeId = result.nativeId;
    if (result.found) source = 'native-log';
    else if (!warning) warning = '未找到对应的本机原生会话日志，仅展示 Hivantoji 批次和页内回复';
    // Hub replies are local. Never write them into the desktop client's log.
    const cli = readCliStoreMessages({root, chatId, storeDir, transcriptFile});
    if (cli.messages.length) {
      messages.push(...cli.messages);
      source = result.found ? 'native-log+cli-store' : 'cli-store';
    }
  }

  const chatBatches = loadBatchesForChat({root, chatId, origin: resolvedOrigin, batches, tasksFile, desktopDir});
  const cards = chatBatches.map(b => buildBatchCard(b, batchAnchors.get(b.id)));

  // Both the composer and the next turn use the most recent explicit selection
  // in this conversation. Native transcript content never selects a model.
  let latest = null;
  for (const batch of chatBatches) {
    if (batch.lead !== resolvedLead || !batch.model || resolvedOrigin !== 'cli') continue;
    const time = batch.start || batch.activity || 0;
    if (!latest || time > latest.time) latest = {model: batch.model, effort: batch.effort || '', time};
  }
  for (const msg of messages) {
    if (msg.source !== 'cli-store' || msg.role !== 'assistant' || msg.lead !== resolvedLead ||
        !msg.model || typeof msg.effort !== 'string') continue;
    if (!latest || msg.time >= latest.time) latest = msg;
  }

  // Stable chronological interleaving of messages and batch cards.
  const combined = [
    ...messages.map((item, idx) => ({item, idx})),
    ...cards.map((item, idx) => ({item, idx: messages.length + idx}))
  ];
  combined.sort((a, b) =>
    (a.item.time - b.item.time) ||
    (itemTieOrder(a.item) - itemTieOrder(b.item)) ||
    (a.idx - b.idx)
  );

  const allItems = combined.map(x => x.item);
  const total = allItems.length;
  const truncated = total > maxItems;
  const items = truncated ? allItems.slice(total - maxItems) : allItems;

  return {
    chatId,
    origin: resolvedOrigin,
    lead: resolvedLead,
    leadLabel: LEAD_LABELS[resolvedLead] || resolvedLead,
    nativeSessionId: resolvedNativeId,
    ...(nativeSkills.length?{nativeSkills}:{}),
    items,
    ...(latest ? {selection: {model: latest.model, effort: latest.effort}} : {}),
    messagesCount: messages.length,
    continuedFromNative: messages.some(item => item.continuedFromNative),
    batchCount: cards.length,
    total,
    truncated,
    source,
    warning
  };
}

// ---------------------------------------------------------------------------
// 3. Unified Reply / Resume Helper
// ---------------------------------------------------------------------------

function batchSummary(chat, stream) {
  const latest = chat.batches?.[0] ?? stream?.items?.findLast(item => item.kind === 'batch_card');
  if (!latest) return '';
  const goal = latest.goal || latest.title;
  const result = latest.handover || latest.result || latest.summary;
  const branch = latest.delivery?.branch || latest.target;
  return [
    `最近批次：${latest.mode || 'solo'} (${latest.status || 'unknown'})`,
    goal && `目标：${redactText(goal, 200)}`,
    result && `结论：${redactText(result, 400)}`,
    branch && `分支：${redactText(branch, 100)}`
  ].filter(Boolean).join('；');
}

function buildHandoverSummary({chat, stream, maxItems = 6}) {
  const parts = [];
  if (typeof chat.handoverSummary === 'string' && chat.handoverSummary.trim()) {
    parts.push('交接摘要：' + redactText(chat.handoverSummary.trim(), 1200));
  }

  const summary = batchSummary(chat, stream);
  if (summary) parts.push(summary);

  const streamMessages = Array.isArray(stream?.items)
    ? stream.items.filter(item => item.kind === 'message')
    : (Array.isArray(chat.recentMessages) ? chat.recentMessages : []);

  if (streamMessages.length > 0) {
    const tail = streamMessages.slice(-maxItems);
    const transcriptLines = tail.map(m => {
      const speaker = m.role === 'user' ? '用户' : (m.role === 'assistant' ? '主控' : '系统');
      return `- ${speaker}：${redactText(m.text ?? '', 280).replace(/\s+/g, ' ').trim()}`;
    });
    parts.push('近期对话摘录：\n' + transcriptLines.join('\n'));
  }

  if (!parts.length) {
    const label = LEAD_LABELS[normalizeLead(chat.lead)] || chat.lead || '原生主控';
    const title = redactTitle(chat.title || chat.alias || chat.nativeTitle || '', 96);
    parts.push(`从 ${label} 原生对话${title ? `「${title}」` : ''}续接，继续当前项目上下文。`);
  }

  return redactText(parts.join('\n\n'), 4000);
}

export function prepareChatReply({chat, prompt, stream, maxHandoverItems = 6} = {}) {
  if (!chat || typeof chat !== 'object') {
    throw Error('chat descriptor is required');
  }
  const trimmedPrompt = typeof prompt === 'string' ? prompt.trim() : '';
  if (!trimmedPrompt) {
    throw Error('prompt must be a non-empty string');
  }
  if (trimmedPrompt.length > MAX_PROMPT_LENGTH) {
    throw Error(`prompt exceeds maximum length (${MAX_PROMPT_LENGTH})`);
  }

  const origin = normalizeOrigin(chat);
  const lead = normalizeLead(chat.lead || chat.sessionId || chat.chatId);
  const chatId = chat.chatId || chat.sessionId;
  if (!chatId) {
    throw Error('chat.chatId or chat.sessionId is required');
  }

  const nativeSessionId = typeof chat.nativeSessionId === 'string' && chat.nativeSessionId.trim()
    ? chat.nativeSessionId.trim()
    : (typeof stream?.nativeSessionId === 'string' ? stream.nativeSessionId : null);

  // Case 1: CLI-hosted chat -> direct session resume on the existing hosted conversation.
  if (origin === 'cli') {
    const recent = stream?.items?.filter(item => item.kind === 'message').slice(-10) ?? [];
    const context = [batchSummary(chat, stream)].filter(Boolean);
    for (const m of recent) {
      context.push(`${m.role === 'user' ? '用户' : '主控'}：${redactText(m.text)}`);
    }
    return {
      mode: 'direct_resume',
      strategy: 'cli_session',
      origin: 'cli',
      lead,
      chatId,
      continuedFromNative: Boolean(chat.continuedFromNative),
      canDirectInject: true,
      badge: chat.continuedFromNative ? '已从原生对话续接' : null,
      resume: {
        conversationId: chatId,
        lead,
        ...(nativeSessionId ? {sessionId: nativeSessionId} : {}),
        ...(chat.root ? {cwd: chat.root} : {}),
        ...(chat.model ? {model: chat.model} : {}),
        ...(chat.effort ? {effort: chat.effort} : {})
      },
      prompt: trimmedPrompt,
      effectivePrompt: context.length
        ? `[历史对话上下文，仅供参考]\n${context.join('\n')}\n---\n用户新消息：\n${trimmedPrompt}`
        : trimmedPrompt
    };
  }

  // Only an adapter that actually implements native resume can opt in. Finding
  // a thread ID in a desktop log does not grant the text-only runner this ability.
  const canResumeExplicit = chat.supportsNativeResume === true &&
    Boolean(nativeSessionId && (lead === 'codex' ? UUID_RE : SAFE_SEGMENT_RE).test(nativeSessionId));

  if (!chat.forceHandover && canResumeExplicit) {
    return {
      mode: 'direct_resume',
      strategy: 'native_thread_resume',
      origin: 'native',
      lead,
      chatId,
      nativeSessionId,
      continuedFromNative: false,
      canDirectInject: true,
      badge: null,
      resume: {
        lead,
        threadId: nativeSessionId,
        nativeSessionId,
        protocol: lead === 'codex' ? 'codex-app-server' : 'acp',
        ...(chat.root ? {cwd: chat.root} : {}),
        ...(chat.model ? {model: chat.model} : {}),
        ...(chat.effort ? {effort: chat.effort} : {})
      },
      prompt: trimmedPrompt,
      effectivePrompt: trimmedPrompt
    };
  }

  // Case 3: Desktop-native chat where live desktop window injection is unavailable ->
  // seamless handover-summary continuation via CLI in the same Chat timeline.
  const handoverSummary = buildHandoverSummary({chat, stream, maxItems: maxHandoverItems});
  const effectivePrompt = [
    '[Hivantoji 原生对话交接上下文 · 已从原生对话续接]',
    handoverSummary,
    '---',
    '用户新消息：',
    trimmedPrompt
  ].join('\n');

  return {
    mode: 'handover_continuation',
    strategy: 'cli_handover',
    origin: 'native',
    targetOrigin: 'cli',
    lead,
    chatId,
    sourceNativeChatId: chatId,
    nativeSessionId,
    continuedFromNative: true,
    canDirectInject: false,
    badge: '已从原生对话续接',
    handoverSummary,
    resume: {
      conversationId: chatId,
      lead,
      continuedFromNative: true,
      sourceOrigin: 'native',
      ...(chat.root ? {cwd: chat.root} : {}),
      ...(chat.model ? {model: chat.model} : {}),
      ...(chat.effort ? {effort: chat.effort} : {})
    },
    prompt: trimmedPrompt,
    effectivePrompt
  };
}
