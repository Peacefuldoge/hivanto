<a name="hivanto"></a>
<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>
<p align="center">
  <a href="docs/hivanto.svg"><img src="docs/hivanto-hero.svg" width="100%" alt="Hivanto · Seven honeycomb cells form an H"></a>
</p>

<p align="center">
  <a href="https://github.com/Peacefuldoge/hivanto/releases/tag/v1.9.1"><img alt="Hivanto v1.9.1" src="https://img.shields.io/badge/Hivanto-v1.9.1-6554ed?style=flat-square"></a>
  <a href="#install"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="Native MCP chat" src="https://img.shields.io/badge/MCP-Native_chat-3874d8?style=flat-square"></a>
  <a href="docs/features/worktrees.en.md"><img alt="Git worktrees" src="https://img.shields.io/badge/Git-worktree-c95e28?style=flat-square"></a>
</p>

<h1 align="center">Coordinate coding agents from your project chat</h1>

<p align="center">
  <a href="#install"><strong>Install</strong></a> ·
  <a href="#your-first-task">Your first task</a> ·
  <a href="docs/features/watch.en.md#dot">What's new in v1.9.1</a> ·
  <a href="#feature-guides">Feature guides</a>
</p>

Describe your goal in **Codex, Antigravity, or DeepSeek Harness**. Your current client coordinates the team. Use its built-in agents or split implementation, testing, and review across providers. The Hivanto workbench shows each agent’s progress, messages, and Git worktree.

<p align="center">
  <a href="docs/features/watch.en.md"><img src="docs/watch-bunny.gif" width="100%" alt="Animated Watch bunny showing monitoring, an alert, a request for input, completion, a pause and a lost connection"></a>
  <br><em>When Watch is on, the bunny changes expression with your batch. All six states are shown here.</em>
</p>

**New in v1.9.1** · [Share a summary with Dot](docs/features/watch.en.md#dot) for one execution, choose which alerts matter and revoke access at any time. Confirm the actual schedule in Dot.

**New in v1.9.0** · [Watch](docs/features/watch.en.md) monitors a selected run without taking a team slot. An animated bunny shows progress, alerts and connection health.

**New in v1.8.1** · Use the globe in the upper-right corner of the workbench to switch between **简体中文**, **繁體中文** and **English**. Your current batch and replay position stay in place. [See the language control and preference settings](docs/features/workbench.en.md#switch-the-interface-language)

## Install

You need Git, Node.js 22.16 or later, npm, and at least one signed-in client. See [client prerequisites and registration](docs/features/install.en.md). For an [existing installation](docs/features/updates.en.md), run `node bin/hivanto.mjs check-update` from the Hivanto directory.

<details>
<summary>Ask your coding assistant to install Hivanto</summary>

Open the project you want to work on and send this request to an assistant with local terminal access.

> Install Hivanto for my signed-in clients. Check prerequisites, then clone https://github.com/Peacefuldoge/hivanto.git outside this project. Preserve existing installations and settings. Run npm ci --ignore-scripts and node bin/hivanto.mjs doctor in the installation directory. Preview registration with node bin/hivanto.mjs init --allow-dir "&lt;absolute path to this project's Git root&gt;" --dry-run. Verify the path, then register without --dry-run. Report which clients need a restart. Leave my project files and credentials untouched.

</details>

<details>
<summary>Install manually on Windows with PowerShell</summary>

Start in the Git project you want to authorize. Save your work and exit the clients you plan to register. Choose an unused installation directory outside your project.

```powershell
$project = git rev-parse --show-toplevel
if ($LASTEXITCODE) { throw "Start in your Git project" }
git clone https://github.com/Peacefuldoge/hivanto.git "$HOME/hivanto"
if ($LASTEXITCODE) { throw "Check the clone destination" }
Set-Location "$HOME/hivanto"
npm.cmd ci --ignore-scripts
node bin/hivanto.mjs doctor
node bin/hivanto.mjs init --allow-dir "$project" --dry-run
```

Check the preview. If the project and client list are correct, run the following command.

```powershell
node bin/hivanto.mjs init --allow-dir "$project"
```

To register only one client, add `--client codex`, `--client antigravity`, or `--client deepseek` to both registration commands. Desktop integration has been tested on Windows. Coverage on macOS and Linux is limited.

</details>

## Your first task

Reopen the client, start a new chat in your authorized project, and try this read-only request.

> Use Hivanto to open the workbench and start a native swarm. Ask one agent to find the test entry point. Follow up by asking how to run a single test. Wait for its reply and report the command and supporting evidence. Do not run tests or change files.

Find the coordinator and agent in **协作图** (team graph). Open **消息** (messages) to check the follow-up and reply.

> **Check the scope before starting.** Live tasks use model quota. Code tasks send relevant files within the authorized scope to the selected providers. Test scripts can access local resources. Run them in a trusted environment.

## Conversations and batches

Since **v1.8.0**, Hivanto groups batches by project and native conversation. Each new batch starts independently by default. To carry a summary forward, say “Use Hivanto to continue the previous batch and add boundary tests for its implementation.”

Expand **继承记录** (inheritance history) to see which batches received a summary. In this Antigravity example, the second batch inherited the first batch’s summary. The third started independently.

[![Antigravity workbench showing three batches and their inheritance status](docs/sessions-v1.8.png)](docs/features/sessions.en.md)

[How inheritance works](docs/features/sessions.en.md) · [Three-client test report in Chinese](docs/validation-v1.8.md)

## Feature guides

All 15 feature guides are available in English and Simplified Chinese. Use the language links at the top of each guide to switch. The advanced references and historical test reports are in Chinese.

| Coordinate a team | What you can do |
| --- | --- |
| [Run modes](docs/features/modes.en.md) | Choose solo, native, single-provider, or cross-provider execution |
| [Native agents](docs/features/native.en.md) | Assign a separate worktree to each built-in agent |
| [Delegation and messages](docs/features/messages.en.md) | Set reporting relationships, limit team size, and message peers |
| [Adjust assignments](docs/features/planning.en.md) | Split or combine tasks and compare dependency changes |
| [Live handoff](docs/features/handoff.en.md) | Transfer work in progress to Codex or Antigravity |

| Track delivery | What you can do |
| --- | --- |
| [Watch](docs/features/watch.en.md) | Local monitoring, heartbeat and optional HTTPS notifications |
| [Workbench tour](docs/features/workbench.en.md) | Read the team graph and check message receipts |
| [Conversations and batches](docs/features/sessions.en.md) | Follow a conversation, pin a batch, and trace a handover |
| [Resources and quota](docs/features/resources.en.md) | Check token usage, account quota, and context windows |
| [Git worktrees](docs/features/worktrees.en.md) | Inspect changes, preview cleanup, and restore a worktree |
| [Delivery and recovery](docs/features/first-task.en.md) | Diagnose failures and resume from a checkpoint |

| Setup and maintenance | Reference |
| --- | --- |
| Registration | [Installation](docs/features/install.en.md) · [Clients and permissions](docs/features/settings.en.md) |
| Maintenance | [CLI reference](docs/features/commands.en.md) · [Updates](docs/features/updates.en.md) |
| Advanced use | [Orchestration](host/README.md) · [Bridge task trees](bridge/README.md) · [Codex skill](docs/guide.md) |
| Releases and tests | [Releases](https://github.com/Peacefuldoge/hivanto/releases) · [Test commands and reports](docs/features/verification.en.md) |
