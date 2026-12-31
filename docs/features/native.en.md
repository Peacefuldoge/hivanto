[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Use native agents

[简体中文](native.md) · **English**

After [registration](install.en.md), open a project chat in DeepSeek Harness, Antigravity, or Codex.

> Use Hivantoji to start a native swarm in this conversation and open the workbench. Ask one agent to inspect how this project handles empty input. Send a follow-up asking it to check boundary values. Wait for the reply and summarize. Read only. Leave files unchanged.

For coding, try asking the agent to implement a directed message counter while the coordinator writes and runs tests. To observe peer messages, ask two agents to cross-check their interfaces. The desktop client controls delegation, tool permissions, and file access. Choose [single-provider or cross-provider orchestration](modes.en.md) for automatic integration tests, independent review, rework, and merging.

1. Hivantoji matches the project, launch receipt, and native agents for this turn. When **当前对话 · 自动采集中** appears, select members or message directions for details. The coordinator delegates, communicates, and waits using built-in tools. Its final reply closes the batch automatically.
2. **交付 → 通信概览** (Delivery → Communication overview) counts participants, directed connections, communicating pairs, reciprocal exchanges, senders with multiple recipients, and direction changes between consecutive messages. Counts include the coordinator and delegations, excluding broadcasts and self-messages. Direction changes describe sequence only.
3. If Antigravity requests access, check the local panel URL before deciding whether to allow it once. If the DeepSeek timeline covers the panel, return to **Hivantoji · 蜂群工作台**. If you see no receipt, replay the batch in standalone task history before dispatching again.

[DeepSeek replay](../hivantoji-deepseek-live.png) · [Cross-provider example](../hivantoji-nested.png) · [Six desktop runs and limitations](../validation-v1.2.md)

## Give each native agent a worktree

> Start a native Hivantoji swarm in this conversation with separate Git worktrees. Have one agent implement task deduplication and another count dependencies. Each should add and run tests in its assigned directory. Keep both branches separate and open the workbench.

- Request isolation explicitly. It requires the current conversation driver, whole-repository access, and an existing commit. The coordinator supplies `isolate=true` and `maxMembers`. All worktrees start at the same HEAD before dispatch, without uncommitted local edits.
- Agents receive absolute paths and branches in dispatch order, including nested agents. The workbench shows HEAD, changed files relative to the baseline, uncommitted files, and commit counts. Unused directories appear as reserved.
- Hivantoji first tries an already ignored `/.swarm-local/`, then an authorized `~/.hivantoji/worktrees/` (home configurable via `HIVANTOJI_HOME`), then the parent directory's `.hivantoji/worktrees/`. If only the repository is authorized, add `/.swarm-local/` to `.git/info/exclude`. If creation fails, check permissions and `git worktree list`. Avoid falling back to the original checkout.
- Worktrees separate files and Git indexes. Client permissions still govern tools. Hivantoji checks assignments, branches, and the original checkout's initial and final Git status. It cannot identify every writer or prevent out-of-scope writes. Further edits to an already dirty file may leave the status list unchanged. Inspect each worktree for uncommitted changes. Native worktrees remain in place without automatic commits, merges, or cleanup.

![Two Codex agents with separate worktrees and uncommitted files](../hivantoji-v13-worktrees.png)

---

[Back to feature guides](../../README.en.md#feature-guides) · [Nested delegation and messages](messages.en.md)
