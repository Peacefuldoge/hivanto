import { realpathSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { settings } from './config.js';
import { Engine, terminal } from './engine.js';
import { web } from './web.js';

// Only allocate a Bridge engine (and its local control panel) when a Bridge
// tool is actually used. The swarm_* scheduler owns its own lifecycle.
export function createBridgeSessions({
  project, activity, scope = ['.'], maxMembers, file = process.env.SWARM_BRIDGE_CONFIG, providers = [],
}) {
  const sessions = new Map();
  let closing;

  async function open(root) {
    const config = settings({ root, file });
    if (config.project !== root) throw Error('项目路径已变化，请重新选择项目');
    if (maxMembers != null) config.limit = Math.min(config.limit, maxMembers);
    // Workstation's local OpenAI-style provider is not an ACP subprocess.
    for (const provider of providers) {
      if (provider?.kind === 'acp' && !config.providers.has(provider.id))
        config.providers.set(provider.id, provider);
    }
    const engine = new Engine(config);
    // Applies equally to MCP and tasks started from the Bridge web UI.
    if (activity) {
      const enter = activity(() => engine.active.size > 0 ||
        [...engine.tasks.values()].some(task => !terminal(task.status)));
      engine.enterTask = enter;
    }
    const stopArchive = process.env.SWARM_DB
      ? (await import('./archive.js')).archive(engine, process.env.SWARM_DB)
      : undefined;
    try {
      const board = await web(engine);
      return {
        engine, board,
        async close() {
          try { await Promise.allSettled([engine.stop(), board.close()]); }
          finally { stopArchive?.(); }
        },
      };
    } catch (error) {
      stopArchive?.();
      throw error;
    }
  }

  return {
    async get(input, roots, dynamic) {
      // Bridge permits whole-project operations through its web dashboard.
      // Never create that dashboard for a path-scoped Hivantoji registration.
      if (!scope.includes('.')) throw Error('Bridge 需要完整项目授权，当前 --scope 下请使用 swarm_* 工具');
      const root = await project(input, roots);
      if (!isAbsolute(root) || (!dynamic && input.project !== undefined &&
        (!isAbsolute(input.project) || realpathSync.native(input.project) !== root)))
        throw Error('当前项目与注册目录不匹配');
      if (closing) throw Error('Bridge 正在关闭');
      if (!sessions.has(root)) {
        sessions.set(root, open(root).catch(error => {
          sessions.delete(root);
          throw error;
        }));
      }
      return sessions.get(root);
    },
    close() {
      return closing ??= Promise.allSettled([...sessions.values()].map(async s => (await s).close()));
    },
  };
}
