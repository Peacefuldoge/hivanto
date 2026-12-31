[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Workbench tour

[简体中文](workbench.md) · **English**

## Project Workspace

Ask a registered client to “Open Hivantoji Project Workspace in my browser.” Or run `node bin/hivantoji.mjs start --open --root "PROJECT"` from the installation directory. [CLI reference](commands.en.md)

- **Project overview** shows Hivantoji activity at this exact local root. Unbound chats and workspace jobs are listed separately. Legacy rows without a verifiable project stay in the original store.
- **Conversations and batches.** Select a chat to follow its latest activity, or pin an individual batch. Use the arrow to open a second browser tab. The local project index keeps nicknames across tabs and restarts. Clear a nickname to show the original title. Some view state cannot be restored with browser storage disabled.
- **Delivery** shows the latest checks for a batch, including during replay. Native jobs remain under their original coordinator. Batch details include inheritance, statistics export and controls for workspace jobs.
- **Watch center** summarizes monitored batches. Select the bunny or a monitored batch to inspect Watch and Dot. Switching views does not transfer access.
- **New collaboration** opens model and team settings. Only one standalone scheduler can run per store. Opening a workspace never recovers interrupted jobs. If the scheduler has exited, use Recover interrupted batch in the selected batch’s details. Resuming eligible tasks requires a separate confirmation.

![Project Workspace v2.4.0 with sample data](../overview-24-en.png)

### Recover earlier chats

Project Workspace checks historical launch receipts in the background. A unique successful match must agree on project, lead client, batch and mode. Conflicts are marked ambiguous. Unbound records and workspace jobs stay separate. Recovery only changes the view. It never edits scheduler data, inherits context, resumes work or transfers Watch or Dot access.

Turn on **Settings → Local chats → Show native chat titles** for this project. This is off by default. The workspace checks the Codex name index, Antigravity summaries and DeepSeek Harness title events periodically while open. A local nickname takes priority, followed by the native title and then a short ID. Matching names never merge chats. Search by nickname, native title or batch ID.

Use **Rebuild history index** after importing logs. Verified links survive log cleanup. Source and status filters combine, while totals cover the entire view. A dash means usage is unknown.

After an upgrade, run `node bin/hivantoji.mjs doctor` to compare the installation with reporting MCP processes and tool counts. New connections refresh their tools when idle. If an older client still shows a cached menu, reconnect after the active job finishes.

## Switch the interface language

In v1.8.1 or later, select the **globe** in the upper-right corner of the workbench. Choose **简体中文** (Simplified Chinese), **繁體中文** (Traditional Chinese) or **English**. The first visit defaults to Simplified Chinese.

| Language | Workbench toolbar |
| --- | --- |
| English | ![Globe to the right of Connected](../workbench-en.png) |
| 简体中文 | ![Globe to the right of 已连接](../workbench-zh-CN.png) |
| 繁體中文 | ![Globe to the right of 已連線](../workbench-zh-TW.png) |

- **Switching languages** updates the sidebar or Project Workspace immediately. The standalone controls and graph stay in sync. Your batch, active tab, replay position and edits stay in place.
- **Message content** stays in its original language. Changing the interface language leaves model responses and instructions unchanged.
- **Your preference** is saved locally for the same web address and port. A new temporary port or a client that blocks local storage may reset the interface to Simplified Chinese.

## Track collaboration

- **Native agents.** Give each agent an independent Git worktree. All four modes include the **Worktrees** tab.
- **Coding teams.** Single-provider and cross-provider runs can add or remove agents, reassign tasks, and revise dependencies. Set a team limit or request a fixed plan.
- **Batch history.** Once bound, the sidebar follows this conversation by default. Choose **Pin batch** to pin a batch or **Follow latest** to follow new activity. Each batch keeps separate receipts and pending deliveries.
- **[Manage and restore worktrees](worktrees.en.md#cleanup-and-recovery).** Successful delivery removes clean managed worktrees and keeps Git branches. The CLI previews cleanup, explains skips, and restores directories.
- **Themes.** Choose system, light, or dark at the upper right of the sidebar or in Settings at the upper right of Project Workspace. The embedded graph follows the standalone theme. Preferences are stored per web origin. A different temporary port or restricted storage may reset the preference to system.

<details>
<summary>Replay a Codex team growing from three to four agents</summary>

![Dark workbench with the revised dependency graph](../hivantoji-v13-adaptive.png)

This redacted v1.3.1 replay shows desktop batch `ce3f2a8f` from v1.3.0. After the initial interface document arrived, the coordinator added M4 to handle documentation. Test agent M3 then waited for both M2 and M4. Choose **初始** to compare the initial graph.

</details>

## Desktop examples

The v1.3.1 workbench replayed redacted events from [five fresh v1.3.0 project chats](../validation-v1.3.md). The first three used native agents. The final two tested reassignment.

| Coordinator | Development task | What the panel showed |
| --- | --- | --- |
| Codex | Find the longest dependency chain and count tasks without prerequisites | [Three messages between two agents](../hivantoji-v13-team.png) and delivery in [two worktrees](../hivantoji-v13-worktrees.png) |
| DeepSeek Harness | Count tasks with multiple immediate successors | Switching between task and repository views revealed the isolated directories |
| Antigravity | Count tasks with no successors | Members, isolated branches, and changes. Verification covered the completion screen only. |
| Codex and DeepSeek Harness | Reassign coding, documentation, and testing after the first interface document | One team grew from three to four. The other shrank from four to three. Both passed tests and independent review. |

[Nested teams](messages.en.md) · [Worktrees](worktrees.en.md) · [Advanced setup](../../host/README.md) · [Bridge task trees](../../bridge/README.md) · [Updates](updates.en.md) · [Replanning](planning.en.md)

---

[Back to feature guides](../../README.en.md#feature-guides) · [Conversations and batch inheritance](sessions.en.md)
