[Hivantoji 首页](../../README.md) / [功能指南](../../README.md#功能指南)

# 新机器安装

> **从 v2.3.1 或更早版本升级**　旧版更新器无法跟随仓库重定向。请等任务结束，退出客户端，从[新版发布页](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.0)安装 Hivantoji。请保留原数据目录。新版默认使用 `~/.hivantoji`，如需沿用原空间，请在安装前把环境变量 `HIVANTOJI_HOME` 设为原数据目录的绝对路径。重启客户端并确认新版 MCP 连接正常后，再移除旧条目。

**简体中文** · [English](install.en.md)

以下流程已在 Windows 桌面环境验证。命令以 PowerShell 为例。在 macOS 和 Linux 上使用 `npm` 替换 `npm.cmd` 并按实际位置指定可执行文件，三款桌面应用在这些系统上的集成尚未完整验证。

## 用 AI 对话安装

```text
请检查本机是否有 Git、Node.js 22.16+、npm，把 https://github.com/Peacefuldoge/hivantoji.git
克隆到用户目录下独立的 Hivantoji 文件夹。已有安装先核对来源并保留原配置、授权和本地改动。
在安装目录运行 node bin/hivantoji.mjs setup --dry-run 和 node bin/hivantoji.mjs setup。
不要添加任何项目或目录授权。请汇报版本、客户端注册状态以及需要我完成的登录或重启步骤。
```

Windows 也可以下载 [Hivantoji-Setup.exe](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.0/Hivantoji-Setup.exe)，双击后点 **一键安装**。安装器未签名，需要联网。安装时不选择项目。安装后从开始菜单打开 Hivantoji，或直接点 **打开首页**。

## 1. 准备环境

- 安装 Git、Node.js **22.16 或以上**（本次使用 26.14.0）和随附的 npm。Git 需支持 `worktree list --porcelain -z` 和目标仓库的对象格式。
- 仅代码协作需要使用已有提交的 Git 仓库，确认 `git config user.name` 和 `git config user.email` 已配置，仓库和工作树所在目录可写。
- 独立、原生和同厂商模式只需一款对应的客户端。跨厂商代码任务至少需要两款已登录的客户端。复现三方协作时请装齐下表三款。单纯查看 Git 工作树无需模型账户。

| 客户端 | 准备工作 |
| --- | --- |
| Codex | 安装桌面端和支持 MCP、app-server 的 CLI，运行 `codex login`，打开桌面应用一次以生成模型缓存。 |
| Antigravity | 安装桌面端和支持 ACP、MCP 的 [Antigravity CLI](https://antigravity.google/docs/getting-started/?platform=windows)，运行 `agy login`。仅安装桌面端时可能缺少 CLI。可以将可信的 `agy.exe` 放在 PATH 或 `$HOME\.hivantoji\bin`，也可用 `SWARM_AGY` 指定绝对路径。 |
| DeepSeek Harness | 先运行桌面端并登录，生成 desktop 配置。需要支持 ACP 和 `dsh plugin --profile desktop` 的版本，实测 0.4.0-rc.2。 |
| WorkBuddy | 安装 WorkBuddy 桌面端即可作为主控注册到 `~/.workbuddy/mcp.json`；如需作为 ACP 协作成员被调度，运行 `npm install -g @tencent-ai/codebuddy-code` 安装官方 CLI 并执行 `codebuddy` 登录（`/login`），也可用 `SWARM_WORKBUDDY` 指定绝对路径。 |
| Claude Code | 安装并登录 Claude Code CLI，原生安装和 npm 安装均可。若程序不在 PATH 中，可用 `SWARM_CLAUDE` 指定可执行文件路径。自定义配置目录使用 `CLAUDE_CONFIG_DIR`。权限与限制见[说明](../v2.8.md#claude-code)。 |
| Kimi Code | 安装并登录 Kimi Code CLI。若程序不在 PATH 中，可用 `SWARM_KIMI` 指定可执行文件路径。 |
| OpenCode | 安装 OpenCode 并配置模型。可用 `SWARM_OPENCODE` 指定可执行文件路径。 |
| 本机模型 | 启动支持 Chat Completions 的 vLLM 或 Ollama 服务。在总控选择本机模型，详见[模型配置](../v2.8.md#vllm-与-qwen4)。 |

运行 Python 工程的测试还需 Python 3.10+ 和 unittest。Rust 工程需 Cargo、Rust 编译器、系统链接器及已缓存的依赖。普通启动无需安装 Python、Rust、Chromium 或独立数据库。

## 2. 克隆并安装

在可信目录长期保留这个仓库。以下例子把 Hivantoji 安装在 `$HOME\Work` 下。安装完成后再选择项目。

```powershell
$projects = Join-Path $HOME 'Work'
New-Item -ItemType Directory -Path $projects -Force | Out-Null
Set-Location $projects
git clone https://github.com/Peacefuldoge/hivantoji.git
Set-Location hivantoji
npm.cmd ci --ignore-scripts
node bin/hivantoji.mjs doctor
```

保留本地 `main` 分支，便于后续自动更新。已有安装可直接[检查更新](updates.md#检查更新与自动更新)。

一次安装会同时解析根项目和 `bridge/` 工作区的依赖。只运行产品可改用 `npm.cmd ci --omit=dev --ignore-scripts`。可选执行 `npm.cmd link --ignore-scripts`，此后可在其他目录用 `hivantoji` 代替 `node bin/hivantoji.mjs`。不需要从 npm 注册表下载名为 hivantoji 的包。

`doctor` 检查客户端发现情况，不调用模型或校验额度。若未找到客户端，先参见[配置与升级](settings.md#配置与升级)。

## 3. 注册桌面客户端

在 Hivantoji 安装目录运行以下命令。首次安装默认不授权任何目录，重复运行保留已有设置。未发现客户端时可稍后安装客户端并再次运行 `setup`。依赖损坏时可加 `--repair`。

```powershell
node bin/hivantoji.mjs setup --dry-run
node bin/hivantoji.mjs setup
```

## 4. 添加项目

在首页新建空间、打开普通文件夹或导入已有提交的 Git 仓库。打开文件夹或导入仓库时需要确认授权。也可以在安装目录直接运行下列命令，每行都是一个独立操作。命令行传入的路径视为明确授权，请使用可信的绝对路径。

```powershell
node bin/hivantoji.mjs space create
node bin/hivantoji.mjs space list
node bin/hivantoji.mjs project open "D:\Work\Notes"
node bin/hivantoji.mjs project import "D:\Work\MyRepo"
node bin/hivantoji.mjs project list
node bin/hivantoji.mjs project remove "D:\Work\Notes"
```

- **新建空间** 在 `~/.hivantoji/spaces` 中创建空白目录并打开浏览器。新空间和普通文件夹可用于讨论、监控和手机只读查看。
- **最近使用** 提供重命名、归档和恢复。归档保留授权。旧版 `project new` 命令仍可创建普通文件夹项目。[统一空间说明](../free-spaces.md)
- **启用 Git** 需要先打开普通文件夹，再选择最近项目并确认。等效命令为 `node bin/hivantoji.mjs project init-git "D:\Work\Notes" --confirm`。不会自动暂存或提交。请自行选择文件并提交后再使用工作树和代码审阅。
- **移除授权** 会从最近项目中移除该项，并阻止后续通过该授权发起的 MCP 调用。不会删除文件、停止已运行的服务或取消独立的 `--allow-dir` 授权。项目列表保存在 `~/.hivantoji/projects.sqlite`，自定义 `HIVANTOJI_HOME` 时使用该目录。
- 旧命令 `setup --root DIR` 仍可用于显式添加有提交的仓库。以下为可选的高级配置示例。

```powershell
$project = "D:\Work\MyRepo"
node bin/hivantoji.mjs init --client codex --client deepseek --allow-dir "$project" --scope src --scope tests --max-members 3
```

- 每次 `init` 写入 `~/.hivantoji/config.json` 并在所选客户端注册名为 `hivantoji` 的 MCP。Codex 另装 `$hivantoji` 技能，DeepSeek 自动链接 `dsh-hivantoji` 侧栏插件并备份被修改的 `cordis.patch.yml`。无需安装两个旧仓库或启动额外服务。
- `--allow-dir` 可以重复传入，首次省略不授权任何目录。不要指向磁盘根目录。默认 `--scope .`，默认最多 4 名成员，上限 8。若仅授权部分路径，整仓操作的 `bridge_*` 工具会拒绝访问。切换授权范围内的项目无需重新注册。
- 重新打开客户端，在目标 Git 项目里**新建前台对话**。各客户端可能要求确认工具使用或本机地址访问。启动和续作会请求打开原生侧栏，不会自动弹出系统浏览器。

---

[返回功能指南](../../README.md#功能指南) · [四种运行模式](modes.md)
