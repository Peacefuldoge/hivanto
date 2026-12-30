<a name="hivanto"></a>
<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>
<p align="center">
  <a href="docs/hivanto.svg"><img src="docs/hivanto-hero.svg" width="100%" alt="Hivanto 万朵集 · 落日下的暮色花园，Watch 小兔抱着兔耳花坐在雏菊和风铃草之间"></a>
</p>

<p align="center">
  <a href="#授权说明"><img alt="代码许可 · MPL-2.0" src="https://img.shields.io/badge/code-MPL--2.0-6944c8?style=flat-square"></a>
  <a href="https://github.com/Peacefuldoge/hivanto/releases/tag/v2.1.2"><img alt="Hivanto v2.1.2" src="https://img.shields.io/badge/Hivanto-v2.1.2-6944c8?style=flat-square"></a>
  <a href="docs/features/install.md"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="MCP 原生对话" src="https://img.shields.io/badge/MCP-Native_chat-8058b8?style=flat-square"></a>
  <a href="docs/features/worktrees.md"><img alt="Git 工作树" src="https://img.shields.io/badge/Git-worktree-a56426?style=flat-square"></a>
</p>

<p align="center"><strong>万朵集 · 在项目对话里组织多智能体协作</strong></p>

<p align="center">
  <a href="docs/features/install.md#用-ai-对话安装"><strong>让 AI 帮我安装</strong></a> ·
  <a href="docs/features/install.md#1-准备环境">手动安装</a> ·
  <a href="#从哪里打开-hivanto">选择入口</a> ·
  <a href="#第一次协作">第一次协作</a> ·
  <a href="#watch-与-dot">Watch 与 Dot</a> ·
  <a href="#功能指南">功能指南</a> ·
  <a href="docs/features/updates.md">升级已有安装</a>
</p>

在 **Codex、Antigravity 或 DeepSeek Harness** 里说出目标，由当前客户端负责分工。可以只用它自带的子智能体，也可以让不同客户端分别开发、测试和审查。在工作台查看协作消息、独立 Git 工作树和交付结果。

[![Hivanto v2.1.0 项目协作空间，左侧为三个对话，当前批次显示四位成员的协作图、消息和巡检状态](docs/workspace-21-zh.png)](docs/features/workbench.md)

*项目协作空间 · 演示数据。Codex 负责分工，三名成员分别实现、测试和审查 CSV 导出功能。点成员查看工作流，在「交付」核对提交和验收结果。*

## 手机查看 · 无需安装 App

在电脑的项目协作空间选择一个批次，点 **手机查看**，选择与手机同网段的私有 IPv4 地址，选择 15、30、60、120 分钟或「无限制」，手动开启只读共享。默认 15 分钟。选择「无限制」后，请在用完时手动断开或停止工作台服务。用手机相机扫码，每 2 秒同步成员、进度、测试状态和最近 60 条协作消息。扫码后二维码失效。可随时点 **立即断开** 或顶部 **断开手机**，电脑上的任务继续运行。

**[v2.1.2 真机复测](docs/v2.1.md#live-zh)**　选择 120 分钟共享，手机扫码后可查看新版竖屏布局。测试完成后已断开共享。

**[v2.1.0 真机实测](docs/v2.1.md#live-zh)**　手机扫码后正常显示协作面板。测试者在电脑上断开共享后，Codex、DeepSeek 和 Antigravity 继续协作并完成讨论。全程共 8 条消息，其中 4 条由两位成员直接互发。

<img src="docs/phone-21-zh.png" width="270" alt="手机竖屏只读视图，展示三位成员和一条演示讨论消息">

仅在可信局域网使用，HTTP 未加密。默认共享消息摘要，可单独勾选空间讨论正文，内容可能敏感。原生对话和代码任务始终只发摘要。关闭抽屉不会停止共享。详见[连接和故障排查](docs/v2.1.md)。

## 从哪里打开 Hivanto

| 入口 | 适合做什么 | 如何打开 |
| --- | --- | --- |
| **项目协作空间** · Project Workspace | 在系统浏览器查看本项目的多个对话、批次、交付和监控，或新建协作 | 在项目对话里说「在外部浏览器打开 Hivanto 项目协作空间」 |
| **对话侧栏** · Conversation Panel | 边和主控交流，边跟踪当前授权范围内的协作 | 在原对话里说「打开 Hivanto 对话侧栏」 |
| **嵌入卡片** · Inline Card | 在消息中查看协作图、消息和交付摘要 | 在支持 MCP Apps 的客户端说「用嵌入卡片显示这次协作」 |

**找回之前的对话**　项目协作空间按启动回执恢复历史归属。在「设置 → 本机对话」开启「显示原生对话标题」，即可用三端原来的名称搜索。项目总览支持按来源和状态组合筛选，并列显示耗时、已知 Token 和巡检状态。[了解历史恢复](docs/features/workbench.md#项目协作空间)

查看已有批次不会启动新蜂群。侧栏和卡片只读，浏览器里的原生对话批次也由原主控负责调度。想直接查看结果，可以说「在浏览器打开当前批次的交付页」。[查看交付示例](#查看交付)

<details>
<summary>项目、对话、批次有什么关系？展开查看项目总览与启动命令</summary>

一个 **项目** 对应一个本地仓库根目录。项目里可以有多个 **对话**，例如 Codex 开发报表、Antigravity 调整页面。每次启动协作会产生一个 **批次**。空间只汇总已有的 Hivanto 记录，无法确认对话归属的批次单独列出。选择对话可跟随最新活动，选择具体批次可固定回放。

![项目总览示例，三段对话共五个批次，右上角小兔提示其中一个批次需要决策](docs/overview-21-zh.png)

在 Hivanto 安装目录运行下列命令，将路径换成当前项目的 Git 根目录。

```powershell
node bin/hivanto.mjs start --open --root "D:\Projects\MyProject"
```

重复打开同一项目会复用后台服务。没有活动任务和页面连接，且约五分钟无人访问时，服务自动退出。关闭网页不会停止独立的 Watch 巡检。[启动方式与服务管理](host/README.md#打开项目协作空间)

</details>

<details>
<summary>展开查看嵌入卡片中的成员消息</summary>

![Hivanto v2.1.0 嵌入卡片显示 CSV 导出任务中的三条成员消息，使用演示数据](docs/card-21-zh.png)

</details>

## 安装与升级

Windows 可下载 [Hivanto-Setup.exe](https://github.com/Peacefuldoge/hivanto/releases/download/v2.1.2/Hivanto-Setup.exe)（图形安装器，未签名）或 [Install-Hivanto.cmd](https://github.com/Peacefuldoge/hivanto/releases/download/v2.1.2/Install-Hivanto.cmd)，安装 Git 与 Node.js 22.16+ 后双击，选择一个有提交的可信 Git 项目。它会克隆到本机应用目录，安装依赖、发现客户端、注册 MCP 并运行诊断。已有安装请在原安装目录执行：

```powershell
node bin/hivanto.mjs setup --root "D:\Projects\MyProject"
```

加 `--dry-run` 可先预览。依赖缺失或版本不符会自动修复，文件损坏可加 `--repair`。保留原授权并加入所选项目。登录和重启客户端需自行完成。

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

通过验收的代码批次可以在电脑项目协作空间点 **审阅交付**，逐行查看 Diff，点变更行写批注，复制到原对话返工。当前分支干净且仍在基线时可确认快进合并。安装并登录 GitHub CLI 后可查询 PR、推送并建 PR、跟踪 CI、重跑失败的 Actions 和确认合并。详见[使用范围与耐久测试](docs/v2.1.md)。

项目协作空间、对话侧栏和嵌入卡片共用「交付」页。选择代码批次，点「资源」右侧的「交付」，查看各成员的依赖与提交、集成测试和审查结果。回放时，交付页仍展示该批次最新的验收状态。

<details>
<summary>展开 v2.0.0 对话侧栏的「交付」截图 · CSV 导出示例</summary>

![Hivanto 对话侧栏的交付标签，展示三个成员的依赖、提交和集成验收结果，使用演示数据](docs/delivery-21-zh.png)

</details>

## 对话与批次继承

同一对话里的新批次默认独立。想沿用已有成果，可以说「用 Hivanto 接着上一批的实现，补上边界测试」。展开「继承记录」即可核对摘要来源。[了解继承条件和范围](docs/features/sessions.md)

## Watch 与 Dot

在对话里说「为当前批次开启 Watch」，或在项目协作空间选择运行中的批次，点「监控」→「开启本批次监控」。点击小兔管理 Dot 共享。小兔跟踪本次执行，不占成员名额。切换批次只改变视图，原批次继续监控，Dot 授权也留在原批次。

<p align="center">
  <a href="docs/features/watch.md"><img src="docs/watch-bunny.gif" width="100%" alt="Watch 小兔用动画展示正常巡检、发现异常、等待决策、任务完成、暂停监控和连接中断"></a>
  <br><em>兔子的表情提示巡检状态，身边的花草随批次进展从萌芽到盛开。</em>
</p>

<details>
<summary>查看监控详情与深色模式</summary>

![项目协作空间内展开的批次监控](docs/monitor-21-zh.png)

展开监控，可看到批次启动时的嫩芽、执行中的枝叶、成员交付或进入检查时的花苞。花开表示批次完成，测试与验收结果请查看「交付」。

![繁體中文 · 深色项目总览](docs/overview-21-zh-TW.png)

</details>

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

## 授权说明

| 内容 | 适用条款 |
| --- | --- |
| 项目源码、测试、示例与技能指令 | [MPL-2.0](LICENSE)，按文件适用 |
| 中英文 README 等原创文档正文 | [CC BY 4.0](LICENSES/CC-BY-4.0.txt)，须署名并说明修改 |
| 标志、Watch 角色美术、动画画面和截图 | [品牌资产许可](BRAND_LICENSE.md)及[名称使用指南](TRADEMARKS.md) |

代码可商用。对外分发修改后的受覆盖文件时，需按 MPL 提供对应源码。独立发布衍生产品时请更换品牌图形并保留来源说明。详见[授权范围与署名示例](LICENSING.md)、[第三方声明](THIRD_PARTY_NOTICES.md)和[贡献说明](CONTRIBUTING.md)。

## 最近更新

**v2.1.2 新增** · 手机查看新增 120 分钟和无限制选项，Windows 提供带 Watch 小兔的图形安装器。

**v2.1.1 新增** · 修复协作空间在窄屏下的控件错位、抽屉溢出和手机只读面板的长文本换行问题。

**v2.1.0 新增** · 一键安装与修复、扫码只读查看、Diff 与 PR / CI 操作、离线耐久测试。
