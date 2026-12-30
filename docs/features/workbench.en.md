[Hivanto home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Workbench tour

[简体中文](workbench.md) · **English**

- **Native agents.** Give each agent an independent Git worktree. All four modes include the **工作树** (Worktrees) tab.
- **Coding teams.** Single-provider and cross-provider runs can add or remove agents, reassign tasks, and revise dependencies. Set a team limit or request a fixed plan.
- **Batch history.** Once bound, the sidebar follows this conversation by default. Choose **固定此批次** to pin a batch or **跟随最新批次** to follow new activity. Each batch keeps separate receipts and pending deliveries.
- **[Manage and restore worktrees](worktrees.en.md#cleanup-and-recovery).** Successful delivery removes clean managed worktrees and keeps Git branches. The CLI previews cleanup, explains skips, and restores directories.
- **Themes.** Choose system, light, or dark at the upper right of the sidebar or upper left of the standalone workbench. The embedded graph follows the standalone theme. Preferences are stored per web origin. A different temporary port or restricted storage may reset the preference to system.

<details>
<summary>Replay a Codex team growing from three to four agents</summary>

![Dark workbench with the revised dependency graph](../hivanto-v13-adaptive.png)

This redacted v1.3.1 replay shows desktop batch `ce3f2a8f` from v1.3.0. After the initial interface document arrived, the coordinator added M4 to handle documentation. Test agent M3 then waited for both M2 and M4. Choose **初始** to compare the initial graph.

</details>

## Desktop examples

The v1.3.1 workbench replayed redacted events from [five fresh v1.3.0 project chats](../validation-v1.3.md). The first three used native agents. The final two tested reassignment.

| Coordinator | Development task | What the panel showed |
| --- | --- | --- |
| Codex | Find the longest dependency chain and count tasks without prerequisites | [Three messages between two agents](../hivanto-v13-team.png) and delivery in [two worktrees](../hivanto-v13-worktrees.png) |
| DeepSeek Harness | Count tasks with multiple immediate successors | Switching between task and repository views revealed the isolated directories |
| Antigravity | Count tasks with no successors | Members, isolated branches, and changes. Verification covered the completion screen only. |
| Codex and DeepSeek Harness | Reassign coding, documentation, and testing after the first interface document | One team grew from three to four. The other shrank from four to three. Both passed tests and independent review. |

[Nested teams](messages.en.md) · [Worktrees](worktrees.en.md) · [Advanced setup](../../host/README.md) · [Bridge task trees](../../bridge/README.md) · [Updates](updates.en.md) · [Replanning](planning.en.md)

---

[Back to feature guides](../../README.en.md#feature-guides) · [Conversations and batch inheritance](sessions.en.md)
