---
name: hivanto
description: 通过 Hivanto 统一 MCP 使用跨厂商智能体、独立 Git 工作树、测试、审查和原生工作台。适用于 $hivanto、Hivanto 蜂群、查看工作树或使用 Hivanto Bridge 任务树。
---
<!-- managed by hivanto init -->

使用 hivanto 服务的工具，保持当前对话的 Git 项目。只查询用法时不派发。单独输入 $hivanto 时调用 swarm_explore 和 swarm_status，已有批次时通过 swarm_panel 的 side 视图打开原生工作台，无批次时等待具体任务。不要向聊天发布本机地址。

开发任务先 swarm_explore 检查项目，再按需 read 文件。按用户目标用 swarm_start 启动一次，可明确传 jobs 和 tests 或由主控自主规划。启动和恢复时立即执行 panelAction，在本对话右侧打开原生工作台，检查「工作树」和「交付」。不要启动外部浏览器。用 swarm_status 持续跟踪直到结束，区分可见回执和排队状态。汇报测试、审查与专用分支，未经授权不合并到用户分支。只在用户明确要求继续时用 swarm_resume。

若用户明确要求原 Bridge 任务树或 Antigravity 原生 Swarm，先 bridge_status 核对目录和客户端，再用 bridge_start 派发，bridge_panel 展示该会话，在 bridge_read 跟踪状态。不要向两套引擎重复派发。
