import { accessSync, constants, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export const home = dirname(dirname(fileURLToPath(import.meta.url)));
export const version = JSON.parse(readFileSync(join(home, 'package.json'), 'utf8')).version;
export const win = process.platform === 'win32';

function executable(path) {
  if (!isAbsolute(path) || (win && !/\.exe$/i.test(path))) return false;
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

export function locate(name, fallback = []) {
  const bin = win ? name + '.exe' : name;
  const paths = (process.env.PATH || '')
    .split(delimiter)
    .map((dir) => dir.replace(/^"|"$/g, ''))
    .filter(isAbsolute)
    .map((dir) => join(dir, bin));
  return [...fallback.filter(Boolean), ...paths].find(executable);
}

function codexPath() {
  const cli = locate('codex', [process.env.SWARM_CODEX]);
  if (cli || !win) return cli;
  // Windows Explorer may have neither fnm nor the Store version of Codex on PATH.
  try {
    const pwsh = join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    );
    const folder = execFileSync(
      pwsh,
      ['-NoProfile', '-NonInteractive', '-Command', '(Get-AppxPackage -Name OpenAI.Codex).InstallLocation'],
      { windowsHide: true, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    const exe = join(folder, 'app', 'resources', 'codex.exe');
    if (executable(exe)) return exe;
  } catch {
    /* Optional provider */
  }
}

// npm installs a .cmd shim on Windows. Run the actual CLI entry point
// without a shell, including when Explorer did not inherit fnm's PATH.
export function acpClient(id) {
  const override = process.env['SWARM_' + id.toUpperCase()];
  const dirs = [
    dirname(process.execPath),
    resolve(dirname(process.execPath), '..', 'lib'),
    process.env.APPDATA && join(process.env.APPDATA, 'npm'),
    process.env.APPDATA && join(process.env.APPDATA, 'fnm', 'aliases', 'default'),
    ...(process.env.PATH || '').split(delimiter).map(dir => dir.replace(/^"|"$/g, '')),
  ].filter(dir => dir && isAbsolute(dir));
  const cli = id === 'kimi'
    ? ['@moonshot-ai/kimi-code/dist/main.mjs']
    : ['@opencode/cli/bin/' + (win ? 'opencode.exe' : 'opencode'), 'opencode-ai/bin/opencode'];
  const candidates = override ? [override] : [
    locate(id),
    join(homedir(), '.local', 'bin', win ? id + '.exe' : id),
    ...(id === 'opencode' ? [join(homedir(), '.opencode', 'bin', win ? 'opencode.exe' : 'opencode')] : []),
    ...dirs.flatMap(dir => cli.map(entry => join(dir, 'node_modules', entry))),
  ];
  for (const path of candidates) {
    if (!path || !isAbsolute(path)) continue;
    if (/\.[cm]?js$/i.test(path) || /[\\/]opencode-ai[\\/]bin[\\/]opencode$/i.test(path)) {
      try {
        if (statSync(path, { throwIfNoEntry: false })?.isFile())
          return { command: process.execPath, args: [path, 'acp'] };
      } catch { /* An inaccessible PATH entry is not a usable installation. */ }
    } else if (executable(path)) return { command: path, args: ['acp'] };
  }
  return { command: undefined, args: ['acp'] };
}

function compareVersionDesc(a, b) {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10));
  const pb = b.split('.').map((n) => Number.parseInt(n, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (Number.isFinite(pb[i]) ? pb[i] : -1) - (Number.isFinite(pa[i]) ? pa[i] : -1);
    if (d !== 0) return d;
  }
  return b.localeCompare(a);
}

// Claude Desktop bundles its own claude-code CLI binary (MSIX Store under
// %LOCALAPPDATA%\Claude-Data\claude_*\claude-code\<ver>\<hash>\claude.exe or
// standard desktop app under %APPDATA%\Claude\claude-code).
function claudeDesktopBins(bin) {
  const roots = [];
  if (win) {
    const localData = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Claude-Data');
    if (localData) {
      try {
        for (const d of readdirSync(localData, { withFileTypes: true })) {
          if (d.isDirectory() && /^claude_/i.test(d.name)) roots.push(join(localData, d.name, 'claude-code'));
        }
      } catch { /* Optional Claude Desktop MSIX data folder */ }
    }
    if (process.env.APPDATA) roots.push(join(process.env.APPDATA, 'Claude', 'claude-code'));
  } else if (process.platform === 'darwin') {
    roots.push(join(homedir(), 'Library', 'Application Support', 'Claude', 'claude-code'));
  }
  const found = [];
  for (const base of roots) {
    let versions;
    try {
      versions = readdirSync(base, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort(compareVersionDesc);
    } catch { continue; }
    for (const ver of versions) {
      const verDir = join(base, ver);
      found.push(join(verDir, bin));
      try {
        for (const sub of readdirSync(verDir, { withFileTypes: true })) {
          if (sub.isDirectory()) found.push(join(verDir, sub.name, bin));
        }
      } catch { /* Ignore unreadable version dir */ }
    }
  }
  return found;
}

// Claude Code speaks its own stream-json protocol instead of ACP. Recent npm
// packages ship a native binary, older ones a JavaScript entry point.
export function claudeClient() {
  const override = process.env.SWARM_CLAUDE;
  const bin = win ? 'claude.exe' : 'claude';
  const dirs = [
    dirname(process.execPath),
    resolve(dirname(process.execPath), '..', 'lib'),
    process.env.APPDATA && join(process.env.APPDATA, 'npm'),
    process.env.APPDATA && join(process.env.APPDATA, 'fnm', 'aliases', 'default'),
    ...(process.env.PATH || '').split(delimiter).map(dir => dir.replace(/^"|"$/g, '')),
  ].filter(dir => dir && isAbsolute(dir));
  const candidates = override ? [override] : [
    locate('claude'),
    join(homedir(), '.local', 'bin', bin),
    ...dirs.flatMap(dir => ['bin/' + bin, 'cli.js'].map(entry =>
      join(dir, 'node_modules', '@anthropic-ai', 'claude-code', entry))),
    ...claudeDesktopBins(bin),
  ];
  for (const path of candidates) {
    if (!path || !isAbsolute(path)) continue;
    if (/\.[cm]?js$/i.test(path)) {
      try {
        if (statSync(path, { throwIfNoEntry: false })?.isFile()) return { command: process.execPath, args: [path] };
      } catch { /* An inaccessible PATH entry is not a usable installation. */ }
    } else if (executable(path)) return { command: path, args: [] };
  }
  return { command: undefined, args: [] };
}

const agent = z.strictObject({
  name: z.string().trim().min(1).max(60),
  command: z.string().refine(isAbsolute, '请填写受信任的绝对可执行文件路径'),
  args: z.array(z.string()).max(50).default([]),
});
const config = z.strictObject({
  agents: z.record(z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/), agent).default({}),
  panelDirectory: z.string().optional(),
  concurrency: z.int().min(1).max(12).default(3),
  timeoutSec: z.int().min(5).max(86400).default(1800),
});

export function settings({ root = process.cwd(), file, demo = false } = {}) {
  const options = config.parse(
    file ? JSON.parse(readFileSync(resolve(file), 'utf8').replace(/^\uFEFF/, '')) : {}
  );
  const project = realpathSync.native(root);
  if (!statSync(project).isDirectory()) throw new Error('工作区必须是一个目录');
  const providers = new Map();
  function add(id, name, kind, command, args = []) {
    if (providers.has(id)) throw new Error('重复或保留的智能体 ID ' + id);
    providers.set(id, { id, name, kind, command, args, available: kind === 'demo' || !!command });
  }
  if (demo) {
    add('codex', 'Codex · 模拟', 'demo');
    add('antigravity', 'Antigravity · 模拟', 'demo');
  } else {
    add(
      'antigravity',
      'Antigravity',
      'acp',
      locate('agy', [
        process.env.SWARM_AGY,
        process.env.HIVANTOJI_HOME && join(process.env.HIVANTOJI_HOME, 'bin', win ? 'agy.exe' : 'agy'),
        join(homedir(), '.hivantoji', 'bin', win ? 'agy.exe' : 'agy'),
        join(home, '.runtime', win ? 'agy.exe' : 'agy'),
        win
          ? join(homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe')
          : join(homedir(), '.local', 'bin', 'agy'),
      ]),
      ['acp', '--disable-telemetry', '--sandbox']
    );
    add('codex', 'Codex', 'codex', codexPath());
    for (const [id, spec] of Object.entries(options.agents))
      add(id, spec.name, 'acp', executable(spec.command) ? spec.command : undefined, spec.args);
    for (const [id, name] of [['kimi', 'Kimi Code'], ['opencode', 'OpenCode']]) {
      if (providers.has(id)) continue;
      const { command, args } = acpClient(id);
      add(id, name, 'acp', command, args);
    }
    if (!providers.has('claude')) {
      const { command, args } = claudeClient();
      add('claude', 'Claude Code', 'claude', command, args);
    }
  }
  return {
    project,
    providers,
    demo,
    limit: options.concurrency,
    timeoutMs: options.timeoutSec * 1000,
    panelDirectory: options.panelDirectory,
  };
}
