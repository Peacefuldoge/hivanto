[Hivantoji 首页](../../README.md) / [功能指南](../../README.md#功能指南)

# 第一次协作

**简体中文** · [English](first-task.en.md)

先检查当前对话识别到的仓库和成员。

> 用 Hivantoji 的 swarm_explore 报告当前 Git 仓库、基线、可用成员和人数上限，不开发、不改文件。

确认目录后可以直接说明目标。

> 用 Hivantoji 启动蜂群，探索当前仓库，为解析器增加空输入处理和回归测试。最多两名成员，分别实现和测试。自动打开原生工作台，测试、独立审查并合入专用分支后报告提交号。

**三端的操作相同，当前客户端担任主控。** 主控可以自主规划依赖图，也可以按你的指示分工。无需手写 task.json。测试或审查未通过时可以退回成员返工。通过后只更新本地 `swarm/…` 专用分支，原分支与远端保持不变。合入自己的主分支前请核对差异。

| 需求 | 在新对话中说 |
| --- | --- |
| 查进度 | 用 Hivantoji 的 swarm_status 核对当前批次、测试和审查结果。 |
| 重开面板 | 用 Hivantoji 的 swarm_panel side 重新打开原生工作台，不要再派发。 |
| 代码断点续作 | 用 Hivantoji 确认暂停原因，然后用 swarm_resume 从该代码批次的检查点继续。 |
| 排查交付失败 | 用 Hivantoji 核对拒收码、失败测试编号和待提交成员。区分成员测试、独立验收和样本核验，先不要重试。 |
| 只预览换人 | 用 Hivantoji 预览把该批次待交付的 M3 换成 Codex。列出保留的提交、团队变化与可能费用，等我确认后再续作。 |
| 原 Bridge 任务树 | 用 Hivantoji 的 bridge_status 检查当前项目，再由 bridge_start 派发两个只读任务，使用 bridge_panel 查看。 |

Codex 也可单独输入 `$hivantoji` 检查连接。Codex 与 Antigravity 需要主控调用内置浏览器，隐藏对话可能排队。DeepSeek 插件仅响应前台会话新增的 Hivantoji 工具结果。页面通过 SSE 和定期刷新同步，`swarm_status.panel` 返回最后一次可见的实时渲染回执。关闭面板不等于取消任务。

---

[返回功能指南](../../README.md#功能指南) · [直接用当前对话的原生蜂群](native.md)
