[Hivanto 首页](../../README.md) / [功能指南](../../README.md#功能指南)

# 新机器安装

**简体中文** · [English](install.en.md)

以下流程已在 Windows 桌面环境验证。命令以 PowerShell 为例。在 macOS 和 Linux 上使用 `npm` 替换 `npm.cmd` 并按实际位置指定可执行文件，三款桌面应用在这些系统上的集成尚未完整验证。

## 用 AI 对话安装

打开你要使用 Hivanto 的 Git 项目，在有本机终端和文件操作权限的 AI 编程客户端里粘贴下面整段话。这里的“当前项目”指你正在开发的仓库。安装目录要放在它外面。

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

Windows PowerShell 遇到脚本执行限制时使用 `npm.cmd`。若只使用一个客户端，在上面指明名称，并要求给两次 `init` 都加上对应的 `--client codex`、`--client deepseek` 或 `--client antigravity`。不想自动安装新版本时，将 `--auto on` 改成 `--auto off`。首次注册后完全退出并重启对应客户端，在原项目新对话中按[第一次协作](first-task.md#第一次协作)验证。

## 1. 准备环境

- 安装 Git、Node.js **22.16 或以上**（本次使用 26.14.0）和随附的 npm。Git 需支持 `worktree list --porcelain -z` 和目标仓库的对象格式。
- 使用已有提交的 Git 仓库，确认 `git config user.name` 和 `git config user.email` 已配置，仓库和工作树所在目录可写。
- 独立、原生和同厂商模式只需一款对应的客户端。跨厂商代码任务至少需要两款已登录的客户端。复现三方协作时请装齐下表三款。单纯查看 Git 工作树无需模型账户。

| 客户端 | 准备工作 |
| --- | --- |
| Codex | 安装桌面端和支持 MCP、app-server 的 CLI，运行 `codex login`，打开桌面应用一次以生成模型缓存。 |
| Antigravity | 安装桌面端和支持 ACP、MCP 的 [Antigravity CLI](https://antigravity.google/docs/getting-started/?platform=windows)，运行 `agy login`。仅安装桌面端时可能缺少 CLI。可以将可信的 `agy.exe` 放在 PATH 或 `$HOME\.hivanto\bin`，也可用 `SWARM_AGY` 指定绝对路径。 |
| DeepSeek Harness | 先运行桌面端并登录，生成 desktop 配置。需要支持 ACP 和 `dsh plugin --profile desktop` 的版本，实测 0.4.0-rc.2。 |

运行 Python 工程的测试还需 Python 3.10+ 和 unittest。Rust 工程需 Cargo、Rust 编译器、系统链接器及已缓存的依赖。普通启动无需安装 Python、Rust、Chromium 或独立数据库。

## 2. 克隆并安装

在可信目录长期保留这个仓库。以下例子把 Hivanto 安装在 `$HOME\Work` 下。注册时只授权需要使用的项目。

```powershell
$projects = Join-Path $HOME 'Work'
New-Item -ItemType Directory -Path $projects -Force | Out-Null
Set-Location $projects
git clone https://github.com/Peacefuldoge/hivanto.git
Set-Location hivanto
npm.cmd ci --ignore-scripts
node bin/hivanto.mjs doctor
```

保留本地 `main` 分支，便于后续自动更新。已有安装可直接[检查更新](updates.md#检查更新与自动更新)。

一次安装会同时解析根项目和 `bridge/` 工作区的依赖。只运行产品可改用 `npm.cmd ci --omit=dev --ignore-scripts`。可选执行 `npm.cmd link --ignore-scripts`，此后可在其他目录用 `hivanto` 代替 `node bin/hivanto.mjs`。不需要从 npm 注册表下载名为 hivanto 的包。

`doctor` 检查客户端发现情况，不调用模型或校验额度。若未找到客户端，先参见[配置与升级](settings.md#配置与升级)。

## 3. 注册桌面客户端

将下方的 `my-project` 换成项目名，或直接把 `$project` 设为仓库绝对路径。先预览授权范围，确认后再执行正式注册。保存工作并完全退出要更新的客户端。DeepSeek 使用「应用 → 退出」，关闭窗口可能仍驻留托盘。在 Hivanto 仓库根目录执行以下命令。

```powershell
# 把 my-project 换成已有的 Git 项目名
$project = Join-Path $projects "my-project"
node bin/hivanto.mjs init --allow-dir "$project" --dry-run
node bin/hivanto.mjs init --allow-dir "$project"
```

首次默认选择检测到的三款客户端中的可用项。只注册指定客户端、收紧范围或限制人数，可以改用下面的命令。

```powershell
node bin/hivanto.mjs init --client codex --client deepseek --allow-dir "$project" --scope src --scope tests --max-members 3
```

- 每次 `init` 写入 `~/.hivanto/config.json` 并在所选客户端注册名为 `hivanto` 的 MCP。Codex 另装 `$hivanto` 技能，DeepSeek 自动链接 `dsh-hivanto` 侧栏插件并备份被修改的 `cordis.patch.yml`。无需安装两个旧仓库或启动额外服务。
- `--allow-dir` 可以重复传入，首次省略只授权当前目录及其子项目。不要指向磁盘根目录。默认 `--scope .`，默认最多 4 名成员，上限 8。若仅授权部分路径，整仓操作的 `bridge_*` 工具会拒绝访问。切换授权范围内的项目无需重新注册。
- 重新打开客户端，在目标 Git 项目里**新建前台对话**。各客户端可能要求确认工具使用或本机地址访问。启动和续作会请求打开原生侧栏，不会自动弹出系统浏览器。

---

[返回功能指南](../../README.md#功能指南) · [四种运行模式](modes.md)
