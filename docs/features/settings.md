[Hivanto 首页](../../README.md) / [功能指南](../../README.md#功能指南)

# 配置与升级

**简体中文** · [English](settings.en.md)

默认配置文件为 `~/.hivanto/config.json`，可用 `HIVANTO_HOME` 更换目录。若首次注册前需要指定 CLI 路径时，创建该文件并仅填写下方所需的 `env` 项。不要照抄不存在的路径。

```json
{
  "env": {
    "SWARM_AGY": "D:/Tools/agy.exe",
    "SWARM_CODEX": "D:/Tools/codex.exe",
    "SWARM_LOCAL_URL": "http://127.0.0.1:11434/v1"
  }
}
```

可用 `SWARM_DSH_BIN` 指定 DeepSeek CLI 的 lib/bin.js，`SWARM_BRIDGE_CONFIG` 指向[额外 ACP 配置](../../bridge/examples/config.json)，`SWARM_PYTHON` 和 `SWARM_CARGO` 指向测试程序。现有进程环境变量优先。只使用可信的绝对路径，不要在公开仓库中保存凭据。

- 手工修改 clients、allowDirs、scope、maxMembers、autoOpen 后重新运行 `init`。重复执行沿用未指定的配置，传入列表会替换该项。省略旧客户端不会自动卸载对应注册。`--no-open` 关闭自动打开，`--open` 重新启用。
- 从旧版迁移时可保留旧服务。对话中明确说「用 Hivanto」，避免同时派发。统一 CLI 固定使用仓库内置的 Bridge，忽略旧版 SWARM_BRIDGE_HOME。两个旧仓库的 SQLite 记录和已创建工作树不会自动搬迁。新任务保存在 Hivanto 的 `.swarm-local/`。该目录包含明文数据，不要上传。
- 从 v1.0 或 v1.1 首次升级，先等任务结束并完全退出客户端。在安装仓库的干净 `main` 上依次执行 `git pull --ff-only`、`npm.cmd ci --ignore-scripts`、`node bin/hivanto.mjs init`，重启客户端并新建对话。从 v1.2 可直接使用[更新命令](updates.md)。v1.8.0 注册使用 `--schema 1.8`，统一服务共 15 个工具。若看不到 `swarm_context`、`swarm_handoff`、补交或验收参数，请刷新注册并重启客户端。若主控仍要求手动回报原生事件，检查旧进程和注册路径。移动安装目录或 Node 后也要重新注册。卸载说明见[原生对话](../../host/README.md#原生对话)。

---

[返回功能指南](../../README.md#功能指南) · [检查更新与自动更新](updates.md)
