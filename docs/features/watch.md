# Hivantoji Watch

[English](watch.en.md) · [首页](../../README.md)

从 v2.3.0 起，新对话默认开启本机巡检。工作台和客户端会记住每个已识别对话的选择，重启后仍然生效。新建协作时，选择已有对话会显示上次的开关状态。客户端调用 `swarm_start` 时省略 `watch` 即可沿用偏好，显式传入 `false` 或 `true` 会关闭或开启该对话的监控。Dot 共享和外发通知默认关闭。

同一空间内，首个监控对话默认使用紫色小兔。其他对话先用空闲的固定色，16 色用完后自动补色。结束监控会释放颜色，再次开启时优先恢复原色。耳尖与手中的花同色，表情和动作表示巡检状态。

运行中可在工作台点小兔，选择「关闭本对话监控」。要重新启动，点「监控」→「开启本对话监控」。也可以请主控用本批次的 UUID 调用 `swarm_watch` 的 `stop` 或 `start` 操作。对话侧栏只读。手动关闭后，后续批次都保持关闭，直到主动开启。同一原生对话移入项目后也沿用原选择。客户端启动时如未确认对话身份，面板显示「监控 · 等待识别」。默认先不巡检，协作正常进行。可随时点「监控」选择「立即开启」或「保持关闭」，也可通过 `swarm_watch` 手动开关。手动开关立即生效并停止本批次的后台识别。身份未确认时，选择只对本批次有效，不会改写其他对话的偏好。确认身份后，仍在运行的批次才会应用该对话的偏好。前 90 秒约每 1.25 秒重试一次，之后每 15 秒重试一次，直到识别成功或批次结束。已结束的批次不会补开监控。

同一空间的监控共享一个本机后台进程，不增加蜂群成员，不调用模型，不读源文件，不接管任务。关闭页面不停止监控。关闭主控或让电脑休眠仍可能中断任务。整台电脑离线时，本地进程无法发出提醒。

## 操作

从安装目录运行下列命令。将 PROJECT 替换为项目根目录，UUID 替换为该批次的完整编号。自定义数据库沿用相同的 SWARM_DB。

```text
node bin/hivantoji.mjs watch start --root PROJECT --run UUID
node bin/hivantoji.mjs watch status --root PROJECT
node bin/hivantoji.mjs watch incidents --root PROJECT --run UUID
node bin/hivantoji.mjs watch mute --root PROJECT --run UUID
node bin/hivantoji.mjs watch unmute --root PROJECT --run UUID
node bin/hivantoji.mjs watch stop --root PROJECT --run UUID
```

静默期间继续检查，取消尚未发送的通知。恢复后只提醒新事件。停止后取消订阅，移除该批次的监控记录，不影响任务。任务暂停、取消、失败或完成后停止检查，保留最后一次监控摘要。所有订阅结束且通知队列处理完毕，后台进程自动退出。恢复执行需重新订阅。后台异常退出后可重新执行 start。

## 小兔子的状态

正常时眨眼，异常时竖耳，等用户决策时歪头，成功时挥手，暂停或停止时打盹，失联时垂耳。展开可看最近事件，回放时只显示该批次最新监控摘要。开启系统的减少动态效果选项可停用动画。

在项目协作空间的监控详情或宽度超过 380 像素的对话侧栏展开 Watch，可看到批次花园。启动后萌芽，开始工作时抽枝，成员交付或进入测试、审查后含苞，批次完成时开花。续作按本轮记录重新判断，暂停或断线保留已有进展，信息不足时可以不显示花草。测试、验收和合入结论以「交付」页为准。消息中的嵌入卡片使用静态表情。

每 10 秒检查一次。监控快照超过 45 秒未更新时显示失联。支持心跳的调度服务每 15 秒更新已订阅标记，90 秒没有心跳报告 W11。旧进程缺少心跳时不推断存活。长时间无成员活动（15 分钟）或缺乏确认进展（30 分钟）只能说明需要关注，不能证明卡死。测试阶段忽略这些计时。原生模式只使用已捕获的公开事件。W03 和 W09 需要来源明确提供等待决策或额度用尽标记，未提供时不猜测。

监控记录在用户目录的 `.hivantoji/watch` 下，可用 HIVANTOJI_HOME 更换基目录。每个项目单独保存快照、最多 32 条批次事件和通知队列。只读打开任务库，每次核对项目和批次，不获取调度锁。源库消失时可通过 CLI stop 解除订阅。

<img src="../watch-zh-CN.png" width="440" alt="批次完成时的小兔与盛开的花朵">

*示例使用模拟的 Codex 批次，未向真实手机发消息。*

## Dot

Watch 绑定项目中的一个批次及其当前执行。切到另一个批次时，批次页只显示所选批次的小兔，原批次继续在后台监控。即使视图跟随对话的最新批次，监控、静默设置和 Dot 授权也不会转移。新批次使用独立的监控记录。恢复已暂停的批次时需手动开启监控。

从 v1.9.2 起支持在[已连接电脑的 Dot](https://learn.chatgpt.com/docs/dots/computers-and-apps) 中定时读取一份脱敏摘要。默认不分享。电脑需保持在线、ChatGPT 桌面应用打开并允许该 Dot 访问本机。主控可以是 Antigravity、DeepSeek 或 Codex。Hivantoji 不会创建云端计划，也不要求将本机服务开放至公网。

1. 推荐在安装目录执行一次 `node bin/hivantoji.mjs watch dot-install`，将专用只读技能装到当前用户的 Codex 技能目录。切换安装位置后重新执行。也可让 Dot 委派已连接电脑上的 Codex，在同一项目使用 `swarm_dot_read`。若找不到工具，刷新客户端的 MCP 注册。
2. 在工作台选中正在监控的批次，点小兔 →「开放本地摘要」→「复制指令」。也可在原会话明确要求「向 Dot 开放本次执行的只读摘要，给我巡检指令」。主控确认 Watch 正在运行后调用 `swarm_watch` 的 `dot-enable`。
3. 将指令只交给自己的 Dot。先让它试读，再确认它[实际保存的巡检计划](https://learn.chatgpt.com/docs/dots/tasks-and-memory)和 ChatGPT 通知权限。指令建议每 5 分钟一次，能否执行及实际间隔由客户端、账号和组织策略决定。Dot 检查可能消耗对应账户额度。工作台的「Dot 摘要已开放」只代表可以本地读取。
4. 按需选择通知条件。全部（默认）包括暂停和异常，重要只提醒完成、失败、需要决策、心跳或采集失联，完成类仅提醒成功和失败。过滤只影响主动提醒。静默时读取仅返回静默状态、检查时间和结束标志。
5. 关闭本地摘要可立即撤销读取。停止 Watch 也会撤销。暂停、完成、失败或取消后保留该次最后摘要至授权到期，供 Dot 下一次检查。每次授权最多 24 小时，恢复执行需重新开启。撤销无法撤回已读内容。请在 Dot 的 Activity 中确认计划已停止。

```text
node bin/hivantoji.mjs watch dot-enable --root PROJECT --run UUID
node bin/hivantoji.mjs watch dot-read --feed FEED
node bin/hivantoji.mjs watch alerts --root PROJECT --run UUID --alerts important
node bin/hivantoji.mjs watch dot-disable --root PROJECT --run UUID
```

FEED 是 dot-enable 返回的本机订阅编号，只在本机有效，不要贴进公开工单。dot-read 只读按授权单独生成的 JSON 快照。Watch 采用原子替换，避免 Windows 只读环境打开 SQLite 的共享文件。原有 1.9.1 授权缺少快照时，在原工作台重新开放并复制指令。工作台的「手动确认进度」只记录你在当前授权下核实的最高阶段。看到 Dot 对话中的提醒可以选择「已发提醒，手机送达未知」，看到手机系统通知后再确认送达。复制指令和查询本身都不会自动确认送达。

若遇到 DOT_ACCESS（读取权限）、DOT_BUSY（暂时繁忙）或 DOT_DATA（数据或版本不兼容），在已明确项目并允许委派时，技能会指示 Dot 用新 Codex 会话通过同一项目的 swarm_dot_read 复查一次。工具缺失请刷新注册并新开会话。DOT_DENIED 表示订阅或授权无法验证，立即停止，回原工作台核对。不要把项目路径或订阅号发到公开渠道。

字段包括监控健康、告警代码、阶段、成员数、依赖数和有证据的测试结论。不会返回文件、路径、提示、私有消息、模型名、Git 标识或账户数据。partial 表示观测不全。event 是去重标识，notify 代表符合提醒条件，finished 表示本次执行的巡检结束。该接口提供最新快照，短于巡检间隔的瞬时事件可能已解除。若电脑休眠或断网，不能保证及时送达。没有任何来自手机的控制或执行权限。

## 可选的 HTTPS 通知

本地监控默认不外发。仅在可信的本机用户目录创建 `~/.hivantoji/watch/webhook.json`（或 `HIVANTOJI_HOME/watch/webhook.json`），只给本人读取权限。填入自己控制的 HTTPS 接收地址，按需添加 Bearer 凭据。不要提交配置、公开本机面板或向对话粘贴密钥。

```json
{"url":"https://example.invalid/watch","token":"REPLACE_LOCALLY"}
```

```text
node bin/hivantoji.mjs watch test --webhook
node bin/hivantoji.mjs watch start --root PROJECT --run UUID --webhook
```

第一条命令发送一条真实的测试请求，第二条只为指定执行启用外发。通知仅包含事件标识、批次短编号、时间、规则编号及可选成员编号、模式、阶段和主控类型。不含原始提示、成员正文、工作树、路径或账户数据。2xx 表示对方接收请求，不能证明手机送达。超时、限流和服务端错误在 30 秒、2 分钟、10 分钟、30 分钟后重试，接收方可按 Idempotency-Key 去重。已发出的请求无法撤回。更换目标或凭据后，原队列不会转发至新目标，请重新设置订阅。
