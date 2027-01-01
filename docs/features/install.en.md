[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Install Hivantoji

> **Upgrading from v2.3.1 or earlier?** Wait for tasks to finish, close your clients and install Hivantoji from the [new release](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.0). The old updater cannot follow the repository redirect. Keep your old data directory. The new default is `~/.hivantoji`. To reuse existing spaces, set `HIVANTOJI_HOME` to the absolute path of your previous data directory before setup. Restart your clients and verify the new MCP connection before removing the old entry.

[简体中文](install.md) · **English**

These steps were tested on Windows with PowerShell. On macOS and Linux, use `npm` in place of `npm.cmd` and adjust executable paths. Desktop integration on those systems has limited test coverage.

## Ask your coding assistant to install Hivantoji

> Check Git, Node.js 22.16+ and npm. Clone https://github.com/Peacefuldoge/hivantoji.git into a separate directory under my home folder. For existing installs, verify the origin and preserve local changes, settings and grants. Run `node bin/hivantoji.mjs setup --dry-run` and `node bin/hivantoji.mjs setup` in the installation directory. Do not authorize any directories or projects. Report the version, registered clients and any login or restart steps.

On Windows, double-click [Hivantoji-Setup.exe](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.0/Hivantoji-Setup.exe) and choose **Install**. The unsigned online installer requires no project. Click **Open home** after setup or launch Hivantoji from the Start menu.

## 1. Prerequisites

- Git with support for `worktree list --porcelain -z` and the project's object format. For code collaboration use a repository with at least one commit, configured `user.name` and `user.email`, and writable repository and worktree directories.
- Node.js **22.16+** and npm. Testing used Node.js 26.14.0.
- One client for solo, native, or single-provider tasks. Cross-provider coding needs at least two signed-in clients. Install all three to reproduce the three-way examples. Viewing Git worktrees alone requires no model account.

| Client | Setup |
| --- | --- |
| Codex | Install the desktop app and a CLI supporting MCP and app-server. Run `codex login` and open the app once to populate the model cache. |
| Antigravity | Install the desktop app and [Antigravity CLI](https://antigravity.google/docs/getting-started/?platform=windows) with ACP and MCP support. Run `agy login`. If the app shipped without the CLI, put a trusted `agy.exe` on PATH or in `$HOME\.hivantoji\bin`, or set `SWARM_AGY` to its absolute path. |
| DeepSeek Harness | Launch the desktop app and sign in to create the desktop profile. Use a version supporting ACP and `dsh plugin --profile desktop`. Testing used 0.4.0-rc.2. |
| WorkBuddy | Install the WorkBuddy desktop app to register Hivantoji MCP into `~/.workbuddy/mcp.json` as a lead. To also dispatch WorkBuddy as an ACP worker, install the official CLI with `npm install -g @tencent-ai/codebuddy-code` and sign in via `codebuddy` (`/login`), or set `SWARM_WORKBUDDY` to its path. |
| Claude Code | Install the Claude Code CLI (native or npm) and sign in. Use `SWARM_CLAUDE` to specify its executable and `CLAUDE_CONFIG_DIR` for a custom profile. |
| Kimi Code | Install the Kimi Code CLI and sign in. Use `SWARM_KIMI` to specify its executable if needed. |
| OpenCode | Configure an upstream model in OpenCode. Use `SWARM_OPENCODE` to specify its executable if needed. |
| Local model | Start vLLM or Ollama with a Chat Completions endpoint. Select the local provider in the hub. |

Python project tests need Python 3.10+ and unittest. Rust tests need Cargo, rustc, a system linker, and cached dependencies. Normal startup requires none of those tools, Chromium, or a separate database.

## 2. Clone and install

Keep the installation in a trusted location outside your target project. Run each step only after the previous one succeeds.

```powershell
$projects = Join-Path $HOME 'Work'
New-Item -ItemType Directory -Path $projects -Force | Out-Null
Set-Location $projects
git clone https://github.com/Peacefuldoge/hivantoji.git
Set-Location hivantoji
npm.cmd ci --ignore-scripts
node bin/hivantoji.mjs doctor
```

Keep the local `main` branch for [updates](updates.en.md). npm installs the root and bundled Bridge workspace together. For runtime dependencies only, use `npm.cmd ci --omit=dev --ignore-scripts`. Optionally run `npm.cmd link --ignore-scripts` to use `hivantoji` from other directories. No package download by name is needed.

`doctor` checks client discovery without invoking models or checking quota. See [configuration](settings.en.md) if a client is missing.

## 3. Register desktop clients

From the installation directory, run the commands below. Fresh installations grant no project access. Setup preserves existing grants. If no client is detected, install one and rerun setup. Use `--repair` for damaged dependencies.

```powershell
node bin/hivantoji.mjs setup --dry-run
node bin/hivantoji.mjs setup
```

## 4. Add projects

Create a workspace, open a folder or import a Git repository from Home. Confirm the selected path before granting access. Each CLI example below is a separate action. Passing an absolute path to open or import authorizes it directly.

```powershell
node bin/hivantoji.mjs space create
node bin/hivantoji.mjs space list
node bin/hivantoji.mjs project open "D:\Work\Notes"
node bin/hivantoji.mjs project import "D:\Work\MyRepo"
node bin/hivantoji.mjs project list
node bin/hivantoji.mjs project remove "D:\Work\Notes"
```

- **New workspace** creates a blank folder under `~/.hivantoji/spaces` and opens it in your browser. Plain folders support discussion, monitoring and read-only phone view.
- **Recent** supports renaming, archiving and restoring. Archives retain existing grants. The legacy `project new` command still creates a plain folder project.
- **Enable Git** requires confirmation for a previously opened folder. The equivalent command is `node bin/hivantoji.mjs project init-git "D:\Work\Notes" --confirm`. No files are staged or committed. Make your first commit before using worktrees and code review.
- **Remove access** removes the selected project from the list and blocks future MCP calls relying on that grant. Files, active sessions and separate `--allow-dir` grants are preserved. Recent projects are stored in `projects.sqlite` under `HIVANTOJI_HOME` (default `~/.hivantoji`).
- The legacy `setup --root DIR` command explicitly grants a committed repository. An optional advanced registration example follows.

```powershell
$project = "D:\Work\MyRepo"
node bin/hivantoji.mjs init --client codex --client deepseek --allow-dir "$project" --scope src --scope tests --max-members 3
```

- Registration saves `~/.hivantoji/config.json` and registers the `hivantoji` MCP server. It also installs the Codex `$hivantoji` skill and links the DeepSeek `dsh-hivantoji` sidebar plugin, backing up the modified `cordis.patch.yml`. No separate service or legacy repository is required.
- Repeat `--allow-dir` for multiple directories. Omitting it on first use grants no directory access. Avoid drive roots. The defaults are `--scope .` and four members, with a maximum of eight. Whole-repository `bridge_*` operations reject partial scopes. You can switch authorized projects without registering again.
- Reopen the client and start a **new foreground conversation** in your project. The client may ask for tool or local URL access. Starting or resuming requests the native sidebar and leaves the system browser alone.

---

[Back to feature guides](../../README.en.md#feature-guides) · [Choose a run mode](modes.en.md)

<a id="local-models"></a>
## Claude Code

Run `node bin/hivantoji.mjs init --add-client claude`. Registration goes through `claude mcp add --scope user` and adds no directory access. Open a new Claude Code session afterwards.

- Hivantoji drives the installed CLI over its stream-json protocol with your own sign-in, gateway and model settings. Repository settings, hooks, MCP servers, project `CLAUDE.md` files and slash commands are not loaded, and sessions started by Hivantoji are not saved to your Claude Code history.
- Conversations and code drafts run without tools. Direct project and worktree jobs can read, edit and run commands. Requests that your Claude Code rules do not already allow wait for approval in the dashboard. In a separate worktree, `read-only` offers no editing or command tools and `accept-edits` approves file edits only.
- Native delegation supports one level. Account quotas are not shown, and model detection does not verify sign-in or quota.

## Kimi Code, OpenCode and local models

To add both clients to an existing installation, run `node bin/hivantoji.mjs init --add-client kimi --add-client opencode`. Reconnect MCP in the clients, then use `node bin/hivantoji.mjs doctor` to check the setup.

The hub checks local ports 8000 and 11434 for models. To target a specific server, set `SWARM_LOCAL_URL` to a base URL such as `http://127.0.0.1:8000/v1` and set `SWARM_LOCAL_MODEL` to the model ID reported by that server. Keep `SWARM_LOCAL_API_KEY` in the environment. Restart the hub after changing these settings. For local-only work, use a local lead and local members. In a mixed team, other providers receive the parts of the task you assign to them.
