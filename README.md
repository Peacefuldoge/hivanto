<a name="hivanto"></a>
<p align="center">
  <a href="docs/hivanto.svg"><img src="docs/hivanto-hero.svg" width="100%" alt="Hivanto · 七枚蜂房拼成字母 H，山谷上空的星光连成蜂巢"></a>
</p>

<p align="center">
  <a href="https://github.com/Peacefuldoge/hivanto/releases/tag/v1.8.0"><img alt="Hivanto v1.8.0" src="https://img.shields.io/badge/Hivanto-v1.8.0-6554ed?style=flat-square"></a>
  <a href="#新机器安装"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="MCP 原生对话" src="https://img.shields.io/badge/MCP-Native_chat-3874d8?style=flat-square"></a>
  <a href="#查看-git-工作树"><img alt="Git 工作树" src="https://img.shields.io/badge/Git-worktree-c95e28?style=flat-square"></a>
</p>

<h1 align="center">在一次项目对话里，组织多智能体协作</h1>

<p align="center">
  <a href="#用-ai-对话安装"><strong>用 AI 安装</strong></a> ·
  <a href="#新机器安装">新机器安装</a> ·
  <a href="#第一次协作">第一次协作</a> ·
  <a href="#四种运行模式">四种运行模式</a> ·
  <a href="#命令速查">命令速查</a> ·
  <a href="#对话与批次继承">v1.8.0 对话与批次继承</a> ·
  <a href="#资源与额度">资源与额度</a> ·
  <a href="#运行中移交">运行中移交</a> ·
  <a href="#真实移交回放与-h1-的创建">协作图实测</a>
</p>

在 **DeepSeek Harness、Antigravity 或 Codex** 的项目对话里，直接说这次想自己做、用客户端自带的子智能体，还是组织同厂商或跨厂商团队。工作台显示每个可见成员、上下级、消息方向和 Git 工作树。Hivanto 整合了 Swarm Workstation 和 Swarm Bridge，共用一个 CLI、一份用户配置和一个 MCP 服务。

**[v1.8.0 对话与批次继承](#对话与批次继承)**　工作台按项目和原生对话整理批次。新批次默认独立，明确要求续做时才传递上一批的交接摘要。展开「继承记录」即可核对来源。

**[v1.7.0 资源与额度](#资源与额度)**　一个页面查看任务总消耗、各厂商剩余额度和每个智能体的上下文。复用客户端登录，支持跨厂商移交后的分开统计。

**运行中移交**　成员正在写代码时，在原对话说「移交给 Codex」或「移交给 Antigravity」。接手者先判断哪些文件保留、修改或重写，再按需把独立步骤交给子智能体。原批次、工作树和其他成员继续运行。[查看移交示例和适用范围](#运行中移交)

> [!TIP]
> **第一次试用**　[安装并注册](#新机器安装)后，在项目里新建对话，直接发送下面这句话。
>
> 用 Hivanto 在当前对话启动原生蜂群，打开工作台。请一名子智能体找出仓库里的测试入口，再给它发消息，确认如何单独运行一个测试。等它回复后，列出命令和依据。只读，不运行测试，不修改文件。

在「协作图」里找主控和成员，在「消息」里看追问和回复。想让成员动手写代码，可以先给它们[分配独立工作树](#给原生成员分配独立工作树)。

## 对话与批次继承

同一个 Git 项目可以有多个 Codex、Antigravity 或 DeepSeek 对话。每次新启动任务都会创建一个批次。**在同一对话中，新批次默认只关联历史。** 需要继续之前的工作时，直接说「用 Hivanto 接着上一批的实现，补上边界测试」。

| 你的要求 | 工作台记录 | 新批次收到的内容 |
| --- | --- | --- |
| 第一次启动，或新开对话 | 首批 | 无历史摘要 |
| 明确说「接着上一批做」且上一批成功 | 已继承 | 紧邻上一批的目标与交接摘要，代码任务可含分支、提交、测试与审查结果 |
| 普通新任务、换题或独立审查 | 未继承 · 独立批次 | 无历史摘要 |
| 要求续做，但上一批失败或中断 | 未继承 · 无可用摘要 | 不跳过失败批次去寻找更早的结果 |
| 原生对话身份无法确认 | 未绑定 · 未继承 | 不按时间或目录猜测对话归属 |

![Antigravity 真实对话中的首批、显式继承和独立新批次](docs/sessions-v1.8.png)

展开「继承记录」，箭头表示批次顺序，右侧标记说明有没有传递摘要。点一行回看该批次，点「跟随最新批次」恢复自动跟随。对话栏汇总批次数、耗时和已知 Token，未采集到的用量显示未知。[三客户端实测与复测方法](docs/validation-v1.8.md)

- **项目与对话**。动态注册按授权路径内最近的 Git 根目录识别项目。独立工作台可汇总同仓库三款客户端的记录。侧栏只列出当前主控与授权范围内的近期对话。旧记录仍可回放。
- **交接边界**。仅在同一项目、原生对话和授权配置内传递一批摘要。工作台只显示关系，不显示摘要正文。未继承表示 Hivanto 没有追加历史摘要，原生客户端自己的聊天记忆仍然存在。
- **代码状态**。继承不会切换分支、自动合并、复制工作树或沿用旧授权。继续开发前要核对当前代码。运行中移交和恢复暂停的代码任务仍在原批次内完成。

## 工作台能看到什么

- **原生蜂群**支持按成员分配独立 Git 工作树。四种模式始终保留「工作树」页。
- **同厂商及跨厂商代码编排**支持执行中增减成员、重新分配任务和调整依赖。可以指定人数上限，也可以要求固定方案。
- **当前与历史批次**。绑定后，侧栏默认跟随本对话的最新活动。点「固定此批次」留在所选批次，点「跟随最新批次」切回最新活动。每个批次分别记录消息回执和待交付任务。
- **[管理和恢复工作树](#管理和恢复工作树)**。代码交付成功后，Hivanto 会回收干净的工作树并保留 Git 分支。可以用命令行预演清理、检查保留原因和恢复目录。
- **外观主题**提供跟随系统、浅色和深色。侧栏右上角和独立工作台左上角都可切换。独立工作台和内嵌图同步切换。偏好保存在当前网页来源，临时端口变化或客户端限制存储时可能恢复为跟随系统。

<details>
<summary><strong>查看 v1.3.1 工作台回放</strong> · Codex 在首次交付后增加一名成员，测试任务的依赖随之改变</summary>

![深色工作台，Codex 从三名成员增加到四名，工作树页显示新的依赖图](docs/hivanto-v13-adaptive.png)

*使用 v1.3.1 工作台展示 v1.3.0 真实桌面批次 `ce3f2a8f` 的脱敏回放。第一份接口文档交付后，主控新增 M4 接手文档，测试成员 M3 等待 M2、M4 共同交付。点击「初始」可对照调整前的依赖图。*

</details>

### 三端桌面实测

以下开发任务截图均由 v1.3.1 工作台回放历史批次的脱敏事件生成。以下结果来自 [v1.3.0 的五个全新项目对话](docs/validation-v1.3.md)。前三个使用原生蜂群，后两个验证主控在执行中调整分工。

| 桌面主控 | 实际开发任务 | 在工作台中核对 |
| --- | --- | --- |
| Codex | 计算最长依赖链和无前置任务数 | [两名原生成员互发三条消息](docs/hivanto-v13-team.png)，分别在[两棵工作树](docs/hivanto-v13-worktrees.png)交付 |
| DeepSeek Harness | 统计有多个直接下游的任务数 | 在原生侧栏切换「本次任务」和「当前仓库」，核对隔离目录 |
| Antigravity | 统计没有下游的任务数 | 核对成员、隔离分支和改动状态。该次仅验证到完成画面 |
| Codex / DeepSeek Harness | 按首份接口文档的内容重新分配开发、文档和测试任务 | 两次独立运行，成员数分别从 **3 增至 4**、从 **4 减至 3**。两次均通过测试和独立审查 |

**深入使用**　[嵌套蜂群](#嵌套蜂群与消息) · [工作树](#查看-git-工作树) · [高级配置](host/README.md) · [Bridge 任务树](bridge/README.md) · [检查更新](#检查更新与自动更新) · [动态分工](#执行中调整分工)

## 直接用当前对话的原生蜂群

安装并注册后，在 DeepSeek Harness、Antigravity 或 Codex 的项目对话里可以直接说下面这句话。

> 用 Hivanto 在本次对话启动原生蜂群，打开工作台。请派一名原生成员检查当前项目里的空输入处理，给它追加一条复核边界值的消息，收到回复后总结。只读，不修改文件。

要开发功能，可以把检查目标换成「实现一个统计有向消息连接数的函数，成员写实现，主控补测试并运行」。想看同伴互发时，指定两名成员并要求互相核对接口。实际委派、工具权限和文件操作由当前桌面客户端控制。需要自动集成测试、独立审查、返工和合并时，选同厂商或跨厂商代码编排。

1. Hivanto 绑定当前项目、本次启动回执和该轮原生成员。看到「当前对话 · 自动采集中」后，可以点成员和消息方向查看明细。主控使用内置工具派发、沟通并等待交付，正常回答后自动收尾，无需逐条回报。
2. 「交付 → 通信概览」统计参与者、有向连接、通信双方、双向互发、联系多人的发送者和相邻消息反向次数。包含主控和委派，排除公告和自发自收。方向反转只描述消息顺序。
3. 客户端可能要求授权访问本机工作台。Antigravity 若停在权限提示，核对本次面板地址后自行决定是否单次放行。DeepSeek 若被时间线覆盖，切回「Hivanto · 蜂群工作台」标签。没有可见回执时，可在独立工作台的任务记录中回放，不必再次派发。

[DeepSeek 当前对话回放](docs/hivanto-deepseek-live.png) · [跨厂商嵌套示例](docs/hivanto-nested.png) · [六次真实桌面开发与已知限制](docs/validation-v1.2.md)

### 给原生成员分配独立工作树

> 用 Hivanto 在当前对话启动原生蜂群，启用独立工作树隔离。派两名成员，各用自己的工作树开发，一人实现任务去重，另一人实现依赖计数。各自补测试并在分配目录运行，保留分支，不合并。打开工作台。

- 隔离需要当前对话驱动、完整仓库授权和已有 Git 提交。默认按需开启。主控按预计人数传入 `isolate=true` 和 `maxMembers`，在派发前拿到从同一 HEAD 创建的工作树。未提交的本地改动不会自动带入。
- 主控按派发顺序把各自的绝对目录和分支交给成员。包含嵌套成员时也按这个顺序分配。工作台显示每个目录的 HEAD、相对基线的变更文件数、未提交文件数和提交次数。未用到的目录显示为预留。
- 如果仓库已经忽略 `/.swarm-local/`，隔离目录优先建在里面。否则优先使用授权范围内的 `~/.hivanto/worktrees/`（可由 `HIVANTO_HOME` 指定主目录），再尝试项目上级目录的 `.hivanto/worktrees/`。只授权单个仓库时，可在其 `.git/info/exclude` 中加入一行 `/.swarm-local/`。创建失败时检查权限和 `git worktree list`，不要改回原目录开发。
- Git 工作树隔离文件和索引，原生工具仍受客户端权限控制。Hivanto 检查分配目录、分支及原目录开始和结束时的 Git 状态，无法阻止所有越界写入，也无法证明写入进程身份。原有脏文件继续被改写时，状态列表可能不变。原生成员的成果保留在各自目录，未提交文件请在相应工作树中查看，默认不提交、合并或清理。

![浅色工作台中两名 Codex 原生成员的独立工作树和未提交文件](docs/hivanto-v13-worktrees.png)

## 新机器安装

以下流程已在 Windows 桌面环境验证。命令以 PowerShell 为例。在 macOS 和 Linux 上使用 `npm` 替换 `npm.cmd` 并按实际位置指定可执行文件，三款桌面应用在这些系统上的集成尚未完整验证。

### 用 AI 对话安装

打开你要使用 Hivanto 的 Git 项目，在有本机终端和文件操作权限的 AI 编程客户端里粘贴下面整段话。这里的“当前项目”指你正在开发的仓库。安装目录要放在它外面。

```text
请帮我在本机安装 Hivanto，并为已安装的 DeepSeek Harness、Antigravity 和 Codex 注册。
先记下当前项目的 Git 根目录，检查 Git、Node.js 22.16+ 和 npm。
从 https://github.com/Peacefuldoge/hivanto.git 克隆 main 到用户目录下独立的 Hivanto 文件夹。
如果该目录已存在，先确认来源和工作区状态，保留已有配置、任务和本地改动，不覆盖其他项目。
新克隆后在 Hivanto 安装目录执行 git merge --ff-only refs/tags/v1.8.0，再执行 npm ci --ignore-scripts 和 node bin/hivanto.mjs doctor。
首次安装只授权刚才的项目根目录。先运行 node bin/hivanto.mjs init --allow-dir "<项目根目录绝对路径>" --dry-run，
将占位符换成实际路径，确认范围正确后去掉 --dry-run 正式注册。已有安装保留原授权，直接复用 init 配置。
运行 node bin/hivanto.mjs update --auto on，再用 node bin/hivanto.mjs check-update --json 验证。
汇报安装路径、版本、自动更新状态、各客户端注册结果和需要我完成的登录或重启步骤。
不要代填凭据、关闭正在工作的客户端或修改当前项目文件。
```

Windows PowerShell 遇到脚本执行限制时使用 `npm.cmd`。若只使用一个客户端，在上面指明名称，并要求给两次 `init` 都加上对应的 `--client codex`、`--client deepseek` 或 `--client antigravity`。不想自动安装新版本时，将 `--auto on` 改成 `--auto off`。首次注册后完全退出并重启对应客户端，在原项目新对话中按[第一次协作](#第一次协作)验证。

也可自行按下面的步骤安装。

### 1. 准备环境

- 安装 Git、Node.js **22.16 或以上**（本次使用 26.14.0）和随附的 npm。Git 需支持 `worktree list --porcelain -z` 和目标仓库的对象格式。
- 使用已有提交的 Git 仓库，确认 `git config user.name` 和 `git config user.email` 已配置，仓库和工作树所在目录可写。
- 独立、原生和同厂商模式只需一款对应的客户端。跨厂商代码任务至少需要两款已登录的客户端。复现三方协作时请装齐下表三款。单纯查看 Git 工作树无需模型账户。

| 客户端 | 准备工作 |
| --- | --- |
| Codex | 安装桌面端和支持 MCP、app-server 的 CLI，运行 `codex login`，打开桌面应用一次以生成模型缓存。 |
| Antigravity | 安装桌面端和支持 ACP、MCP 的 [Antigravity CLI](https://antigravity.google/docs/getting-started/?platform=windows)，运行 `agy login`。仅安装桌面端时可能缺少 CLI。可以将可信的 `agy.exe` 放在 PATH 或 `$HOME\.hivanto\bin`，也可用 `SWARM_AGY` 指定绝对路径。 |
| DeepSeek Harness | 先运行桌面端并登录，生成 desktop 配置。需要支持 ACP 和 `dsh plugin --profile desktop` 的版本，实测 0.4.0-rc.2。 |

运行 Python 工程的测试还需 Python 3.10+ 和 unittest。Rust 工程需 Cargo、Rust 编译器、系统链接器及已缓存的依赖。普通启动无需安装 Python、Rust、Chromium 或独立数据库。

### 2. 克隆并安装

在可信目录长期保留这个仓库。以下例子用 `$HOME\Work` 存放项目，若其中有不应授权的仓库，请在下一步改用更小的目录。

```powershell
$projects = Join-Path $HOME 'Work'
New-Item -ItemType Directory -Path $projects -Force | Out-Null
Set-Location $projects
git clone https://github.com/Peacefuldoge/hivanto.git
Set-Location hivanto
git merge --ff-only refs/tags/v1.8.0
npm.cmd ci --ignore-scripts
node bin/hivanto.mjs doctor
```

以上命令在全新克隆的本地 `main` 上快进至 v1.8.0 标签，便于后续使用自动更新。已有安装可直接[检查更新](#检查更新与自动更新)。

一次安装会同时解析根项目和 `bridge/` 工作区的依赖。只运行产品可改用 `npm.cmd ci --omit=dev --ignore-scripts`。可选执行 `npm.cmd link --ignore-scripts`，此后可在其他目录用 `hivanto` 代替 `node bin/hivanto.mjs`。不需要从 npm 注册表下载名为 hivanto 的包。

`doctor` 检查客户端发现情况，不调用模型或校验额度。若未找到客户端，先参见[配置与升级](#配置与升级)。

### 3. 注册桌面客户端

保存工作并完全退出要更新的客户端。DeepSeek 使用「应用 → 退出」，关闭窗口可能仍驻留托盘。在 Hivanto 仓库根目录执行以下命令。

```powershell
node bin/hivanto.mjs init --allow-dir "$projects" --dry-run
node bin/hivanto.mjs init --allow-dir "$projects"
```

首次默认选择检测到的三款客户端中的可用项。只注册指定客户端、收紧范围或限制人数，可以改用下面的命令。

```powershell
node bin/hivanto.mjs init --client codex --client deepseek --allow-dir "$projects" --scope src --scope tests --max-members 3
```

- 每次 `init` 写入 `~/.hivanto/config.json` 并在所选客户端注册名为 `hivanto` 的 MCP。Codex 另装 `$hivanto` 技能，DeepSeek 自动链接 `dsh-hivanto` 侧栏插件并备份被修改的 `cordis.patch.yml`。无需安装两个旧仓库或启动额外服务。
- `--allow-dir` 可以重复传入，首次省略只授权当前目录及其子项目。不要指向磁盘根目录。默认 `--scope .`，默认最多 4 名成员，上限 8。若仅授权部分路径，整仓操作的 `bridge_*` 工具会拒绝访问。切换授权范围内的项目无需重新注册。
- 重新打开客户端，在目标 Git 项目里**新建前台对话**。各客户端可能要求确认工具使用或本机地址访问。启动和续作会请求打开原生侧栏，不会自动弹出系统浏览器。

## 四种运行模式

在任一客户端的项目里新建对话，直接输入一句话。每批单独选择模式，换模式无需改配置或重新注册。以下示例都可加上「打开 Hivanto 工作台，保持可见，完成后核对回执」。

| 这次想怎么做 | 可以直接说 | 实际执行方式 |
| --- | --- | --- |
| 独立 Solo | 用 Hivanto，只用当前对话，独立检查这段逻辑，不创建子智能体。 | 桌面主控自己处理。工作台记录本次进度，Hivanto 不另开模型会话。 |
| 原生 Native | 用 Hivanto 调用当前客户端自带的原生蜂群，派一名子智能体复核 216 + 305，等它回复。 | 默认由当前对话使用内置工具，自动采集事件。需要在临时目录中只做文字讨论时，明确说「使用独立的隔离原生会话」。 |
| 同厂商 Homogeneous | 用 Hivanto，只用多个 Codex，安排两名成员分别修复解析器、写回归测试，不使用其他厂商。 | 在 Codex 对话中，主控、开发、测试和审查都使用 Codex。换成 DeepSeek 或 Antigravity 时，在对应对话里替换名称即可。 |
| 跨厂商 Federated | 用 Hivanto 跨厂商协作，让 DeepSeek 实现空输入处理，Antigravity 写回归测试，主控独立审查。 | 此例从 Codex 启动。也可从另外两端启动，由当前端担任主控，使用其他已登录的客户端执行分工。 |

只用 Codex 时，可以直接说「只用当前对话」「用 Codex 自带的原生蜂群」或「只用多个 Codex」。普通单人请求无需唤起 Hivanto。要让同厂商或跨厂商团队只交流意见，加上「只做文字讨论，不读写仓库」。要限制人数，说「所有下级总共最多 3 名」。厂商和模式冲突时请重新说明意图，当前批次不会自动切换到别的厂商重试。

## 资源与额度

在独立工作台或原生对话的本机侧栏，打开「工作树」旁的「资源」。顶部显示本批次已知的 Token 总量和各厂商占比。展开厂商卡片，可按成员查看累计消耗、输入、缓存、输出、思考以及最近一次会话的上下文余量。

![Hivanto 资源页，DeepSeek 主控和两名成员合计 51,236 Token](docs/resources-v1.7.png)

*图中 Token 取自三方实测。为保护账户信息，余额、套餐、重置时间和额度百分比均为示例。*

| 已登录客户端 | 资源页显示的账户信息 |
| --- | --- |
| Codex | 套餐与实际返回的额度窗口，含可用的 5 小时和每周额度、重置倒计时 |
| DeepSeek Harness | 登录账户的普通钱包、赠送钱包和可用余额，按币种分别显示 |
| Antigravity | 每个模型共享组的 5 小时和每周剩余额度、重置时间 |

- **按任务累计**。每个成员独立计数。暂停续作和新开审查会话保留原消耗，跨厂商移交后，原来的用量留在原厂商下。缓存和思考已经计入总量。Token 占比不能直接换算成费用占比。
- **按会话显示上下文**。压缩上下文可能增加剩余空间，累计消耗仍保留。估算项标有 ≈，没有可信数值时显示缺失。若客户端只上报部分成员，合计只含已知用量。
- **按登录账户查额度**。资源页打开时约每分钟刷新一次，也可点右上角刷新。查看历史批次时，消耗属于所选任务，额度来自当前账户。无需再填写密钥。使用自定义 API 路线时，登录账户余额可能不适用。

[统计口径、真实联调与复测命令](docs/validation-v1.7.md)

## 运行中移交

在启动任务的桌面对话里，等同厂商或跨厂商代码成员开始生成代码。当前只有一个可移交的成员时，直接说其中一句。

> 移交给 Codex

> 移交给 Antigravity

如果多个成员都能移交，可以说「把 M2 移交给 Codex」。上下文无法区分时，主控只需问清成员编号。**移交指令本身就是授权**，Hivanto 不再要求预览或确认。指定厂商可以与主控相同，也可以是本机已配置、原团队没用过的厂商。该厂商将收到任务范围内的代码和上下文，可能产生额外模型费用。

1. Hivanto 先检测接手厂商。检测失败时原成员继续。如果原回合已结束，系统会拒绝过期指令，避免误停下一轮。
2. 系统只关闭指定成员的旧会话，保留成员编号、工作树、提交、依赖和下游任务。新会话使用目标厂商的默认模型，收到原任务、相关代码、上级要求、可用的审查和拒收反馈。
3. 接手者评估现有代码和返工证据，按文件安排 1–8 步。已满足要求的文件**原样保留**，局部问题选择**修改**，缺失或根本错误的实现选择**重写**。未验证的草稿只能作为参考。
4. 有空余名额时，接手者可以把独立步骤交给同厂商子智能体（如 H1）。每个子智能体使用独立会话，只交付分配给它的文件。各步按顺序执行，结果由接手者在原工作树统一提交。其他成员继续工作，集成测试、独立审查和返工照常进行。

**在原面板看进度**　「协作图」显示 H1 的上级和状态。「交付 → 成员交接」会自动更新，例如「保留 1 个文件 → 修改 1 个文件 → 重写 1 个文件（H1）」。无需切换批次或刷新页面。

**限制人数**　启动代码任务时给子智能体预留名额，例如「先安排两名成员，全部下级最多三名」。没有空位时接手者自己完成。若希望禁止新增下级，可在启动时明确指定 `nested=false`。新会话可能产生额外模型费用。[查看两轮真实移交与侧栏验证](docs/validation-v1.6.1.md)

原成员已经传回的文件片段会在上下文容量允许时作为未验证草稿交给新成员，未发送的内容和私有推理无法恢复。旧回复不会直接落盘。若接手失败，已经完成的步骤会保存在本机检查点中，可在原批次续作。

运行中移交适用于 Hivanto 正在调度的代码生成和返工回合。主控规划、原生咨询、等待依赖、Git 提交、集成和审查不接受此操作。独立模式、客户端原生蜂群、文字讨论和 Bridge 任务树不适用。已暂停或失败的批次仍使用[断点续作和换人流程](docs/validation-v1.5.md)。[接口与验证说明](docs/validation-v1.6.md)

### 真实移交回放与 H1 的创建

这六张截图来自两轮真实模型测试的工作台历史回放。每列从上往下看，分别是第 9、11、16 个事件。点击图片可查看原图。

| 阶段 | DeepSeek → Codex · 批次 `c028e5b6` | DeepSeek → Antigravity · 批次 `995ee5e1` |
| --- | --- | --- |
| ① 移交前 | [![Codex ① 移交前，M1 由DeepSeek 负责开发](docs/handoff-v161-codex-before.png)](docs/handoff-v161-codex-before.png) | [![Antigravity ① 移交前，M1 由DeepSeek 负责开发](docs/handoff-v161-antigravity-before.png)](docs/handoff-v161-antigravity-before.png) |
| ② 接手后 | [![Codex ② 接手后，M1 由Codex 接手原工作树，M2 继续测试](docs/handoff-v161-codex-after.png)](docs/handoff-v161-codex-after.png) | [![Antigravity ② 接手后，M1 由Antigravity 接手原工作树，M2 继续测试](docs/handoff-v161-antigravity-after.png)](docs/handoff-v161-antigravity-after.png) |
| ③ 创建 H1 | [![Codex ③ 创建 H1，M1 由Codex 向 H1 委派重写任务](docs/handoff-v161-codex-child.png)](docs/handoff-v161-codex-child.png) | [![Antigravity ③ 创建 H1，M1 由Antigravity 向 H1 委派重写任务](docs/handoff-v161-antigravity-child.png)](docs/handoff-v161-antigravity-child.png) |

先看 **M1 · 开发**，移交后厂商变了，成员编号和批次保持不变。再看第三行的绿色虚线 **M1 → H1**。两轮中，接手者都保留了正确的身份模块，补全颜色库，并创建独立的 H1 子智能体重写亮度算法。右侧详情显示 H1 收到的委派和开始执行的时间。

两轮的 **M2 · 测试** 都沿用原会话。Codex 接手后通过 35 项测试，Antigravity 接手后经一次审查返工，通过 20 项测试。[查看任务分工和验收记录](docs/validation-v1.6.1.md)

## 执行中调整分工

> 使用 Hivanto 跨厂商开发，启用动态重规划。为任务列表新增按依赖分层排序及回归测试。先探索仓库，最多四名成员。首轮交付后根据实际复杂度决定是否拆出单独的兼容性任务，测试和审查通过后合入专用分支。

1. 同厂商或跨厂商代码任务由当前主控确定初始分工，或由同厂商的独立会话规划。自动规划默认开启动态调整。显式提供任务和测试清单时默认固定，要允许修改就明确说「启用动态重规划」。要求保持原计划可说「固定分工」。
2. 每批就绪成员并行工作。该批交付后，或审查退回时，负责规划的主控根据交付内容、剩余任务和审查意见判断是否调整。最多评估四次，其中一次为审查退回预留。可能使用额外模型额度。
3. 可拆分或合并尚未派发的工作，调整人员、厂商、文件归属和依赖。已经执行的成员不会被强行中断或撤销成果。已提交成员只在返工时细化任务和依赖。新方案必须通过人数、厂商、文件边界、测试及无环校验，校验失败时沿用原计划。
4. 「工作树 → 本次任务」可切换各版依赖图。箭头从前置指向下游，层数表示最长依赖链包含的任务数。切换图版本不会回滚真实 Git 状态。「交付」显示调整记录和验收结果。在 `swarm_status` 中，`assessments` 是评估次数，`revisions` 是实际变更。

在原生模式中，任务决策仍由当前客户端负责。Hivanto 根据指定数量预留工作树并观察实际派发。独立模式不创建成员。

## 嵌套蜂群与消息

在 Codex 的项目对话中可以直接这样说。

> 用 Hivanto 跨厂商嵌套开发。Antigravity 负责实现树节点统计，并把测试委派给 DeepSeek。DeepSeek 等实现交付后写回归测试，先请一名自带的原生子智能体检查空树边界。最多三名下级。主控运行测试、审查并合入专用分支。打开工作台。

- **分工与依赖**。上级向下级发出交付要求，收到提交后核对。依赖决定何时可以开始写代码。开发与测试成员使用独立工作树，原生咨询成员只给建议。总人数上限包含所有下级，不含主控。注册默认 4 名，最高 8 名。
- **查看通信**。顶部成员栏可跨标签页查看主控、M1、M2 等成员的厂商和状态。点成员看详情，点 `M2 → M3` 筛选此方向，点树旁计数查看双方消息。拖动时间轴回放同一时刻的成员状态与消息。工作树和交付保留最新快照。
- **公告板**。Antigravity 通过 `post_message` 向蜂群公告板发言时，顶部会出现「公告板」计数。每次成功的发言记一次消息，单独筛选，不假定哪些成员已阅读。没有明确收件人时不会增加成员直达消息数。
- **可见范围**。启动原生模式后，Hivanto 在本机查找该批次的工具回执，按父子关系跟踪成员，仅展示经过确认的方向、次数、状态和事件类别。不会把原生消息正文、内部推理或私有会话号复制到事件流。独立于本批次的蜂群不会加入图中。原生客户端仍按其自身规则保存对话。
- **原生能力**。Codex 使用本地会话日志，DeepSeek 使用 v4 会话记录和投递通知，Antigravity 使用原生工具、成员状态和完成回执。负责打开面板的浏览器助手不计入开发成员。明确的成员交付声明单独标注。仅有等待、空闲或主控结束时，缺少结束证据的成员保留「未确认」。无法确定收发双方时不画连线。
- **限制和排查**。原生嵌套要求宿主支持继续派发并公开上下级。当前对话的人数限制由主控遵守，Hivanto 发现超限后停止采集，不能撤销宿主已经启动的操作。未找到对应的启动回执时约 90 秒后报告失败，请检查注册、客户端版本和本地记录是否可用。不会自动改为额外计费的隔离会话。

[查看 Codex 原生嵌套图](docs/hivanto-native.png) · [主控调用参数和事件说明](host/README.md#模式与嵌套参数) · [12 个真实桌面批次](docs/validation-v1.1.md)

## 第一次协作

先检查当前对话识别到的仓库和成员。

> 用 Hivanto 的 swarm_explore 报告当前 Git 仓库、基线、可用成员和人数上限，不开发、不改文件。

确认目录后可以直接说明目标。

> 用 Hivanto 启动蜂群，探索当前仓库，为解析器增加空输入处理和回归测试。最多两名成员，分别实现和测试。自动打开原生工作台，测试、独立审查并合入专用分支后报告提交号。

**三端的操作相同，当前客户端担任主控。** 主控可以自主规划依赖图，也可以按你的指示分工。无需手写 task.json。测试或审查未通过时可以退回成员返工。通过后只更新本地 `swarm/…` 专用分支，原分支与远端保持不变。合入自己的主分支前请核对差异。

| 需求 | 在新对话中说 |
| --- | --- |
| 查进度 | 用 Hivanto 的 swarm_status 核对当前批次、测试和审查结果。 |
| 重开面板 | 用 Hivanto 的 swarm_panel side 重新打开原生工作台，不要再派发。 |
| 代码断点续作 | 用 Hivanto 确认暂停原因，然后用 swarm_resume 从该代码批次的检查点继续。 |
| 排查交付失败 | 用 Hivanto 核对拒收码、失败测试编号和待提交成员。区分成员测试、独立验收和样本核验，先不要重试。 |
| 只预览换人 | 用 Hivanto 预览把该批次待交付的 M3 换成 Codex。列出保留的提交、团队变化与可能费用，等我确认后再续作。 |
| 原 Bridge 任务树 | 用 Hivanto 的 bridge_status 检查当前项目，再由 bridge_start 派发两个只读任务，使用 bridge_panel 查看。 |

Codex 也可单独输入 `$hivanto` 检查连接。Codex 与 Antigravity 需要主控调用内置浏览器，隐藏对话可能排队。DeepSeek 插件仅响应前台会话新增的 Hivanto 工具结果。页面通过 SSE 和定期刷新同步，`swarm_status.panel` 返回最后一次可见的实时渲染回执。关闭面板不等于取消任务。

## 查看 Git 工作树

![工作树标签显示 Codex 主控下 DeepSeek 和 Antigravity 的分支及合并提交](docs/hivanto-worktrees.png)

四种模式都保留「工作树」，即使没有独立成员也可以打开。选择「当前仓库」查看实时清单，展示匿名编号、短 HEAD、当前目录、分离、锁定和可清理状态。侧栏按约五秒的间隔更新清单，隐藏其他分支名和绝对路径。选择「本次任务」查看该批的交付快照。没有分配树的任务会说明原因。历史回放中的仓库清单反映当前登记状态。

**跟踪一次开发**。在协作图、消息和工作流旁选择「工作树」，查看基线、各成员分支、候选集成和目标分支。点击节点查看 HEAD、文件数、提交次数和依赖，成员可以跳转到工作流。出现返工时每次候选集成分开展示。「交付」列出测试和审查结果。时间轴回放不会改写工作树与交付的最新快照。原生侧栏隐藏本机绝对路径和其他仓库分支。纯文字任务和兼容 Bridge 任务树没有代码交付快照。

**查看整个仓库**。下面以当前仓库为例，把 `$repo` 换成想检查的本机项目。前两条命令只读 Git，最后一条启动独立工作台。

```powershell
$repo = (Get-Location).Path
node bin/hivanto.mjs worktrees --root "$repo"
node bin/hivanto.mjs worktrees --root "$repo" --format tsv
node bin/hivanto.mjs start --root "$repo"
```

在独立工作台打开终端输出的私有本机地址。展开「仓库工作树」按分支、目录名或短提交筛选，查看分离 HEAD、锁定、可清理和裸仓库标志。展开时每 5 秒重新读取 Git，也可手动刷新。界面不执行清理。CLI 的 JSON 和 TSV 包含完整路径，分享前自行检查。Ctrl+C 停止服务。

在「任务记录」里选择带「桌面」前缀的批次，可集中回放该项目在三个客户端中创建的 v1.1 及后续版本任务。此视图只读，保留成员、消息方向、工作树及交付状态。继续代码任务请回到原主控的项目对话。独立工作台也提供四种模式的文字任务选择器，独立模式会调用所选主控一次。若指定自定义 `SWARM_DB`，只显示该数据库的记录。

### 管理和恢复工作树

从 v1.4.0 起，代码交付和 Bridge 任务在 `~/.hivanto/worktrees/<项目名-路径摘要>/<工作树 ID>` 创建目录。设置了 `HIVANTO_HOME` 时，从该目录下的 `worktrees` 读取。同名仓库按真实路径区分。工作树登记保存在项目对应的 `worktrees.sqlite` 中，请保留它和 Git 分支。

| 任务状态 | 目录如何处理 |
|---|---|
| 代码交付成功 | 回收本批干净的成员、历次候选和集成工作树。保留所有 `swarm/<ID>` 分支和提交。 |
| 交付失败或取消 | 默认保留 7 天。之后在同一项目的后续交付结束时，每次最多检查 8 棵过期树。 |
| 运行或暂停 | 运行中禁止清理。暂停时保留，只有明确指定 ID 才能手动清理。 |
| 普通 Bridge 任务 | 保留交接和编辑现场。整组任务结束后可手动清理。 |
| 原生蜂群、旧版同级目录及用户自行创建的树 | 继续由用户管理，不纳入回收。 |

清理前会核对路径、Git 登记、仓库和分支。遇到锁定、未完成的 Git 操作、暂存或未暂存修改、未跟踪或被忽略的文件等情况会跳过。清理只调用非强制的 `git worktree remove`。请勿在清理时同时往工作树写文件。

在 Hivanto 安装目录执行下列命令。将 `$repo` 指向目标仓库根目录，将示例 ID 换成 `managed` 列出的 12 位编号。

```powershell
node bin/hivanto.mjs worktrees managed --root "$repo"
node bin/hivanto.mjs worktrees clean --root "$repo" --dry-run
node bin/hivanto.mjs worktrees clean --root "$repo" --id 0123456789ab
node bin/hivanto.mjs worktrees restore 0123456789ab --root "$repo"
```

省略 `--id` 的手动清理会检查所有非运行、非暂停的受管树，包括未满 7 天的失败任务。预演返回 `would-remove` 或 `skipped`。实际清理后，`managed` 中的 `removed` 表示目录已回收。手动恢复使用该分支当前指向的提交。任务续作会自动重建已回收的目录，并要求分支仍指向检查点记录的提交。分支已移动、目录被占用或校验未通过时，先检查 `git worktree list` 和 `git log`。

## 命令速查

| 命令（以下省略 `node bin/hivanto.mjs`） | 用途 |
| --- | --- |
| `config`、`doctor`、`init` | 查看配置、检查环境、应用注册 |
| `start --lead deepseek` | 启动联合工作台，选择模型与思考强度，支持本地 Qwen 等兼容服务 |
| `chat codex --root DIR` | 临时启动客户端，可换为 deepseek 或 antigravity。临时 Web 或 CLI 对话的显示能力取决于宿主。 |
| `start --code PLAN DIR`、`code --apply PLAN DIR` | 使用已有计划，在界面确认或直接执行 |
| `code --resume ID` | 继续独立模式中的代码任务 |
| `bridge doctor`、`bridge demo`、`bridge serve` | 使用原 Bridge 诊断、演示和任务控制台 |
| `mcp codex --root DIR` | 运行统一 stdio 服务，供自定义 MCP 客户端连接 |

[协作、模型与交付](host/README.md) · [Bridge 兼容模式](bridge/README.md) · [Codex 原生技能](docs/guide.md) · [旧版指标工具](docs/metrics.md)

## 配置与升级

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

可用 `SWARM_DSH_BIN` 指定 DeepSeek CLI 的 lib/bin.js，`SWARM_BRIDGE_CONFIG` 指向[额外 ACP 配置](bridge/examples/config.json)，`SWARM_PYTHON` 和 `SWARM_CARGO` 指向测试程序。现有进程环境变量优先。只使用可信的绝对路径，不要在公开仓库中保存凭据。

- 手工修改 clients、allowDirs、scope、maxMembers、autoOpen 后重新运行 `init`。重复执行沿用未指定的配置，传入列表会替换该项。省略旧客户端不会自动卸载对应注册。`--no-open` 关闭自动打开，`--open` 重新启用。
- 从旧版迁移时可保留旧服务。对话中明确说「用 Hivanto」，避免同时派发。统一 CLI 固定使用仓库内置的 Bridge，忽略旧版 SWARM_BRIDGE_HOME。两个旧仓库的 SQLite 记录和已创建工作树不会自动搬迁。新任务保存在 Hivanto 的 `.swarm-local/`。该目录包含明文数据，不要上传。
- 从 v1.0 或 v1.1 首次升级，先等任务结束并完全退出客户端。在安装仓库的干净 `main` 上依次执行 `git pull --ff-only`、`npm.cmd ci --ignore-scripts`、`node bin/hivanto.mjs init`，重启客户端并新建对话。从 v1.2 可直接使用下方更新命令。v1.8.0 注册使用 `--schema 1.8`，统一服务共 15 个工具。若看不到 `swarm_context`、`swarm_handoff`、补交或验收参数，请刷新注册并重启客户端。若主控仍要求手动回报原生事件，检查旧进程和注册路径。移动安装目录或 Node 后也要重新注册。卸载说明见[原生对话](host/README.md#原生对话)。

## 检查更新与自动更新

独立工作台展开「版本与更新」即可检查 GitHub 正式版和切换自动更新。在 Hivanto 安装目录也可以分别执行以下命令。

```powershell
node bin/hivanto.mjs check-update      # 查询版本，不安装
node bin/hivanto.mjs update            # 立即检查并升级
node bin/hivanto.mjs update --auto on  # 开启自动更新
node bin/hivanto.mjs update --auto off # 关闭自动更新
```

- 上述命令都支持 `--json`。已执行 `npm link` 时可以直接使用 `hivanto check-update` 等命令。自动更新默认关闭，设置保存在 `~/.hivanto/update.json`，仅对启用时的安装目录生效。
- **检查时机**。开启后，DeepSeek Harness、Antigravity 和 Codex 启动已注册的 Hivanto MCP 时，后台检查 GitHub 最新正式版。部分客户端在首次使用工具时才启动 MCP。三端共享同一安装目录，60 秒内的重复启动共用检查结果。保持连接时每天复查，也可通过 `start`、`chat` 或正式 `init` 触发到期检查。`init --dry-run` 不触发升级。
- **等待空闲**。空闲的新版 MCP 不会阻止安装。运行中的任务、Bridge 等待审查、独立工作台和旧版常驻进程可能占用安装目录。遇到占用时先等待约 30 秒再尝试，任务继续运行。后台检查中断后会重试。网络或安装失败约 10 分钟后重试。
- **安装与保护**。需要官方 Git 克隆、干净的 `main`、可快进的提交、GitHub 与 npm 网络连接。安装器核对标签和提交，按锁文件在临时目录准备依赖，禁用安装脚本。实际替换前再次检查占用、开关和仓库状态，不覆盖未提交修改、历史任务和工作树。
- **注册与界面**。升级后按已保存的客户端和授权刷新 MCP 注册、Codex 技能及 DeepSeek 插件链接。刷新失败会单独重试，可手动运行 `node bin/hivanto.mjs init`。可见的本机侧栏会在原地址自动加载新版。内嵌 MCP 卡片会更新状态，已缓存的卡片可重新打开。客户端缓存的工具定义、插件代码和旧进程可能仍需完全退出并重启。
- **在哪里查看**。工作台标题下显示本机 Hivanto 版本、检查结果和自动更新开关。独立工作台的「版本与更新」支持主动检查和切换开关。通过 `swarm_status` 也可读取 `update.current`、`update.latest`、`update.auto` 和 `update.label`。此功能只更新 Hivanto，不会升级三款客户端本身。

<details>
<summary>查看 v1.3.2 桌面状态栏和三端验收结果</summary>

![DeepSeek 原生侧栏显示 v1.3.2、本机版本较新和自动更新已开启](docs/hivanto-v132-updates.png)

图为 DeepSeek 桌面批次 `cf56e8ff` 的脱敏回放。验收时 GitHub 最新正式版仍为 v1.3.1，因此显示「本机版本较新」。[三端实测及自动升级验证](docs/validation-v1.3.2.md)

</details>

## 使用边界与验证

真实开发会消耗模型额度，授权范围内的代码会发送给所选厂商。工作树隔离代码改动，无法隔离任意构建脚本的系统权限。仅在可信工程与隔离环境运行生成的测试。本机地址携带临时访问凭据，请勿外传。

```powershell
npm.cmd test
python -B -m unittest discover -s tests -p 'test_*.py'
$env:CHROMIUM_EXECUTABLE = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:ui
node bridge/scripts/check-ui.js
```

执行测试需要完整开发依赖。要启用需要真实 Python 和 Rust 工具链的 Bridge 测试，先设置 `$env:SWARM_TEST_LANGUAGES = '1'`。详见 [v1.8.0 对话与批次继承](docs/validation-v1.8.md)、[v1.7.0 资源统计](docs/validation-v1.7.md)、[v1.6.1 自动评估与子智能体](docs/validation-v1.6.1.md)、[v1.6.0 运行中移交](docs/validation-v1.6.md)、[v1.5.0 交付验收与续作](docs/validation-v1.5.md)、[v1.3 动态编排与工作树实测](docs/validation-v1.3.md)、[v1.2 原生采集与更新验收](docs/validation-v1.2.md)、[v1.1 桌面验收](docs/validation-v1.1.md) 与 [v1.0 安装和工作树验收](docs/validation-v1.0.md)。
