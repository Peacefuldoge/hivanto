import { readdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { launch, scrub } from './process.js';
import { permission } from './acp.js';
import { addUsage } from './usage.js';

const readTools = ['Read', 'Glob', 'Grep'];
const writeTools = [...readTools, 'Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell'];
const member = 'hivantoji-member';
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const choices = [
  { kind: 'allow_once', optionId: 'allow' },
  { kind: 'reject_once', optionId: 'reject' },
];

// A Hivantoji MCP server may itself have been started by Claude Code. Do not
// let the child join that parent session. Sign-in and gateway variables stay.
const envPatch = {
  CLAUDECODE: undefined,
  CLAUDE_CODE_ENTRYPOINT: undefined,
  CLAUDE_CODE_SSE_PORT: undefined,
  CLAUDE_CODE_SESSION_ID: undefined,
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1',
};

// Load only the user's own settings (sign-in, gateway and model aliases).
// Repository settings, hooks, MCP servers and skills never reach the session.
export function claudeArgs(ctx, probe = false) {
  const args = [
    '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--include-partial-messages', '--strict-mcp-config', '--disable-slash-commands',
    '--setting-sources', 'user', '--settings', '{"disableAllHooks":true}',
    '--permission-prompt-tool', 'stdio', '--no-session-persistence',
  ];
  let tools = [], mode = 'default';
  if (!probe && ctx.native) {
    // Claude Code refuses members without any tool. Give them Read and deny
    // every path, so the only usable capability is the delegation itself.
    tools = ['Agent', 'Read'];
    args.push('--disallowedTools', 'Read(//**)', '--agents', JSON.stringify({
      [member]: {
        description: 'Text-only member for the authorized Hivantoji task',
        prompt: 'Answer the delegated task in text only. Do not call tools, read files or delegate further.',
        tools: ['Read'],
      },
    }));
  } else if (!probe && !ctx.textOnly && ctx.workspace !== 'scratch') {
    tools = ctx.permission === 'read-only' ? readTools : writeTools;
    if (ctx.permission === 'accept-edits') {
      if (ctx.workspace !== 'worktree') throw new Error('自动编辑需要独立工作树');
      mode = 'acceptEdits';
    }
  }
  args.push('--tools', tools.join(','), '--permission-mode', mode);
  // "default" is a menu entry, not a model name accepted by every version.
  if (ctx.model && ctx.model !== 'default') args.push('--model', ctx.model);
  if (ctx.effort) args.push('--effort', ctx.effort);
  return args;
}

function usageOf(u) {
  const values = [u?.input_tokens, u?.cache_read_input_tokens ?? 0, u?.cache_creation_input_tokens ?? 0, u?.output_tokens];
  if (!values.every(count)) return;
  const [fresh, cached, written, output] = values;
  const input = fresh + cached + written;
  const reasoning = u.output_tokens_details?.thinking_tokens;
  return { total: input + output, input, output, cached, ...(count(reasoning) && { reasoning }) };
}

const quotaPattern = /(?:quota|billing|insufficient[_ ]?(?:quota|balance|credit|funds)|usage[_ ]?limit|rate[_ ]?limit|credit[_ ]?balance|额度|余额不足|欠费)/i;

// A failed request can still arrive as subtype "success" with is_error set.
function failure(msg, code) {
  const status = msg.api_error_status ?? msg.error_status;
  const text = scrub(typeof msg.result === 'string' && msg.result || msg.errors?.join('\n') || msg.error || '', 500);
  if (status === 401 || code === 'authentication_failed')
    return new Error('Claude Code 需要登录，请在本机运行 claude 并完成登录后重试');
  if (status === 402 || (quotaPattern.test(text) && status !== 403))
    return new Error('Claude 账户额度不足（' + (status || 'quota') + '）' + (text && ' · ' + text));
  if (status === 403) return new Error('Claude 服务拒绝了请求（403），请检查账户或网关权限' + (text && ' · ' + text));
  if (status === 429) return new Error('Claude 额度或请求频率受限（429）' + (text && ' · ' + text));
  return new Error('Claude 回合未完成 · ' + (text || msg.subtype || '未知原因'));
}

// Members leave a metadata record even when sessions are not persisted. Only
// clear the folder of this private, uniquely named directory, and only while
// it holds nothing else.
async function forget(cwd) {
  if (!/^hivantoji-native-\w+$/.test(basename(cwd))) return;
  const dir = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  try {
    const files = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((f) => !f.isDirectory());
    if (files.every((f) => f.isFile() && /^agent-[\w-]+\.meta\.json$/.test(f.name)))
      await rm(dir, { recursive: true, maxRetries: 3 });
  } catch { /* Nothing was recorded. */ }
}

export async function runClaude(ctx, { probe = false } = {}) {
  const { provider, signal, cwd } = ctx;
  signal.throwIfAborted();
  const child = launch(provider.command, [...(provider.args || []), ...claudeArgs(ctx, probe)], cwd, { envPatch });
  const lines = createInterface({ input: child.proc.stdout, crlfDelay: Infinity });
  const send = (data) => child.proc.stdin.write(JSON.stringify(data) + '\n');
  const ready = Promise.withResolvers();
  ready.promise.catch(() => {});
  const approvals = new Map(), tools = new Map(), running = new Set(), spent = new Map();
  const streamed = new Set();
  let active, closed, sid, turn = 0, retries = 0, sum, last, apiError, current, wrote = false;

  function stop(reason) {
    closed ??= reason;
    ready.reject(closed);
    active?.reject(closed);
    for (const ctrl of approvals.values()) ctrl.abort(closed);
  }
  const abort = () => {
    stop(signal.reason);
    void child.dispose(0);
  };
  signal.addEventListener('abort', abort, { once: true });
  child.closed.then(({ failure: error }) => stop(
    error ? new Error('无法启动 ' + provider.name + '，请检查可执行文件及访问权限')
      : new Error('Claude Code 已断开' + (child.diagnostic().trim() ? ' · ' + scrub(child.diagnostic().trim().split('\n').at(-1), 400) : ''))
  ));

  function write(text) {
    if (!text) return;
    wrote = true;
    ctx.write(text);
  }
  async function approve({ request_id, request }) {
    const ctrl = new AbortController();
    approvals.set(request_id, ctrl);
    let allow = false;
    try {
      const input = request.input || {};
      // Scratch conversations and delegation-only sessions have nothing to approve.
      if (!ctx.native && !ctx.textOnly && ctx.workspace !== 'scratch') {
        const path = input.file_path ?? input.notebook_path ?? input.path;
        const { outcome } = await permission(ctx, { signal: ctrl.signal, params: { options: choices, toolCall: {
          title: request.tool_name + (input.dangerouslyDisableSandbox ? ' · 沙箱外' : ''),
          locations: request.blocked_path && request.blocked_path !== path ? [{ path: request.blocked_path }] : [],
          rawInput: { command: input.command, path },
        } } });
        allow = outcome.optionId === 'allow';
      }
    } catch { /* A broken approval channel is a refusal. */ }
    approvals.delete(request_id);
    if (closed || ctrl.signal.aborted) return;
    send({ type: 'control_response', response: { subtype: 'success', request_id,
      response: allow ? { behavior: 'allow', updatedInput: request.input || {} } : { behavior: 'deny', message: '用户未批准此操作' } } });
  }
  function delegated(update) {
    ctx.onTool?.({ name: 'Agent', ...update });
  }
  function task(msg) {
    if (!msg.tool_use_id || msg.task_type && msg.task_type !== 'local_agent') return;
    if (msg.subtype === 'task_started') {
      running.add(msg.task_id);
      delegated({ toolCallId: msg.tool_use_id, status: 'in_progress', rawOutput: { agentId: msg.task_id, status: 'running' } });
    } else if (running.delete(msg.task_id)) {
      // Members stream the usage known when a message starts, and may omit
      // the last message. Publish the larger total as a lower bound.
      delegated({ toolCallId: msg.tool_use_id, status: 'completed', rawOutput: { agentId: msg.task_id, status: msg.status } });
      let usage;
      for (const row of spent.get(msg.task_id)?.values() ?? []) usage = addUsage(usage, row);
      const reported = msg.usage?.total_tokens;
      if (count(reported) && !(usage?.total >= reported)) usage = { total: reported };
      if (usage) ctx.native?.usage?.(msg.task_id, { ...usage, partial: true });
    }
  }
  function assistant(msg) {
    const { id, content, usage } = msg.message;
    if (msg.parent_tool_use_id) {
      const row = usageOf(usage);
      if (msg.agent_id && row) {
        if (!spent.has(msg.agent_id)) spent.set(msg.agent_id, new Map());
        spent.get(msg.agent_id).set(id, row);
      }
      return;
    }
    if (msg.error) apiError = msg.error;
    last = usageOf(usage) ?? last;
    for (const block of content) {
      if (block.type === 'text' && !msg.error) {
        // Deltas already delivered this text, unless the draft is authoritative.
        if (ctx.preview || !streamed.has(id)) write(block.text);
      } else if (block.type === 'tool_use') {
        if (tools.size < 512) tools.set(block.id, scrub(block.name, 140));
        ctx.event('tool', '执行 · ' + scrub(block.name, 140));
        if (block.name === 'Agent' || block.name === 'Task')
          delegated({ sessionUpdate: 'tool_call', toolCallId: block.id, title: 'Agent', status: 'pending', rawInput: block.input });
      }
    }
  }
  function toolResults(msg) {
    if (msg.parent_tool_use_id || !Array.isArray(msg.message?.content)) return;
    for (const block of msg.message.content) {
      if (block.type !== 'tool_result' || !tools.has(block.tool_use_id)) continue;
      const name = tools.get(block.tool_use_id);
      ctx.event('tool', (block.is_error ? '失败' : '完成') + ' · ' + name);
      if (block.is_error && (name === 'Agent' || name === 'Task')) delegated({ toolCallId: block.tool_use_id, status: 'failed' });
    }
  }
  function partial({ parent_tool_use_id, event }) {
    if (parent_tool_use_id || !active) return;
    if (event.type === 'message_start') {
      if (wrote && current !== undefined && !ctx.preview && active.text) write('\n\n');
      current = event.message?.id;
    } else if (event.type === 'message_delta' && last && count(event.usage?.output_tokens)) {
      last = { ...last, total: last.input + event.usage.output_tokens, output: event.usage.output_tokens };
    } else if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
      if (ctx.preview) ctx.preview(current, event.delta.text, false);
      else {
        streamed.add(current);
        active.text = true;
        write(event.delta.text);
      }
    }
  }
  function finish(msg) {
    turn++;
    const usage = usageOf(msg.usage);
    if (usage) sum = addUsage(sum, usage);
    const window = Object.values(msg.modelUsage || {}).map((m) => m.contextWindow).filter((n) => count(n) && n > 0);
    try {
      ctx.onUsage?.({ sessionId: sid, ...sum, ...(!usage && { partial: true }),
        ...(last && window.length && { used: last.total, size: Math.max(...window), estimated: true }) });
    } catch { /* Observers never interrupt inference. */ }
    const pending = active;
    if (!pending) return;
    if (msg.is_error || msg.subtype !== 'success') pending.reject(failure(msg, apiError));
    else if (['refusal', 'max_tokens', 'model_context_window_exceeded'].includes(msg.stop_reason))
      pending.reject(new Error('Claude 回合未完成 · ' + msg.stop_reason));
    // A member still running wakes the coordinator again. Wait for that reply.
    else if (!running.size) pending.resolve();
  }

  lines.on('line', (line) => {
    if (closed) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    try {
      if (msg.type === 'control_response' && msg.response?.request_id === 'initialize') {
        if (msg.response.subtype === 'success') ready.resolve(msg.response.response);
        else ready.reject(new Error(scrub(msg.response.error || 'Claude Code 初始化失败', 400)));
      } else if (msg.type === 'control_request') {
        if (msg.request?.subtype === 'can_use_tool') void approve(msg);
        else send({ type: 'control_response', response: { subtype: 'error', request_id: msg.request_id, error: 'Unsupported' } });
      } else if (msg.type === 'control_cancel_request') approvals.get(msg.request_id)?.abort();
      else if (msg.type === 'stream_event') partial(msg);
      else if (msg.type === 'assistant') assistant(msg);
      else if (msg.type === 'user') toolResults(msg);
      else if (msg.type === 'result') finish(msg);
      else if (msg.type === 'system') {
        if (msg.subtype === 'init' && !sid) {
          sid = msg.session_id;
          ctx.session(sid, ctx.model || msg.model);
        } else if (msg.subtype === 'api_retry') {
          retries = Number.isInteger(msg.attempt) ? msg.attempt : retries + 1;
          const status = msg.error_status ?? msg.api_error_status;
          const detail = scrub(typeof msg.error === 'string' ? msg.error : msg.message || '', 300);
          ctx.event('progress', 'Claude 正在重试 · ' + retries);
          if ([401, 402, 403].includes(status) || quotaPattern.test(detail) || (status === 429 && retries >= 2) || retries >= 3) {
            stop(failure({ ...msg, api_error_status: status || (retries >= 2 ? 429 : undefined), result: detail || '重试次数过多，账户可能已无可用额度' }, apiError));
            void child.dispose(0);
          }
        }
        else if (msg.subtype === 'task_started' || msg.subtype === 'task_notification') task(msg);
      }
    } catch (error) { stop(error); }
  });

  try {
    send({ type: 'control_request', request_id: 'initialize', request: { subtype: 'initialize' } });
    const info = await ready.promise;
    if (probe) {
      // The same reply carries account details. Project only the model menu.
      const list = (info.models || []).filter((m) => typeof m.value === 'string' && m.value);
      const model = ctx.model || list[0]?.value;
      return { models: list.map((m) => m.value), model,
        efforts: (list.find((m) => m.value === model)?.supportedEffortLevels || []).filter((e) => typeof e === 'string') };
    }
    ctx.event('progress', 'Claude Code 已连接');
    let text = ctx.prompt;
    while (text) {
      signal.throwIfAborted();
      if (text.trimStart().startsWith('/')) throw new Error('请使用普通任务文本，禁止将斜杠命令作为任务发送');
      if (closed) throw closed;
      active = Promise.withResolvers();
      apiError = undefined;
      current = undefined;
      retries = 0;
      wrote = false;
      send({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: '' });
      await active.promise;
      active = undefined;
      if (!wrote) throw new Error('Claude 未返回结果');
      text = ctx.next ? await ctx.next() : null;
    }
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
    closed ??= new Error('会话已关闭');
    lines.close();
    child.proc.stdout.resume();
    await child.dispose(signal.aborted ? 0 : 2000);
    if (ctx.native) await forget(cwd);
  }
}
