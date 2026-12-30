<a name="hivanto"></a>
<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>
<p align="center">
  <a href="docs/hivanto.svg"><img src="docs/hivanto-hero.svg" width="100%" alt="Hivanto · 七枚蜂房拼成字母 H，山谷上空的星光连成蜂巢"></a>
</p>

<p align="center">
  <a href="https://github.com/Peacefuldoge/hivanto/releases/tag/v1.9.1"><img alt="Hivanto v1.9.1" src="https://img.shields.io/badge/Hivanto-v1.9.1-6554ed?style=flat-square"></a>
  <a href="docs/features/install.md"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="MCP 原生对话" src="https://img.shields.io/badge/MCP-Native_chat-3874d8?style=flat-square"></a>
  <a href="docs/features/worktrees.md"><img alt="Git 工作树" src="https://img.shields.io/badge/Git-worktree-c95e28?style=flat-square"></a>
</p>

<h1 align="center">在项目对话里组织多智能体协作</h1>

<p align="center">
  <a href="docs/features/install.md#用-ai-对话安装"><strong>让 AI 帮我安装</strong></a> ·
  <a href="docs/features/install.md#1-准备环境">手动安装</a> ·
  <a href="#第一次协作">第一次协作</a> ·
  <a href="#功能指南">功能指南</a> ·
  <a href="docs/features/updates.md">升级已有安装</a>
</p>

在 **Codex、Antigravity 或 DeepSeek Harness** 里说出目标，由当前客户端负责分工。你可以只用它自带的子智能体，也可以让不同客户端分别开发、测试和审查。工作台实时显示成员进度、消息和 Git 工作树。

<p align="center">
  <a href="docs/features/watch.md"><img src="docs/watch-bunny.gif" width="100%" alt="Watch 小兔用动画展示正常巡检、发现异常、等待决策、任务完成、暂停监控和连接中断"></a>
  <br><em>开启 Watch 后，小兔会随本批次的状态变化。图中并排展示六种表情。</em>
</p>

**v1.9.1 新增** · [让 Dot 只读巡检](docs/features/watch.md#dot) 支持为单次执行开放脱敏摘要，设置通知条件，随时撤销。在已连接电脑的 Dot 中确认实际巡检计划。

**v1.9.0 新增** · [Watch 独立值班](docs/features/watch.md) 可按批次开启。小兔显示巡检、异常、等待决策、完成、暂停和失联状态，不占成员名额。

**v1.8.1 新增** · 点击工作台右上角的地球按钮，即可在 **简体中文、繁體中文、English** 之间切换。当前批次和回放位置都会保留。[查看按钮位置和偏好设置](docs/features/workbench.md#切换界面语言)

## 第一次协作

1. 准备 Git、Node.js 22.16+、npm 和至少一款已登录的客户端。按[安装指南](docs/features/install.md)注册 Hivanto，只授权要使用的项目。
2. 重新打开客户端，在目标 Git 仓库里新建对话，发送下面这段只读任务。

   > 用 Hivanto 启动原生蜂群，打开工作台。请一名子智能体找出仓库的测试入口，再给它发消息，确认如何单独运行一个测试。等它回复后，列出命令和依据。只读，不运行测试，不修改文件。

3. 在「协作图」找到主控和成员，在「消息」核对追问与回复。准备开始开发时，参考[分工、测试与交付示例](docs/features/first-task.md)。

> **使用前请确认授权范围。** 真实任务会消耗模型额度，代码编排会把授权范围内的相关代码发给所选厂商。测试脚本可能访问本机资源，请在可信环境中运行。[使用边界与验证](docs/features/verification.md)

## 对话与批次继承

**v1.8.0** 开始，工作台按项目和原生对话整理批次。同一对话里的新任务默认独立。想沿用上次的成果，可以直接说「用 Hivanto 接着上一批的实现，补上边界测试」。

展开「继承记录」即可看出哪些批次收到了上一批的摘要。下图中，第二批继承了第一批的摘要，第三批独立开始。

[![Antigravity 工作台中的首批、已继承和未继承记录](docs/sessions-v1.8.png)](docs/features/sessions.md)

[了解继承条件和范围](docs/features/sessions.md) · [查看三客户端实测](docs/validation-v1.8.md)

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
| [Watch 监控](docs/features/watch.md) | 本地值班、心跳和可选的 HTTPS 通知 |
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
