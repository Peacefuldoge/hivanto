# 第三方声明 / Third-party notices

本清单按 v2.3.0 的两份 npm 锁文件及本地已安装包核对。第三方权利由各自条款决定。源码仓库未跟踪 node_modules。分发包含依赖的安装包时，请同时保留实际版本的许可、版权声明、NOTICE 和适用的变更记录。

Inventory for the root and Bridge lockfiles at v2.3.0. The source checkout does not vendor node_modules. When bundling dependencies, keep the notices, copyright statements, licenses and required change notices from the versions actually included. The links below are references, not substitutes for packaging the applicable notices.

| npm package | Version | Use | Terms |
| --- | --- | --- | --- |
| @agentclientprotocol/sdk | 2.16.1 | ACP | [Apache-2.0](LICENSES/third-party/Apache-2.0.txt) |
| @modelcontextprotocol/server | 2.6.0 | MCP | [MCP transition notice and terms](LICENSES/third-party/MCP.txt) |
| @modelcontextprotocol/core | 2.6.0 | MCP dependency | [MCP transition notice and terms](LICENSES/third-party/MCP.txt) |
| @opentelemetry/api | 1.9.1 | Indirect dependency | [Apache-2.0](LICENSES/third-party/Apache-2.0.txt) |
| zod | 4.6.7 | Validation | [MIT · Colin McDonnell](LICENSES/third-party/Zod.txt) |
| qrcode-generator | 2.0.4 | Offline QR generation | [MIT · Kazuhiko Arase](https://github.com/kazuhikoarase/qrcode-generator) © 2009 |
| jsqr | 1.4.0 | Test-only QR decoding | [Apache-2.0](LICENSES/third-party/Apache-2.0.txt) |
| playwright-core | 1.66.1 | Development and browser tests | [Apache-2.0](LICENSES/third-party/Apache-2.0.txt), bundled NOTICE and ThirdPartyNotices.txt |

MCP 的两个包虽在清单中标为 Apache-2.0，随包 LICENSE 仍保留未完成重新许可的历史 MIT 贡献。文档部分另有 CC BY 4.0 说明。两个包的许可原文相同，已保留一份完整副本。

The MCP packages declare Apache-2.0 in metadata. Their identical LICENSE files also preserve earlier MIT contributions without relicensing consent and distinguish documentation from specifications. The combined notice is reproduced above. Playwright's NOTICE credits Microsoft and Puppeteer-derived code. If redistributing Playwright, include its full LICENSE, NOTICE and ThirdPartyNotices.txt from the installed package, plus the terms of any browsers distributed.

Codex、Antigravity、DeepSeek Harness、Dot 等名称与界面属于各自权利人。外部客户端、注入的宿主 API、浏览器、运行环境、服务及链接内容不在 Hivantoji 的许可内。外部徽章由 Shields.io 提供。

Client names, UI, injected host APIs, browser binaries, runtimes, hosted services and linked materials remain subject to their respective terms. External badges are served by Shields.io. References do not imply sponsorship. See the [audit](docs/license-audit.md).
