# Hivanto

在 **DeepSeek Harness、Antigravity 或 Codex** 的项目对话里，直接说这次想自己做、用客户端自带的子智能体，还是组织同厂商或跨厂商团队。工作台显示每个可见成员、上下级、消息方向和 Git 工作树。Hivanto 整合了 Swarm Workstation 和 Swarm Bridge，共用一个 CLI、一份用户配置和一个 MCP 服务。

[新机器安装](#新机器安装) · [四种运行模式](#四种运行模式) · [嵌套蜂群](#嵌套蜂群与消息) · [工作树](#查看-git-工作树) · [高级配置](host/README.md) · [Bridge 任务树](bridge/README.md) · [三端实测](docs/validation-v1.1.md)

![Antigravity 主控，DeepSeek 开发，Codex 测试并委派原生子智能体，页面显示四层节点和六条消息](docs/hivanto-nested.png)

*v1.1.0 实测批次 `534de3ce`。Antigravity → DeepSeek → Codex → Codex 原生子智能体。点击任一消息计数就能查看对应的通信。*

## 新机器安装

以下流程已在 Windows 桌面环境验证。命令以 PowerShell 为例。在 macOS 和 Linux 上使用 `npm` 替换 `npm.cmd` 并按实际位置指定可执行文件，三款桌面应用在这些系统上的集成尚未完整验证。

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
npm.cmd ci --ignore-scripts
node bin/hivanto.mjs doctor
```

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
| 原生 Native | 用 Hivanto 调用当前客户端自带的原生蜂群，派一名子智能体复核 216 + 305，等它回复。 | 默认由同客户端的独立原生会话处理只读文字任务。需要当前对话直接派发时明确说「由当前对话直接调用原生工具，并向 Hivanto 回报事件」。 |
| 同厂商 Homogeneous | 用 Hivanto，只用多个 Codex，安排两名成员分别修复解析器、写回归测试，不使用其他厂商。 | 在 Codex 对话中，主控、开发、测试和审查都使用 Codex。换成 DeepSeek 或 Antigravity 时，在对应对话里替换名称即可。 |
| 跨厂商 Federated | 用 Hivanto 跨厂商协作，让 DeepSeek 实现空输入处理，Antigravity 写回归测试，主控独立审查。 | 此例从 Codex 启动。也可从另外两端启动，由当前端担任主控，使用其他已登录的客户端执行分工。 |

只用 Codex 时，可以直接说「只用当前对话」「用 Codex 自带的原生蜂群」或「只用多个 Codex」。普通单人请求无需唤起 Hivanto。要让同厂商或跨厂商团队只交流意见，加上「只做文字讨论，不读写仓库」。要限制人数，说「所有下级总共最多 3 名」。厂商和模式冲突时请重新说明意图，当前批次不会自动切换到别的厂商重试。

## 嵌套蜂群与消息

在 Codex 的项目对话中可以直接这样说。

> 用 Hivanto 跨厂商嵌套开发。Antigravity 负责实现树节点统计，并把测试委派给 DeepSeek。DeepSeek 等实现交付后写回归测试，先请一名自带的原生子智能体检查空树边界。最多三名下级。主控运行测试、审查并合入专用分支。打开工作台。

- **分工与依赖**。上级向下级发出交付要求，收到提交后核对。依赖决定何时可以开始写代码。开发与测试成员使用独立工作树，原生咨询成员只给建议。总人数上限包含所有下级，不含主控。注册默认 4 名，最高 8 名。
- **查看通信**。顶部成员栏可跨标签页查看主控、M1、M2 等成员的厂商和状态。点成员看详情，点 `M2 → M3` 筛选此方向，点树旁计数查看双方消息。拖动时间轴回放同一时刻的成员状态与消息。工作树和交付保留最新快照。
- **公告板**。Antigravity 通过 `post_message` 向蜂群公告板发言时，顶部会出现「公告板」计数。每次成功的发言记一次消息，单独筛选，不假定哪些成员已阅读。没有明确收件人时不会增加成员直达消息数。
- **可见范围**。侧栏展示 Hivanto 调度摘要、原生工具公开的事件或当前对话主动回报的事件。三者有来源标识。未公开结束状态的成员标为「未确认」，无法确认来源或收件人的事件不画成消息连线。无法自动观察在 Hivanto 外另行启动的私有蜂群。侧栏省略对话原文、内部推理、源码及访问地址。
- **原生能力**。Codex 通过 app-server，Antigravity 通过 ACP 的 `/swarm`，DeepSeek 通过支持 `subagent` 的 ACP 客户端。原生嵌套取决于客户端是否支持继续委派并公开父子关系。能力不足时可主动选择同厂商编排。独立原生会话的实际人数受客户端支持限制，观察到超限时 Hivanto 会停止本次执行。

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
| 原 Bridge 任务树 | 用 Hivanto 的 bridge_status 检查当前项目，再由 bridge_start 派发两个只读任务，使用 bridge_panel 查看。 |

Codex 也可单独输入 `$hivanto` 检查连接。Codex 与 Antigravity 需要主控调用内置浏览器，隐藏对话可能排队。DeepSeek 插件仅响应前台会话新增的 Hivanto 工具结果。页面通过 SSE 和定期刷新同步，`swarm_status.panel` 返回最后一次可见的实时渲染回执。关闭面板不等于取消任务。

## 查看 Git 工作树

![工作树标签显示 Codex 主控下 DeepSeek 和 Antigravity 的分支及合并提交](docs/hivanto-worktrees.png)

**跟踪一次开发**。在协作图、消息和工作流旁选择「工作树」，查看基线、各成员分支、候选集成和目标分支。点击节点查看 HEAD、文件数、提交次数和依赖，成员可以跳转到工作流。出现返工时每次候选集成分开展示。「交付」列出测试和审查结果。时间轴回放不会改写工作树与交付的最新快照。原生侧栏隐藏本机绝对路径和其他仓库分支。纯文字任务和兼容 Bridge 任务树没有代码交付快照。

**查看整个仓库**。下面以当前仓库为例，把 `$repo` 换成想检查的本机项目。前两条命令只读 Git，最后一条启动独立工作台。

```powershell
$repo = (Get-Location).Path
node bin/hivanto.mjs worktrees --root "$repo"
node bin/hivanto.mjs worktrees --root "$repo" --format tsv
node bin/hivanto.mjs start --root "$repo"
```

在独立工作台打开终端输出的私有本机地址。展开「仓库工作树」按分支、目录名或短提交筛选，查看分离 HEAD、锁定、可清理和裸仓库标志。展开时每 5 秒重新读取 Git，也可手动刷新。界面不执行清理。CLI 的 JSON 和 TSV 包含完整路径，分享前自行检查。Ctrl+C 停止服务。

在「任务记录」里选择带「桌面」前缀的批次，可集中回放该项目在三个客户端中创建的 v1.1 任务。此视图只读，保留成员、消息方向、工作树及交付状态。继续代码任务请回到原主控的项目对话。独立工作台也提供四种模式的文字任务选择器，独立模式会调用所选主控一次。若指定自定义 `SWARM_DB`，只显示该数据库的记录。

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
- 从 v1.0 升级时先等待任务结束并退出客户端，回到 Hivanto 根目录，依次执行 `git pull --ff-only`、`npm.cmd ci --ignore-scripts`、`node bin/hivanto.mjs init`。重启并新建对话。v1.1 的注册参数包含 `--schema 1.1`，工具清单新增 `swarm_observe`。看不到它时请检查是否仍在旧连接中。安装路径或 Node 路径变化后也需重新注册。卸载说明见[原生对话](host/README.md#原生对话)。

## 使用边界与验证

真实开发会消耗模型额度，授权范围内的代码会发送给所选厂商。工作树隔离代码改动，无法隔离任意构建脚本的系统权限。仅在可信工程与隔离环境运行生成的测试。本机地址携带临时访问凭据，请勿外传。

```powershell
npm.cmd test
python -B -m unittest discover -s tests -p 'test_*.py'
$env:CHROMIUM_EXECUTABLE = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:ui
node bridge/scripts/check-ui.js
```

执行测试需要完整开发依赖。要启用需要真实 Python 和 Rust 工具链的 Bridge 测试，先设置 `$env:SWARM_TEST_LANGUAGES = '1'`。详见 [v1.1 桌面验收](docs/validation-v1.1.md) 与 [v1.0 安装和工作树验收](docs/validation-v1.0.md)。
