[Hivantoji 首页](../../README.md) / [功能指南](../../README.md#功能指南)

# 检查更新与自动更新

> **从 v2.3.1 或更早版本升级**　旧版更新器无法跟随仓库重定向。请等任务结束，退出客户端，从[新版发布页](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.3.2)安装 Hivantoji。请保留原数据目录。新版默认使用 `~/.hivantoji`，如需沿用原空间，请在安装前把环境变量 `HIVANTOJI_HOME` 设为原数据目录的绝对路径。重启客户端并确认新版 MCP 连接正常后，再移除旧条目。

**简体中文** · [English](updates.en.md)

在项目协作空间右上角点击「设置」，展开「版本与更新」即可检查 GitHub 正式版和切换自动更新。在 Hivantoji 安装目录也可以分别执行以下命令。

```powershell
node bin/hivantoji.mjs check-update      # 查询版本，不安装
node bin/hivantoji.mjs update            # 立即检查并升级
node bin/hivantoji.mjs update --auto on  # 开启自动更新
node bin/hivantoji.mjs update --auto off # 关闭自动更新
```

- 上述命令都支持 `--json`。已执行 `npm link` 时可以直接使用 `hivantoji check-update` 等命令。自动更新默认关闭，设置保存在 `~/.hivantoji/update.json`，仅对启用时的安装目录生效。
- **检查时机**。开启后，DeepSeek Harness、Antigravity 和 Codex 启动已注册的 Hivantoji MCP 时，后台检查 GitHub 最新正式版。部分客户端在首次使用工具时才启动 MCP。三端共享同一安装目录，60 秒内的重复启动共用检查结果。保持连接时每天复查，也可通过 `start`、`chat` 或正式 `init` 触发到期检查。`init --dry-run` 不触发升级。
- **等待空闲**。空闲的新版 MCP 不会阻止安装。运行中的任务、Bridge 等待审查、项目协作空间和旧版常驻进程可能占用安装目录。遇到占用时先等待约 30 秒再尝试，任务继续运行。后台检查中断后会重试。网络或安装失败约 10 分钟后重试。
- **安装与保护**。需要官方 Git 克隆、干净的 `main`、可快进的提交、GitHub 与 npm 网络连接。安装器核对标签和提交，按锁文件在临时目录准备依赖，禁用安装脚本。实际替换前再次检查占用、开关和仓库状态，不覆盖未提交修改、历史任务和工作树。
- **注册与界面**。升级后按已保存的客户端和授权刷新 MCP 注册、Codex 技能及 DeepSeek 插件链接。刷新失败会单独重试，可手动运行 `node bin/hivantoji.mjs init`。可见的本机侧栏会在原地址自动加载新版。内嵌 MCP 卡片会更新状态，已缓存的卡片可重新打开。客户端缓存的工具定义、插件代码和旧进程可能仍需完全退出并重启。
- **在哪里查看**。工作台标题下显示本机 Hivantoji 版本、检查结果和自动更新开关。项目协作空间的「版本与更新」支持主动检查和切换开关。通过 `swarm_status` 也可读取 `update.current`、`update.latest`、`update.auto` 和 `update.label`。此功能只更新 Hivantoji，不会升级三款客户端本身。

<details>
<summary>查看 v1.3.2 桌面状态栏和三端验收结果</summary>

![DeepSeek 原生侧栏显示 v1.3.2、本机版本较新和自动更新已开启](../hivantoji-v132-updates.png)

图为 DeepSeek 桌面批次 `cf56e8ff` 的脱敏回放。验收时 GitHub 最新正式版仍为 v1.3.1，因此显示「本机版本较新」。[三端实测及自动升级验证](../validation-v1.3.2.md)

</details>

---

[返回功能指南](../../README.md#功能指南) · [使用边界与验证](verification.md)
