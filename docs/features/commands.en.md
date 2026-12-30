[Hivanto home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# CLI reference

[简体中文](commands.md) · **English**

Run commands from the Hivanto installation directory. Prefix each entry with `node bin/hivanto.mjs`, for example `node bin/hivanto.mjs doctor`.

| Command | Purpose |
| --- | --- |
| `config`, `doctor`, `init` | Inspect settings, check the environment, or apply registration |
| `start --lead deepseek` | Open the standalone workbench and choose models and reasoning effort. Compatible local services such as Qwen are supported. |
| `chat codex --root DIR` | Launch a temporary client. Substitute `deepseek` or `antigravity`. Web and CLI display capabilities depend on the host. |
| `start --code PLAN DIR`, `code --apply PLAN DIR` | Confirm an existing plan in the UI or execute it directly |
| `code --resume ID` | Resume a standalone coding task |
| `bridge doctor`, `bridge demo`, `bridge serve` | Run Bridge diagnostics, a demo, or the task console |
| `mcp codex --root DIR` | Start the unified stdio server for a custom MCP client |

[Orchestration and delivery](../../host/README.md) · [Bridge compatibility](../../bridge/README.md) · [Codex native skill](../guide.md) · [Legacy metrics tools](../metrics.md)

---

[Back to feature guides](../../README.en.md#feature-guides) · [Configuration and migration](settings.en.md)
