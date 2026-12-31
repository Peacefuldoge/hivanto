# Hivantoji 授权来源核查 / Licensing review

基线为 [v2.0.0 · 8ac5fa6](https://github.com/Peacefuldoge/hivantoji/tree/8ac5fa692498be187968f8a2c2df06f8004f0f2c)，共 380 个跟踪文件。报告记录本次新增许可前的状态，不能证明所有权或替代法律意见。

## 已核实的记录

| 对象 | 证据 | 处理 |
| --- | --- | --- |
| Hivantoji 主仓库 | 47 次提交，Git 作者名均为 Peacefuldoge。基线没有根 LICENSE，未找到单独的版权转让或贡献者授权记录。 | 新许可仅适用于包含声明的修订及有权授权的内容。 |
| 两个前身 | 首次导入 [a97fcd7](https://github.com/Peacefuldoge/hivantoji/commit/a97fcd7) 的 158 个文件逐一与本机原仓库指定提交比对。bridge/ 去除目录前缀后对应 Swarm Bridge 9b1b8bb，其余对应 Swarm Workstation e1675f8。158 个文件内容全部一致。 | 两个来源的可达历史分别有 13 和 119 次提交，作者名均为 Peacefuldoge。导入时均未见独立许可文件。作者名一致不能替代权利人确认。 |
| 软件和技能 | 包括本机工具、服务端、前端模板、测试、安装脚本和作为运行指令的 Markdown。检查文件名、版权标记、导入来源与锁定依赖。 | 项目自有部分按 MPL-2.0。两个 HTML 中的品牌图形按资源边界单列，通用 CSS、动画和逻辑仍用 MPL。 |
| 依赖 | 两份锁文件均列出相同六个外部包。核对本地包清单、LICENSE 及可见的 NOTICE。 | [第三方清单](../THIRD_PARTY_NOTICES.md)保留 MCP 过渡条款。开发工具及外部客户端未重新授权。 |
| 文档与图片 | 基线包含 66 个 Markdown、49 张 PNG、2 个 SVG、1 个 GIF。逐张浏览 PNG 缩略图，并单独复核六张交接图。 | 原创文档正文 CC BY 4.0。图片不随正文授权，截图中的第三方元素不在品牌授权内。 |
| 品牌 | v2.0.0 的兔耳花、Watch 和花园由既有兔子形象及 AI 辅助设计演变，经 SVG 与 CSS 实现。六态 GIF 由项目图形渲染。 | 仅对可授权的美术表达给予有限许可。未确认 AI 辅助部分可独占，未完成近似图形及商标检索。 |

## 图像来源复核

- 两个前身仓库导入时只有两张 PNG。Swarm Bridge 的 bridge/docs/dashboard.png 可追溯到 3aaf76d，截图脚本见 [check-ui.js](../bridge/scripts/check-ui.js)。Swarm Workstation 的 docs/preview.png 可追溯到 808ae43，截图脚本见 [preview.cjs](../tests/preview.cjs)。Hivantoji 在 f58b061 更新了后者。
- [e0112be](https://github.com/Peacefuldoge/hivantoji/commit/e0112be) 加入的[六张移交截图](features/handoff.md)展示 Hivantoji 工作台。文件名中的 Codex 和 Antigravity 指参与移交的客户端。图中的第三方名称、输出及其他受保护内容仍归各自权利人。
- Watch 动画兔子首次出现于 Hivantoji 的 [4c94673](https://github.com/Peacefuldoge/hivantoji/commit/4c94673)。后续 7a22eac 和 8ac5fa6 记录了动图与兔耳花设计的演变。前身仓库的界面沿革与这部分 AI 辅助美术分开记录。

## 持续维护事项

1. 由维护者确认有权许可两个前身仓库的历史导入和后续贡献，尤其是雇佣、委托、共同作者与外部代码片段。若存在例外，先补授权、标明单独条款或替换。
2. 新增或替换截图时复核示例内容、模型输出和隐私信息，优先使用本地演示数据。
3. 保留原始设计记录，核查品牌名称和图形。商业使用、修改版托管和单独销售美术素材的边界见[品牌许可](../BRAND_LICENSE.md)。
4. 发行独立安装包时检查随包声明、源代码获取方式、第三方通知和品牌授权。变更依赖后重新核对版本。已发布标签不随工作区文件自动改变。

## English summary

At v2.0.0 the repository had no top-level license. All 158 imported files matched the two source revisions byte for byte. One recorded author name across all three histories is evidence of provenance, not proof of title. Six npm dependencies were checked against the installed license files. The two original dashboard captures came from Swarm Bridge and Workstation. All six v1.6.1 handoff images show the Hivantoji workspace. Their filenames identify participating clients. The animated Watch rabbit originated in Hivantoji and later evolved through AI-assisted design. Third-party names and content remain outside the grant. Check packaging and preserve third-party notices. No trademark clearance or exclusive ownership of generated material is asserted.

[License map](../LICENSING.md) · [Mozilla MPL FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/) · [CC BY legal code](https://creativecommons.org/licenses/by/4.0/legalcode.en)
