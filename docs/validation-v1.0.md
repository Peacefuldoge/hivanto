# Hivantoji v1.0.0 验收记录

2026-12-30 · Windows 桌面 · Node.js 26.14.0 · Git 2.56.1

## 三端实际开发

在本地 `hivantoji` 安装中执行统一注册。原有 Workstation 与 Bridge 注册保留。DeepSeek Harness 和 Antigravity 在桌面应用的新对话框输入中文任务，Codex 通过桌面应用新建前台项目对话。三个客户端均调用 Hivantoji 的 `swarm_*` 工具，未使用演示模型或手写任务文件。

为复用三端已打开的同一个项目，验收目标选择原 Workstation 仓库的 `e1675f8d`。每批要求只写一个工具模块和一个测试文件，M2 依赖 M1。各批在独立工作树通过 Node 测试、独立审查和专用分支合并。原项目 main 未改动。Hivantoji 仓库使用 SHA-1，验收目标仓库使用 SHA-256。导入前逐一比对了六个文件的原始 Git 对象哈希。

| 桌面主控 | 实现 → 测试 | 功能 | 批次前缀 | 验收仓库的集成提交 | Hivantoji 提交 |
| --- | --- | --- | --- | --- | --- |
| DeepSeek Harness | Codex → Antigravity | 统计分离、锁定、可清理、裸仓库 | `30c3b523` | `f8c5e0b1` | `99fbe3e` |
| Antigravity | Codex → DeepSeek | TSV 工作树清单 | `307048d2` | `912b49ae` | `13df885` |
| Codex | DeepSeek → Antigravity | 解析 Git 的 NUL 分隔记录 | `1a22807a` | `6e43af77` | `a68636d` |

这三个模块共同用于 `hivantoji worktrees`。独立工作台也使用其中的解析和统计模块。导入后的测试在新仓库再次通过。

## 原生界面观察

- DeepSeek Harness 0.4.0-rc.2 的右栏自动展开，在窄屏下实见 M1 提交 `1e8af998`、M2 开发中，结束后两名成员均已提交，C1 审查通过，目标已合并。安装阶段报告了本机旧版第三方 `dsh-subagent-codex` 的兼容性警告，未启用版本豁免。Hivantoji 不依赖该插件。
- Antigravity 在内置浏览器显示 Hivantoji。M1 提交 `2b93d8b9`，M2 提交 `112ae8d4`。候选 C1 由审查中变为审查通过，集成目标从待合并变为已合并，提交均为 `912b49ae`。客户端对新 MCP 工具和本机地址有独立授权流程。
- Codex 前台新对话中，内置浏览器显示 M1 开发中和 M2 等待依赖，随后显示成员提交 `ea7f4bad` 与 `c1d497fb`。运行中可见渲染回执记录了 12 个事件。结束时核对了两个成员分支、C1 和目标分支。下图用保存的真实批次重新渲染，未截取聊天或带临时凭据的地址栏。

> 本文的工作台截图于 v1.3.1 使用原批次的脱敏记录重新生成。验收数据和结论仍对应原版本。

![Codex 批次的工作树与目标分支](hivantoji-worktrees.png)

## 自动化回归

| 范围 | 结果 |
| --- | --- |
| 根项目 Node 测试 | 81 通过，0 跳过 |
| Bridge Node 测试 | 66 通过，0 跳过，含本机 Python 和 Rust 运行器 |
| Python unittest | 306 通过 |
| Chromium 工作台 | 仓库清单和筛选、工作树页签、侧栏、MCP 内联视图、消息、回放、交付及断线轮询通过 |
| Chromium Bridge | 控制台与随仓工作台检查通过 |

三次真实任务都在第一轮通过。另用临时 Git 仓库测试首轮失败、返工、第二轮集成和检查点恢复，避免把模拟返工计入三次真实验收。

用空白用户配置从干净克隆运行 npm ci --omit=dev --ignore-scripts，核对独立工作台首页、仓库清单及统一 MCP 的 12 个工具。实际调用 swarm_explore 和 bridge_status，两者均指向该克隆。该机的 agy 需要额外配置路径，未配置时 doctor 如实报告未检测到。
