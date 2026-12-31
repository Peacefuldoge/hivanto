[Hivanto home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Install Hivanto

[简体中文](install.md) · **English**

These steps were tested on Windows with PowerShell. On macOS and Linux, use `npm` in place of `npm.cmd` and adjust executable paths. Desktop integration on those systems has limited test coverage.

## Ask your coding assistant to install Hivanto

> Check Git, Node.js 22.16+ and npm. Clone https://github.com/Peacefuldoge/hivanto.git into a separate directory under my home folder. For existing installs, verify the origin and preserve local changes, settings and grants. Run `node bin/hivanto.mjs setup --dry-run` and `node bin/hivanto.mjs setup` in the installation directory. Do not authorize any directories or projects. Report the version, registered clients and any login or restart steps.

On Windows, double-click [Hivanto-Setup.exe](https://github.com/Peacefuldoge/hivanto/releases/download/v2.3.1/Hivanto-Setup.exe) and choose **Install**. The unsigned online installer requires no project. Click **Open home** after setup or launch Hivanto from the Start menu.

## 1. Prerequisites

- Git with support for `worktree list --porcelain -z` and the project's object format. For code collaboration use a repository with at least one commit, configured `user.name` and `user.email`, and writable repository and worktree directories.
- Node.js **22.16+** and npm. Testing used Node.js 26.14.0.
- One client for solo, native, or single-provider tasks. Cross-provider coding needs at least two signed-in clients. Install all three to reproduce the three-way examples. Viewing Git worktrees alone requires no model account.

| Client | Setup |
| --- | --- |
| Codex | Install the desktop app and a CLI supporting MCP and app-server. Run `codex login` and open the app once to populate the model cache. |
| Antigravity | Install the desktop app and [Antigravity CLI](https://antigravity.google/docs/getting-started/?platform=windows) with ACP and MCP support. Run `agy login`. If the app shipped without the CLI, put a trusted `agy.exe` on PATH or in `$HOME\.hivanto\bin`, or set `SWARM_AGY` to its absolute path. |
| DeepSeek Harness | Launch the desktop app and sign in to create the desktop profile. Use a version supporting ACP and `dsh plugin --profile desktop`. Testing used 0.4.0-rc.2. |

Python project tests need Python 3.10+ and unittest. Rust tests need Cargo, rustc, a system linker, and cached dependencies. Normal startup requires none of those tools, Chromium, or a separate database.

## 2. Clone and install

Keep the installation in a trusted location outside your target project. Run each step only after the previous one succeeds.

```powershell
$projects = Join-Path $HOME 'Work'
New-Item -ItemType Directory -Path $projects -Force | Out-Null
Set-Location $projects
git clone https://github.com/Peacefuldoge/hivanto.git
Set-Location hivanto
npm.cmd ci --ignore-scripts
node bin/hivanto.mjs doctor
```

Keep the local `main` branch for [updates](updates.en.md). npm installs the root and bundled Bridge workspace together. For runtime dependencies only, use `npm.cmd ci --omit=dev --ignore-scripts`. Optionally run `npm.cmd link --ignore-scripts` to use `hivanto` from other directories. No package download by name is needed.

`doctor` checks client discovery without invoking models or checking quota. See [configuration](settings.en.md) if a client is missing.

## 3. Register desktop clients

From the installation directory, run the commands below. Fresh installations grant no project access. Setup preserves existing grants. If no client is detected, install one and rerun setup. Use `--repair` for damaged dependencies.

```powershell
node bin/hivanto.mjs setup --dry-run
node bin/hivanto.mjs setup
```

## 4. Add projects

Create a workspace, open a folder or import a Git repository from Home. Confirm the selected path before granting access. Each CLI example below is a separate action. Passing an absolute path to open or import authorizes it directly.

```powershell
node bin/hivanto.mjs space create
node bin/hivanto.mjs space list
node bin/hivanto.mjs project open "D:\Work\Notes"
node bin/hivanto.mjs project import "D:\Work\MyRepo"
node bin/hivanto.mjs project list
node bin/hivanto.mjs project remove "D:\Work\Notes"
```

- **New workspace** creates a blank folder under `~/.hivanto/spaces` and opens it in your browser. Plain folders support discussion, monitoring and read-only phone view.
- **Recent** supports renaming, archiving and restoring. Archives retain existing grants. The legacy `project new` command still creates a plain folder project.
- **Enable Git** requires confirmation for a previously opened folder. The equivalent command is `node bin/hivanto.mjs project init-git "D:\Work\Notes" --confirm`. No files are staged or committed. Make your first commit before using worktrees and code review.
- **Remove access** removes the selected project from the list and blocks future MCP calls relying on that grant. Files, active sessions and separate `--allow-dir` grants are preserved. Recent projects are stored in `projects.sqlite` under `HIVANTO_HOME` (default `~/.hivanto`).
- The legacy `setup --root DIR` command explicitly grants a committed repository. An optional advanced registration example follows.

```powershell
$project = "D:\Work\MyRepo"
node bin/hivanto.mjs init --client codex --client deepseek --allow-dir "$project" --scope src --scope tests --max-members 3
```

- Registration saves `~/.hivanto/config.json` and registers the `hivanto` MCP server. It also installs the Codex `$hivanto` skill and links the DeepSeek `dsh-hivanto` sidebar plugin, backing up the modified `cordis.patch.yml`. No separate service or legacy repository is required.
- Repeat `--allow-dir` for multiple directories. Omitting it on first use grants no directory access. Avoid drive roots. The defaults are `--scope .` and four members, with a maximum of eight. Whole-repository `bridge_*` operations reject partial scopes. You can switch authorized projects without registering again.
- Reopen the client and start a **new foreground conversation** in your project. The client may ask for tool or local URL access. Starting or resuming requests the native sidebar and leaves the system browser alone.

---

[Back to feature guides](../../README.en.md#feature-guides) · [Choose a run mode](modes.en.md)
