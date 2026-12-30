[Hivanto 首页](../../README.md) / [功能指南](../../README.md#功能指南)

# 命令速查

**简体中文** · [English](commands.en.md)

| 命令（以下省略 `node bin/hivanto.mjs`） | 用途 |
| --- | --- |
| `config`、`doctor`、`init` | 查看配置、检查环境、应用注册 |
| `start --lead deepseek` | 启动联合工作台，选择模型与思考强度，支持本地 Qwen 等兼容服务 |
| `chat codex --root DIR` | 临时启动客户端，可换为 deepseek 或 antigravity。临时 Web 或 CLI 对话的显示能力取决于宿主。 |
| `start --code PLAN DIR`、`code --apply PLAN DIR` | 使用已有计划，在界面确认或直接执行 |
| `code --resume ID` | 继续独立模式中的代码任务 |
| `bridge doctor`、`bridge demo`、`bridge serve` | 使用原 Bridge 诊断、演示和任务控制台 |
| `mcp codex --root DIR` | 运行统一 stdio 服务，供自定义 MCP 客户端连接 |

[协作、模型与交付](../../host/README.md) · [Bridge 兼容模式](../../bridge/README.md) · [Codex 原生技能](../guide.md) · [旧版指标工具](../metrics.md)

---

[返回功能指南](../../README.md#功能指南) · [配置与升级](settings.md)
