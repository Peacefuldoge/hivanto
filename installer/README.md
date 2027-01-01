# Windows 安装器

![Hivantoji 安装窗口](setup-zh.png)

[English preview](setup-en.png) · [安装与修复](../docs/v2.1.md)

从 GitHub Release 下载 Hivantoji-Setup.exe。安装器会联网获取对应版本。请先安装 Git、Node.js 22.16+（含 npm）和至少一款支持的 AI 客户端。安装器没有数字签名，可对照发布页的 SHA-256 校验下载文件。

首次安装会在 `%LOCALAPPDATA%\Hivantoji\app` 检出发行标签，创建跟踪 origin/main 的 main 分支，并调用 `node bin/hivantoji.mjs setup`。再次运行会复用现有干净的官方 main 工作目录。升级已有版本请使用[更新命令](../docs/features/updates.md)。

安装不新增项目授权。安装完成后点击「打开首页」，或从 Windows 开始菜单选择 Hivantoji。勾选「创建桌面快捷方式」后，也可以从桌面打开首页。此项默认关闭，重装时不勾选会保留已有的快捷方式。[项目管理说明](../docs/features/install.md#4-添加项目)

点击「打开总控工作台」可集中查看项目、自由空间和待决策事项。选择「新建空间」会创建一个自由空间并打开浏览器。如果浏览器未能打开，请先从最近使用列表选择刚创建的空间，再点击「打开」。

首页「位置」列会根据列宽缩短路径。优先保留盘符、首级和末级文件夹，空间不足时只保留盘符和末级。末级仍放不下时，从完整路径末尾省略。鼠标悬停可查看完整路径。

首页横幅使用与工作空间相同的项目小兔。动画资源随程序打包，启动时无需联网。Windows 关闭菜单动画或开启高对比度时，横幅保持静止。

![v2.8.2 首页，演示数据](home-zh.png)

[英文首页](home-en.png)

## 从源码构建

在 64 位 Windows 上使用 .NET Framework 4.8 自带的 C# 编译器、Edge 或 Chrome，在仓库根目录执行以下命令。浏览器安装在其他位置时，用 `CHROMIUM_EXECUTABLE` 指定可执行文件路径。

```powershell
npm ci --include=dev
npm run build:installer
Get-FileHash .\dist\Hivantoji-Setup.exe -Algorithm SHA256
```

从源码开发时，在构建后用 `npm run home:local` 打开当前源码的首页。这个入口不检出发行标签，也不改动客户端注册。首页统一管理自由空间、文件夹和 Git 项目。可以重命名、归档、恢复或把选中的成果转为新项目。详见[工作空间指南](../docs/free-spaces.md)。

构建本地预览版可运行 `npm run build:installer -- --local-preview`。如果旧窗口还在使用预览程序，追加 `--staged` 可将新版先输出到 `dist/Hivantoji-Preview-next.exe`。

图标来自 [兔耳花](../docs/hivantoji.svg)，安装横幅来自 [Watch 小兔与落日花园](../docs/hivantoji-hero.svg)。构建时在本机渲染并嵌入 EXE。图形适用[品牌授权](../BRAND_LICENSE.md)。

在 `dist` 目录下使用 `Hivantoji-Setup.exe --preview zh` 或 `Hivantoji-Setup.exe --preview en` 可生成安装窗口预览。使用 `--preview-home zh` 或 `--preview-home en` 可生成首页预览图。运行 `Hivantoji-Setup.exe --preview-ui zh` 或 `Hivantoji-Setup.exe --preview-ui en` 可以并排查看安装和首页窗口。预览只使用演示数据，不执行安装或修改授权。

在首页按 Ctrl + F 搜索名称或目录，按 Enter 打开匹配项。首页动画幅度已调低，并遵循系统动画设置。
