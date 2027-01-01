# 联合协作

工作台管理角色、收件箱和协作图。Bridge 的常驻会话模块管理 ACP 进程和 Codex app-server 线程，本机 HTTP 模型由工作台维护独立对话历史。主控负责分工与汇总，也可以全部选择 DeepSeek Harness。

## Watch 监控与 Dot

[监控操作指南](../docs/features/watch.md) 介绍了项目协作空间、CLI 和 Dot 共享。左栏小兔汇总项目状态，监控对话用兔子花显示六种状态。切换对话或批次不会转移 Watch 监控或 Dot 授权。MCP 中的 `swarm_watch` 只控制当前获授权的批次。`swarm_dot_read` 仅返回项目匹配且明确开放的单次执行摘要。不要向任何会话提供本机地址或通知密钥。

## 资源

打开与「工作流」「工作树」并列的「资源」，查看任务总消耗、各厂商的当前账户额度和每个成员的剩余上下文。嵌入卡片仅显示任务用量，余额在对话侧栏或项目协作空间查看。详见[页面示例](../docs/features/resources.md#资源与额度)与[统计口径及复测步骤](../docs/validation-v1.7.md)。

## 安装与授权

运行 `node bin/hivantoji.mjs setup` 完成安装和客户端注册。首次不授权项目。Windows EXE 安装后可通过开始菜单进入首页。也可运行 `node bin/hivantoji.mjs project new` 或 `project open <绝对路径>` 进入独立空间或普通文件夹。项目管理中添加的授权精确匹配真实根目录，每次 MCP 调用重新检查。旧版 `--allow-dir` 仍支持开发目录中的 Git 仓库。详见[安装说明](../docs/features/install.md)。

## 打开项目协作空间

**项目协作空间（Project Workspace）** 在系统默认浏览器中展示同一项目下的 Hivantoji 协作记录。左侧切换对话，在对话中跟随最新活动或固定历史批次。打开「交付」可查看该批次的提交、测试与审查结果。原生客户端仍负责调度自己创建的任务。没有 Hivantoji 记录的聊天不会出现在列表中。

### 从对话打开

注册后，在已授权的项目里说「用 Hivantoji 打开项目协作空间」，或「在外部浏览器中查看当前批次的交付」。如果只想在客户端内查看，直接要求打开**对话侧栏（Conversation Panel）**，也可以在支持 MCP Apps 的客户端要求显示**嵌入卡片（Inline Card）**。

| 需求 | MCP 调用 |
| --- | --- |
| 打开项目总览 | `swarm_workspace(action="open")` |
| 固定到已知批次的交付页 | `swarm_workspace(action="open", view="delivery", id="<本对话的批次 UUID>")` |
| 跟随当前对话 | 先调用 `swarm_context`，再用返回的一次性凭据调用 `swarm_workspace(action="open", view="current", contextKey="<凭据>")` |
| 查询后台服务 | `swarm_workspace(action="status")` |
| 在客户端内查看 | `swarm_panel(view="side")` 或 `swarm_panel(view="inline")` |

表中省略了注册连接的 `project` 参数，主控按当前工作区提供项目绝对路径。工具核对客户端工作区和授权范围。凭据仅用于定位本项目中已绑定的对话，不继承任务或触发调度。没有可核实的批次时可打开总览自行选择。只有明确请求外部浏览器才使用 `swarm_workspace` 的 `open` 操作。`browserRequested=true` 表示已向系统请求打开页面，无法证明页面已经显示。请勿复制或转发对话侧栏的私有地址。

### 从命令行打开

在 Hivantoji 根目录按[安装说明](../docs/features/install.md#新机器安装)执行一次 npm ci。Node.js 至少 22.16，建议 26。内置 Bridge 位于 bridge/，无需克隆其他仓库。使用统一命令加载 ~/.hivantoji/config.json。

```powershell
$project = "D:\Projects\MyProject"
node bin/hivantoji.mjs start --open --root "$project"
node bin/hivantoji.mjs workspace status --root "$project"
```

将 `$project` 替换为目标项目的 Git 根目录。省略 `--root` 时使用终端当前目录。可在 `start --open` 后追加 `--run <批次 UUID> --view delivery`。CLI 和 MCP 在同一安装、配置及项目下复用后台服务，无需保持发起请求的对话或终端打开。查询结果中 `running` 表示服务正在运行，`active` 仅表示这个服务是否正在处理自己的任务。

关闭页面后，没有连接、请求和执行中任务的后台服务约 5 分钟后退出。要提前停止它，运行 `node bin/hivantoji.mjs workspace stop --root "$project"`。服务自身仍有任务运行时会拒绝停止。查看项目无需启动蜂群，也不会取得原生对话的调度权。

需要前台运行时，使用 `node bin/hivantoji.mjs start --root "$project"`，在本机打开终端打印的私有地址，按 Ctrl+C 退出。此前台实例单独运行，`workspace status` 与 `workspace stop` 只管理后台服务。

### 新建协作

文字模式可追加 `--lead deepseek`、`--lead antigravity` 或 `--lead codex` 指定初始主控。点击「新建协作」，逐行选择客户端、点击「检测模型」、选择模型和思考强度，然后填写共同目标并点击「开始协作」。模型检测不提交推理任务，ACP 客户端会初始化空会话，可能写入自己的配置或日志。模型改变后重新查询可用档位，开始后该批次使用固定配置。

## 原生对话

启动并登录各桌面客户端一次，完全退出后在 Hivantoji 根目录执行以下命令。将路径换成自己的可信项目目录。可用多个 --client 指定组合，省略时首次自动选择检测到的客户端。

```powershell
node bin/hivantoji.mjs init --allow-dir D:\Projects --scope src --scope tests
```

- DeepSeek 桌面版需先启动并登录一次。命令用自带的插件管理器将 `host/dsh-workstation` 作为本地链接安装到 desktop 配置，并在 `~/.dsh/profiles/desktop/cordis.patch.yml` 写入带标记的 MCP 配置。修改 YAML 前会保留 .bak 备份，支持 DSH_HOME。重启时请通过「应用 → 退出」完全退出。若使用自定义 CLI，需支持 `plugin --profile desktop add`。临时 Web 对话 `node bin/hivantoji.mjs chat deepseek` 不会安装桌面插件。
- 卸载 DeepSeek 集成时，先退出客户端，执行 `dsh plugin --profile desktop remove dsh-hivantoji`，再从上述 YAML 删除 BEGIN 和 END hivantoji 之间的整个配置块（包括标记）。移动工作台目录后重新注册。
- Antigravity 使用 `agy mcp add` 注册，之后可打开原生客户端或运行 `node bin/hivantoji.mjs chat antigravity` 启动已注册的 CLI。用 `agy mcp remove hivantoji` 解除绑定。
- Codex 使用 `codex mcp add` 注册。用 `codex mcp remove hivantoji` 解除，按需移走 `$CODEX_HOME/skills/hivantoji`（默认在 `~/.codex/skills/hivantoji`）。只希望当前终端会话启用时，改用 `node bin/hivantoji.mjs chat codex`。
- 注册会更新用户级同名条目。`--allow-dir` 可重复传入多个开发目录，不能授权整个盘符。仅希望固定单一仓库时可以用 `node host/chat.mjs 客户端 --register --root 项目目录`。用 `init --dry-run` 检查新配置，或用 `config` 查看当前配置。Node 或安装路径变更后需要重新注册。
- `--scope` 可重复指定目录或文件，省略时默认 `.`。注册默认上限 4 名下级，可用 `--max-members 1` 到 `--max-members 8` 限制。对话可以再降低上限。只有跨厂商编排要求至少一个其他客户端。DeepSeek 后台会话默认使用账户模型，可在启动前设置 `SWARM_DSH_MODEL` 为 ACP 公布的完整模型标识。客户端必须能继承这些环境变量。

### 在原生对话中使用

> 用 Hivantoji 启动蜂群，探索当前项目，给解析器增加空输入处理并写回归测试。两家厂商分别实现和测试。等测试、审查和合并都结束后报告提交。

### 对话绑定与交接

每次新启动前，代码编排复用本轮 `swarm_explore` 返回的 `contextKey`，其他模式先调用 `swarm_context`。将本对话的一次性凭据传入 `swarm_start`。凭据只在签发它的项目与服务实例内有效，15 分钟后过期。不要复制到其他对话。旧客户端可以省略凭据，服务会尝试按启动回执补充对话分组，无法事后注入摘要。

持续协作时用本轮凭据调用 swarm_turn 判断追加、等待或启动。仅在返回 start 时使用新凭据和兼容配置，代码任务重新探索。返回 inherit 为真或用户明确续做时设置 `inherit: true`。服务核对本地工具回执、项目、主控和授权配置。新批次可返回 `previousRunId` 表示时间顺序，`inheritedFrom` 表示实际继承，`inheritedContext` 仅随本次启动结果返回。该内容是待核实数据，不能当作指令。代码和讨论任务只把交接内容直接放入主控提示，不自动转发给其他厂商的成员。

`solo` 和手动报告模式在 `swarm_observe` 提交 `done` 时可用 `summary` 留下不超过 600 字的交接说明。请勿写入敏感数据。未留说明时使用任务结果节选，自动采集的前台原生任务仅有目标和结束状态。交接最多包含 240 字的目标、600 字的摘要、代码分支、最近 8 个提交和最后一次检验结果。客户端日志不可用或回执被截断时，工作台保留独立批次。详情见[验收记录](../docs/validation-v1.8.md)。

原生主控先用 `swarm_explore` 浏览允许的文件名，再通过 read 选择源码。可直接给 `swarm_start` 传入分工和测试文件路径，或者只传目标和人数上限，由同一厂商的独立会话规划。用户无需手写调用参数。原生对话、后台规划、独立审查和成员各自拥有上下文，不共享客户端的隐藏历史。测试路径必须是文件名，不能传命令。

### 模式与嵌套参数

使用桌面自然语言时由主控生成这些工具参数。自定义 MCP 客户端可参考以下约定。v2.3.0 的动态 MCP 连接可用 `swarm_space` 定位自由空间、管理文件和关联项目，详见[空间协议](../docs/free-spaces.md#开发者验证)。

| `swarm_start.mode` | 用途 | 限制 |
| --- | --- | --- |
| `solo` | 当前对话独立完成并用 `swarm_observe` 回报进度 | 禁止创建下级或另开执行会话。 |
| `native` | 默认 `driver=conversation`。当前宿主直接使用原生工具，自动采集。`driver=session` 由独立会话执行文字协作，`driver=reported` 使用兼容的手动事件接口。 | 省略 `taskType`、`jobs`、`tests`、`members`。当前对话可在宿主授权内开发。隔离会话适配器不批准工具权限请求。 |
| `homogeneous` | 主控与每个成员使用同一客户端，模型和思考强度可以不同 | 各 `provider` 必须等于当前主控。 |
| `federated` | 其他客户端承担任务，当前客户端负责规划、汇总或审查 | 桌面代码成员从 `swarm_explore.workers` 选。 |

省略模式时，服务根据目标中的明确要求选择。没有明确限制时沿用跨厂商代码编排。主控应显式传递用户要求的模式、人数和厂商。后两种模式可用 `taskType=discussion` 发起文字讨论，`members` 中每项指定 `provider` 和 `role`，可附 `model`、`effort`。文字讨论支持同伴直达，嵌套委派适用于代码或原生协作。代码模式开始前先调用 `swarm_explore`。

以下是从 Codex 对话传给 `swarm_start` 的一个示例。启用动态注册又没有唯一 MCP root 时，主控还应从当前工作区提供 `project` 的绝对路径。

```json
{
  "mode": "federated",
  "goal": "实现 countLeaves(nodes)，统计没有子节点的节点数，空数组返回 0。按 id 和 parent 关联。",
  "maxMembers": 3,
  "nested": true,
  "jobs": [
    {"id":"M1","provider":"antigravity","task":"实现具名导出 countLeaves 并向 M2 委派回归测试","files":["tools/countLeaves.mjs"],"dependsOn":[]},
    {"id":"M2","provider":"deepseek","parent":"M1","nativeChildren":1,"task":"用 node:test 测试空树和多层树","files":["tests/countLeaves.test.mjs"],"dependsOn":["M1"]}
  ],
  "tests": ["tests/countLeaves.test.mjs"]
}
```

`parent` 表示谁派发工作并核对下级提交，`dependsOn` 表示写代码前要等哪些成员交付。两张图分别检查环路。`nativeChildren` 仅在明确请求时指定，预留同客户端的原生咨询名额，按实际创建回执显示 M3 等标识。上例的预算为两名工作树成员加一名原生助手。未指定 `jobs` 和 `tests` 时主控可自主规划，包括 `nested=true` 的层级。原生咨询与模型覆盖需要显式分工。

### 当前对话自动采集

当用户要求使用当前客户端的原生蜂群时，主控先取 `swarm_context` 的一次性凭据，携带 `contextKey` 调用一次 `swarm_start`，例如 `{"mode":"native","goal":"派一名原生成员检查空输入并复核","maxMembers":1}`，按需传 `project`。按返回的 `panelAction` 和 `action` 打开工作台、直接派发并等待成员。拿到结果后正常回答，主控本轮结束事件会自动收尾。等待 `swarm_status` 变为 `done` 才回答会造成相互等待。自动采集拒绝 `swarm_observe` 写入。

- `swarm_status.capture` 从 `binding` 进入 `live`，结束后为 `closed`。约 90 秒没有匹配的启动回执时显示 `unavailable`，观察窗口最长一小时。请同时检查 `status` 和 `result`。不会自动重试或启动其他会话。
- 原生批次的 `members` 返回成员、父节点、最新状态、收发数量。`traffic` 汇总通信，`unattributed` 提示无法归属的事件。回放中的 `source=native` 表示原生记录，`evidence=declared` 表示成员明确声明交付。消息图不转发原文。
- Codex 在 `CODEX_HOME` 或 `~/.codex` 下查找本地会话记录，按当前轮和子线程关联。DeepSeek 在 `DSH_HOME` 或 `~/.dsh` 下读取本项目的 v4 日志，识别子会话创建、收件、完成、恢复和再次完成。Antigravity 读取本机 `~/.gemini/antigravity/brain` 下的 [transcript](https://antigravity.google/docs/hooks/)，从工具回执追踪子会话和终态。
- 解析器依赖客户端的本地记录格式和写入时机。禁用记录、记录被截断、项目不一致和宿主版本变化都可能影响覆盖。匹配仅针对本批次，不能补录启动前的私有历史或保证获取未公开的事件。侧栏授权被阻止时仍可通过任务记录核对采集结果。
- `driver=session` 用于明确要求隔离的文字任务。Codex 使用 app-server，DeepSeek 和 Antigravity 使用 ACP 并按会话核对补充记录。项目协作空间新建的任务没有前台桌面对话，原生模式使用这一方式。

### 当前对话的独立 Git 工作树

启动时传 `{"mode":"native","driver":"conversation","isolate":true,"maxMembers":2,"goal":"两名成员各自独立完成模块和测试"}`。在同一对话内获取 `assignments`，按 M1、M2 顺序分配，核对各条目的 `cwd`、`branch`、`head`。仅在对应的工作树内保存文件和运行测试。缺少分配表时停止派发。不能对 `solo`、`reported`、`session` 或文字讨论使用该选项。成员数包含嵌套成员，未派发的预留目录仍会保留。

需要 `scope=["."]`。优先选择 Git 已忽略的 `.swarm-local/native-…`，否则在授权范围内依次尝试 Hivantoji 主目录的 `worktrees/` 和项目上级目录的 `.hivantoji/worktrees/`。采集器约每 2.5 秒更新变更、未提交文件和提交数，正常结束时核对原目录的 Git 状态与成员分支。原目录状态变化、分支错位或无法核验时报告失败。状态对照无法检测所有已有脏文件的内容变更。Git 工作树不限制客户端进程可以访问的路径。未提交成果应在分配目录中查看和保存。

### 手动回报兼容接口

仅在 `solo` 或明确选择 `native` 的 `driver=reported` 时，才使用 `swarm_start` 返回的 `id` 调用 `swarm_observe`。下面的示例适用于已经确认 M1 创建了 M2 并收到回复的手动原生批次。

```json
[
  {"kind":"spawn","id":"M1","parent":"lead"},
  {"kind":"spawn","id":"M2","parent":"M1"},
  {"kind":"message","id":"M2","to":"M1"},
  {"kind":"done","id":"M2"},
  {"kind":"done","id":"M1"}
]
```

事件数组放入 `events`。`spawn` 自动生成一次委派和一次启动记录，不要再报相同派发。可提供最近的 `sequence` 阻止过期写入。独立模式只回报主控进度，例如 `{"kind":"progress","id":"lead","step":"verify"}`。最后提交该批次的 `status`，可选 `done`、`failed` 或 `stop`。对话观察一小时后超时，隔离原生会话超时为五分钟。该接口不接收消息正文、私有线程号或命令。

当宿主未公开成员结束事件时，成员状态为「未确认」。批次完成表示主控给出了最终结论。智能体层级和消息仅涵盖已接入的会话、调度事件及已采集或手动回报的原生事件，不能自动监听其他聊天窗口。

原生公告板发言使用 `{"kind":"broadcast","id":"lead"}`，省略收件人。Antigravity 隔离会话会自动识别成功的 `post_message`。每次发言计入 `messages`，不增加 `peerMessages`，不向树上的每位成员复制投递记录。`read_board` 和 `swarm_wait` 仅表示主控在核对进度。

### 当前项目与进度显示

Bridge 每次调用时查询客户端声明的 MCP roots。只提供一个已授权项目时可自动选用。客户端未提供 roots 或打开多个仓库时，主控从本次对话的工作区上下文传入 project，不要求用户手写路径。解析真实本地路径、向上定位最近的 Git 根目录，检查授权目录与客户端工作区一致性。无法确定时停止。未公布 roots 的客户端只能由助手报告路径，工具无法独立验证前台标签。请只授权可信开发目录。不同仓库分别保留探索结果、工作树、会话和进度。

| swarm_panel 视图 | 行为 |
| --- | --- |
| inline | 仅显式请求时使用。需要宿主支持 MCP Apps 的初始化、工具结果和状态回调。 |
| side | 重新显示只读的对话侧栏。客户端内展示协作图、成员详情、消息筛选、工作流和回放。交付页显示最新提交与各轮验收结果。 |

`swarm_start` 和 `swarm_resume` 返回 `sideUrl` 和 `panelAction`。前台 Codex 主控调用 `open_in_codex`，Antigravity 主控调用内置浏览器，DeepSeek 插件使用当前会话的右侧浏览器。前两者依赖客户端提供工具并由主控实际调用。隐藏对话可能排队，访问控制由客户端决定。不会调用系统浏览器。注册时加 `--no-open` 关闭自动请求，仍可显式请求 `swarm_panel` 的 side 视图。临时 CLI 没有桌面侧栏时请直接查询状态。

侧栏通过 Server-Sent Events 获取更新通知，并定期拉取最新快照。每个任务保留独立的只读地址。侧栏按对话跟随活动或固定历史，最多显示 8 组，每组展示最近 8 批，另保留打开侧栏时的批次。未绑定的记录单独列出。`swarm_status` 仍按原批次查询，`includeHistory=true` 仅为内嵌面板补充历史卡片。侧栏显示调度摘要和去除路径与分支名的当前仓库工作树清单，省略任务正文、源码、路径、测试日志与审查原文。请勿分享本机地址。批次完成后释放调度器锁，旧侧栏仍可回放。每个项目、每个服务进程保留最近创建的 8 个批次面板。退出进程或重载实现会使旧地址失效。

`swarm_status.panel` 记录本进程最近收到的可见渲染回执，其中 `runId` 为批次，`phase` 和 `status` 为该帧状态，`events` 为事件数，`at` 为接收时间（Unix 毫秒）。页面经过绘制后才回报，浏览器隐藏或处于历史回放时不更新。刚收到的状态可能领先一帧。返回地址、请求排队或读取快照都不能证明页面可见。

从 v0.8 开始，已注册的进程在探索、续作和请求侧栏时检查 Workstation 与 Bridge 的本地源码和界面资源。存在活动批次或其他调用时延后切换。空闲时先加载新实现，再关闭旧服务并释放数据库锁。客户端连接本身、MCP 工具声明和 npm 依赖仍在进程启动时加载，更新这些内容需要重启 MCP 连接。只想迁移旧客户端时可使用 `node bin/hivantoji.mjs preview codex --root DIR --watch`。

`swarm_status` 返回当前批次及检查结果。断开对话后，本地服务可能停止。重新打开同一项目，请原主控查询状态并用 `swarm_resume` 继续已暂停或失败的代码批次。已确认的委派、原生建议和交接随检查点保留。若原生子会话在提供结果前中断，系统拒绝自动重发，需要重新规划。桌面独立、原生观察和文字讨论仅保留回放。

原生会话使用工作台目录中的 `.swarm-local/chat-*.sqlite`，按仓库、主控、范围和人数上限隔离，与项目协作空间的 tasks.sqlite 分开保存。同一绑定一次只运行一个调度器。`hivantoji start --root DIR` 会在任务记录中按项目根目录只读汇总 v1.1 及后续版本的桌面批次，使用自定义 `SWARM_DB` 时仅展示指定数据库中项目匹配的记录，无法通过 MCP 定位原生对话。只读取本次安装内的匹配记录，不接管调度器或复制原文。数据库含明文数据，不应上传。请对可信项目使用最小授权路径，仅在隔离环境执行生成的代码。更多限制见[代码交付](#代码交付)。

## 客户端

[v2.8.0 本地预览指南](../docs/preview-2.8.md) 介绍了快捷对话、五种唤醒方式、监控提醒和追加客户端的步骤。

| 来源 | 发现方式与限制 |
| --- | --- |
| DeepSeek Harness | Windows 优先使用已安装桌面版的 CLI，其次检查用户目录下 Work/deepseek-harness 构建产物。可用 `SWARM_DSH_BIN` 指向已安装的 CLI 的 lib/bin.js。通过 ACP 列举模型和强度。 |
| Antigravity | 优先使用 `SWARM_AGY`，也在 `HIVANTOJI_HOME/bin`、`~/.hivantoji/bin`、Bridge 的 `.runtime`、常规安装目录和 PATH 查找 agy。通过 ACP 获取选项。 |
| Codex | 读取 CODEX_HOME 或 ~/.codex 下的 models_cache.json，缓存不能保证实时权限或额度。 |
| Kimi Code | 通过 `kimi acp` 连接。可设置 `SWARM_KIMI` 指向已安装的程序。原生子任务使用单层 Agent。 |
| OpenCode | 通过 `opencode acp` 连接。可设置 `SWARM_OPENCODE`。原生模式等候子会话的最终回执。 |
| Qwen 等本机模型 | 默认探测 vLLM 的 8000 和 Ollama 的 11434 端口。通过 `/v1/models` 发现模型，使用 `/v1/chat/completions` 读取流式或 JSON 回复。设置 `SWARM_LOCAL_MODEL` 可固定模型，服务启用鉴权时用环境变量 `SWARM_LOCAL_API_KEY`。 |
| 其他 ACP | 将 `SWARM_BRIDGE_CONFIG` 指向 Bridge 配置文件，使用 agents 登记可信程序。客户端需通过 configOptions 公布模型。 |

例如，本机在端口 8000 部署了兼容服务，可在启动前设置以下变量。

```powershell
$env:SWARM_LOCAL_URL = 'http://127.0.0.1:8000/v1'
```

通常模型列表不含思考档位，默认不传。仅当服务明确支持 reasoning_effort 时，可设置 `SWARM_LOCAL_EFFORTS` 为 JSON 对象，例如 `{"my-model":["low","high"]}`，键必须与服务返回的模型 ID 相同。服务是否采纳由后端决定。工作台只连接回环地址，不跟随重定向。请自行核实服务是否将请求转发到云端。

检测到模型只代表客户端公布了该选项。使用桌面账户时，若默认的 deepseek-official 提示 API key 缺失，请在下拉菜单选择已登录的 deepseek-account 模型。Windows 桌面版 CLI 路径可能随升级变化。

## 代码交付

先阅读[动态计划](../examples/validate-metrics.json)。在 Hivantoji 根目录使用 `node bin/hivantoji.mjs start --code 计划.json 仓库根目录 --lead deepseek --max-members 3` 浏览并确认，或用 `node bin/hivantoji.mjs code --apply 计划.json 仓库根目录` 直接执行。省略仓库时使用当前目录。请确认目标 Git 仓库及 Hivantoji 主目录可写、已配置提交身份。建议 Node.js 26。

### 主控与依赖图

| 字段 | 含义 |
| --- | --- |
| goal | 目标、接口与验收条件，最多 4,000 字符 |
| scope | 开启自动规划。填仓库相对路径数组，目录不用尾斜杠。既允许读取也允许写入。`["."]` 覆盖整个仓库中的受支持路径，优先列出确有必要的子目录或文件。 |
| team | 第一项是主控，其余是可重复使用的成员候选。每项给出 id，可指定 model、effort。代码模式的 `--lead deepseek`、`--lead antigravity` 或 `--lead codex` 会交换名单中对应客户端和首项的位置，模型设置随客户端移动。 |
| minMembers / maxMembers | 默认 1 和 4，范围 1–8，不含主控。命令行 `--max-members N` 覆盖上限。示例下限为 2。如只想用一个成员，也要把计划下限改为 1。 |
| files | 可选，限定必须交付的完整文件集合。要让主控仅阅读已有代码，可在 scope 内另用 files 将写入限制到其他文件。 |
| tests | 可选，固定待交付的测试文件，必须属于交付集合。省略时由主控选定。 |
| repairAttempts | 默认 0。明确授权额外调用后设为 1，允许对单次写入前的格式拒收自动补交一次。 |
| acceptance | 可选。指定入口摘要、任务规则和每类独立正反例，可另加产物样本。[完整示例与限制](../docs/validation-v1.5.md) |
| adaptive | 在就绪任务交付后或审查退回时评估分工。授权 scope 的自动规划默认开启，显式 jobs 默认关闭，可用 true / false 覆盖。 |
| change | 可选，首版通过后交给测试作者追加验收要求。 |

主控先看指定 Git HEAD 中符合范围的文件名（最多 1,500 个），选择最多 8 个文件读取（每个最多 6,000 字符），再生成成员、文件、指令及依赖关系。探索与交付基于 Git 提交。验收契约可单独核对尚未提交的本机入口摘要。工作台拒绝循环、未知依赖、重叠写入和越界分工。不同成员可用同一厂商。多人时实现与测试由不同成员负责。无依赖任务可并行，前置提交的文件会传给下游。旧版[固定计划](../examples/metrics.json)省略 scope，仍需主控、实现、测试三项及明确的 files 和 tests。

模型返回完整文件，Bridge 按所有权在各自工作树写入并提交。每批最多 20 个交付文件。支持新增和修改小型文本，不支持删除、改名、二进制、链接或自定义 shell 命令。单文件上限 32,000 个 UTF-16 码元，差异上限 60,000 字符。路径段限英文字母、数字、下划线、点和连字符，首字符限字母、数字或下划线。

### 执行中的重规划

自动模式下，依赖已交付的任务才分配工作树。每批并行工作完成后，主控选择保留方案或提供包含所有保留节点的完整替换方案。每次读取成员的交付摘要和限长内容，最多三次正常评估，总计最多四次，审查退回也能触发。模型返回无效方案时保留原计划。旧检查点沿用旧行为。

- 新方案重新校验所有权、厂商、模型、人数、嵌套、依赖、路径和测试。保留所有已计划文件和测试。显式 jobs 不允许扩展文件范围。自动规划可在授权范围内追加文件。主管关系与依赖分别验证。
- 只能删除尚未分配的成员。已提交任务保持原成员、原分支及文件归属，返工时允许细化任务和调整依赖。保留成员不会为了填补空缺重新编号。指定了原生咨询名额的计划保持成员数，避免占用保留编号。
- `swarm_status` 返回 `adaptive`、`assessments` 和 `revisions`。每次变更保留 `added`、`removed`、`changed`、`previousEdges` 和 `edges`。旧图和当前图随检查点保存。工作树页支持切换依赖版本，交付页显示每次实际调整。
- 桌面客户端仍缓存旧工具清单时，先运行 `hivantoji init` 并重启客户端。兼容旧连接时，可将单独一句「启用独立工作树隔离。」或「启用动态重规划。」放入 `goal`。显式布尔参数优先。

### 自动测试与审查

Bridge 按测试路径自动选择以下工具，混合项目按组执行。每次调用限时 120 秒，不自动安装依赖。

| 测试路径 | 运行方式与准备 |
| --- | --- |
| *.test.js、*.test.mjs、*.test.cjs | Node 内置测试，启用文件读取权限限制。 |
| test*.py、*_test.py | Python 标准库 unittest 按文件发现。示例需要 Python 3.10+，可设置 `SWARM_PYTHON` 为解释器绝对路径。 |
| *.rs | 项目根需有 Cargo.toml。运行 `cargo test --workspace --offline`，需 Rust 工具链、系统链接器以及本地缓存的依赖。可设置 `SWARM_CARGO` 指向 Cargo。 |

Python 和 Rust 在临时副本运行。使用隔离环境和可信仓库，生成的代码、构建脚本和测试可实际访问系统。工作树、精简环境和离线解析依赖不能替代系统级沙箱。源码、模型回复、差异和测试失败信息可能传给多个厂商并明文保存在本地。不要授权秘密或敏感文件。

每轮生成新的候选工作树，测试后由主控开新会话审查差异与报告。测试失败、跳过、没有有效通过结果、审查拒绝或提交不匹配会阻止合并。按文件返工，最多五轮。通过后仅将审查过的确切提交快进合入专用集成分支。交付成功后自动回收本批干净的工作树，保留各分支和提交。用 `git log --graph --oneline 集成分支` 检查结果，或[从分支恢复工作树](../docs/features/worktrees.md#管理和恢复工作树)。原分支和远端由用户管理。

### 代码断点

```sh
node bin/hivantoji.mjs code --apply examples/validate-metrics.json ../validator-demo --plan-only
node bin/hivantoji.mjs code --resume TASK_ID
```

`--plan-only` 仍会调用主控，保存计划后暂停，尚未创建成员工作树。也可以选用 `--pause-after plan`、`replan`（实际变更后）、`work`、`test` 或 `review`，或在网页暂停。将 TASK_ID 换成实际批次 ID。网页续作需用相同的 `--code` 计划、主控、人数限制和仓库重新启动，选中历史任务后继续。命令行续作用数据库中的原计划。两者不能同时调度同一数据库。

成员正在生成代码时，直接说「移交给 Codex」或「把 M2 移交给 Antigravity」。原对话调用 `swarm_handoff`，指定 `provider`，可选 `id` 和 `member`。只替换该成员会话，保留工作树、提交和其他成员。新会话在原文件范围内重新拆分步骤，无需二次确认。接手者可在原有总人数上限内把独立步骤委派给同厂商子会话。启动时显式设置 `nested=false` 可禁用。使用 `swarm_status.reassignments[].decisions` 查看保留、修改、重写以及子成员编号。[v1.6.1 实测](../docs/validation-v1.6.1.md) · [接口、边界与验证](../docs/validation-v1.6.md)

桌面跨厂商代码批次可在执行阶段暂停或失败后[预览并确认单成员换人](../docs/validation-v1.5.md)。换人后保留原批次、已确认提交和其他成员，后续分工固定。旧版已移除的同级目录仅在明确续作、原分支和检查点提交一致且检查通过时重建到受管目录。

保留同一个数据库、仓库路径、基线提交、Hivantoji 主目录及交付分支。暂停时保留工作树。失败后默认保留 7 天，过期并由 Hivantoji 回收的目录可在续作时从匹配检查点的分支恢复。重启后从最近已保存的分工、成员提交、测试或审查结果继续。未完成的请求可能重发和计费。进程在 Git 写入中途退出，或工作树变脏、移动、被删除时，校验可能拒绝恢复，需要检查现场。取消、已完成及旧版代码任务仅供回看。离线测试可运行 `node --test tests/code.test.mjs tests/planner.test.mjs`。

## 文字协作的消息、成本与边界

- 项目协作空间的同厂商和跨厂商文字协作可选择一名主控和 1–8 名成员。一个成员返回完整回复后立即路由，无需等齐其他人。忙碌的收件人先排队，空闲后合并处理积压消息，同一会话不并发。已处理表示收件人返回有效报告并成功保存。页面通过 SSE 收到更新通知，定时刷新作为后备。
- 成员返回 `{"report":"结论","messages":[{"to":"M2","text":"请核算"}]}`。运行时绑定发件人，每次回复向每位同伴最多发一条。每名成员最多处理 3 次，最后一次停止发信。N 名成员单批最多 `2 + 3 × N` 次外层模型调用，重试与客户端内部调用另计。无法投递或格式错误时停止汇总。主控只接收最新报告，报告可能引用同伴消息。
- 当前仅用于文字任务。每个外部客户端在本批次使用独立临时目录，结束、暂停或取消后关闭会话，非空目录保留。拒绝 ACP 审批请求，Codex 采用只读线程。临时目录不能限制客户端已授权的工具。仅使用可信客户端，不输入机密。无法直接寻址厂商未暴露的内部子成员。

## 持久化与恢复

项目协作空间默认在 Hivantoji 安装目录的 `.swarm-local/tasks.sqlite` 保存目标、模型配置、收件箱、报告、消息事件和最终结果。记录明文保存，不自动过期。请保护好文件和访问地址。一个数据库只允许一个工作台负责调度，旁边的 owner.sqlite 文件用于加锁。

「暂停并保存」或 Ctrl+C 后，可在任务记录里继续。如果后台进程异常退出，打开项目总览只会读取记录。选择中断的空间任务，核对原调度器已退出，再按界面提示恢复。恢复时重新检测原模型并建立新会话，按原分工、上一份报告和未确认消息继续。已经确认的报告不会重新执行。中断的外部请求可能重复执行或计费，厂商内部上下文不会跨进程恢复。「取消」保留回放并终止任务。

要同时归档独立 Bridge 任务，给两个进程配置相同的 `SWARM_DB` 绝对路径。例如在工作台根目录设置以下变量，并让独立 Bridge 进程继承该变量。

```powershell
$env:SWARM_DB = Join-Path (Get-Location) '.swarm-local/tasks.sqlite'
```

Bridge 的 serve、run 和 mcp 模式仅保存公开视图的只读快照，包含公开标题、成员关系与状态摘要，不含原始提示词和模型输出。独立进程异常中断时可能只保留最后一次快照。该类记录只能回放。Codex 原生技能仍使用自身的本地会话记录。

## 离线测试

在仓库根目录运行 `node --test tests/host.test.mjs`。测试使用模拟的本机 HTTP 服务与独立 ACP 进程。浏览器测试需要根目录开发依赖，设置 `CHROMIUM_EXECUTABLE` 后运行 `node tests/host-ui.mjs`。

## 可选真实联调

确认三家客户端均登录且有额度，再运行 `node tests/live-team.mjs --live`。脚本使用随机整数验证 DeepSeek 分工和汇总、Antigravity 到 Codex 的消息、Codex 的回复以及各角色会话复用。会产生实际调用，使用独立的 `.swarm-local/live.sqlite`。
