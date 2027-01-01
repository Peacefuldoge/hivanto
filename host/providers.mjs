import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rmdir } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, dirname, delimiter, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {createQuotaReader} from './quota.mjs';

const env = process.env;
export const bridge = env.SWARM_BRIDGE_HOME || fileURLToPath(new URL('../bridge',import.meta.url));
export const load = name => import(pathToFileURL(join(bridge, 'src', name + '.js')));
export const delivery=()=>load('delivery');

// Hub requests are single, text-only turns. The caller supplies the bounded
// history explicitly. No client process or model conversation stays open.
export async function runTextTurn(runtime, spec, prompt, timeoutMs = 120000, options={}) {
  const timeout=AbortSignal.timeout(timeoutMs);
  const signal=options.signal?AbortSignal.any([timeout,options.signal]):timeout;
  let result;
  let model = spec.model || '';
  if (typeof runtime.turn === 'function') {
    result = await runtime.turn(spec, prompt, signal);
  } else {
    if (typeof runtime.probe !== 'function' || typeof runtime.open !== 'function' ||
        !runtime.list.some(p => p.id === spec.id)) {
      throw Error(`客户端 ${spec.id} 不可用，请检查本机安装或登录状态`);
    }
    const probed = await runtime.probe(spec.id, model);
    signal.throwIfAborted();
    model = probed.model || model;
    const session = runtime.open({id:spec.id, model, effort:spec.effort || ''}, () => {}, false, undefined, {textOnly:true,onDelta:options.onDelta,images:options.images});
    try {
      result = await session.ask(prompt, signal);
    } finally {
      await session.close?.();
    }
  }
  const text = typeof result === 'string' ? result : result?.text;
  if (typeof text !== 'string' || !text.trim()) throw Error('主控返回了空回复');
  return {text, model:result?.model || model};
}

export {localApi} from './local-model.mjs';
import {localModels} from './local-model.mjs';

export async function providers() {
  const {settings} = await load('config');
  const {resident} = await load('resident');
  const {runAcp} = await load('acp');
  const {runClaude} = await load('claude');
  const {scrub,launch} = await load('process');
  const config = settings({file:env.SWARM_BRIDGE_CONFIG});
  const registry = config.providers;
  const desktop=join(homedir(),'AppData/Local/Programs/DeepSeek Harness');
  const packaged=!env.SWARM_DSH_BIN&&process.platform==='win32'&&
    existsSync(join(desktop,'resources/runtime/cli/bin/dsh.cmd'))&&existsSync(join(desktop,'resources/app.asar'));
  const cli = env.SWARM_DSH_BIN || [
    join(desktop,'resources/app/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js'),
    join(homedir(),'Work/deepseek-harness/apps/cli/lib/bin.js')
  ].find(existsSync);
  if (!registry.has('deepseek')) registry.set('deepseek', {
    id:'deepseek', name:'DeepSeek Harness', kind:'acp', available:!!cli && existsSync(cli),
    command:process.execPath, args:[cli,'acp'],
    ...(packaged&&{command:join(desktop,'DeepSeek Harness.exe'),available:existsSync(join(desktop,'DeepSeek Harness.exe')),
      electronNode:true,args:['--expose-internals',join(desktop,'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js'),'acp']})
  });
  if (!registry.has('workbuddy')) {
    const wbHome = env.WORKBUDDY_HOME || join(homedir(), '.workbuddy');
    const wbCandidates = [
      env.SWARM_WORKBUDDY,
      join(dirname(process.execPath), 'node_modules', '@tencent-ai', 'codebuddy-code', 'bin', 'codebuddy'),
      join(dirname(process.execPath), 'lib', 'node_modules', '@tencent-ai', 'codebuddy-code', 'bin', 'codebuddy'),
      env.APPDATA && join(env.APPDATA, 'npm', 'node_modules', '@tencent-ai', 'codebuddy-code', 'bin', 'codebuddy'),
      ...(env.PATH || '').split(delimiter).map(d => d.replace(/^"|"$/g, '')).filter(isAbsolute)
        .map(d => join(d, 'node_modules', '@tencent-ai', 'codebuddy-code', 'bin', 'codebuddy'))
    ].filter(Boolean);
    const wbEntry = wbCandidates.find(existsSync);
    const wbNative = wbEntry && /\.(?:exe|cmd|bat)$/i.test(wbEntry);
    registry.set('workbuddy', {
      id: 'workbuddy',
      name: 'WorkBuddy',
      kind: 'acp',
      available: !!wbEntry,
      desktop: existsSync(wbHome),
      command: wbEntry ? (wbNative ? wbEntry : process.execPath) : undefined,
      args: wbEntry ? (wbNative ? ['--acp'] : [wbEntry, '--acp']) : ['--acp']
    });
  }
  let local;
  const localEnv={SWARM_LOCAL_URL:env.SWARM_LOCAL_URL,SWARM_LOCAL_MODEL:env.SWARM_LOCAL_MODEL,
    SWARM_LOCAL_EFFORTS:env.SWARM_LOCAL_EFFORTS,SWARM_LOCAL_API_KEY:env.SWARM_LOCAL_API_KEY};
  const {sourceDraft}=await load('source-draft');
  if (registry.has('local')) throw Error('local 已保留给本机模型');
  registry.set('local',{id:'local',name:'本机模型 · vLLM / Ollama',kind:'local',available:true});
  const choices = new Map();
  const key = (id,model) => JSON.stringify([id,model]);
  const list = [...registry.values()].filter(p=>p.available).map(({id,name})=>({id,name}));

  async function probe(id, requested='') {
    const p = registry.get(id);
    if (!p?.available || typeof requested !== 'string') throw Error('客户端不可用');
    let models, model, efforts = [], source;
    if (p.kind === 'codex') {
      const path = join(env.CODEX_HOME || join(homedir(),'.codex'),'models_cache.json');
      if (!existsSync(path)) throw Error('未找到 Codex 模型缓存，请先启动 Codex 刷新');
      const items = JSON.parse(readFileSync(path,'utf8')).models.filter(m=>m.visibility !== 'hide');
      models = items.map(m=>m.slug);
      model = requested || models[0];
      efforts = items.find(m=>m.slug===model)?.supported_reasoning_levels?.map(x=>x.effort) || [];
      source = 'Codex 本机缓存，未验证额度';
    } else if (p.kind === 'local') {
      local??=localModels(localEnv);
      ({models,model,efforts,source}=await local.probe(requested));
    } else {
      const cwd = await mkdtemp(join(tmpdir(),'swarm-probe-'));
      try {
        const info = await (p.kind==='claude'?runClaude:runAcp)({provider:p, cwd, model:requested,
          preferredModel:id==='deepseek'?(env.SWARM_DSH_MODEL||'["deepseek-account","deepseek-flash"]'):undefined,
          signal:AbortSignal.timeout(60000), event(){}}, {probe:true});
        ({models,model,efforts=[]} = info);
        source = p.kind==='claude' ? 'Claude Code 会话公布，未验证登录与额度' : ['kimi','opencode'].includes(id)
          ? p.name + (info.agent?.version ? ' ' + info.agent.version : '') + ' · ACP 会话公布，未验证额度'
          : 'ACP 会话公布';
      } finally { await rmdir(cwd).catch(()=>{}); }
    }
    if (!models?.length || !models.includes(model)) throw Error('客户端没有公布可选模型或该模型已下线');
    choices.set(key(id,model),efforts);
    return {models,model,efforts,source};
  }

  function validate({id,model,effort}) {
    const levels = choices.get(key(id,model));
    if (!levels || typeof effort!=='string' || (effort && !levels.includes(effort)))
      throw Error('请重新检测模型和思考强度');
  }

  function open(spec,onSession,sourceFiles=false,onUsage,opts) {
    validate(spec);
    const {id,model,effort}=spec;
    if (id!=='local') return resident({provider:registry.get(id),model,effort,onSession,sourceFiles,onUsage,
      onDelta:opts?.onDelta,onProgress:opts?.onProgress,
      textOnly:opts?.textOnly===true,timeoutMs:config.timeoutMs});
    return local.open(spec,{onSession,onUsage,sourceFiles,sourceDraft,scrub,onDelta:opts?.onDelta,images:opts?.images,timeoutMs:config.timeoutMs});
  }
  const runtime={list,probe,open,validate,scrub,client:id=>registry.get(id)};
  runtime.readQuota=createQuotaReader({client:runtime.client,launch});
  return runtime;
}
