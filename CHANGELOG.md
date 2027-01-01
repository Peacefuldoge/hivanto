# 更新日志 · Changelog

## [v2.7.0](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.7.0) · 2027-01-01

### 总控工作台

- 从 Windows 首页点击 **打开总控工作台**，或在安装目录执行 `node bin/hivantoji.mjs hub --open --app`。同一页可以管理授权项目、分组和自由空间，查看待决策事项及四个客户端的可用额度。
- 按 **Ctrl+K** 搜索项目、对话标题、批次和空间产物。可选的目录、CLI 与 MCP 来源按配置启用。原生 MCP 新增只读工具 `swarm_query`，默认不访问外部来源。
- 在对话和协作面板之间切换时保留选中的批次。桌面对话可通过 CLI 携带近期摘要续聊。原客户端日志保持不变。WorkBuddy 暂时只展示可用的批次和页内回复。
- 项目小兔汇总活动、待决策事项和最近交付。结构化简报使用本地记录，只有主动请求阶段汇报时才调用模型。

### 性能和可靠性

- 后台建立搜索索引，改善中英文混排分词和结果排序。缩小搜索范围时保留其他目录的索引，外部程序启动失败时继续显示可用来源的结果。
- 总控首页减少重复的 Git 查询，桌面最近使用列表并行读取仓库状态。会话列表按项目读取摘要，检测到数据库或 WAL 更新时刷新缓存。
- 修复跨项目回复串线、协作任务未保存就返回成功、审批未投递到原任务库、冷启动后无法返工、首次分组初始化失败和自由空间待决策遗漏。
- 修复 Windows 快捷方式启动时找不到 fnm 默认 Node.js、刷新期间点击无响应，以及浏览器退出但页面未打开的问题。
- 修复同一进程并发创建 Git 工作树时偶发的登记冲突，兼容单独部署的 Bridge。六种语言的 README 现在提供功能动图。

### English

- Open the workspace hub from Windows Home or run `node bin/hivantoji.mjs hub --open --app`. Group projects and free workspaces, review decisions and check client quotas.
- Press **Ctrl+K** to find a project, chat title, batch or file. The read-only `swarm_query` MCP tool excludes external sources by default.
- Continue a desktop conversation through the CLI with a summary. The desktop log stays intact. WorkBuddy currently shows batches and in-page replies only.
- Search indexing runs in the background. Project lists issue fewer Git commands and conversation pages reuse summaries until the data changes.
- Fixed reply routing, first-save confirmation, approval delivery, review follow-ups, group creation, Windows shortcut launches, concurrent worktree creation and separate Bridge installations.

[查看全部变更 · Compare changes](https://github.com/Peacefuldoge/hivantoji/compare/v2.6.4...v2.7.0)

## [v2.6.4](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.6.4)

交付审阅支持保存行级批注、直接派发返工和查看最高 10 MiB 的 Diff。资源面板区分净新增用量与含缓存总计。

Added persistent line comments, direct rework requests, a 10 MiB diff limit and separate cached and uncached token totals.

[更早的版本 · Earlier releases](https://github.com/Peacefuldoge/hivantoji/releases)
