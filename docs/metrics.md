# 协作指标工具

### v0.9 的指标导出

本次三端协作新增 `tools/metrics_xml.py`、`metrics_yaml.py`、`metrics_prometheus.py`、`metrics_env.py` 与 `metrics_properties.py`。每个模块提供同名函数，输入统计 JSON 字符串，输出对应格式的文本。复用 `tools.validate_metrics.validate`，无效输入抛出 `ValueError`，无需第三方 Python 包。

### v0.8 的统计函数

各函数位于同名的 `tools/metrics_*.py` 模块，参数为统计 JSON 字符串。无效输入抛出 ValueError。

- `metrics_jsonl` 输出键名排序的紧凑 JSON 行，`metrics_compact` 返回固定顺序的五整数元组。
- `metrics_sessions` 计算人均会话数，`metrics_density` 计算每个会话的平均消息数。分母为零时返回 0.0。
- `metrics_pending` 判断是否有待处理消息，`metrics_html` 导出带表头的 HTML 统计表。

### v0.7 的统计函数

从仓库根目录导入下列函数，传入单个有效的统计 JSON 字符串。校验失败时均抛出 ValueError。

| 函数 | 结果 |
| --- | --- |
| `tools.metrics_nonpeer.metrics_nonpeer` | 消息总数减去成员间直连消息数 |
| `tools.metrics_tsv.metrics_tsv` | 含表头和一行数据的 TSV 文本 |
| `tools.metrics_load.metrics_load` | 每名成员平均消息数，成员为零时返回 0.0 |

### 桌面对话开发的三个 Python 函数

从仓库根目录导入 `tools.metrics_csv.metrics_csv`、`tools.metrics_ratio.metrics_ratio` 或 `tools.metrics_markdown.metrics_markdown`，传入一个协作统计 JSON 字符串，分别得到 CSV、消息占比字典或 Markdown 表格。非法输入抛出 ValueError。

### 命令行统计工具

从工作台根目录执行 `python -m tools.format_metrics` 可将一个 JSON 转成五行文本。`python -m tools.compare_metrics` 读取两行 JSON，计算后一批减前一批的差值。`python -m tools.merge_metrics` 按行读取互不重叠的批次，输出逐字段合计。均从标准输入读取，非法输入返回 `INVALID` 和退出码 1。

### 离线校验协作统计

在 PowerShell 中执行 `Get-Content -Raw ./swarm-metrics.json | python tools/validate_metrics.py`。工具只输出 `OK` 或 `INVALID`，退出码分别为 0 和 1。它检查字段集合、重复键、非负整数及消息数约束。[三方开发、断点续作与返工记录](docs/validation-v0.4.md)

### 导出协作统计

选择当前批次或历史记录，点击「导出协作统计 · JSON」。导出的五项数值分别为成员数、累计会话数、有效消息数、成员间消息数、待确认消息数。文件不含消息正文、成员名称或项目路径。

统计模块和对应测试由三方真实联调产生。[查看开发、退回和复测记录](code-validation.md)
