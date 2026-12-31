# Hivantoji v2.3.0 · 统一工作空间

[English](free-spaces.en.md) · [首页](../README.md)

每个空间都可以管理多个对话，每个对话有独立的批次记录。打开任意空间，都能使用「空间总览」「文件与空间」「监控中心」。实际执行权限由客户端、已授权目录和系统沙箱共同决定。

| 首页入口 | 工作目录 | 可用操作 |
|---|---|---|
| 新建空间 | Hivantoji 管理的独立目录 | 讨论、文件、监控、交付，可转为项目 |
| 打开文件夹 | 用户明确授权的目录 | 同样的协作功能，可启用 Git |
| 导入 Git 仓库 | 有提交的 Git 根目录 | 增加工作树、代码编排和交付审阅 |

选中普通文件夹启用 Git 后，首次提交前仍可讨论和交付文件。完成首次提交后，打开的工作台会在下次能力检查时显示工作树，无需另建空间。主页可以点「刷新」更新类型。

## 创建空间

Windows 用户可从开始菜单打开 Hivantoji，点击「新建空间」。也可以在已安装依赖的 Hivantoji 目录运行以下命令。

```powershell
node bin/hivantoji.mjs space create "设计讨论"
node bin/hivantoji.mjs space list
```

第一条命令创建空间并请求浏览器打开。只创建目录和索引可用 `space new "设计讨论"`。首页按最近使用列出各类空间。重命名只改显示名称。勾选「显示已归档」可恢复隐藏的空间。归档保留已有项目授权，需要撤销时请选择「移除授权」。旧版通过 `project new` 创建的普通文件夹保留原授权和历史。

![自由空间、项目与归档的本地首页演示](../installer/home-zh.png)

## 多个对话和批次

在任意空间点「新建协作」。默认创建新的工作台对话。要将第二次协作归入同一对话，请在「工作台对话」选择已有对话。该操作只组织历史，不会把上一轮消息发给模型。工作台对话和各客户端原生会话独立，无法通过此下拉框接管原生对话。

![同一个空间内的两个工作台对话和五个批次，演示数据](space-overview-23-zh.png)

## 对话协作

已连接本版本动态 MCP 的客户端可以这样使用。

- 在项目外说「$hivantoji，组织同厂商蜂群讨论方案」。明确没有项目时使用自由空间。
- 在项目里说「$hivantoji，这次用自由模式，不接触项目文件」。当次单独使用自由空间。
- 说「打开 Hivantoji 项目协作空间」进入本机控制页。使用「文件与空间」添加资料、预览纯文本、发布成员候选或重命名。要更改原生对话的后续执行目录，在原自由空间展开「对话与项目关联」。侧栏和嵌入卡片只读。
- 等有明确任务再开始。新批次不会默认继承旧内容，只有用户要求延续时才使用同一执行空间内可核实的交接。跨空间仅保留来源索引，文件需自行选择导入。

如果桌面客户端的工具列表中还没有 `swarm_space`，当前连接无法使用新版协议。本地测试可使用 `node --test tests/space-wire.test.mjs`，不会修改已安装的客户端配置。

![文件与空间演示，选择一个已发布成果导入项目](free-space-23-zh.png)

## 绑定与移动

| 选择 | 行为 |
|---|---|
| 跟随客户端 | 以新一轮可确认的实际目录为准，项目需要授权。 |
| 固定自由空间 | 后续识别时仍使用该对话的自由空间。 |
| 绑定项目 | 只能选择首页已授权项目。和客户端项目冲突时暂停切换。 |

Codex 适配器以会话回执确认对话身份，再只读查询对应的本地工作区记录。可见侧栏刷新时显示待生效或目录变化。检测到 pending 后，原批次继续在原目录执行，下一轮重新确认 applied 和项目权限。客户端存储格式发生变化或记录不可用时只依靠当前对话回执和实际目录。不会从最近项目推断目标。

Antigravity、DeepSeek 可用手动绑定。绑定不会移动客户端对话或扩大宿主权限。当前目录与目标不同时，当前对话原生执行需要先在目标项目打开对话。独立执行仍受注册的目录和客户端 roots 限制。手动从首页创建的空间没有原生会话身份，绑定也不会把它自动交给其他对话。

## 文件与交付

「文件与空间」展示 Hivantoji 管理的协作资料。已授权文件夹和 Git 项目的资料位于 `~/.hivantoji/artifacts/<空间ID>`，正常讨论和添加资料都不会改动项目目录。只有主动导入成果才会把这些文件复制到目标项目。原有 Git 编排、工作树和交付审阅按原流程运行。项目对话的 MCP 读取仅限该对话的成果及候选文件。

自由空间默认保存在 `~/.hivantoji/spaces/<id>`，索引保存在 `~/.hivantoji/spaces.sqlite`。可通过 `HIVANTOJI_HOME` 指定独立数据目录。每个批次的文件单独保存。

| 相对目录 | 内容 |
|---|---|
| inputs | 用户通过本机控制页添加的资料，不自动发送给其他模型 |
| shared | 协作文件目录 |
| members/M1/批次ID | 成员候选文件。同厂商与跨厂商讨论会自动保存成员报告 |
| outputs/批次ID | 主控交付、已发布候选和可用的最终摘要 |
| runs/批次ID | 本批次工作目录。已有执行记录继续保存在原批次数据库 |

文件操作拒绝相对路径越界、链接和同名覆盖。控制页只按文本预览，不执行 HTML。预览和 MCP 单次文本写入上限为 256 KiB，上传及导入单个文件上限为 8 MiB，一次导入至多 200 个文件、合计 64 MiB。工作台展示有数量上限。出现同名成果时选择一个版本。

**导入已有项目**。勾选成果，选择目标项目并确认。工具在目标目录创建独立的 `Hivantoji-<id>` 子目录，不覆盖源码、不暂存或提交。

**转为项目**。在 Windows 首页选中自由空间并点击「转为项目」，选择成果和新目录。Git 初始化和首次提交各自需要确认。仅提交被选中的文件。若 Git 身份缺失或复制失败，原空间和文件保留，新目录可能保留部分成果。确认新目录内容后再重试。

命令行示例（替换空间 ID、批次 ID 与目标路径）。

```powershell
node bin/hivantoji.mjs space list
node bin/hivantoji.mjs space show <ID>
node bin/hivantoji.mjs space rename <ID> "实验分析"
node bin/hivantoji.mjs space archive <ID>
node bin/hivantoji.mjs space restore <ID>
node bin/hivantoji.mjs space bind <ID> <已授权的目录>
node bin/hivantoji.mjs space auto <ID>
node bin/hivantoji.mjs space import <ID> <已授权的目录> outputs/<批次ID>/plan.md --confirm
node bin/hivantoji.mjs space export <ID> <新目录> --all --confirm
node bin/hivantoji.mjs space promote <ID> <新目录> outputs/<批次ID>/plan.md --git --confirm
```

加 `--commit` 才创建首次提交。导出不改变绑定。有运行中任务时，建议先等该批次结束再归档。每个原生对话可拥有一个活动自由空间和多个历史空间。各原生对话默认各自隔离。同一空间内的工作台对话可以有多个。归档保留原文件，归档后为同一对话新建空间时会分配新 ID。恢复历史空间前先归档同一对话的其他活动空间。

## 开发者验证

1. `space list` 列出全部空间，`space catalog` 提供首页使用的列表。旧版 `project list` 与 `space home` 保留原有格式。项目 ID 继续按原路径计算，动态连接可读取 `space.workspaceId`、`kind` 和 `capabilities`。原始自由空间 ID 仍通过 `spaceId` 返回。动态连接发起 `swarm_context`，传入真实工作目录与 `space=outside|free|auto`。第一张回执仅用于会话定位。
2. 由 `swarm_space(action=resolve)` 消费一次性 contextKey。原生对话身份来自对应客户端已完成的工具回执。匹配不到时新建无历史临时空间，不猜测其他对话。项目内仍需要原有授权。
3. 对后续调用传递 spaceKey。启动时使用 resolve 返回的新 contextKey 或本轮 swarm_explore 的凭据。不要将连接凭据交给其他对话或写入文档。MCP 重连后重新定位。
4. 使用 `swarm_space` 的 status、files、preview、write、publish 管理本批次。写入参数包括 id、member、file 和 text。lead 直接交付，M1 等先进入候选目录。publish 需要指定原成员和文件名。绑定变更需用户明确指示并传 confirm。
5. `npm test` 运行服务和 Bridge 测试。`npm run test:ui` 包含自由空间桌面和窄屏交互，需要本机 Chromium。移动测试使用隔离客户端状态库、真实 MCP stdio 和侧栏 HTTP 请求，无需外部模型。
