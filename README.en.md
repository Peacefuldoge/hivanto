<a name="hivanto"></a>
<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>
<p align="center">
  <a href="docs/hivanto.svg"><img src="docs/hivanto-hero.svg" width="100%" alt="Hivanto · The Watch bunny holds a rabbit-flower among daisies and bellflowers at sunset"></a>
</p>

<p align="center">
  <a href="#licensing"><img alt="Code license · MPL-2.0" src="https://img.shields.io/badge/code-MPL--2.0-6944c8?style=flat-square"></a>
  <a href="https://github.com/Peacefuldoge/hivanto/releases/tag/v2.1.2"><img alt="Hivanto v2.1.2" src="https://img.shields.io/badge/Hivanto-v2.1.2-6944c8?style=flat-square"></a>
  <a href="#install"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="Native MCP chat" src="https://img.shields.io/badge/MCP-Native_chat-8058b8?style=flat-square"></a>
  <a href="docs/features/worktrees.en.md"><img alt="Git worktrees" src="https://img.shields.io/badge/Git-worktree-a56426?style=flat-square"></a>
</p>

<p align="center"><strong>Coordinate coding agents from your project chat</strong></p>

<p align="center">
  <a href="#install"><strong>Install</strong></a> ·
  <a href="#where-to-open-hivanto">Choose a view</a> ·
  <a href="#your-first-task">Your first task</a> ·
  <a href="#watch-and-dot">Watch and Dot</a> ·
  <a href="docs/features/updates.en.md">Upgrade</a> ·
  <a href="#feature-guides">Feature guides</a>
</p>

Start in **Codex, Antigravity or DeepSeek Harness**. Use one client’s native agents or split implementation, testing and review across clients. Follow the conversation, check each worktree and see what changed before accepting a delivery.

[![Hivanto v2.1.0 Project Workspace with three chats, a four-member team graph and live Watch status](docs/workspace-21-en.png)](docs/features/workbench.en.md)

*Project Workspace with sample data. Codex coordinates three agents implementing, testing and reviewing CSV export. Select a member to inspect the workflow or open Delivery to review commits and checks.*

## Phone view

Open a batch in Project Workspace, choose **Phone view**, select a private IPv4 interface on the phone’s subnet and enable sharing for 15 (default), 30, 60 or 120 minutes, or choose **No time limit** to share until you disconnect or stop the workspace service. Scan the one-use QR in the phone camera. The browser shows agents, progress, tests and the latest 60 messages every two seconds. Disconnect from the desktop at any time without cancelling the job.

**[v2.1.2 phone check](docs/v2.1.md#live-en)** The tester confirmed the revised layout on a physical phone after selecting 120 minutes, then stopped sharing.

**[v2.1.0 live test](docs/v2.1.md#live-en)** A tester scanned the QR code and confirmed the dashboard displayed on a physical phone. After the tester stopped sharing on the desktop, Codex, DeepSeek and Antigravity finished the discussion. Four of the eight messages went directly between the two workers.

Use a trusted LAN only. HTTP is unencrypted. Messages are summarized by default. Workspace discussion text requires explicit opt-in and may be sensitive. Native chats and code always use summaries. Closing the drawer leaves sharing active. [Details and offline soak tests](docs/v2.1.md#english)

## Where to open Hivanto

| View | Use it to | Ask in your project chat |
| --- | --- | --- |
| **Project Workspace** | Browse chats, batches, delivery and Watch across clients in your default browser or start a collaboration | “Open Hivanto Project Workspace in my browser.” |
| **Conversation Panel** | Follow work alongside the coordinator within its authorized scope | “Open the Hivanto side panel.” |
| **Inline Card** | See the team graph, messages and delivery in a message | “Show this collaboration as an inline card.” Requires an MCP Apps host. |

**Find an earlier chat.** Project Workspace groups old batches by verified launch receipts. In **Settings → Local chats**, enable **Show native chat titles** to search by the original name from Codex, Antigravity or DeepSeek Harness. Filter activity by client and status, then check duration, known tokens and Watch in one row. [How history works](docs/features/workbench.en.md#project-workspace)

Viewing an existing batch starts no new agents. The panel and card are read-only. Work started in a native chat stays under its original coordinator. To jump to [Delivery](#check-delivery), ask “Open this batch’s Delivery tab in my browser.”

<details>
<summary>How projects, conversations and batches fit together, with an overview and CLI example</summary>

A **project** is a local repository root. Each **conversation** belongs to a client, such as Codex implementing reports or Antigravity refining their layout. Each new collaboration creates a **batch**. The workspace lists Hivanto activity only. Unbound batches appear separately. Pick a chat to follow the latest activity or choose a specific batch to pin its replay.

![Project overview with five batches across three chats and one awaiting a decision](docs/overview-21-en.png)

Run this in the Hivanto installation directory with your project’s Git root.

```powershell
node bin/hivanto.mjs start --open --root "D:\Projects\MyProject"
```

Reopening the same project reuses its background service. When there are no connected pages or active jobs, the service exits after about five minutes of inactivity. Closing the browser leaves Watch running. [Workspace commands](docs/features/commands.en.md)

</details>

<details>
<summary>View agent messages in an Inline Card</summary>

![Hivanto v2.1.0 Inline Card showing three messages about CSV export with sample data](docs/card-21-en.png)

</details>

## Install

On Windows, install Git and Node.js 22.16+ with npm, download [Hivanto-Setup.exe](https://github.com/Peacefuldoge/hivanto/releases/download/v2.1.2/Hivanto-Setup.exe) (unsigned graphical installer) or [Install-Hivanto.cmd](https://github.com/Peacefuldoge/hivanto/releases/download/v2.1.2/Install-Hivanto.cmd), double-click and select a trusted Git repository with a commit. For an existing checkout, run `node bin/hivanto.mjs setup --root "D:\Projects\MyProject"` from the installation. Setup preserves grants, adds the selected repository, repairs missing or mismatched dependencies, discovers clients, registers MCP and runs diagnostics. Preview with `--dry-run` or force a dependency rebuild with `--repair`. Sign in and restart clients when ready.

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

Find the coordinator and agent in **Graph**. Open **Messages** to check the follow-up and reply.

> **Check the scope before starting.** Live tasks use model quota. Code tasks send relevant files within the authorized scope to the selected providers. Test scripts can access local resources. Run them in a trusted environment.

## Check delivery

Open **Review changes** on an accepted code batch to inspect the diff, annotate changed lines locally and copy feedback into the original chat. Confirm a fast-forward from a clean checkout at the original base. With authenticated GitHub CLI, check PRs, push and create a PR, monitor checks, rerun failed Actions and confirm a merge.

Project Workspace, Conversation Panel and Inline Card share a Delivery tab next to Resources. Select a coding batch to review dependencies, commits, integration tests and approval. During replay, Delivery still shows the latest checks for that batch.

<details>
<summary>View the v2.0.0 Conversation Panel’s Delivery tab for the CSV export example</summary>

![Delivery in the Hivanto chat panel, showing dependencies, commits, tests and approval with sample data](docs/delivery-21-en.png)

</details>

## Conversations and batches

New batches start independently. To carry work forward, say “Use Hivanto to continue the previous batch and add boundary tests.” Expand the inheritance history to verify which summary was used. [How inheritance works](docs/features/sessions.en.md)

## Watch and Dot

Ask “Start Watch for this batch” or select a running batch in Project Workspace and open Watch. Select the bunny to manage Dot sharing. The bunny tracks this execution without taking a team slot. Switching batches changes the view. The original watch continues, and sharing stays with its batch.

<p align="center">
  <a href="docs/features/watch.en.md"><img src="docs/watch-bunny.gif" width="100%" alt="Animated Watch bunny showing monitoring, an alert, a request for input, completion, a pause and a lost connection"></a>
  <br><em>The bunny shows Watch status. The garden follows batch milestones from first activity to completion.</em>
</p>

<details>
<summary>See Watch in dark mode and learn how the garden grows</summary>

![Watch details in Project Workspace](docs/monitor-21-en.png)

Expand Watch to see sprouts when the batch starts, stems during execution, buds after a member delivers or checks begin, and open flowers on completion. Review tests and approval separately in Delivery.

</details>

**Optional Dot checks.** In the installation directory, run `node bin/hivanto.mjs watch dot-install`. Enable the local summary and share the copied instructions only with your own connected Dot. Verify the first read and saved schedule in Dot. The workbench lets you record what you confirmed. A chat alert alone cannot confirm phone delivery. [Set up and revoke access](docs/features/watch.en.md#dot)

## Feature guides

The feature guides are available in English and Simplified Chinese. Use the language links at the top of each guide to switch. The advanced references and historical test reports are in Chinese.

| Coordinate a team | What you can do |
| --- | --- |
| [Run modes](docs/features/modes.en.md) | Choose solo, native, single-provider, or cross-provider execution |
| [Native agents](docs/features/native.en.md) | Assign a separate worktree to each built-in agent |
| [Delegation and messages](docs/features/messages.en.md) | Set reporting relationships, limit team size, and message peers |
| [Adjust assignments](docs/features/planning.en.md) | Split or combine tasks and compare dependency changes |
| [Live handoff](docs/features/handoff.en.md) | Transfer work in progress to Codex or Antigravity |

| Track delivery | What you can do |
| --- | --- |
| [Watch](docs/features/watch.en.md) | Local checks, read-only Dot summaries and optional HTTPS notifications |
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

## Licensing

| Material | Terms |
| --- | --- |
| Project source, tests, examples and skill instructions | [Mozilla Public License 2.0](LICENSE) · file-level copyleft |
| Original documentation prose, including both READMEs | [CC BY 4.0](LICENSES/CC-BY-4.0.txt) · credit the authors and indicate changes |
| Logos, Watch artwork, animation artwork and screenshots | [Separate brand asset terms](BRAND_LICENSE.md) · [Names and marks](TRADEMARKS.md) |

Commercial use of the code is allowed. When distributing modified covered files, make their source available under the MPL. For a separately branded fork, replace the artwork and keep attribution. See [scope and credit examples](LICENSING.md), [third-party notices](THIRD_PARTY_NOTICES.md) and [contribution terms](CONTRIBUTING.md).

## Recent releases

**New in v2.1.2** · Phone sharing adds 120 minutes and no time limit. Windows users can install with a graphical wizard featuring the Watch bunny.

**New in v2.1.1** · Improved narrow layouts for workspace controls, drawers and the read-only phone view.

**New in v2.1.0** · Guided setup and repair, read-only phone view, diff and PR / CI controls, offline endurance testing.
