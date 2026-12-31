[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Hand off work in progress

[简体中文](handoff.md) · **English**

In the desktop conversation that started a single-provider or cross-provider coding task, wait until an agent starts generating code. If one agent is eligible, say “Hand off to Codex” or “Hand off to Antigravity.”

If several qualify, specify the member, for example “Hand M2 over to Codex.” The coordinator only needs to clarify an ambiguous member ID. **The request authorizes the transfer immediately.** There is no additional preview or confirmation. The receiving provider can be the coordinator's provider or another configured provider outside the original team. It receives scoped code and context and may incur additional charges.

## What changes

1. Hivantoji checks the receiving provider first. If the check fails, the original agent continues. An expired request cannot interrupt the next turn.
2. Only the selected agent's old session closes. Its ID, worktree, commits, dependencies, and downstream tasks stay intact. The new session uses the provider's default model and receives the assignment, relevant code, supervisor requirements, and available review and rejection feedback.
3. The new agent evaluates the files and rework evidence, then plans one to eight steps. It **keeps** correct files, **edits** localized problems, and **rewrites** missing or fundamentally incorrect implementations. Unverified drafts are reference material only.
4. With spare capacity, it may delegate independent steps to same-provider children such as H1. Each uses a separate session and returns only assigned files. Steps run in order. The receiving agent commits their combined results in the original worktree. Other agents, integration tests, independent review, and rework continue.

**Track progress.** The team graph shows H1's supervisor and status. **交付 → 成员交接** (Delivery → Member handoff) updates automatically with counts of files kept, edited, or rewritten. Stay in the same batch.

**Limit delegation.** Reserve capacity at launch by saying “Start with two agents and allow three descendants in total.” With no spare slots, the receiving agent does the work itself. Specify `nested=false` at launch to prevent new children. Additional sessions may cost extra. [Live sidebar checks](../validation-v1.6.1.md)

Already returned fragments can be included as unverified drafts if space permits. Unsent content and private reasoning cannot be recovered. Old replies never go straight to disk. If transfer fails, completed steps remain in a local checkpoint for recovery in the same batch.

Handoffs apply only to Hivantoji-managed code generation and rework. Planning, native consultation, waiting on dependencies, Git commits, integration, review, solo tasks, native swarms, text discussions, and Bridge task trees are excluded. For paused or failed batches use [checkpoint recovery and reassignment](../validation-v1.5.md). [API and verification](../validation-v1.6.md)

## Two live handoffs and the creation of H1

Read each column from top to bottom for events 9, 11, and 16. Select an image for full size.

| Stage | DeepSeek → Codex · `c028e5b6` | DeepSeek → Antigravity · `995ee5e1` |
| --- | --- | --- |
| Before transfer | [![codex · Before transfer](../handoff-v161-codex-before.png)](../handoff-v161-codex-before.png) | [![antigravity · Before transfer](../handoff-v161-antigravity-before.png)](../handoff-v161-antigravity-before.png) |
| After transfer | [![codex · After transfer](../handoff-v161-codex-after.png)](../handoff-v161-codex-after.png) | [![antigravity · After transfer](../handoff-v161-antigravity-after.png)](../handoff-v161-antigravity-after.png) |
| H1 created | [![codex · H1 created](../handoff-v161-codex-child.png)](../handoff-v161-codex-child.png) | [![antigravity · H1 created](../handoff-v161-antigravity-child.png)](../handoff-v161-antigravity-child.png) |

Watch M1 change providers while retaining its ID and batch. The green dashed **M1 → H1** edge in the third row shows the new child. Both receiving agents kept the identity module, completed the color library, and delegated a brightness algorithm rewrite to H1. The details panel shows when H1 received and started its assignment.

M2 retained the original test session in both runs. Codex passed 35 tests. Antigravity passed 20 after one review-driven revision. [Assignments and acceptance results](../validation-v1.6.1.md)

---

[Back to feature guides](../../README.en.md#feature-guides) · [Workbench tour](workbench.en.md)
