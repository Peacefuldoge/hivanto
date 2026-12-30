# Hivanto Watch

[English](watch.en.md) · [首页](../../README.md)

在运行中的对话里说「为当前批次开启 Watch」。主控用本批次的 UUID 调用 `swarm_watch` 的 `start` 操作。也可以在独立工作台选择当前项目的运行中批次，点击「开启本批次监控」。对话侧栏只读。看不到新工具时，重启客户端以刷新工具列表，无需重开批次。

Watch 默认关闭。开启后每个项目共享一个本机后台进程，不增加蜂群成员，不调用模型，不读源文件，不接管任务。关闭页面不停止监控。关闭主控或让电脑休眠仍可能中断任务。整台电脑离线时，本地进程无法发出提醒。

## 操作

从安装目录运行下列命令。将 PROJECT 替换为项目根目录，UUID 替换为该批次的完整编号。自定义数据库沿用相同的 SWARM_DB。

```text
node bin/hivanto.mjs watch start --root PROJECT --run UUID
node bin/hivanto.mjs watch status --root PROJECT
node bin/hivanto.mjs watch incidents --root PROJECT --run UUID
node bin/hivanto.mjs watch mute --root PROJECT --run UUID
node bin/hivanto.mjs watch unmute --root PROJECT --run UUID
node bin/hivanto.mjs watch stop --root PROJECT --run UUID
```

静默期间继续检查，取消尚未发送的通知。恢复后只提醒新事件。停止后取消订阅，移除该批次的监控记录，不影响任务。任务暂停、取消、失败或完成后停止检查，保留最后一次监控摘要。所有订阅结束且通知队列处理完毕，后台进程自动退出。恢复执行需重新订阅。后台异常退出后可重新执行 start。

## 小兔子的状态

正常时眨眼，异常时竖耳，等用户决策时歪头，成功时挥手，暂停或停止时打盹，失联时垂耳。展开可看最近事件，回放时只显示该批次最新监控摘要。开启系统的减少动态效果选项可停用动画。

每 10 秒检查一次。监控快照超过 45 秒未更新时显示失联。支持心跳的调度服务每 15 秒更新已订阅标记，90 秒没有心跳报告 W11。旧进程缺少心跳时不推断存活。长时间无成员活动（15 分钟）或缺乏确认进展（30 分钟）只能说明需要关注，不能证明卡死。测试阶段忽略这些计时。原生模式只使用已捕获的公开事件。W03 和 W09 需要来源明确提供等待决策或额度用尽标记，未提供时不猜测。

监控记录在用户目录的 `.hivanto/watch` 下，可用 HIVANTO_HOME 更换基目录。每个项目单独保存快照、最多 32 条批次事件和通知队列。只读打开任务库，每次核对项目和批次，不获取调度锁。源库消失时可通过 CLI stop 解除订阅。

## 可选的 HTTPS 通知

本地监控默认不外发。仅在可信的本机用户目录创建 `~/.hivanto/watch/webhook.json`（或 `HIVANTO_HOME/watch/webhook.json`），只给本人读取权限。填入自己控制的 HTTPS 接收地址，按需添加 Bearer 凭据。不要提交配置、公开本机面板或向对话粘贴密钥。

```json
{"url":"https://example.invalid/watch","token":"REPLACE_LOCALLY"}
```

```text
node bin/hivanto.mjs watch test --webhook
node bin/hivanto.mjs watch start --root PROJECT --run UUID --webhook
```

第一条命令发送一条真实的测试请求，第二条只为指定执行启用外发。通知仅包含事件标识、批次短编号、时间、规则编号及可选成员编号、模式、阶段和主控类型。不含原始提示、成员正文、工作树、路径或账户数据。2xx 表示对方接收请求，不能证明手机送达。超时、限流和服务端错误在 30 秒、2 分钟、10 分钟、30 分钟后重试，接收方可按 Idempotency-Key 去重。已发出的请求无法撤回。更换目标或凭据后，原队列不会转发至新目标，请重新设置订阅。
