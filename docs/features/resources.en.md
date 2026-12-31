[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Resources and quota

[简体中文](resources.md) · **English**

Open **资源** (Resources) beside **工作树** in Project Workspace or local chat sidebar. The header shows known tokens for the selected batch and each provider's share. Expand a provider to see cumulative usage, input, cache, output, reasoning tokens, and remaining context for each agent's latest session.

![DeepSeek coordinator and two agents using 51,236 tokens](../resources-v1.7.png)

*Token counts come from a real three-provider run. Balances, plans, reset times, and quota percentages are examples to protect account details.*

| Signed-in client | Account information |
| --- | --- |
| Codex | Plan, available quota windows including five-hour and weekly limits when returned, and reset countdowns |
| DeepSeek Harness | Standard wallet, promotional wallet, and available balance by currency |
| Antigravity | Remaining five-hour and weekly quotas and reset times for each shared model group |
| WorkBuddy | Signed-in plan and remaining / total credits (or unlimited for enterprise accounts) |

**Task totals.** Each agent is counted separately. Resuming and opening new review sessions preserve usage. After a handoff, earlier usage remains with its original provider. Totals already include cached and reasoning tokens. A provider's token share can differ from its cost share.

**Session context.** Compaction can free context while cumulative usage remains unchanged. ≈ indicates an estimate. Missing data stays unknown. If only some agents report usage, totals include only those agents.

**Account quota.** While open, the page refreshes roughly once per minute. Use the top-right refresh control to check sooner. Historical batches show historical usage alongside current account quota. No additional key is required. Signed-in balances may not apply to custom API routes.

[Accounting rules, live tests, and reproduction commands](../validation-v1.7.md)

---

[Back to feature guides](../../README.en.md#feature-guides) · [Git worktrees](worktrees.en.md)
