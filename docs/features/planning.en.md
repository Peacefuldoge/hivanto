[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Adjust assignments during a run

[简体中文](planning.md) · **English**

> Use Hivantoji across providers with dynamic replanning enabled. Sort tasks by dependency level and add regression tests. Inspect the repository first. Use at most four agents. After the first delivery, decide whether compatibility needs its own task. Merge into a dedicated branch once tests and review pass.

1. **Choose a plan.** For single-provider and cross-provider coding, the current coordinator or a separate session with the same provider plans the work. Automatic planning enables adjustments by default. Explicit task and test lists stay fixed unless you request dynamic replanning. Say “Keep assignments fixed” to preserve the plan.
2. **Reassess after delivery.** Ready agents run in parallel. After a group delivers or a review requests changes, the planner considers delivered work, remaining tasks, and feedback. Up to four assessments are allowed, including one reserved for review rejection. Assessments may consume additional quota.
3. **Validate changes.** The planner can split or combine undispatched work and change agents, providers, file ownership, or dependencies. Active work continues. Submitted work can have its tasks and dependencies refined during rework only. A revised plan must respect team limits, providers, file boundaries, and tests and contain no dependency cycles. Failed validation preserves the original plan.
4. **Compare versions.** In **工作树 → 本次任务** (Worktrees → This task), arrows point from prerequisites to downstream tasks. Depth counts tasks on the longest dependency chain. Switching graph versions leaves Git unchanged. **交付** (Delivery) shows revisions and acceptance results. In `swarm_status`, `assessments` counts evaluations and `revisions` lists actual changes.

In native mode the client makes dispatch decisions. Hivantoji reserves the requested worktrees and observes dispatch. Solo mode creates no agents.

---

[Back to feature guides](../../README.en.md#feature-guides) · [Hand off work in progress](handoff.en.md)
