<a name="hivantoji"></a>
<p align="center"><a href="README.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <strong>English</strong> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.ms.md">Bahasa Melayu</a></p>
<p align="center">
  <a href="docs/hivantoji.svg"><img src="docs/hivantoji-hero.svg" width="100%" alt="Hivantoji · A rabbit holds a flower beneath lavender and mint waves in the Hivantoji garden"></a>
</p>

<p align="center">
  <a href="#licensing"><img alt="Code license · MPL-2.0" src="https://img.shields.io/badge/code-MPL--2.0-6944c8?style=flat-square"></a>
  <a href="https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.2"><img alt="Hivantoji v2.8.2" src="https://img.shields.io/badge/Hivantoji-v2.8.2-6944c8?style=flat-square"></a>
  <a href="#install-and-upgrade"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="Native MCP chat" src="https://img.shields.io/badge/MCP-Native_chat-8058b8?style=flat-square"></a>
  <a href="docs/features/worktrees.en.md"><img alt="Git worktrees" src="https://img.shields.io/badge/Git-worktree-a56426?style=flat-square"></a>
</p>

<p align="center"><strong>Coordinate agents across clients from the first discussion to project delivery</strong></p>

Start in **Codex, Antigravity, DeepSeek Harness, WorkBuddy, Claude Code, Kimi Code or OpenCode**. Use one client’s native agents or split implementation, testing and review across clients. Follow the conversation, check each worktree and see what changed before accepting a delivery.

<p align="center">
  <a href="https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Hivantoji-Setup.exe"><strong>Download for Windows</strong></a> · <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <a href="#tour"><strong>Product tour</strong></a> ·
  <a href="#install-and-upgrade"><strong>Install and upgrade</strong></a> ·
  <a href="#install-with-an-ai-assistant">Install with AI</a> ·
  <a href="#your-first-task">Your first task</a> ·
  <a href="#where-to-open-hivantoji">Choose a view</a> ·
  <a href="#free-workspace">Free workspace</a> ·
  <a href="#watch-and-dot">Watch and Dot</a> ·
  <a href="#feature-guides">Feature guides</a>
</p>

<a id="tour"></a>
## Product tour

These demos use sample data. Select a GIF to enlarge it.

<table>
  <tr>
    <td width="44%" valign="middle">
      <h3>Start a chat in a project group</h3>
      <p>Pick Orchard in the Analytics group, then choose Codex, gpt-6.3 astra and low. Select the project bunny for a progress summary.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/hub-en.gif"><img src="docs/tour/hub-en.gif" alt="Start a chat in a project group" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>Find the exact run</h3>
      <p>Press <kbd>Ctrl</kbd> + <kbd>K</kbd> to search projects, chats, batches and files. Search for “CSV” and jump straight to the run that exported the report.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/search-en.gif"><img src="docs/tour/search-en.gif" alt="Find the exact run" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>Pick up where you left off</h3>
      <p>Open the CSV export chat, select the model beside the composer to inspect reasoning effort, then ask which tests passed. The chat keeps your selection after a successful reply.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/chat-en.gif"><img src="docs/tour/chat-en.gif" alt="Pick up where you left off" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>Replay the handoff</h3>
      <p>Watch Codex assign the work, Antigravity implement the change and DeepSeek test it. Scrub through the messages, then check the workflow and delivery.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/team-en.gif"><img src="docs/tour/team-en.gif" alt="Replay the handoff" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>Start without a repository</h3>
      <p>Draft a plan in a free workspace. Preview the files and choose which ones to import into a project. The other drafts and the conversation stay in place.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/space-en.gif"><img src="docs/tour/space-en.gif" alt="Start without a repository" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>Request a change on the diff</h3>
      <p>Select a changed line and ask for a missing test. Hivantoji saves the comment with the batch so you can send it to an agent for another pass.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/review-en.gif"><img src="docs/tour/review-en.gif" alt="Request a change on the diff" width="100%"></a>
    </td>
  </tr>
</table>

Choose a project and type a goal. To bring in a team, try “Hi vantoji, review this report.” You can also connect a local Chat Completions endpoint served by vLLM or Ollama.

![Start a chat in a project group](docs/hub-28-en.png)

**Open the workspace hub** · `node bin/hivantoji.mjs hub --open --app`

## Install and upgrade

### Install with an AI assistant

Paste this prompt into a coding assistant that can run local commands, such as Codex, Antigravity or DeepSeek Harness. Once setup succeeds, skip to [Launch Hivantoji](#launch-hivantoji).

```text
Please install Hivantoji. First check for Git, Node.js 22.16+ and npm.
For a fresh install, clone https://github.com/Peacefuldoge/hivantoji.git into a separate Hivantoji folder under my home directory.
If already installed, verify the repository origin and preserve local changes, settings and grants. Do not clone it again.
In the installation directory, run node bin/hivantoji.mjs setup --dry-run first. If the checks pass, run node bin/hivantoji.mjs setup.
Do not grant access to any new projects or directories. Report the version, registered clients and any login or restart steps.
```

### Windows installer

1. Install [Git](https://git-scm.com/downloads) and [Node.js 22.16+](https://nodejs.org/) with npm. Verify `git --version`, `node --version` and `npm --version` in a new terminal. The installer does not bundle these tools.
2. On Windows double-click [Hivantoji-Setup.exe](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Hivantoji-Setup.exe) and click **Install**. The unsigned online installer downloads Hivantoji to `%LOCALAPPDATA%\Hivantoji\app`, installs dependencies and registers MCP for detected clients. The release includes SHA-256 checksums and a command-line alternative, [Install-Hivantoji.cmd](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Install-Hivantoji.cmd).
3. **No project is required during setup.** A fresh install grants access to no working directories. Reinstalling preserves existing grants. Collaboration requires a signed-in client. If none is detected, install one and rerun setup. Restart registered clients when idle.

### Upgrade an existing installation

> **Upgrading from v2.3.1 or earlier?** Wait for tasks to finish, close your clients and install Hivantoji from the [new release](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.2). The old updater cannot follow the repository redirect. Keep your old data directory. The new default is `~/.hivantoji`. To reuse existing spaces, set `HIVANTOJI_HOME` to the absolute path of your previous data directory before setup. Restart your clients and verify the new MCP connection before removing the old entry.

Open **Settings → Version and updates** in Project Workspace, or run `node bin/hivantoji.mjs update` from the installation directory. [Upgrade guide](docs/features/updates.en.md)

### Launch Hivantoji

Click **Open home** after installation or launch Hivantoji from the Windows Start menu. The installer also offers **Create a desktop shortcut**, unchecked by default.

![Hivantoji project home](installer/home-en.png)

- **New workspace** creates a managed directory for conversations, inputs and outputs.
- **Open folder** authorizes a trusted local folder after confirmation.
- **Import Git repo** opens a repository root with a commit for coding, worktrees and review.
- **Recent** lets you open, rename, archive and restore workspaces. Archiving preserves access. Choose **Remove access** to revoke a grant. Select a plain folder and confirm **Enable Git** to initialize it. Choose what to stage and make the first commit yourself.

For a source install, run `node bin/hivantoji.mjs setup` from the install directory. The CMD launcher does this automatically. Use `node bin/hivantoji.mjs space create` to create a workspace. The legacy `project new` command continues to create a folder project. Use `node bin/hivantoji.mjs init --client codex` to limit registration to one client. [Setup and projects](docs/features/install.en.md)

## Your first task

**Start with one message.** Pick a project or a free workspace in the hub. Select a client and model. Reasoning effort appears when the model exposes it. Begin a message with `hivantoji`, `Hi vantoji`, `vantoji`, `万朵叽` or `嗨万朵叽` to open the collaboration settings. [Connect Claude Code, Kimi Code, OpenCode or a local model](docs/features/install.en.md#local-models).

**Start without a repository.** Choose **New workspace** on the home screen, create a collaboration in the browser, select clients and models, and enter a goal such as “Draft a release checklist from the development and testing perspectives.” Live tasks use model credits.

For a coding project, import the repository, reopen your client and try this read-only request in a new project chat.

> Use Hivantoji to open the workbench and start a native swarm. Ask one agent to find the test entry point. Follow up by asking how to run a single test. Wait for its reply and report the command and supporting evidence. Do not run tests or change files.

Find the coordinator and agent in **Graph**. Open **Messages** to check the follow-up and reply.

> **Check the scope before starting.** Live tasks use model quota. Code tasks send relevant files within the authorized scope to the selected providers. Test scripts can access local resources. Run them in a trusted environment.

## Where to open Hivantoji

| View | Use it to | Ask in your project chat |
| --- | --- | --- |
| **Workspace Hub** | Search across projects, group workspaces and check approvals and quotas | Click **Open Workspace** on Windows or run `node bin/hivantoji.mjs hub --open --app`. |
| **Project Workspace** | Browse chats, batches, delivery and Watch across clients in your default browser or start a collaboration | “Open Hivantoji Project Workspace in my browser.” |
| **Conversation Panel** | Follow work alongside the coordinator within its authorized scope | “Open the Hivantoji side panel.” |
| **Inline Card** | See the team graph, messages and delivery in a message | “Show this collaboration as an inline card.” Requires an MCP Apps host. |

**Find an earlier chat.** Project Workspace groups old batches by verified launch receipts. In **Settings → Local chats**, enable **Show native chat titles** to search by the original name from Codex, Antigravity or DeepSeek Harness. Filter activity by client and status, then check duration, known tokens and Watch in one row. [How history works](docs/features/workbench.en.md#project-workspace)

Viewing an existing batch starts no new agents. The panel and card are read-only. Work started in a native chat stays under its original coordinator. To jump to [Delivery](#check-delivery), ask “Open this batch’s Delivery tab in my browser.”

<details>
<summary>How projects, conversations and batches fit together, with an overview and CLI example</summary>

A **workspace** can use a Hivantoji-managed directory, a local folder or a Git repository. Each workspace groups multiple **conversations** and provides the same file, history and monitoring controls. Each new collaboration creates a **batch**. The workspace lists Hivantoji activity only. Unbound batches appear separately. Pick a chat to follow the latest activity or choose a specific batch to pin its replay.

![Project overview with five batches across three chats and one awaiting a decision](docs/overview-28-en.png)

Run this in the Hivantoji installation directory with your project’s Git root.

```powershell
node bin/hivantoji.mjs start --open --root "D:\Projects\MyProject"
```

Reopening the same project reuses its background service. When there are no connected pages or active jobs, the service exits after about five minutes of inactivity. Closing the browser leaves Watch running. [Workspace commands](docs/features/commands.en.md)

</details>

<details>
<summary>View agent messages in an Inline Card</summary>

![Hivantoji v2.8.0 Inline Card showing three messages about CSV export with sample data](docs/card-28-en.png)

</details>

<a name="free-workspace"></a>

## File access and conversation Skills

1. Open **File management** in the Hub. Search by name or path and select a managed file to change which projects use it. Newly added projects grant access to current and future chats. Projects you keep retain their chat restrictions.
2. **Files and workspace** lists only the current project's files. Clear all chat permissions to pause access while keeping the file and its project reference.
3. To share a report with just one chat from the start, select that chat inside the project before uploading. PDFs, DOCX, XLSX, PPTX, images and text are supported up to 100 MiB each. Shared inputs can be converted to managed files.

Desktop conversations are read-only in the Hub. Use **Open** to continue in the original client. Hub conversations still accept replies. On Windows Home, press Ctrl + F to search by name or folder and Enter to open a match. [View the file directory with sample data](docs/file-library-282-zh.png).

- **Managed files** are read on demand in Hub follow-ups. Marking a file sends its name and ID. The Hub checks access again on each read and shows which files the model read alongside its reply.
- **Manually bound Skills** are sent with every Hub follow-up in the selected conversation. Native client Skill activity is read-only and depends on available logs.

These permissions govern future Hub access. They cannot retract content already sent or prevent direct disk access by local applications. See [storage and file limits](docs/free-spaces.en.md).

## Start in a free workspace

Choose **New workspace** on the home screen or ask your client, “$hivantoji, use a free workspace to plan a study.” Hivantoji creates a separate directory. You can start there before you have a repository or while working in a project chat.

1. **Organize discussions.** Create separate chats for a literature review and a results check. Select an existing workspace chat to group another run with it. Grouping runs does not automatically send previous messages to the model.
2. **Choose what to share.** Open **Files and workspace** to add inputs, preview text and publish a member’s draft. Select `plan.md`, choose an authorized project and confirm **Import outputs**. Hivantoji copies the selection into a new subfolder and keeps the originals.
3. **Create a project.** From Windows home, turn selected outputs into a new project. Git initialization and the first commit each require confirmation. Changing the linked project affects future runs. Active work stays in its original directory.

[![Free workspace with two conversations and five runs, selecting plan.md for ResearchHub](docs/free-space-28-en.png)](docs/free-spaces.en.md)

[View the conversation overview](docs/space-overview-28-en.png) · [Manage workspaces, project links and files](docs/free-spaces.en.md)

## Work in a Git project

[![Hivantoji v2.8.0 Project Workspace with three chats, a four-member team graph and live Watch status](docs/workspace-28-en.png)](docs/features/workbench.en.md)

*Project Workspace with sample data. Codex coordinates three agents implementing, testing and reviewing CSV export. Select a member to inspect the workflow or open Delivery to review commits and checks.*

## Conversations and batches

**Invoke Hivantoji once per chat.** Ask “Add boundary tests” while work is running to extend the current batch. After successful delivery, “Keep optimizing” starts a new batch with a short handover. A new topic or “Start from scratch” uses compatible team settings without importing the previous summary.

Questions and progress checks create no batches. Say “Exit Hivantoji” to stop automatic routing without cancelling live work. [How follow-ups work](docs/features/sessions.en.md)

## Watch and Dot

Local Watch is on by default for new chats. Change **Start Watch automatically** when creating a collaboration or select the bunny during a run. Each chat remembers your choice until you change it. Dot sharing and outbound notifications require separate approval. Flower colors distinguish chats in a workspace. Motion indicates status. Each flower tracks this execution without taking a team slot. Switching batches changes the view. The original watch continues, and sharing stays with its batch.

<p align="center">
  <a href="docs/features/watch.en.md"><img src="docs/watch-bunny.gif" width="100%" alt="The rabbit tracks the project. The flower tracks a single chat. Each has six states."></a>
  <br><em>The rabbit tracks the project. The flower tracks a single chat. Each has six states.</em>
</p>

<details>
<summary>See Watch in dark mode and learn how the garden grows</summary>

![Watch details in Project Workspace](docs/monitor-28-en.png)

Expand Watch to see sprouts when the batch starts, stems during execution, buds after a member delivers or checks begin, and open flowers on completion. Review tests and approval separately in Delivery.

</details>

**Optional Dot checks.** In the installation directory, run `node bin/hivantoji.mjs watch dot-install`. Enable the local summary and share the copied instructions only with your own connected Dot. Verify the first read and saved schedule in Dot. The workbench lets you record what you confirmed. A chat alert alone cannot confirm phone delivery. [Set up and revoke access](docs/features/watch.en.md#dot)

## Check delivery

Open **Review changes** on an accepted code batch to inspect the diff, annotate changed lines locally and copy feedback into the original chat. Confirm a fast-forward from a clean checkout at the original base. With authenticated GitHub CLI, check PRs, push and create a PR, monitor checks, rerun failed Actions and confirm a merge.

Project Workspace, Conversation Panel and Inline Card share a Delivery tab next to Resources. Select a coding batch to review dependencies, commits, integration tests and approval. During replay, Delivery still shows the latest checks for that batch.

<details>
<summary>View the v2.8.0 Conversation Panel’s Delivery tab for the CSV export example</summary>

![Delivery in the Hivantoji chat panel, showing dependencies, commits, tests and approval with sample data](docs/delivery-28-en.png)

</details>

## Decisions and phone view

Open **Execution limits** to review assignments, check budgets and see which model each supervisor selected. Approve the plan or send it back with a comment.

<img src="docs/decision-28-en.png" width="360" alt="Hivantoji v2.8.0 plan approval, limits and model selection">

Open a batch in Project Workspace, choose **Phone view**, select a private IPv4 interface on the phone’s subnet and enable sharing for 15 (default), 30, 60 or 120 minutes, or choose **No time limit** to share until you disconnect or stop the workspace service. Scan the one-use QR in the phone camera. The browser shows agents, progress, tests and the latest 60 messages every two seconds. Disconnect from the desktop at any time without cancelling the job.

**[v2.1.2 phone check](docs/v2.1.md#live-en)** The tester confirmed the revised layout on a physical phone after selecting 120 minutes, then stopped sharing.

**[v2.1.0 live test](docs/v2.1.md#live-en)** A tester scanned the QR code and confirmed the dashboard displayed on a physical phone. After the tester stopped sharing on the desktop, Codex, DeepSeek and Antigravity finished the discussion. Four of the eight messages went directly between the two workers.

HTTPS is required. Approval sharing includes decision text, lasts 30 min, 60 min, or no time limit, and displays privacy-safe failure reasons on the phone view. Closing the drawer leaves sharing active. [Setup](docs/v2.5.md#english)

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
| Releases and tests | [Releases](https://github.com/Peacefuldoge/hivantoji/releases) · [Test commands and reports](docs/features/verification.en.md) |

## Recent releases

**New in v2.8.2** · Manage files and project access from the Hub, and conversation access inside each project. Native chats are read-only. Search recent projects on Windows Home.

**New in v2.8.1** · Choose a default folder for new workspaces. Grant and revoke access to files up to 100 MiB by project or chat. Models read on demand. Bound Skills accompany each Hub follow-up. Review diffs with old and new line numbers and save multiline comments with Ctrl / Cmd + Enter.

**New in v2.8.0** · Group projects in the hub and choose a model and reasoning effort for each chat. Kimi Code, OpenCode and local vLLM or Ollama models are now supported. The client sidebar, Windows launcher and Watch animations have been refreshed.



## Licensing

| Material | Terms |
| --- | --- |
| Project source, tests, examples and skill instructions | [Mozilla Public License 2.0](LICENSE) · file-level copyleft |
| Original documentation prose, including both READMEs | [CC BY 4.0](LICENSES/CC-BY-4.0.txt) · credit the authors and indicate changes |
| Logos, Watch artwork, animation artwork and screenshots | [Separate brand asset terms](BRAND_LICENSE.md) · [Names and marks](TRADEMARKS.md) |

Commercial use of the code is allowed. When distributing modified covered files, make their source available under the MPL. For a separately branded fork, replace the artwork and keep attribution. See [scope and credit examples](LICENSING.md), [third-party notices](THIRD_PARTY_NOTICES.md) and [contribution terms](CONTRIBUTING.md).
