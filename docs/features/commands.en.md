[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# CLI reference

[简体中文](commands.md) · **English**

Run commands from the Hivantoji installation directory. Prefix each entry with `node bin/hivantoji.mjs`, for example `node bin/hivantoji.mjs doctor`.

| Command | Purpose |
| --- | --- |
| `config`, `doctor`, `init` | Inspect settings, check the environment, or apply registration |
| `hub --open --app` | Open the workspace hub in its own window. Use Ctrl+K to search authorized projects and workspaces. |
| `hub status`, `hub stop` | Inspect the hub or stop the background service when idle. |
| `start --open --root DIR` | Launch Project Workspace in the system browser. Reuses the background service for this installation, project and store. |
| `start --open --root DIR --run UUID --view delivery` | Open Delivery for a specific batch in this project. |
| `workspace status --root DIR`, `workspace stop --root DIR` | Inspect the background service or stop it when there are no active jobs. Use Ctrl+C for a foreground server. |
| `start --root DIR --lead deepseek` | Open Project Workspace and choose models and reasoning effort. Compatible local services such as Qwen are supported. |
| `chat codex --root DIR` | Launch a temporary client. Substitute `deepseek` or `antigravity`. Web and CLI display capabilities depend on the host. |
| `start --code PLAN DIR`, `code --apply PLAN DIR` | Confirm an existing plan in the UI or execute it directly |
| `code --resume ID` | Resume a standalone coding task |
| `bridge doctor`, `bridge demo`, `bridge serve` | Run Bridge diagnostics, a demo, or the task console |
| `mcp codex --root DIR` | Start the unified stdio server for a custom MCP client |

[Orchestration and delivery](../../host/README.md) · [Bridge compatibility](../../bridge/README.md) · [Codex native skill](../guide.md) · [Legacy metrics tools](../metrics.md)

---

[Back to feature guides](../../README.en.md#feature-guides) · [Configuration and migration](settings.en.md)
