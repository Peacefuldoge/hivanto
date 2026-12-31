[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Git worktrees

[简体中文](worktrees.md) · **English**

![DeepSeek and Antigravity branches and integration commits under Codex](../hivantoji-worktrees.png)

Every run mode includes **工作树** (Worktrees), even without separate agents. Choose **当前仓库** (Current repository) for the live inventory. The sidebar refreshes roughly every five seconds and shows anonymous IDs, short HEADs, current checkout, detached, locked, and prunable states. It hides absolute paths and unrelated branches. Even during replay, this inventory reflects current Git registrations.

Choose **本次任务** (This task) for the delivery snapshot or an explanation of why no worktree was assigned. Follow the baseline, agent branches, integration candidates, and target branch. Select a node to inspect HEAD, file and commit counts, and dependencies. Agent nodes link to the workflow. Each rework attempt has a separate candidate. **交付** (Delivery) shows tests and review. Timeline replay leaves both snapshots current. Text tasks and legacy Bridge task trees have no code delivery snapshot.

## Inspect a repository

Run these examples from the Hivantoji installation. Set `$repo` to another local repository to inspect it instead. The first two commands read Git. The last starts Project Workspace.

```powershell
$repo = (Get-Location).Path
node bin/hivantoji.mjs worktrees --root "$repo"
node bin/hivantoji.mjs worktrees --root "$repo" --format tsv
node bin/hivantoji.mjs start --root "$repo"
```

Open the private local URL printed in the terminal. Click **Project worktrees** to filter by branch, directory name, or short commit and check detached HEAD, locked, prunable, and bare flags. The expanded view reads Git every five seconds and supports manual refresh. Cleanup is CLI-only. JSON and TSV contain full paths, so inspect them before sharing. Press Ctrl+C to stop the server.

In **Project overview**, choose a native chat batch to replay project activity across the three clients from v1.1 onward. This read-only view includes agents, message direction, worktrees, and delivery status. Resume coding in the original coordinator's project chat. Standalone text tasks support all four modes. Solo invokes the selected coordinator once. A custom `SWARM_DB` limits history to that database.

## Cleanup and recovery

Since v1.4.0, code delivery and Bridge tasks create directories under `~/.hivantoji/worktrees/<project-path-hash>/<worktree-ID>`. With `HIVANTOJI_HOME` set, use its `worktrees` directory. Real paths distinguish repositories with identical names. Keep each project's `worktrees.sqlite` registry and Git branches.

| State | Retention |
| --- | --- |
| Successful code delivery | Clean agent, candidate, and integration trees for this batch are removed. All `swarm/<ID>` branches and commits remain. |
| Failed or canceled delivery | Kept for seven days by default. Each subsequent delivery in the project checks up to eight expired trees at completion. |
| Running or paused | Running trees cannot be cleaned. Paused trees require an explicit ID for manual cleanup. |
| Ordinary Bridge tasks | Editing and handoff state stays available. Clean manually after the whole group finishes. |
| Native swarms, legacy sibling directories, and user-created worktrees | User-managed and excluded from automatic cleanup. |

Cleanup checks the path, Git registration, repository, and branch. It skips locks, unfinished Git operations, staged or unstaged edits, untracked or ignored files, and other unsafe conditions. It uses `git worktree remove` without force. Avoid concurrent writes during cleanup.

From the installation directory, set `$repo` to the target Git root. Replace the example ID with a 12-character ID from `managed`. Review the dry run before removing anything. Use the final command only when you want to restore a removed tree.

```powershell
node bin/hivantoji.mjs worktrees managed --root "$repo"
node bin/hivantoji.mjs worktrees clean --root "$repo" --dry-run
node bin/hivantoji.mjs worktrees clean --root "$repo" --id 0123456789ab
node bin/hivantoji.mjs worktrees restore 0123456789ab --root "$repo"
```

**Without an ID**, manual cleanup checks every managed tree except running and paused ones, including failures less than seven days old. Preview results are `would-remove` or `skipped`. After cleanup, `removed` indicates that the directory is gone.

Manual restoration uses the current branch tip. Resuming a task rebuilds a missing directory automatically and requires the branch to still point at the checkpoint commit. For moved branches, occupied directories, or failed checks, inspect `git worktree list` and `git log`.

---

[Back to feature guides](../../README.en.md#feature-guides) · [CLI reference](commands.en.md)
