# Hivanto Watch

[简体中文](watch.md) · [Home](../../README.en.md)

Ask the coordinator to enable Watch on the current running batch, or select the run in the standalone dashboard. Conversation panels are read-only. Restart the client to refresh an old MCP tool list. The `swarm_watch` tool accepts the current run UUID and a local action. Watch never schedules a worker, edits the repository or invokes a model.

From the installation directory, substitute the project root and full run UUID. Keep SWARM_DB consistent for custom stores.

```text
node bin/hivanto.mjs watch start --root PROJECT --run UUID
node bin/hivanto.mjs watch status --root PROJECT
node bin/hivanto.mjs watch incidents --root PROJECT --run UUID
node bin/hivanto.mjs watch mute --root PROJECT --run UUID
node bin/hivanto.mjs watch unmute --root PROJECT --run UUID
node bin/hivanto.mjs watch stop --root PROJECT --run UUID
```

The bunny blinks during normal checks, perks up for alerts, tilts for decisions, waves on success, sleeps on pause or stop and droops when offline. It follows reduced motion settings. Expand for recent incidents. During replay the summary stays on that batch's latest check.

Watch is off by default. One background process per project checks subscribed runs every 10 seconds, without taking scheduler locks. It can outlive the panel. A stale snapshot after 45 seconds or a missing scheduler heartbeat after 90 seconds indicates a connection problem. Heartbeats require a recent host. Quiet work (15 minutes) and lack of confirmed progress (30 minutes) are advisory. Tests are exempt from these timers. Only explicit source flags trigger input or quota alerts. Native capture may be partial. A sleeping or offline machine cannot send alerts.

Watch stores summaries and the queue under `~/.hivanto/watch` or `HIVANTO_HOME/watch`. Muting drops pending messages. Stop removes a subscription and its summary without stopping a task. Monitoring ends at pause or a terminal state. Subscribe again after resuming, or repeat start after worker failure. The worker exits once all runs finish and the queue settles.

## Optional HTTPS delivery

Keep `watch/webhook.json` in your private Hivanto user directory, readable only by you, outside the project. Set `url` to a trusted HTTPS receiver and optionally set `token` to its Bearer token. Never share credentials in chat. Explicitly run `node bin/hivanto.mjs watch test --webhook` to send a real test request. Append `--webhook` to start to enable outbound events for that execution.

The receiver gets an event ID, short run ID, timestamp, rule code and optional member number, mode, phase and coordinator type. A 2xx response means accepted. Device delivery remains unconfirmed. Transient failures retry after 30 seconds, 2, 10 and 30 minutes. Deduplicate by Idempotency-Key. Rotating credentials or changing the destination invalidates pending messages. Subscribe again to confirm the new destination.
