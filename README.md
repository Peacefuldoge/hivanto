<a name="hivantoji"></a>
<p align="center"><strong>简体中文</strong> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.ms.md">Bahasa Melayu</a></p>
<p align="center">
  <a href="docs/hivantoji.svg"><img src="docs/hivantoji-hero.svg" width="100%" alt="Hivantoji · 万朵叽 · 紫青色波纹掠过花园，小兔抱着兔耳花坐在雏菊与风铃草之间"></a>
</p>

<p align="center">
  <a href="#授权说明"><img alt="代码许可 · MPL-2.0" src="https://img.shields.io/badge/code-MPL--2.0-6944c8?style=flat-square"></a>
  <a href="https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.2"><img alt="Hivantoji v2.8.2" src="https://img.shields.io/badge/Hivantoji-v2.8.2-6944c8?style=flat-square"></a>
  <a href="docs/features/install.md"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="MCP 原生对话" src="https://img.shields.io/badge/MCP-Native_chat-8058b8?style=flat-square"></a>
  <a href="docs/features/worktrees.md"><img alt="Git 工作树" src="https://img.shields.io/badge/Git-worktree-a56426?style=flat-square"></a>
</p>

<p align="center"><strong>万朵叽 · 从自由讨论到项目交付的跨客户端多智能体协作</strong></p>

在 **Codex、Antigravity、DeepSeek Harness、WorkBuddy、Claude Code、Kimi Code 或 OpenCode** 里说出目标，由当前客户端负责分工。可以只用它自带的子智能体，也可以让不同客户端分别开发、测试和审查。在工作台查看协作消息、独立 Git 工作树和交付结果。

<p align="center">
  <a href="https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Hivantoji-Setup.exe"><strong>下载 Windows 安装器</strong></a> · <a href="CHANGELOG.md">更新日志</a>
</p>

<p align="center">
  <a href="#tour"><strong>功能演示</strong></a> ·
  <a href="#安装与升级"><strong>安装与升级</strong></a> ·
  <a href="#用-ai-对话安装">AI 对话安装</a> ·
  <a href="docs/features/install.md#1-准备环境">手动安装</a> ·
  <a href="#第一次协作">第一次协作</a> ·
  <a href="#从哪里打开-hivantoji">选择入口</a> ·
  <a href="#free-workspace">自由空间</a> ·
  <a href="#watch-与-dot">Watch 与 Dot</a> ·
  <a href="#功能指南">功能指南</a>
</p>

<a id="tour"></a>
## 功能演示

以下演示使用示例数据，点击动图可放大。

<table>
  <tr>
    <td width="44%" valign="middle">
      <h3>从项目组开始对话</h3>
      <p>同组项目和自由空间放在一个色块里。选中 Orchard，在对话框依次选择 Codex、gpt-6.3 astra 和 low，点项目小兔查看简报。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/hub-zh.gif"><img src="docs/tour/hub-zh.gif" alt="从项目组开始对话" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>按关键词找回旧批次</h3>
      <p>按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 搜索项目、对话、批次和文件。输入「CSV」就能找到上次导出报表的那一批，直接打开当时的协作面板。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/search-zh.gif"><img src="docs/tour/search-zh.gif" alt="按关键词找回旧批次" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>沿用模型，也能随时切换</h3>
      <p>打开 CSV 导出对话，点击输入框旁的模型名查看思考强度，再追问「通过了哪些测试？」。成功回复后，这个对话会记住你的选择。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/chat-zh.gif"><img src="docs/tour/chat-zh.gif" alt="沿用模型，也能随时切换" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>回放团队如何协作</h3>
      <p>让 Codex 拆分任务，Antigravity 写实现，DeepSeek 补测试。拖动时间线查看成员间的消息，切到工作流和交付页核对结果。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/team-zh.gif"><img src="docs/tour/team-zh.gif" alt="回放团队如何协作" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>没有仓库也能开始</h3>
      <p>在自由空间整理资料、预览方案，勾选要导入项目的文件。其余草稿和讨论记录仍留在原空间。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/space-zh.gif"><img src="docs/tour/space-zh.gif" alt="没有仓库也能开始" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>在改动行上提出返工要求</h3>
      <p>展开 Git Diff，点一行代码，写下缺少的测试。批注随批次保存，确认后可直接发给智能体返工。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/review-zh.gif"><img src="docs/tour/review-zh.gif" alt="在改动行上提出返工要求" width="100%"></a>
    </td>
  </tr>
</table>

选好项目后，直接输入目标即可开始。需要分工时，输入「嗨万朵叽，帮我复核这份报告」。本机服务支持通过 vLLM 或 Ollama 提供的 Chat Completions 接口接入，例如本机部署的 Qwen4。

![从项目组开始对话](docs/hub-28-zh.png)

**打开总控工作台** · `node bin/hivantoji.mjs hub --open --app`

## 安装与升级

### 用 AI 对话安装

把下面这段话复制到能在本机执行命令的 AI 助手中，例如 Codex、Antigravity 或 DeepSeek Harness。已通过对话安装的用户可直接[启动万朵叽](#启动万朵叽)。

```text
请帮我安装 Hivantoji（万朵叽）。先检查 Git、Node.js 22.16+ 和 npm 是否可用。
首次安装请将 https://github.com/Peacefuldoge/hivantoji.git 克隆到用户主目录下独立的 Hivantoji 文件夹。
如果已安装，请先核对仓库来源，保留本地改动、配置和授权，不要重复克隆。
在安装目录先运行 node bin/hivantoji.mjs setup --dry-run，确认无误后再运行 node bin/hivantoji.mjs setup。
不要新增任何项目或目录授权。完成后请告诉我版本、已注册的客户端，以及是否需要登录或重启。
```

### Windows 安装器

1. 自行安装 [Git](https://git-scm.com/downloads) 和 [Node.js 22.16+](https://nodejs.org/)（含 npm）。在新终端运行 `git --version`、`node --version` 和 `npm --version`，确认三者都在 PATH 中。安装器不捆绑这些工具。
2. Windows 双击 [Hivantoji-Setup.exe](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Hivantoji-Setup.exe)，点击 **一键安装**。联网安装到 `%LOCALAPPDATA%\Hivantoji\app`，自动安装项目依赖、检测客户端并注册 MCP。EXE 未签名，发布页提供 SHA-256。也可以双击 [Install-Hivantoji.cmd](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Install-Hivantoji.cmd) 使用命令行安装。
3. **安装时无需选择项目。** 首次安装不会授权任何工作目录，重装保留已有授权。协作需要至少一款已登录的客户端。若未检测到客户端，安装客户端后重新运行安装器。注册完成后在空闲时重启客户端。

### 升级已有安装

> **从 v2.3.1 或更早版本升级**　旧版更新器无法跟随仓库重定向。请等任务结束，退出客户端，从[新版发布页](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.2)安装 Hivantoji。请保留原数据目录。新版默认使用 `~/.hivantoji`，如需沿用原空间，请在安装前把环境变量 `HIVANTOJI_HOME` 设为原数据目录的绝对路径。重启客户端并确认新版 MCP 连接正常后，再移除旧条目。

打开项目协作空间的「设置 → 版本与更新」，或在安装目录运行 `node bin/hivantoji.mjs update`。[查看升级指南](docs/features/updates.md)

### 启动万朵叽

安装完成后点击 **打开首页**，以后可从 Windows 开始菜单打开 Hivantoji。安装时还可勾选 **创建桌面快捷方式**，默认不勾选。

![Hivantoji 工作空间首页，演示数据](installer/home-zh.png)

- **新建空间** 使用独立目录，支持多个对话、资料和交付成果。
- **打开文件夹** 选择可信的普通目录，确认授权后即可协作。
- **导入 Git 仓库** 选择已有提交的仓库根目录，使用代码协作、工作树和交付审阅。
- **最近使用** 集中管理打开、重命名、归档和恢复。归档保留项目授权，撤销访问请选择「移除授权」。选中普通文件夹后可确认 **启用 Git**。Hivantoji 只初始化仓库，请自行选择文件并创建首次提交。

源码安装时，在安装目录运行 `node bin/hivantoji.mjs setup` 完成注册。CMD 安装器会自动执行此步骤。运行 `node bin/hivantoji.mjs space create` 新建空间。旧版 `project new` 仍可创建普通文件夹项目。如需指定客户端，请参考 `node bin/hivantoji.mjs init --client codex`。[安装与项目管理](docs/features/install.md)

## 第一次协作

**从一句话开始。** 在总控选择项目或新建自由空间，输入目标，选好客户端和模型后发送。只有支持思考强度的模型才会显示档位。对话开头可使用 `hivantoji`、`Hi vantoji`、`vantoji`、`万朵叽` 或 `嗨万朵叽` 唤醒协作设置。

[配置 Claude Code、Kimi Code、OpenCode 和本机模型](docs/v2.8.md) · [了解首页额度和任务提醒](docs/v2.8.md#首页账户额度)

**没有仓库也能开始。** 从首页点「新建空间」，在浏览器点「新建协作」，选择客户端和模型，输入讨论目标，例如「请从开发和测试两个角度列出首版发布清单」。运行真实任务会消耗模型额度。

已有代码项目时，可以这样试用仓库分析。

1. 导入 Git 仓库，然后在已注册的客户端中打开该项目并新建对话。
2. 发送下面这段只读任务。

   > 用 Hivantoji 启动原生蜂群，打开工作台。请一名子智能体找出仓库的测试入口，再给它发消息，确认如何单独运行一个测试。等它回复后，列出命令和依据。只读，不运行测试，不修改文件。

3. 在「协作图」找到主控和成员，在「消息」核对追问与回复。准备开始开发时，参考[分工、测试与交付示例](docs/features/first-task.md)。

> **使用前请确认授权范围。** 真实任务会消耗模型额度，代码编排会把授权范围内的相关代码发给所选厂商。测试脚本可能访问本机资源，请在可信环境中运行。[使用边界与验证](docs/features/verification.md)

## 从哪里打开 Hivantoji

| 入口 | 适合做什么 | 如何打开 |
| --- | --- | --- |
| **总控工作台** · Workspace Hub | 跨项目搜索、分组，查看待决策事项和账户额度 | 在 Windows 首页点 **打开总控工作台**，或运行 `node bin/hivantoji.mjs hub --open --app` |
| **项目协作空间** · Project Workspace | 在系统浏览器查看本项目的多个对话、批次、交付和监控，或新建协作 | 在项目对话里说「在外部浏览器打开 Hivantoji 项目协作空间」 |
| **对话侧栏** · Conversation Panel | 边和主控交流，边跟踪当前授权范围内的协作 | 在原对话里说「打开 Hivantoji 对话侧栏」 |
| **嵌入卡片** · Inline Card | 在消息中查看协作图、消息和交付摘要 | 在支持 MCP Apps 的客户端说「用嵌入卡片显示这次协作」 |

**找回之前的对话**　项目协作空间按启动回执恢复历史归属。在「设置 → 本机对话」开启「显示原生对话标题」，即可用三端原来的名称搜索。项目总览支持按来源和状态组合筛选，并列显示耗时、已知 Token 和巡检状态。[了解历史恢复](docs/features/workbench.md#项目协作空间)

查看已有批次不会启动新蜂群。侧栏和卡片只读，浏览器里的原生对话批次也由原主控负责调度。想直接查看结果，可以说「在浏览器打开当前批次的交付页」。[查看交付示例](#查看交付)

<details>
<summary>项目、对话、批次有什么关系？展开查看项目总览与启动命令</summary>

一个 **空间** 可由 Hivantoji 管理，也可以关联本地文件夹或 Git 仓库。每个空间可包含多个 **对话**。每次协作产生一个 **批次**。各类空间共用总览、文件和监控，已有提交的 Git 根目录还支持工作树和代码交付。[了解工作空间](docs/free-spaces.md)。空间只汇总已有的 Hivantoji 记录，无法确认对话归属的批次单独列出。选择对话可跟随最新活动，选择具体批次可固定回放。

![项目总览示例，三段对话共五个批次，右上角小兔提示其中一个批次需要决策](docs/overview-28-zh.png)

在 Hivantoji 安装目录运行下列命令，将路径换成当前项目的 Git 根目录。

```powershell
node bin/hivantoji.mjs start --open --root "D:\Projects\MyProject"
```

重复打开同一项目会复用后台服务。没有活动任务和页面连接，且约五分钟无人访问时，服务自动退出。关闭网页不会停止独立的 Watch 巡检。[启动方式与服务管理](host/README.md#打开项目协作空间)

</details>

<details>
<summary>展开查看嵌入卡片中的成员消息</summary>

![Hivantoji v2.8.0 嵌入卡片显示 CSV 导出任务中的三条成员消息，使用演示数据](docs/card-28-zh.png)

</details>

<a name="free-workspace"></a>

## 资料授权与对话 Skills

![总控文件管理，演示数据展示文件名、类型、大小和引用项目](docs/file-library-282-zh.png)

1. 在总控打开 **文件管理**，按文件名或路径搜索。选中受管资料，勾选或取消引用项目并保存。新增项目默认允许该项目当前及未来的对话读取。保留的项目沿用原有对话限制。
2. 项目内的 **文件与空间** 只显示本项目的资料。选择文件，可修改允许读取的对话。清空对话授权会保留项目引用和文件。
3. 如果报告从一开始就只能给项目 B 的「文献评审」读取，请直接在 B 内选择 **仅指定对话**，勾选「文献评审」后上传。支持 PDF、DOCX、XLSX、PPTX、图片和文本，每份最多 100 MiB。共享输入可转为受管资料。

**桌面原生对话** 在工作台只读，点击「打开 + 客户端名称」回到原应用继续。工作台对话仍可发送消息。Windows 首页按 Ctrl + F 搜索项目名或目录，按 Enter 打开匹配项。

- **受管资料** 由模型在工作台续聊时按需请求。标记文件只提示名称和编号。每次读取重新检查权限，回复旁显示本轮读取的文件名。
- **手动绑定的 Skill** 会随该对话的每轮工作台续聊发送。原生客户端日志中的 Skill 记录只供查看，可能不完整。

权限只控制工作台后续访问，不能撤回已经发送的内容，也不限制本机程序直接读取磁盘。详见[默认目录、格式与读取范围](docs/free-spaces.md)。

## 自由空间 · 先讨论，再决定哪些成果进入项目

还没有仓库？在首页点 **新建空间**，或在客户端说「$hivantoji，这次用自由模式，帮我讨论研究方案」。Hivantoji 为这次工作准备独立目录。即使当前对话在项目里，也可以单独开一个自由空间。

1. **分开讨论。** 在一个空间里新建「文献评审」和「结果复核」两个对话。下次协作选回原对话，就能把多个批次放在一起查看。选择历史对话只整理记录，不会自动把旧消息发给模型。
2. **挑选成果。** 打开 **文件与空间**，添加资料、预览文本，把成员的候选文件发布为成果。勾选 `plan.md`，选择已授权的项目并确认 **导入成果**。文件会复制到独立子目录，原件保留，项目里已有的文件不会被覆盖。
3. **继续做成项目。** 也可以从 Windows 首页选择 **转为项目**，把选中的成果放到新目录。初始化 Git 和首次提交分别确认。切换对话关联只影响后续批次，运行中的任务留在原目录。

[![自由空间演示，两个对话共五个批次，勾选 plan.md 导入 ResearchHub](docs/free-space-28-zh.png)](docs/free-spaces.md)

[查看多对话总览](docs/space-overview-28-zh.png) · [空间管理、项目绑定与文件交付](docs/free-spaces.md)

## 在 Git 项目中协作

[![Hivantoji v2.8.0 项目协作空间，左侧为三个对话，当前批次显示四位成员的协作图、消息和巡检状态](docs/workspace-28-zh.png)](docs/features/workbench.md)

*项目协作空间 · 演示数据。Codex 负责分工，三名成员分别实现、测试和审查 CSV 导出功能。点成员查看工作流，在「交付」核对提交和验收结果。*

## 对话与批次继承

**同一对话只需唤起一次 Hivantoji。** 任务进行中说「再补一个边界测试」，会追加到当前批次。交付成功后说「继续优化」，会新开一批并带上上一批的交接摘要。换个任务或说「从头做」，可沿用兼容的团队配置，不带入旧摘要。

解释问题、查看进度都不开批次。说「退出 Hivantoji」即可结束自动协作，正在执行的任务会继续运行。[查看追加与继承条件](docs/features/sessions.md)

## Watch 与 Dot

新对话默认开启本机监控。可在「新建协作」调整「自动开启监控」，或在运行中点小兔切换。Hivantoji 会记住每个对话的选择，关闭后再次启动仍保持关闭，直到你主动开启。Dot 共享和外发通知需要单独开启。同一空间内的对话用不同颜色的兔子花区分。兔子花跟踪本次执行，不占成员名额。切换批次只改变视图，原批次继续监控，Dot 授权也留在原批次。

<p align="center">
  <a href="docs/features/watch.md"><img src="docs/watch-bunny.gif" width="100%" alt="项目小兔汇总进度，兔子花跟踪单个对话。两者都有六种状态。"></a>
  <br><em>项目小兔汇总进度，兔子花跟踪单个对话。两者都有六种状态。</em>
</p>

<details>
<summary>查看监控详情与深色模式</summary>

![项目协作空间内展开的批次监控](docs/monitor-28-zh.png)

展开监控，可看到批次启动时的嫩芽、执行中的枝叶、成员交付或进入检查时的花苞。花开表示批次完成，测试与验收结果请查看「交付」。

![繁體中文 · 深色项目总览](docs/overview-28-zh-TW.png)

</details>

**可选的 Dot 巡检**　首次使用时，在安装目录运行 `node bin/hivantoji.mjs watch dot-install`。开启本地摘要后，将复制的指令只发给自己已连接这台电脑的 Dot，核对首次读数和保存的巡检计划。工作台可手动记录确认进度，看到对话提醒后仍需另行核对手机通知。[设置与撤销授权](docs/features/watch.md#dot)

## 查看交付

通过验收的代码批次可以在电脑项目协作空间点 **审阅交付**，逐行查看 Diff，点变更行写批注，复制到原对话返工。当前分支干净且仍在基线时可确认快进合并。安装并登录 GitHub CLI 后可查询 PR、推送并建 PR、跟踪 CI、重跑失败的 Actions 和确认合并。详见[使用范围与耐久测试](docs/v2.1.md)。

项目协作空间、对话侧栏和嵌入卡片共用「交付」页。选择代码批次，点「资源」右侧的「交付」，查看各成员的依赖与提交、集成测试和审查结果。回放时，交付页仍展示该批次最新的验收状态。

<details>
<summary>展开 v2.8.0 对话侧栏的「交付」截图 · CSV 导出示例</summary>

![Hivantoji 对话侧栏的交付标签，展示三个成员的依赖、提交和集成验收结果，使用演示数据](docs/delivery-28-zh.png)

</details>

## 手机查看 · 无需安装 App

在项目协作空间点击 **等待决策**，可核对分工、执行预算与成员选模。审批时可批准继续，也可附上批注打回修改。

<p align="center">
  <img src="docs/decision-28-zh.png" width="350" alt="v2.8.0 电脑端等待决策抽屉">
  <img src="docs/phone-approval-28-zh.png" width="270" alt="v2.8.0 手机 HTTPS 审批示例">
</p>

在电脑的项目协作空间选择一个批次，点 **手机查看**，选择与手机同网段的私有 IPv4 地址，选择 15、30、60、120 分钟或「无限制」，手动开启只读共享。默认 15 分钟。选择「无限制」后，请在用完时手动断开或停止工作台服务。用手机相机扫码，每 2 秒同步成员、进度、测试状态和最近 60 条协作消息。扫码后二维码失效。可随时点 **立即断开** 或顶部 **断开手机**，电脑上的任务继续运行。

**[v2.1.2 真机复测](docs/v2.1.md#live-zh)**　选择 120 分钟共享，手机扫码后可查看新版竖屏布局。测试完成后已断开共享。

**[v2.1.0 真机实测](docs/v2.1.md#live-zh)**　手机扫码后正常显示协作面板。测试者在电脑上断开共享后，Codex、DeepSeek 和 Antigravity 继续协作并完成讨论。全程共 8 条消息，其中 4 条由两位成员直接互发。

<img src="docs/phone-28-zh.png" width="270" alt="手机竖屏只读视图，展示三位成员和一条演示讨论消息">

手机共享强制 HTTPS。可额外授权 30 分钟、60 分钟或无限制审批，包含决策正文，并在手机端直接展示脱敏后的异常原因。关闭抽屉不会停止共享。[证书配置与审批范围](docs/v2.5.md)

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
| 发布与测试 | [版本记录](https://github.com/Peacefuldoge/hivantoji/releases) · [测试命令与历次验收](docs/features/verification.md) |

## 最近更新

**v2.8.2 新增** · 总控统一管理文件与项目授权，项目内可调整对话权限。桌面原生对话只读。Windows 首页可搜索最近项目。

**v2.8.1 新增** · 可为新空间选择默认目录。单份资料上限 100 MiB，支持按项目和对话授权、按需读取和撤权。手动绑定的 Skill 随工作台续聊发送。Diff 新增双栏行号和行内多行批注，按 Ctrl / Cmd + Enter 保存。

**v2.8.0 新增** · 工作空间支持按组查看项目、选择模型与思考强度。新增 Kimi Code、OpenCode 和本机 vLLM / Ollama 模型，更新客户端侧栏、Windows 首页和六态监控动画。



## 授权说明

| 内容 | 适用条款 |
| --- | --- |
| 项目源码、测试、示例与技能指令 | [MPL-2.0](LICENSE)，按文件适用 |
| 中英文 README 等原创文档正文 | [CC BY 4.0](LICENSES/CC-BY-4.0.txt)，须署名并说明修改 |
| 标志、Watch 角色美术、动画画面和截图 | [品牌资产许可](BRAND_LICENSE.md)及[名称使用指南](TRADEMARKS.md) |

代码可商用。对外分发修改后的受覆盖文件时，需按 MPL 提供对应源码。独立发布衍生产品时请更换品牌图形并保留来源说明。详见[授权范围与署名示例](LICENSING.md)、[第三方声明](THIRD_PARTY_NOTICES.md)和[贡献说明](CONTRIBUTING.md)。
