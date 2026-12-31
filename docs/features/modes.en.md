[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Choose a run mode

[简体中文](modes.md) · **English**

Choose a mode for each batch in your project chat. Switching modes requires no configuration or registration change. Add “Open the Hivantoji workbench, keep it visible, and verify receipts when finished” to any example.

| Mode | Try saying | What happens |
| --- | --- | --- |
| Solo | Use Hivantoji to inspect this logic in the current chat only. No subagents. | The desktop coordinator works alone. Hivantoji records progress without opening a new model session. |
| Native | Use Hivantoji and this client's built-in agents. Ask one agent to check 216 + 305 and wait for its answer. | The current chat uses native tools. Hivantoji collects events automatically. For text-only work in a temporary directory, explicitly request a separate isolated native session. |
| Single provider (Homogeneous) | Use Hivantoji with Codex only. Assign one agent to fix the parser and another to write regression tests. | In a Codex chat, Codex handles coordination, coding, testing, and review. Substitute DeepSeek or Antigravity in the corresponding client. |
| Cross-provider (Federated) | Use Hivantoji across providers. Have DeepSeek handle empty input and Antigravity write regression tests. Ask the coordinator to review independently. | This example starts in Codex. Any signed-in client can coordinate the others. |

In Codex, “this chat only,” “Codex's native agents,” and “multiple Codex sessions only” select different modes. Ordinary solo requests need no Hivantoji invocation.

For single-provider or cross-provider discussion, add “Text discussion only. Do not read or write the repository.” To cap the team, say “At most three descendants in total.” If the requested mode conflicts with a provider restriction, clarify the request. Hivantoji will not silently retry with a different provider.

---

[Back to feature guides](../../README.en.md#feature-guides) · [Your first task](first-task.en.md)
