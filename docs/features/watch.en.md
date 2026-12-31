# Hivantoji Watch

[简体中文](watch.md) · [Home](../../README.en.md)

Starting with v2.3.0, local Watch is on by default for new chats. **Start Watch automatically** remembers your choice for each verified conversation across restarts and project moves. Omit `watch` in `swarm_start` to follow that choice. Set it to `false` or `true` to change it. Dot sharing and outbound notifications remain off by default.

The first watched chat in each workspace gets a purple bunny. Watch assigns unused colors to other chats and generates more after the first 16. Stopping Watch releases a color. Returning chats recover their previous color when it is available. Ear tips match the flower in the bunny’s paws. Expressions and movement show status.

Select the bunny to stop Watch for this chat. It stays off for subsequent batches until you enable it again. While the panel says **Watch · Waiting for chat identification**, work continues without automatic monitoring. Choose **Start now** or **Keep off** at any time. A manual change takes effect immediately and stops identification for this batch. Until the chat is identified, the choice affects this batch only. Watch applies the saved preference only after verification and only if the batch is still running. Identification retries every 1.25 seconds for 90 seconds, then every 15 seconds until a match or the end of the batch. You can restart it from Watch while the batch is running. Conversation panels are read-only. The coordinator can also call `swarm_watch` with the current run UUID and `start` or `stop`. Watch never schedules a worker, edits the repository or invokes a model.

From the installation directory, substitute the project root and full run UUID. Keep SWARM_DB consistent for custom stores.

```text
node bin/hivantoji.mjs watch start --root PROJECT --run UUID
node bin/hivantoji.mjs watch status --root PROJECT
node bin/hivantoji.mjs watch incidents --root PROJECT --run UUID
node bin/hivantoji.mjs watch mute --root PROJECT --run UUID
node bin/hivantoji.mjs watch unmute --root PROJECT --run UUID
node bin/hivantoji.mjs watch stop --root PROJECT --run UUID
```

The bunny blinks during normal checks, perks up for alerts, tilts for decisions, waves on success, sleeps on pause or stop and droops when offline. It follows reduced motion settings. Expand for recent incidents. During replay the summary stays on that batch's latest check.

In the workspace drawer or expanded panels wider than 380 pixels, plants track the selected batch. A sprout marks startup, stems indicate work, buds follow a member delivery or a test or review phase, and open flowers indicate batch completion. A resumed turn starts from its own events. Pausing or losing contact does not erase recorded milestones. If evidence is missing the garden may be absent. Check Delivery for test, approval and merge results. The Inline Card uses a static pose.

One background process per workspace checks subscribed runs every 10 seconds, without taking scheduler locks. It can outlive the panel. A stale snapshot after 45 seconds or a missing scheduler heartbeat after 90 seconds indicates a connection problem. Heartbeats require a recent host. Quiet work (15 minutes) and lack of confirmed progress (30 minutes) are advisory. Tests are exempt from these timers. Only explicit source flags trigger input or quota alerts. Native capture may be partial. A sleeping or offline machine cannot send alerts.

Watch stores summaries and the queue under `~/.hivantoji/watch` or `HIVANTOJI_HOME/watch`. Muting drops pending messages. Stop removes a subscription and its summary without stopping a task. Monitoring ends at pause or a terminal state. Subscribe again after resuming, or repeat start after worker failure. The worker exits once all runs finish and the queue settles.

<img src="../watch-en.png" width="440" alt="Watch shows a completed batch and its flowers">

*This screen uses a simulated Codex run. No phone notification was sent.*

## Dot

Watch follows a single execution of a batch in a project. Selecting another batch changes the displayed bunny while the original watch continues. Following the latest batch in a conversation never transfers monitoring, muting or Dot access. New batches get independent subscriptions. Re-enable Watch manually after resuming a paused batch.

With v1.9.2 you can let [Dot use a connected computer](https://learn.chatgpt.com/docs/dots/computers-and-apps) to check a redacted local summary. Keep the computer online and the ChatGPT desktop app open. Grant computer access to your Dot separately.

1. From the installation directory run `node bin/hivantoji.mjs watch dot-install` once to install the local read-only skill in your Codex skills directory. Run it again after relocating the installation. Alternatively delegate to a local Codex task using `swarm_dot_read` in the same project. Restart the client if its tool list is stale.
2. In Project Workspace select the bunny on a monitored batch, enable the local Dot summary and copy the instruction. Or use `node bin/hivantoji.mjs watch dot-enable --root PROJECT --run UUID`. Only share the instruction with your own Dot. Test the returned feed locally with `node bin/hivantoji.mjs watch dot-read --feed FEED`.
3. Ask Dot to try a read and confirm the [recurring task](https://learn.chatgpt.com/docs/dots/tasks-and-memory) in Activity. Five minutes is a suggested interval. Availability, timing and usage charges depend on the account, workspace and client. Hivantoji cannot create a cloud schedule or verify phone delivery. The latest snapshot can miss incidents resolved between checks.
4. Choose all alerts, important (success, failure, input required, heartbeat loss or unavailable capture) or completion only (success or failure). CLI example: `node bin/hivantoji.mjs watch alerts --root PROJECT --run UUID --alerts important`. Muting withholds incident details. The reader returns a stable event ID for deduplication. Notify only when notify is true and that ID changes. Stop on finished.
5. Revoke from the workbench or run `node bin/hivantoji.mjs watch dot-disable --root PROJECT --run UUID`. Confirm the schedule has stopped in Dot. A grant expires after 24 hours at most and cannot follow a resumed execution. It can return the final summary until expiry. Revocation cannot recall information already read.

The local skill reads a per-grant JSON snapshot replaced atomically by Watch. It needs no SQLite shared-memory access. If an old grant has no snapshot, enable sharing again in the original workbench and copy the updated instructions. Record confirmed progress manually for each grant. A message in Dot confirms an alert, while phone delivery stays unknown until you see a system notification.

For DOT_ACCESS (permissions), DOT_BUSY (temporary contention) or DOT_DATA (data or version mismatch), the skill instructs Dot to delegate one scoped swarm_dot_read call to a fresh Codex conversation only with a known project and permission to delegate. Reopen the client if the tool is missing. Stop on DOT_DENIED and verify the grant in the original workbench.

 The projection excludes prompts, file paths, task text, Git identifiers, credentials, panel addresses and private messages. It may include phase, team counts, dependency counts, observed test results and incident codes. The partial flag indicates incomplete evidence.

## Optional HTTPS delivery

Keep `watch/webhook.json` in your private Hivantoji user directory, readable only by you, outside the project. Set `url` to a trusted HTTPS receiver and optionally set `token` to its Bearer token. Never share credentials in chat. Explicitly run `node bin/hivantoji.mjs watch test --webhook` to send a real test request. Append `--webhook` to start to enable outbound events for that execution.

The receiver gets an event ID, short run ID, timestamp, rule code and optional member number, mode, phase and coordinator type. A 2xx response means accepted. Device delivery remains unconfirmed. Transient failures retry after 30 seconds, 2, 10 and 30 minutes. Deduplicate by Idempotency-Key. Rotating credentials or changing the destination invalidates pending messages. Subscribe again to confirm the new destination.
