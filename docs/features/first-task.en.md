[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Your first task

[简体中文](first-task.md) · **English**

Start by checking which repository and agents the conversation can see.

> Use Hivantoji's swarm_explore to report the current Git repository, baseline, available agents, and team limit. Do not start development or modify files.

Once the path looks right, describe the task.

> Start a Hivantoji swarm and inspect this repository. Handle empty input in the parser and add regression tests. Use up to two agents, one for implementation and one for tests. Open the native workbench. Report the commit after tests, independent review, and integration into a dedicated branch.

**The current client coordinates the team** in all three clients. Let it plan dependencies or assign roles yourself. No hand-written `task.json` is required. Failed tests or reviews can send work back for revision. Successful integration updates a local `swarm/…` branch. Your original branch and remote stay unchanged. Inspect the diff before merging.

| Goal | Prompt for a new chat |
| --- | --- |
| Check progress | Use Hivantoji's `swarm_status` to check the current batch, tests, and review. |
| Reopen the panel | Reopen the Hivantoji workbench with `swarm_panel side` without dispatching again. |
| Resume coding | Check why Hivantoji paused, then use `swarm_resume` to continue from this batch's checkpoint. |
| Diagnose a failure | Check Hivantoji rejection codes, failed test IDs, and pending agents. Separate agent tests, independent acceptance, and artifact checks. Wait before retrying. |
| Preview reassignment | Preview replacing pending M3 with Codex in Hivantoji. List retained commits, team changes, and possible costs. Wait for my confirmation before resuming. |
| Use a Bridge task tree | Check this project with Hivantoji's `bridge_status`, dispatch two read-only tasks via `bridge_start`, and view them in `bridge_panel`. |

In Codex, send `$hivantoji` alone to check connectivity. Codex and Antigravity require the coordinator to open the built-in browser. Hidden chats may queue requests. The DeepSeek plugin reacts only to new Hivantoji results in the foreground chat. The panel uses server-sent events and periodic refreshes. `swarm_status.panel` reports the last visible live render. Closing the panel leaves the task running.

---

[Back to feature guides](../../README.en.md#feature-guides) · [Use native agents](native.en.md)
