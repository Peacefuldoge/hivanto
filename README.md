<a name="hivanto"></a>
<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>
<p align="center">
  <a href="docs/hivanto.svg"><img src="docs/hivanto-hero.svg" width="100%" alt="Hivanto · 七枚蜂房拼成字母 H，山谷上空的星光连成蜂巢"></a>
</p>

<p align="center">
  <a href="https://github.com/Peacefuldoge/hivanto/releases/tag/v1.9.2"><img alt="Hivanto v1.9.2" src="https://img.shields.io/badge/Hivanto-v1.9.2-6554ed?style=flat-square"></a>
  <a href="docs/features/install.md"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="MCP 原生对话" src="https://img.shields.io/badge/MCP-Native_chat-3874d8?style=flat-square"></a>
  <a href="docs/features/worktrees.md"><img alt="Git 工作树" src="https://img.shields.io/badge/Git-worktree-c95e28?style=flat-square"></a>
</p>

<h1 align="center">在项目对话里组织多智能体协作</h1>

<p align="center">
  <a href="docs/features/install.md#用-ai-对话安装"><strong>让 AI 帮我安装</strong></a> ·
  <a href="docs/features/install.md#1-准备环境">手动安装</a> ·
  <a href="#第一次协作">第一次协作</a> ·
  <a href="#watch-与-dot">Watch 与 Dot</a> ·
  <a href="#功能指南">功能指南</a> ·
  <a href="docs/features/updates.md">升级已有安装</a>
</p>

在 **Codex、Antigravity 或 DeepSeek Harness** 里说出目标，由当前客户端负责分工。可以只用它自带的子智能体，也可以让不同客户端分别开发、测试和审查。在工作台查看协作消息、独立 Git 工作树和交付结果。

[![Hivanto v1.9.2 工作台，左侧为本批次的 Watch 和 Dot 设置，右侧为协作图与消息](docs/workbench-192-zh.png)](docs/features/workbench.md)

*Hivanto v1.9.2 工作台，使用演示数据。图中三个成员分工实现、测试和审查 CSV 导出功能。点击成员可查看工作流，切到「消息」可追踪讨论。* [在对话侧栏查看交付结果](#查看交付)

## 安装与升级

准备 Git、Node.js 22.16+、npm 和至少一款已登录的客户端。第一次安装请把 Hivanto 放在目标项目之外，只授权需要使用的项目。[完整安装指南](docs/features/install.md) · [已有安装如何升级](docs/features/updates.md)

<details>
<summary>让 AI 帮我安装</summary>

在目标项目的对话里，把下面这段话发给能使用本机终端的编程助手。

```text
请帮我在本机安装 Hivanto，并为已安装的 DeepSeek Harness、Antigravity 和 Codex 注册。
先记下当前项目的 Git 根目录，检查 Git、Node.js 22.16+ 和 npm。
从 https://github.com/Peacefuldoge/hivanto.git 克隆 main 到用户目录下独立的 Hivanto 文件夹。
如果该目录已存在，先确认来源和工作区状态，保留已有配置、任务和本地改动，不覆盖其他项目。
新克隆后在 Hivanto 安装目录执行 npm ci --ignore-scripts 和 node bin/hivanto.mjs doctor。
首次安装只授权刚才的项目根目录。先运行 node bin/hivanto.mjs init --allow-dir "<项目根目录绝对路径>" --dry-run，
将占位符换成实际路径，确认范围正确后去掉 --dry-run 正式注册。已有安装保留原授权，直接复用 init 配置。
运行 node bin/hivanto.mjs update --auto on，再用 node bin/hivanto.mjs check-update --json 验证。
汇报安装路径、版本、自动更新状态、各客户端注册结果和需要我完成的登录或重启步骤。
不要代填凭据、关闭正在工作的客户端或修改当前项目文件。
```

</details>

<details>
<summary>在 Windows 上用 PowerShell 手动安装</summary>

保存工作并退出准备注册的客户端。在目标 Git 项目中执行以下命令，确保安装目录尚未被占用。

```powershell
$project = git rev-parse --show-toplevel
if ($LASTEXITCODE) { throw "请在目标 Git 仓库中执行" }
git clone https://github.com/Peacefuldoge/hivanto.git "$HOME/hivanto"
if ($LASTEXITCODE) { throw "请检查克隆目标目录" }
Set-Location "$HOME/hivanto"
npm.cmd ci --ignore-scripts
node bin/hivanto.mjs doctor
node bin/hivanto.mjs init --allow-dir "$project" --dry-run
```

预览中的项目路径和客户端列表正确后，再执行正式注册。

```powershell
node bin/hivanto.mjs init --allow-dir "$project"
```

只注册一个客户端时，给两次 `init` 都加上 `--client codex`、`--client antigravity` 或 `--client deepseek`。macOS 和 Linux 的桌面集成测试范围有限。

</details>

## 第一次协作

1. 注册后重新打开客户端，在已授权的 Git 仓库里新建对话。
2. 发送下面这段只读任务。

   > 用 Hivanto 启动原生蜂群，打开工作台。请一名子智能体找出仓库的测试入口，再给它发消息，确认如何单独运行一个测试。等它回复后，列出命令和依据。只读，不运行测试，不修改文件。

3. 在「协作图」找到主控和成员，在「消息」核对追问与回复。准备开始开发时，参考[分工、测试与交付示例](docs/features/first-task.md)。

> **使用前请确认授权范围。** 真实任务会消耗模型额度，代码编排会把授权范围内的相关代码发给所选厂商。测试脚本可能访问本机资源，请在可信环境中运行。[使用边界与验证](docs/features/verification.md)

## 查看交付

上图是**独立工作台**。查看代码任务的交付明细时，在原项目对话里打开 Hivanto 的**只读侧栏或嵌入卡片**，选中批次，点击「资源」右侧的「交付」。先看每位成员提交了什么，再看集成分支上的测试和审查结果。

<details>
<summary>展开 v1.9.2「交付」截图 · CSV 导出示例</summary>

![Hivanto 对话侧栏的交付标签，展示三个成员的依赖、提交和集成验收结果，使用演示数据](docs/delivery-192-zh.png)

</details>

## 对话与批次继承

同一对话里的新批次默认独立。想沿用已有成果，可以说「用 Hivanto 接着上一批的实现，补上边界测试」。展开「继承记录」即可核对摘要来源。[了解继承条件和范围](docs/features/sessions.md)

## Watch 与 Dot

在对话里说「为当前批次开启 Watch」，或在工作台点击「开启本批次监控」。小兔跟踪本次执行，不占成员名额。切换批次只改变视图，原批次继续监控，Dot 授权也留在原批次。

<p align="center">
  <a href="docs/features/watch.md"><img src="docs/watch-bunny.gif" width="100%" alt="Watch 小兔用动画展示正常巡检、发现异常、等待决策、任务完成、暂停监控和连接中断"></a>
  <br><em>开启 Watch 后，小兔会随本批次的状态变化。图中并排展示六种表情。</em>
</p>

**可选的 Dot 巡检**　首次使用时，在安装目录运行 `node bin/hivanto.mjs watch dot-install`。开启本地摘要后，将复制的指令只发给自己已连接这台电脑的 Dot，核对首次读数和保存的巡检计划。工作台可手动记录确认进度，看到对话提醒后仍需另行核对手机通知。[设置与撤销授权](docs/features/watch.md#dot)

## 功能指南

| 组织协作 | 你可以做什么 |
| --- | --- |
| [四种运行模式](docs/features/modes.md) | 选择独立、原生、同厂商或跨厂商协作 |
| [原生蜂群](docs/features/native.md) | 调用客户端自带的子智能体，为每名成员分配独立工作树 |
| [嵌套委派与消息](docs/features/messages.md) | 设置上下级、限制人数，让成员直接沟通 |
| [动态调整分工](docs/features/planning.md) | 随任务进展拆分或合并工作，核对依赖变化 |
| [运行中移交](docs/features/handoff.md) | 让 Codex 或 Antigravity 接手正在进行的任务 |

| 查看进度和交付 | 你可以做什么 |
| --- | --- |
| [Watch 监控](docs/features/watch.md) | 本地巡检、Dot 只读摘要和可选的 HTTPS 通知 |
| [工作台导览](docs/features/workbench.md) | 查看协作图、消息回执和三端实测截图 |
| [对话与批次](docs/features/sessions.md) | 跟随当前对话、固定历史批次、查看继承来源 |
| [资源与额度](docs/features/resources.md) | 核对 Token 消耗、账户额度和成员上下文 |
| [Git 工作树](docs/features/worktrees.md) | 查看改动、预演清理、从保留分支恢复工作树 |
| [代码交付与续作](docs/features/first-task.md) | 查询进度、排查失败、从检查点继续 |

| 安装与维护 | 快速入口 |
| --- | --- |
| 安装与注册 | [安装指南](docs/features/install.md) · [配置客户端与授权范围](docs/features/settings.md) |
| 日常维护 | [命令速查](docs/features/commands.md) · [检查更新与自动更新](docs/features/updates.md) |
| 高级用法 | [主控与代码编排](host/README.md) · [Bridge 任务树](bridge/README.md) · [Codex 原生技能](docs/guide.md) |
| 发布与测试 | [版本记录](https://github.com/Peacefuldoge/hivanto/releases) · [测试命令与历次验收](docs/features/verification.md) |

## 最近更新

**v1.9.2 新增** · [Dot](docs/features/watch.md#dot) 在只读环境中也能读取脱敏快照，工作台支持手动确认通知进度。

**v1.9.1 新增** · 可向 Dot 开放单次执行的摘要，并选择提醒条件。

**v1.9.0 新增** · Watch 按批次在本机巡检，用小兔动画显示状态。
