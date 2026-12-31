[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Conversations and batch inheritance

[简体中文](sessions.md) · **English**

**Invoke Hivantoji once per chat.** Ask “Add boundary tests” while work is running to extend the current batch. After successful delivery, “Keep optimizing” starts a new batch with a short handover. A new topic or “Start from scratch” uses compatible team settings without importing the previous summary.

Questions and progress checks create no batches. Say “Exit Hivantoji” to stop automatic routing without cancelling live work.

The host assistant uses the updated skill and MCP connection to classify follow-ups. The service checks the conversation and workspace before applying the request. Live updates reach the foreground assistant or later worker calls and review. During final review, summary, isolated native sessions or when the scheduler is unavailable, wait for completion and reassess. No automatic queue is created.

| Situation | Workbench label | What Hivantoji passes to the new batch |
| --- | --- | --- |
| First batch in a conversation | 首批 | No previous summary |
| You ask to continue and the previous batch succeeded | 已继承 | The previous goal and handover summary. Code tasks may include the branch, commits, test results, and review outcome. |
| New task, topic change, or independent review | 未继承 · 独立批次 | No previous summary |
| You ask to continue after a failed or interrupted batch | 未继承 · 无可用摘要 | No summary. Hivantoji never skips back to an earlier success. |
| The native conversation cannot be verified | 未绑定 · 未继承 | No summary. A directory or timestamp alone cannot identify a conversation. |

![Three real batches in Antigravity](../sessions-v1.8.png)

Expand **继承记录** (inheritance history). Arrows show chronological order. The label on the right tells you whether a summary was passed. Select a row to replay a batch, or choose **跟随最新批次** to follow the latest activity. The conversation bar totals batch count, elapsed time, and known tokens. Missing usage is marked unknown.

- **Project scope.** Dynamic registration uses the nearest Git root within the authorized directories. Project Workspace can show all three clients for one repository. The sidebar lists recent conversations for the current coordinator and authorization scope.
- **Privacy.** Only the immediately preceding batch in the same project, native conversation, and authorization configuration can supply a summary. The workbench shows the relationship and keeps the summary text out of the panel. The client may still retain its own chat history.
- **Code state.** Check the current branch and files before continuing. Inheritance does not switch branches, merge changes, copy worktrees, or grant permissions. Live handoffs and checkpoint recovery stay in the original batch.

[Three-client verification report in Chinese](../validation-v1.8.md)

---

[Back to feature guides](../../README.en.md#feature-guides) · [Resources and quota](resources.en.md)
