[Hivantoji 首页](../../README.md) / [功能指南](../../README.md#功能指南)

# 命令速查

**简体中文** · [English](commands.en.md)

| 命令（以下省略 `node bin/hivantoji.mjs`） | 用途 |
| --- | --- |
| `config`、`doctor`、`init` | 查看配置、检查环境、应用注册 |
| `hub --open --app` | 打开独立的总控工作台窗口，按 Ctrl+K 搜索已授权项目和空间。 |
| `hub status`、`hub stop` | 查看总控后台状态，或在空闲时停止它。 |
| `start --open --root DIR` | 在默认浏览器打开项目协作空间，复用同一安装、同一项目和任务库的后台服务 |
| `start --open --root DIR --run UUID --view delivery` | 在浏览器打开本项目指定批次的交付页 |
| `workspace status --root DIR`、`workspace stop --root DIR` | 查看后台服务或在没有活动任务时停止它。前台服务另用 Ctrl+C 停止 |
| `start --root DIR --lead deepseek` | 在前台启动项目协作空间，选择模型与思考强度，支持本地 Qwen 等兼容服务 |
| `chat codex --root DIR` | 临时启动客户端，可换为 deepseek 或 antigravity。临时 Web 或 CLI 对话的显示能力取决于宿主。 |
| `start --code PLAN DIR`、`code --apply PLAN DIR` | 使用已有计划，在界面确认或直接执行 |
| `code --resume ID` | 继续独立模式中的代码任务 |
| `bridge doctor`、`bridge demo`、`bridge serve` | 使用原 Bridge 诊断、演示和任务控制台 |
| `mcp codex --root DIR` | 运行统一 stdio 服务，供自定义 MCP 客户端连接 |

[协作、模型与交付](../../host/README.md) · [Bridge 兼容模式](../../bridge/README.md) · [Codex 原生技能](../guide.md) · [旧版指标工具](../metrics.md)

---

[返回功能指南](../../README.md#功能指南) · [配置与升级](settings.md)
