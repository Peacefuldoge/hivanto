import { constants } from 'node:fs';
import { copyFile, mkdir, rmdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Restrict tools in temporary conversation/code-draft sessions only. Direct
// project and worktree jobs still use their configured ACP permission flow.
export async function acpLaunch({ provider, cwd, workspace, native, textOnly }, probe) {
  const { id, args } = provider;
  if (probe || (workspace !== 'scratch' && !textOnly)) return { args };
  if (id === 'opencode') {
    const config = JSON.parse(process.env.OPENCODE_CONFIG_CONTENT || '{}');
    config.permission = native ? { '*': 'deny', subagent: 'ask' } : { '*': 'deny' };
    if (native) config.agent = { ...config.agent, general: { ...config.agent?.general, permission: { '*': 'deny' } } };
    return { args, envPatch: { OPENCODE_CONFIG_CONTENT: JSON.stringify(config) } };
  }
  if (id !== 'kimi') return { args };
  const member = fileURLToPath(new URL('./kimi-member.md', import.meta.url));
  const lead = fileURLToPath(new URL('./kimi-lead.md', import.meta.url));
  const result = { args: [...args] };
  const acpIndex = args.indexOf('acp');
  result.args.splice(acpIndex < 0 ? args.length : acpIndex, 0, '--agent-file', native ? lead : member);
  if (native) {
    // The calling runNative owns a fresh private temp directory. Never
    // install profiles in the user's project or CLI home.
    const parent = join(cwd, '.kimi-code');
    const dir = join(parent, 'agents');
    const path = join(dir, 'hivantoji-member.md');
    await mkdir(parent);
    await mkdir(dir);
    await copyFile(member, path, constants.COPYFILE_EXCL);
    result.cleanup = async () => {
      await unlink(path).catch(() => {});
      await rmdir(dir).catch(() => {});
      await rmdir(parent).catch(() => {});
    };
  }
  return result;
}
