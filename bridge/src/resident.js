import { createInterface } from 'node:readline';
import { mkdtemp, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, scrub } from './process.js';
import { version } from './config.js';
import { codexUsage } from './usage.js';
import { runAcp } from './acp.js';
import { runClaude } from './claude.js';
import { sourceDraft } from './source-draft.js';

// One ephemeral, read-only app-server thread per mailbox. Ignore unrelated notifications.
export async function codex(ctx) {
  const {provider, signal, cwd, model, effort} = ctx;
  signal.throwIfAborted();
  const child = launch(provider.command, [...provider.args, 'app-server','--stdio',
    ...(ctx.native ? ['-c','features.multi_agent_v2=true','-c','agents.max_threads='+ctx.native.limit,
      '-c','agents.max_depth='+(ctx.native.nested?ctx.native.limit:1)] : ['-c','features.multi_agent=false',...(ctx.textOnly?['-c','mcp_servers={}']:[])]),
    '-c','web_search="disabled"'], cwd, {standaloneCodex:true});
  const lines = createInterface({input:child.proc.stdout,crlfDelay:Infinity});
  const pending = new Map();
  const quotaRe = /(?:UsageLimitExceeded|InsufficientQuota|quota|billing|insufficient[_ ]?(?:quota|balance|credit)|usage[_ ]?limit|rate[_ ]?limit|额度|余额不足|欠费)/i;
  let serial = 0, thread, active, closed, usage, retries = 0;
  function stop(reason) {
    closed ??= reason;
    for (const p of pending.values()) p.reject(closed);
    pending.clear();
    active?.reject(closed);
  }
  // Reject the turn immediately. Give the private server a brief chance to
  // exit on stdin EOF before falling back to process-tree termination.
  const abort = () => { stop(signal.reason); void child.dispose(150); };
  signal.addEventListener('abort',abort,{once:true});
  const send = data => child.proc.stdin.write(JSON.stringify(data)+'\n');
  function request(method,params) {
    if (closed) return Promise.reject(closed);
    const id = ++serial;
    return new Promise((resolve,reject)=>{
      pending.set(id,{resolve,reject});
      send({id,method,params});
    });
  }
  child.closed.then(()=>stop(Error('Codex app-server 已断开')));
  lines.on('line',line=>{
    if (signal.aborted) return;
    let msg;
    try { msg=JSON.parse(line); } catch { return; }
    if (!msg || typeof msg!=='object') return;
    if (msg.id!=null) {
      if (msg.method) {
        send({id:msg.id,error:{code:-32601,message:'Interactive actions disabled'}});
        return;
      }
      const p=pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p?.reject(Error(scrub(msg.error.message)));
      else p?.resolve(msg.result);
      return;
    }
    const data=msg.params;
    if (!active || !thread) return;
    if (ctx.native && msg.method==='item/completed' && data?.item) {
      try { ctx.native.item(data.item,data.threadId,thread); }
      catch (e) { stop(e); return; }
    }
    if (data?.threadId!==thread) {
      if (msg.method==='thread/tokenUsage/updated' && data?.tokenUsage?.total)
        ctx.native?.usage?.(data.threadId, data.tokenUsage);
      return;
    }
    if (msg.method==='error') {
      const err=data?.error||data||{};
      const text=scrub(err.message||'',400);
      const code=String(err.codexErrorInfo||err.code||'');
      const status=err.httpStatusCode;
      retries++;
      if (data?.willRetry===false || [401,402,403].includes(status) || quotaRe.test(code+' '+text) || (status===429 && retries>=2) || retries>=3) {
        const prefix=status===429||quotaRe.test(code+' '+text)?'Codex 账户额度不足或请求频率受限': 'Codex 执行异常';
        active.reject(Error(prefix+(text?' · '+text:'')));
        active=null;
      }
      return;
    }
    if (msg.method==='turn/started' && data.turn?.id && !active.id) active.id=data.turn.id;
    if (!active.id || (data.turnId ?? data.turn?.id)!==active.id) return;
    if (msg.method==='thread/tokenUsage/updated' && data.tokenUsage?.total)
      active.usage=data.tokenUsage;
    if (msg.method==='item/agentMessage/delta' && typeof data.itemId==='string' && typeof data.delta==='string')
      ctx.preview?.(data.itemId,data.delta,false);
    if (msg.method==='item/completed' && data.item?.type==='agentMessage') {
      active.text=data.item.text;
      if (typeof active.text==='string') ctx.preview?.(data.item.id,active.text,true);
    }
    if (msg.method==='turn/completed' && data.turn) {
      usage?.(active.usage);
      if (data.turn.status==='completed' && active.text) active.resolve(active.text);
      else active.reject(Error(scrub(data.turn.error?.message || 'Codex 未完整交付')));
      active=null;
    }
  });
  try {
    await request('initialize',{clientInfo:{name:'swarm_bridge',title:'Swarm Bridge',version}});
    send({method:'initialized'});
    const started=await request('thread/start',{model,cwd,ephemeral:!ctx.native,sandbox:'read-only',
      approvalPolicy:'never',developerInstructions:ctx.native
        ? 'Use only native collaboration tools for this user-authorized task. Do not use MCP, network, shell, or files. Follow the supplied member limit.'
        : 'Text only. Do not call tools, read files or spawn agents.'});
    thread=started.thread.id;
    ctx.session(thread);
    if (ctx.onUsage) usage=codexUsage(thread,ctx.onUsage);
    let text=ctx.prompt;
    while(text) {
      retries=0;
      const reply=Promise.withResolvers();
      active=reply;
      await Promise.all([request('turn/start',{threadId:thread,...(effort && {effort}),
        input:[{type:'text',text}]}).then(res=>{if(active===reply)reply.id=res.turn.id;}),reply.promise]);
      ctx.write(await reply.promise);
      text=await ctx.next();
    }
  } finally {
    signal.removeEventListener('abort',abort);
    lines.close();
    await child.dispose();
  }
}

// A session is single-consumer. The owner closes it on completion, cancellation or timeout.
export function resident({provider, model, effort, timeoutMs=180000, onSession=()=>{},onUsage,onDelta,onProgress,sourceFiles=false,textOnly=false}) {
  const effectiveProvider = textOnly && provider.id === 'workbuddy' && !provider.args.includes('--tools')
    ? {...provider, args: [...provider.args, '--tools', '', '--strict-mcp-config']}
    : provider;
  const ctrl=new AbortController();
  let task, pending, wake, failure, output='', preview='', item;
  const stop = reason=>{
    failure ??= reason;
    output=preview='';
    ctrl.abort(failure);
    pending?.reject(failure);
    wake?.resolve(null);
  };
  async function run(prompt) {
    const cwd=await mkdtemp(join(tmpdir(),'swarm-resident-'));
    try {
      const ctx={
        provider:effectiveProvider,model,effort,prompt,cwd,signal:ctrl.signal,workspace:'scratch',textOnly,
        event(kind,text){onProgress?.(kind,text);}, approve:async()=>false,session:onSession,onUsage,
        write(chunk){
          if(ctrl.signal.aborted || output.length>64000) return;
          output+=chunk;
          if(output.length<=64000) onDelta?.(chunk);
        },
        // Codex reports deltas separately from the authoritative final answer.
        // Keep at most one visible message and never concatenate distinct items.
        preview:sourceFiles?(id,text,replace)=>{
          if (replace || id!==item) preview='';
          item=id;
          preview+=text.slice(0,64000-preview.length);
        }:undefined,
        next(){
          if(ctrl.signal.aborted) return null;
          if(!output.trim() || output.length>64000) throw Error('会话输出为空或过长');
          wake=Promise.withResolvers();
          // Never transform JSON-encoded source code with a free-text log filter.
          pending.resolve(sourceFiles ? output : scrub(output,64000));
          output=preview='';
          return wake.promise;
        }
      };
      await (provider.kind==='codex'?codex(ctx):provider.kind==='claude'?runClaude(ctx):runAcp(ctx));
      if(!failure) throw Error('会话意外结束');
    } finally { await rmdir(cwd).catch(()=>{}); }
  }
  return {
    draft(paths) {
      return sourceFiles && pending && !failure ? sourceDraft(output || preview,paths) : {};
    },
    async ask(prompt,signal) {
      signal.throwIfAborted();
      if(failure) throw failure;
      if(pending) throw Error('同一会话禁止并发回合');
      const abort=()=>stop(signal.reason);
      signal.addEventListener('abort',abort,{once:true});
      const timer=setTimeout(()=>stop(Error('常驻会话超时')),timeoutMs);
      pending=Promise.withResolvers();
      try {
        if(!task) task=run(prompt).catch(stop);
        else wake.resolve(prompt);
        return await pending.promise;
      } finally {
        pending=null;
        clearTimeout(timer);
        signal.removeEventListener('abort',abort);
      }
    },
    async close(){
      stop(Error('常驻会话关闭'));
      await task;
    }
  };
}
