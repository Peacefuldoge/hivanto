[Hivanto home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Install Hivanto

[简体中文](install.md) · **English**

These steps were tested on Windows with PowerShell. On macOS and Linux, use `npm` in place of `npm.cmd` and adjust executable paths. Desktop integration on those systems has limited test coverage.

## Ask your coding assistant to install Hivanto

Open the project you want to authorize in a client with terminal and filesystem access. Paste this request.

> Install Hivanto and register the installed DeepSeek Harness, Antigravity, and Codex clients. Record this project's Git root and check Git, Node.js 22.16+, and npm. Clone the main branch of https://github.com/Peacefuldoge/hivanto.git into a separate directory under my home folder outside this project. If it already exists, check its origin and working tree. Preserve settings, tasks, and local changes.
>
> For a fresh clone, run npm ci --ignore-scripts and node bin/hivanto.mjs doctor in the installation folder. Authorize only the project root recorded earlier. Preview with node bin/hivanto.mjs init --allow-dir "&lt;absolute project root&gt;" --dry-run using the actual path. Check the scope before registering without --dry-run. For an existing installation, reuse the saved init settings. Enable updates with node bin/hivanto.mjs update --auto on and verify with node bin/hivanto.mjs check-update --json.
>
> Report the install path, version, update setting, client registrations, and any login or restart steps. Leave credentials, running clients, and project files untouched.

For one client, add `--client codex`, `--client antigravity`, or `--client deepseek` to both registration commands. Change `--auto on` to `--auto off` to keep updates manual. If PowerShell blocks npm scripts, use `npm.cmd`. Restart the registered clients and try [your first task](first-task.en.md) in a new chat.

## 1. Prerequisites

- Git with support for `worktree list --porcelain -z` and the project's object format. Use a repository with at least one commit, configured `user.name` and `user.email`, and writable repository and worktree directories.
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

Save your work and fully exit the clients you want to update. In DeepSeek use **应用 → 退出** (Application → Quit) to exit the tray process. From the installation directory, replace `my-project` with your repository name or set `$project` to its absolute path. Review the preview before running the final command.

```powershell
# Replace my-project with an existing Git project name
$project = Join-Path $projects "my-project"
node bin/hivanto.mjs init --allow-dir "$project" --dry-run
node bin/hivanto.mjs init --allow-dir "$project"
```

By default Hivanto registers all supported clients it detects on first use. To restrict clients, paths, and team size, use this alternative.

```powershell
node bin/hivanto.mjs init --client codex --client deepseek --allow-dir "$project" --scope src --scope tests --max-members 3
```

- Registration saves `~/.hivanto/config.json` and registers the `hivanto` MCP server. It also installs the Codex `$hivanto` skill and links the DeepSeek `dsh-hivanto` sidebar plugin, backing up the modified `cordis.patch.yml`. No separate service or legacy repository is required.
- Repeat `--allow-dir` for multiple directories. Omitting it on first use authorizes the current directory and its subprojects. Avoid drive roots. The defaults are `--scope .` and four members, with a maximum of eight. Whole-repository `bridge_*` operations reject partial scopes. You can switch authorized projects without registering again.
- Reopen the client and start a **new foreground conversation** in your project. The client may ask for tool or local URL access. Starting or resuming requests the native sidebar and leaves the system browser alone.

---

[Back to feature guides](../../README.en.md#feature-guides) · [Choose a run mode](modes.en.md)
