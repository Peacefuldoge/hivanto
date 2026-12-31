[Hivantoji 首页](../../README.md) / [功能指南](../../README.md#功能指南)

# 查看 Git 工作树

**简体中文** · [English](worktrees.en.md)

![工作树标签显示 Codex 主控下 DeepSeek 和 Antigravity 的分支及合并提交](../hivantoji-worktrees.png)

四种模式都保留「工作树」，即使没有独立成员也可以打开。选择「当前仓库」查看实时清单，展示匿名编号、短 HEAD、当前目录、分离、锁定和可清理状态。侧栏按约五秒的间隔更新清单，隐藏其他分支名和绝对路径。选择「本次任务」查看该批的交付快照。没有分配树的任务会说明原因。历史回放中的仓库清单反映当前登记状态。

**跟踪一次开发**。在协作图、消息和工作流旁选择「工作树」，查看基线、各成员分支、候选集成和目标分支。点击节点查看 HEAD、文件数、提交次数和依赖，成员可以跳转到工作流。出现返工时每次候选集成分开展示。「交付」列出测试和审查结果。时间轴回放不会改写工作树与交付的最新快照。原生侧栏隐藏本机绝对路径和其他仓库分支。纯文字任务和兼容 Bridge 任务树没有代码交付快照。

**查看整个仓库**。下面以当前仓库为例，把 `$repo` 换成想检查的本机项目。前两条命令只读 Git，最后一条启动项目协作空间。

```powershell
$repo = (Get-Location).Path
node bin/hivantoji.mjs worktrees --root "$repo"
node bin/hivantoji.mjs worktrees --root "$repo" --format tsv
node bin/hivantoji.mjs start --root "$repo"
```

在浏览器打开终端输出的私有本机地址。点击左侧「项目工作树」按分支、目录名或短提交筛选，查看分离 HEAD、锁定、可清理和裸仓库标志。展开时每 5 秒重新读取 Git，也可手动刷新。界面不执行清理。CLI 的 JSON 和 TSV 包含完整路径，分享前自行检查。Ctrl+C 停止服务。

在「项目总览」里选择原生对话批次，可集中回放该项目在三个客户端中创建的 v1.1 及后续版本任务。此视图只读，保留成员、消息方向、工作树及交付状态。继续代码任务请回到原主控的项目对话。项目协作空间也提供四种模式的文字任务选择器，独立模式会调用所选主控一次。若指定自定义 `SWARM_DB`，只显示该数据库的记录。

## 管理和恢复工作树

从 v1.4.0 起，代码交付和 Bridge 任务在 `~/.hivantoji/worktrees/<项目名-路径摘要>/<工作树 ID>` 创建目录。设置了 `HIVANTOJI_HOME` 时，从该目录下的 `worktrees` 读取。同名仓库按真实路径区分。工作树登记保存在项目对应的 `worktrees.sqlite` 中，请保留它和 Git 分支。

| 任务状态 | 目录如何处理 |
|---|---|
| 代码交付成功 | 回收本批干净的成员、历次候选和集成工作树。保留所有 `swarm/<ID>` 分支和提交。 |
| 交付失败或取消 | 默认保留 7 天。之后在同一项目的后续交付结束时，每次最多检查 8 棵过期树。 |
| 运行或暂停 | 运行中禁止清理。暂停时保留，只有明确指定 ID 才能手动清理。 |
| 普通 Bridge 任务 | 保留交接和编辑现场。整组任务结束后可手动清理。 |
| 原生蜂群、旧版同级目录及用户自行创建的树 | 继续由用户管理，不纳入回收。 |

清理前会核对路径、Git 登记、仓库和分支。遇到锁定、未完成的 Git 操作、暂存或未暂存修改、未跟踪或被忽略的文件等情况会跳过。清理只调用非强制的 `git worktree remove`。请勿在清理时同时往工作树写文件。

在 Hivantoji 安装目录执行下列命令。将 `$repo` 指向目标仓库根目录，将示例 ID 换成 `managed` 列出的 12 位编号。

```powershell
node bin/hivantoji.mjs worktrees managed --root "$repo"
node bin/hivantoji.mjs worktrees clean --root "$repo" --dry-run
node bin/hivantoji.mjs worktrees clean --root "$repo" --id 0123456789ab
node bin/hivantoji.mjs worktrees restore 0123456789ab --root "$repo"
```

省略 `--id` 的手动清理会检查所有非运行、非暂停的受管树，包括未满 7 天的失败任务。预演返回 `would-remove` 或 `skipped`。实际清理后，`managed` 中的 `removed` 表示目录已回收。手动恢复使用该分支当前指向的提交。任务续作会自动重建已回收的目录，并要求分支仍指向检查点记录的提交。分支已移动、目录被占用或校验未通过时，先检查 `git worktree list` 和 `git log`。

---

[返回功能指南](../../README.md#功能指南) · [命令速查](commands.md)
