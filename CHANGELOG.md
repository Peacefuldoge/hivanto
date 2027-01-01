# 更新日志 · Changelog

## 未发布

- 接入 Claude Code，支持 MCP 注册、模型与思考强度选择、对话、协作成员、代码交付、单层原生委派、对话历史和任务监控。对话和代码草稿不提供工具，项目任务中个人规则未放行的操作需在面板批准。暂不显示账户额度。
- Connect Claude Code through its installed CLI as a lead or a worker, with dashboard approvals, native delegation and history.

## [v2.8.2](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.2) · 2027-01-01

- 总控文件管理按名称或路径检索，显示类型、大小和引用项目，可增减项目授权。
- 项目目录仅显示本项目文件，可单独调整对话读取权限。保留项目原有的对话限制，清空对话授权仍保留文件和项目引用。
- 桌面原生对话改为只读，可从工作台打开对应客户端。工作台对话仍可续聊。
- Windows 首页支持搜索名称和目录，简化常用操作并降低动画幅度。

## [v2.8.1](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.1) · 2027-01-01

- 资料上传上限提升至 100 MiB。手动绑定的 Skill 直接随续聊发送，受管资料由模型按需读取，回复标注实际读取的文件。
- 新建自由空间支持选择默认位置，现有目录保持不变。空间资料可多选、拖放、搜索和管理副本，PDF、Office 文档、图片与文本均可按项目和对话授权，支持修改已有资料的权限。
- 对话和任务页区分原生客户端的 Skill 调用记录与手动绑定。工作台续聊保留当轮发送的 Skill 名称。
- 审阅交付按文件统计增删行，双栏行号对照原文和修改结果。
- 点击变更行就地填写多行批注，Ctrl / Cmd + Enter 保存，Esc 取消。点击批注可回到对应代码行继续编辑。

## [v2.8.0](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.0) · 2027-01-01

### 工作空间与对话

- 在首页输入目标，选择工作空间、客户端、模型和思考强度即可开始。支持的档位由客户端提供。续聊可切换模型，成功回复后按对话保留选择，刷新页面仍可沿用。
- 项目组现在是首页和侧栏的上级容器。同组项目与自由空间共用色块，已入组的项目不再重复出现在未分组列表。分组不改变目录授权。
- 在消息开头输入 `hivantoji`、`Hi vantoji`、`vantoji`、`万朵叽` 或 `嗨万朵叽` 可打开协作设置。原生客户端中的响应取决于其技能与工具支持。
- 修复快速切换客户端时旧模型列表覆盖新选择的问题。模型变更后重新读取思考强度，避免沿用不支持的档位。

### 客户端与本机模型

- 接入 Kimi Code 和 OpenCode，支持 MCP、协作成员、对话历史和任务监控。首页显示 Kimi Code 额度与 OpenCode Go 额度。没有 Go 额度时，兼容客户端可显示近七天的本机使用统计。
- 支持通过 vLLM 或 Ollama 连接本机模型，提供模型发现、流式续聊、多人复核和跨模型协作。选择混合团队时，相应任务内容会发送给所选服务商。
- 客户端内嵌侧栏集中显示组名、项目、批次状态和可用的模型信息。保留批次固定、历史回放和派发前确认。

### 界面与提醒

- 项目小兔和任务兔子花各有六种动画。工作台可主动提醒待决策、异常、交付与掉线，支持静默和减少动态效果。
- Windows 首页加入动态小兔和渐变波纹，改进按钮、列表和中英文排版。重绘花园横幅，更新六种语言的 README、示例截图和动图。

[工作空间与模型配置指南](docs/v2.8.md)

### English

- Start a chat from the hub, choose a supported reasoning level and keep model settings per conversation. Late discovery results no longer overwrite a newer client choice.
- Browse projects and free workspaces inside color-coded groups. Group membership leaves project permissions unchanged.
- Connect Kimi Code, OpenCode and local Chat Completions servers such as vLLM or Ollama. The hub distinguishes provider quotas from local usage statistics.
- Open collaboration settings with any of five wake phrases. The embedded sidebar shows the project, batch and available model information.
- Follow projects and tasks with separate six-state animations and in-app alerts. Windows Home, the animated garden banner and the six README editions have been refreshed.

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
