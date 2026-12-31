# Hivantoji v1.5.0 交付验收与续作

## 先判断哪里失败

在原对话里调用 `swarm_status`，核对返回的 `id`。侧栏默认跟随同一授权项目的最新批次。点「固定此批次」可对照旧交付，点「跟随最新批次」切回最新活动。固定时，时间轴的「最新」只返回所选批次的末尾。状态查询和渲染回执都保留批次标识。

| 字段 | 如何解读 |
| --- | --- |
| `members[].status`、`rejections` | 成员交付的终态、尝试序号和拒收码。文件代号 F1 从该成员的文件列表首项开始。未记录的长度和路径代号可为空。 |
| `metrics.pending`、`pending` | 前者统计消息回执，后者列出仍需交付的成员。消息全部收到后仍可能有工作待完成。 |
| `checks[].suites[].failures` | 先提取失败编号、错误码和可定位的行列，再精简输出。例如 `#6 ERR_ACCESS_DENIED T1:42:3` 指计划中第一个测试文件第 42 行第 3 列。编号 0 表示运行器或整组失败。 |
| `checks[].contractPassed` | 该轮独立验收结果。未配置独立验收时省略。成员测试通过后仍可能因独立验收失败而退回。 |
| `acceptance.artifacts`、`acceptance.merged` | 分别报告指定样本是否通过、通过审查的提交是否合入本批专用分支。两者都不代表项目全部工作完成。 |

### 成员交付被拒

| 错误码 | 处理方式 |
| --- | --- |
| `DELIVERY_JSON`、`DELIVERY_FORMAT` | 回复须为合法 JSON，`files` 必须是从文件路径到文本的对象。 |
| `DELIVERY_EMPTY`、`DELIVERY_MISSING` | 首次交付须覆盖所有分配文件。返工至少提供一个实际修改的文件。 |
| `DELIVERY_OUT_OF_SCOPE` | 检查成员获分配的路径，避免为了消除错误扩大授权。 |
| `DELIVERY_NOT_STRING`、`DELIVERY_BLANK`、`DELIVERY_NUL` | 文件必须是非空白字符串，且不能含 NUL。 |
| `DELIVERY_TOO_LONG` | 单文件上限为 32,000 个 UTF-16 码元。精简文件或重新规划分工。 |
| `DELIVERY_UNKNOWN` | 旧事件只能证明成员被拒收。不能由此推断文件超长或发生了越权写入。 |

`repairAttempts` 默认是 0。明确授权额外调用后，可在代码计划或 `swarm_start` 中设为 1。仅对写入前发现的结构性问题自动请求该成员补交一次。工作树异常、提交错误和测试失败另行处理。Node 测试只读候选工作树，无法写临时文件、读取范围外路径或启动子进程。可把读取器作为函数参数，在内存中构造数据并调用 CLI 入口函数。

## 为项目增加独立验收

在项目基线中准备可信测试和可公开的最小样本。把下列字段加入代码计划或 `swarm_start`。示例摘要为占位值，须替换为实际文件字节的 SHA-256 小写十六进制。

```json
{
  "acceptance": {
    "rules": "导入器接受标准记录和带来源的扩展记录。扩展记录必须带来源，普通记录不得使用扩展标识。",
    "entries": [
      {"path": "scripts/import.bat", "sha256": "0000000000000000000000000000000000000000000000000000000000000000"}
    ],
    "families": [
      {
        "name": "extended",
        "positive": "tests/extended-valid.test.mjs",
        "negative": "tests/extended-invalid.test.mjs",
        "artifact": {
          "test": "tests/extended-sample.test.mjs",
          "fixture": "samples/extended.json",
          "sha256": "1111111111111111111111111111111111111111111111111111111111111111"
        }
      }
    ]
  }
}
```

在目标仓库根目录获取摘要。

```powershell
(Get-FileHash -LiteralPath scripts/import.bat -Algorithm SHA256).Hash.ToLowerInvariant()
(Get-FileHash -LiteralPath samples/extended.json -Algorithm SHA256).Hash.ToLowerInvariant()
```

1. 在授权范围内指定 1–8 个入口和最多 3,000 字符的规则。入口可以尚未提交。Hivantoji 核对路径和摘要，不会因为列在 `entries` 就执行脚本。规则、入口路径与摘要会提供给主控和成员，请勿写入敏感信息。
2. 指定 1–6 类任务，每类分别准备合法输入和相邻非法输入的测试。反例测试应断言程序正确拒绝错误记录。测试和样本要在 Git 基线的授权索引内，最多索引 1,500 个文件。测试使用独立的 Node `*.test.js`、`*.test.cjs` 或 `*.test.mjs` 文件。成员不可改写这些文件或入口。
3. 可为每类添加一个 `artifact`。由独立测试读取并核验指定样本。期望值应来自项目规范或其他独立来源，避免从被测输出反推。开发者负责核实样本来源和测试断言。每类都提供样本且通过时才显示「产物样本通过」。缺少样本时显示「尚未核验」，指定的样本测试失败则阻止合入。
4. 每轮分别运行成员测试和各项独立检查。任一检查失败、跳过或没有通过的用例都会阻止合入。续作时重新核对基线和验收依据，合入前再核对入口。该设置仅适用于声明它的批次。省略 `acceptance` 时沿用原测试流程，无须提供样本或入口摘要。

## 在原批次只换一名成员

适用于已暂停或失败且处于 `work` 阶段的桌面跨厂商代码批次。成员必须仍在 `pending` 中，新厂商必须已在原计划内且可用，可以选择原主控厂商。包含原生咨询的成员不能通过此方式换人。

先仅预览。将下方 ID 替换为原批次的完整 ID。

```json
{
  "id": "00000000-0000-4000-8000-000000000000",
  "reassign": {"member": "M3", "provider": "codex"}
}
```

`swarm_resume` 返回原团队与新团队、待提交成员、可复用提交、可能费用和 `confirm`。预览不调用模型。用户确认后，在同一个 `reassign` 对象内增加返回的 `confirm`，再次调用 `swarm_resume`。批次内容变化后须重新预览。替换成员使用新会话和新厂商的默认模型，后续固定团队。已确认提交保留，后续审查仍可要求返工。原集成分支继续使用。

## 本地验证

在安装好开发依赖的 Hivantoji 仓库中运行以下命令。若没有安装 Playwright 自带浏览器，可将 `CHROMIUM_EXECUTABLE` 指向已安装的 Chrome。

```powershell
npm test
npm run test:ui
npm run test:ui --workspace=bridge
```

- [交付边界](../bridge/test/delivery-diagnostics.test.js)和[成员补交](../tests/delivery-diagnostics.test.mjs)覆盖长度上限、拒收顺序、补交次数和安全诊断。
- [独立验收](../tests/acceptance.test.mjs)用真实临时 Git 仓库复现成员测试通过但样本失败、续作时入口变化、旧工作树恢复和历史拒收。
- [成员换人](../tests/reassign.test.mjs)检查预览无调用、确认失效和仅替换一名成员。[面板回归](../tests/panel-history-ui.mjs)覆盖新批次、历史固定、回放、重连和窄屏。
- 这些测试使用模拟模型。真实厂商的可用性和费用取决于本机配置。需要 Python 和 Rust 的混合测试还要安装对应工具链并启用 `SWARM_TEST_LANGUAGES=1`。

[返回首页](../README.md) · [完整代码交付说明](../host/README.md#代码交付)
