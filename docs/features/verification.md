[Hivantoji 首页](../../README.md) / [功能指南](../../README.md#功能指南)

# 使用边界与验证

**简体中文** · [English](verification.en.md)

真实开发会消耗模型额度，授权范围内的代码会发送给所选厂商。工作树隔离代码改动，无法隔离任意构建脚本的系统权限。仅在可信工程与隔离环境运行生成的测试。本机地址携带临时访问凭据，请勿外传。

```powershell
npm.cmd test
python -B -m unittest discover -s tests -p 'test_*.py'
$env:CHROMIUM_EXECUTABLE = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:ui
node bridge/scripts/check-ui.js
```

执行测试需要完整开发依赖。要启用需要真实 Python 和 Rust 工具链的 Bridge 测试，先设置 `$env:SWARM_TEST_LANGUAGES = '1'`。

## 历次验收

- [v2.1.0 三端真实协作与手机扫码实测](../v2.1.md#live-zh)

- [v1.10.0 项目协作空间](../validation-v1.10.md)

- [v1.8.0 对话与批次继承](../validation-v1.8.md)
- [v1.7.0 资源统计](../validation-v1.7.md)
- [v1.6.1 自动评估与子智能体](../validation-v1.6.1.md)
- [v1.6.0 运行中移交](../validation-v1.6.md)
- [v1.5.0 交付验收与续作](../validation-v1.5.md)
- [v1.3 动态编排与工作树实测](../validation-v1.3.md)
- [v1.2 原生采集与更新验收](../validation-v1.2.md)
- [v1.1 桌面验收](../validation-v1.1.md)
- [v1.0 安装和工作树验收](../validation-v1.0.md)

---

[返回功能指南](../../README.md#功能指南) · [新机器安装](install.md)
