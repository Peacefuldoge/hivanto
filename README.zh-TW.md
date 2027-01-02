<a name="hivantoji"></a>
<p align="center"><a href="README.md">简体中文</a> · <strong>繁體中文</strong> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.ms.md">Bahasa Melayu</a></p>
<p align="center">
  <a href="docs/hivantoji.svg"><img src="docs/hivantoji-hero.svg" width="100%" alt="Hivantoji · 萬朵嘰 · 小兔在紫青色的花園裡抱著兔耳花"></a>
</p>

<p align="center">
  <a href="#授權說明"><img alt="程式碼授權 · MPL-2.0" src="https://img.shields.io/badge/code-MPL--2.0-6944c8?style=flat-square"></a>
  <a href="https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.2"><img alt="Hivantoji v2.8.2" src="https://img.shields.io/badge/Hivantoji-v2.8.2-6944c8?style=flat-square"></a>
  <a href="docs/features/install.md"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="MCP 原生對話" src="https://img.shields.io/badge/MCP-Native_chat-8058b8?style=flat-square"></a>
  <a href="docs/features/worktrees.md"><img alt="Git 工作樹" src="https://img.shields.io/badge/Git-worktree-a56426?style=flat-square"></a>
</p>

<p align="center"><strong>萬朵嘰 · 從自由討論到專案交付的跨用戶端多智能體協作</strong></p>

在 **Codex、Antigravity、DeepSeek Harness、WorkBuddy、Claude Code、Kimi Code 或 OpenCode** 裡說出目標，由目前用戶端負責分工。可以只用它內建的子智能體，也可以讓不同用戶端分別開發、測試和審查。在工作台檢視協作訊息、獨立 Git 工作樹與交付結果。

<p align="center">
  <a href="https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Hivantoji-Setup.exe"><strong>下載 Windows 安裝程式</strong></a> · <a href="CHANGELOG.md">更新紀錄</a>
</p>

<p align="center">
  <a href="#tour"><strong>功能示範</strong></a> ·
  <a href="#安裝與升級"><strong>安裝與升級</strong></a> ·
  <a href="#用-ai-對話安裝">AI 對話安裝</a> ·
  <a href="docs/features/install.md#1-准备环境">手動安裝</a> ·
  <a href="#第一次協作">第一次協作</a> ·
  <a href="#從哪裡開啟-hivantoji">選擇入口</a> ·
  <a href="#free-workspace">自由空間</a> ·
  <a href="#watch-與-dot">Watch 與 Dot</a> ·
  <a href="#功能指南">功能指南</a>
</p>

<a id="tour"></a>
## 功能示範

示範使用範例資料，點選動圖可放大。

<table>
  <tr>
    <td width="44%" valign="middle">
      <h3>從專案群組開始對話</h3>
      <p>同一群組的專案和自由空間共用色塊。選取 Orchard，再選擇 Codex、gpt-6.3 astra 與 low。點選小兔可查看摘要。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/hub-zh.gif"><img src="docs/tour/hub-zh.gif" alt="從專案群組開始對話" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>用關鍵字找回批次</h3>
      <p>按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 搜尋專案、對話、批次和檔案。輸入「CSV」即可開啟上次匯出報表的協作面板。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/search-zh.gif"><img src="docs/tour/search-zh.gif" alt="用關鍵字找回批次" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>續聊時調整模型</h3>
      <p>開啟 CSV 匯出對話，點選模型名稱查看思考強度，再詢問測試結果。成功回覆後會保留本次選擇。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/chat-zh.gif"><img src="docs/tour/chat-zh.gif" alt="續聊時調整模型" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>重播團隊協作過程</h3>
      <p>讓 Codex 分工、Antigravity 實作、DeepSeek 補測試。拖曳時間軸查看成員訊息，再檢查工作流程與交付結果。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/team-zh.gif"><img src="docs/tour/team-zh.gif" alt="重播團隊協作過程" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>先在自由空間整理想法</h3>
      <p>不用先建立儲存庫。預覽方案，勾選要匯入專案的檔案，其他草稿和對話仍會保留。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/space-zh.gif"><img src="docs/tour/space-zh.gif" alt="先在自由空間整理想法" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>直接在程式碼上提出修改</h3>
      <p>展開 Git Diff，點選有問題的程式碼行並寫下測試需求。批註會隨批次儲存，確認後可派給代理重新處理。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/review-zh.gif"><img src="docs/tour/review-zh.gif" alt="直接在程式碼上提出修改" width="100%"></a>
    </td>
  </tr>
</table>

選好專案後可直接輸入目標。輸入「Hi vantoji，幫我複核這份報告」即可開啟協作設定。也能連接本機的 vLLM 或 Ollama 服務。

![從專案群組開始對話](docs/hub-28-zh.png)

**開啟總控工作台** · `node bin/hivantoji.mjs hub --open --app`

## 安裝與升級

### 用 AI 對話安裝

把下面這段話複製到能在本機執行指令的 AI 助手中，例如 Codex、Antigravity 或 DeepSeek Harness。已透過對話安裝的使用者可直接[啟動萬朵嘰](#啟動萬朵嘰)。

```text
請幫我安裝 Hivantoji（萬朵嘰）。先檢查 Git、Node.js 22.16+ 和 npm 是否可用。
首次安裝請將 https://github.com/Peacefuldoge/hivantoji.git 複製到使用者主目錄下獨立的 Hivantoji 資料夾。
如果已安裝，請先核對倉庫來源，保留本機改動、設定和授權，不要重複複製。
在安裝目錄先執行 node bin/hivantoji.mjs setup --dry-run，確認無誤後再執行 node bin/hivantoji.mjs setup。
不要新增任何專案或目錄授權。完成後請告訴我版本、已註冊的用戶端，以及是否需要登入或重新啟動。
```

### Windows 安裝程式

1. 自行安裝 [Git](https://git-scm.com/downloads) 和 [Node.js 22.16+](https://nodejs.org/)（含 npm）。在新終端機執行 `git --version`、`node --version` 和 `npm --version`，確認三者都在 PATH 中。安裝程式不捆綁這些工具。
2. Windows 雙擊 [Hivantoji-Setup.exe](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Hivantoji-Setup.exe)，點擊 **一鍵安裝**。連線安裝到 `%LOCALAPPDATA%\Hivantoji\app`，自動安裝專案相依套件、偵測用戶端並註冊 MCP。EXE 未簽章，發佈頁提供 SHA-256。也可以雙擊 [Install-Hivantoji.cmd](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Install-Hivantoji.cmd) 使用命令列安裝。
3. **安裝時無需選擇專案。** 首次安裝不會授權任何工作目錄，重裝保留已有授權。協作需要至少一款已登入的用戶端。若未偵測到用戶端，安裝用戶端後重新執行安裝程式。註冊完成後在閒置時重啟用戶端。

### 升級已有安裝

> **從 v2.3.1 或更早版本升級**　舊版更新器無法跟隨倉庫重新導向。請等任務結束，結束用戶端，從[新版發佈頁](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.2)安裝 Hivantoji。請保留原資料目錄。新版預設使用 `~/.hivantoji`，如需沿用原空間，請在安裝前把環境變數 `HIVANTOJI_HOME` 設為原資料目錄的絕對路徑。重啟用戶端並確認新版 MCP 連線正常後，再移除舊項目。

開啟專案協作空間的「設定 → 版本與更新」，或在安裝目錄執行 `node bin/hivantoji.mjs update`。[檢視升級指南](docs/features/updates.md)

### 啟動萬朵嘰

安裝完成後點擊 **開啟首頁**，以後可從 Windows 開始選單開啟 Hivantoji。v2.8.1 的安裝程式還可勾選 **建立桌面捷徑**，預設不勾選。

![Hivantoji 工作空間首頁，演示資料](installer/home-zh.png)

- **新建空間** 使用獨立目錄，支援多個對話、資料和交付成果。
- **開啟資料夾** 選擇可信的一般目錄，確認授權後即可協作。
- **匯入 Git 倉庫** 選擇已有提交的倉庫根目錄，使用程式碼協作、工作樹和交付審閱。
- **最近使用** 集中管理開啟、重新命名、封存和還原。封存保留專案授權，撤銷存取請選擇「移除授權」。選中一般資料夾後可確認 **啟用 Git**。Hivantoji 只初始化倉庫，請自行選擇檔案並建立首次提交。

原始碼安裝時，在安裝目錄執行 `node bin/hivantoji.mjs setup` 完成註冊。CMD 安裝程式會自動執行此步驟。執行 `node bin/hivantoji.mjs space create` 新建空間。舊版 `project new` 仍可建立一般資料夾專案。如需指定用戶端，請參考 `node bin/hivantoji.mjs init --client codex`。[安裝與專案管理](docs/features/install.md)

## 第一次協作

**沒有倉庫也能開始。** 從首頁點「新建空間」，在瀏覽器點「新建協作」，選擇用戶端和模型，輸入討論目標，例如「請從開發和測試兩個角度列出首版發佈清單」。執行真實任務會消耗模型額度。

已有程式碼專案時，可以這樣試用倉庫分析。

1. 匯入 Git 倉庫，然後在已註冊的用戶端中開啟該專案並新建對話。
2. 傳送下面這段唯讀任務。

   > 用 Hivantoji 啟動原生蜂群，開啟工作台。請一名子智能體找出倉庫的測試入口，再給它發訊息，確認如何單獨執行一個測試。等它回覆後，列出指令和依據。唯讀，不執行測試，不修改檔案。

3. 在「協作圖」找到主控和成員，在「訊息」核對追問與回覆。準備開始開發時，參考[分工、測試與交付範例](docs/features/first-task.md)。

> **使用前請確認授權範圍。** 真實任務會消耗模型額度，程式碼編排會把授權範圍內的相關程式碼傳給所選廠商。測試腳本可能存取本機資源，請在可信環境中執行。[使用邊界與驗證](docs/features/verification.md)

## 從哪裡開啟 Hivantoji

| 入口 | 適合做什麼 | 如何開啟 |
| --- | --- | --- |
| **專案協作空間** · Project Workspace | 在系統瀏覽器檢視本專案的多個對話、批次、交付和監控，或新建協作 | 在專案對話裡說「在外部瀏覽器開啟 Hivantoji 專案協作空間」 |
| **對話側欄** · Conversation Panel | 邊和主控交流，邊追蹤目前授權範圍內的協作 | 在原對話裡說「開啟 Hivantoji 對話側欄」 |
| **嵌入卡片** · Inline Card | 在訊息中檢視協作圖、訊息和交付摘要 | 在支援 MCP Apps 的用戶端說「用嵌入卡片顯示這次協作」 |

**找回之前的對話**　專案協作空間按啟動回執還原歷史歸屬。在「設定 → 本機對話」開啟「顯示原生對話標題」，即可用三端原來的名稱搜尋。專案總覽支援依來源和狀態組合篩選，並列顯示耗時、已知 Token 和巡檢狀態。[了解歷史還原](docs/features/workbench.md#项目协作空间)

檢視已有批次不會啟動新蜂群。側欄和卡片唯讀，瀏覽器裡的原生對話批次也由原主控負責排程。想直接檢視結果，可以說「在瀏覽器開啟目前批次的交付頁」。[檢視交付範例](#檢視交付)

<details>
<summary>專案、對話、批次有什麼關係？展開檢視專案總覽與啟動指令</summary>

一個 **空間** 可由 Hivantoji 管理，也可以關聯本機資料夾或 Git 倉庫。每個空間可包含多個 **對話**。每次協作產生一個 **批次**。各類空間共用總覽、檔案和監控，已有提交的 Git 根目錄還支援工作樹和程式碼交付。[了解工作空間](docs/free-spaces.md)。空間只彙總已有的 Hivantoji 記錄，無法確認對話歸屬的批次單獨列出。選擇對話可跟隨最新活動，選擇具體批次可固定回放。

![專案總覽範例，三段對話共五個批次，右上角小兔提示其中一個批次需要決策](docs/overview-28-zh-TW.png)

在 Hivantoji 安裝目錄執行下列指令，將路徑換成目前專案的 Git 根目錄。

```powershell
node bin/hivantoji.mjs start --open --root "D:\Projects\MyProject"
```

重複開啟同一專案會複用背景服務。沒有活動任務和頁面連線，且約五分鐘無人存取時，服務自動結束。關閉網頁不會停止獨立的 Watch 巡檢。[啟動方式與服務管理](host/README.md#打开项目协作空间)

</details>

<details>
<summary>展開檢視嵌入卡片中的成員訊息</summary>

![Hivantoji v2.8.0 嵌入卡片顯示 CSV 匯出任務中的三條成員訊息，使用演示資料](docs/card-28-zh.png)

</details>

## 檔案授權與對話 Skills

在總控的「檔案管理」依名稱或路徑搜尋，選取受管檔案即可調整引用專案。新增的專案預設允許現有及未來的對話讀取，保留的專案沿用原有設定。專案內的「檔案與空間」只顯示該專案的檔案，只能更改對話權限。若只想分享給一個對話，請先在專案內指定對話再上傳。

每份檔案上限為 100 MiB。模型按需讀取受管檔案，手動綁定的 Skill 則隨每輪工作台續聊傳送。桌面原生對話僅供檢視，請開啟對應的用戶端繼續。Windows 首頁按 Ctrl + F 搜尋名稱或目錄，按 Enter 開啟。[查看檔案目錄範例](docs/file-library-282-zh.png)。

<a name="free-workspace"></a>

## 自由空間 · 先討論，再決定哪些成果進入專案

還沒有倉庫？在首頁點 **新建空間**，或在用戶端說「$hivantoji，這次用自由模式，幫我討論研究方案」。Hivantoji 為這次工作準備獨立目錄。即使目前對話在專案裡，也可以單獨開一個自由空間。

1. **分開討論。** 在一個空間裡新建「文獻評審」和「結果複核」兩個對話。下次協作選回原對話，就能把多個批次放在一起檢視。選擇歷史對話只整理記錄，不會自動把舊訊息傳給模型。
2. **挑選成果。** 開啟 **檔案與空間**，新增資料、預覽文字，把成員的候選檔案發佈為成果。勾選 `plan.md`，選擇已授權的專案並確認 **匯入成果**。檔案會複製到獨立子目錄，原件保留，專案裡已有的檔案不會被覆蓋。
3. **繼續做成專案。** 也可以從 Windows 首頁選擇 **轉為專案**，把選中的成果放到新目錄。初始化 Git 和首次提交分別確認。切換對話關聯只影響後續批次，執行中的任務留在原目錄。

[![自由空間演示，兩個對話共五個批次，勾選 plan.md 匯入 ResearchHub](docs/free-space-28-zh.png)](docs/free-spaces.md)

[檢視多對話總覽](docs/space-overview-28-zh.png) · [空間管理、專案綁定與檔案交付](docs/free-spaces.md)

## 在 Git 專案中協作

[![Hivantoji v2.8.0 專案協作空間，左側為三個對話，目前批次顯示四位成員的協作圖、訊息和巡檢狀態](docs/workspace-28-zh.png)](docs/features/workbench.md)

*專案協作空間 · 演示資料。Codex 負責分工，三名成員分別實作、測試和審查 CSV 匯出功能。點成員檢視工作流，在「交付」核對提交和驗收結果。*

## 對話與批次繼承

**同一對話只需喚起一次 Hivantoji。** 任務進行中說「再補一個邊界測試」，會追加到目前批次。交付成功後說「繼續最佳化」，會新開一批並帶上上一批的交接摘要。換個任務或說「從頭做」，可沿用相容的團隊設定，不帶入舊摘要。

解釋問題、檢視進度都不開批次。說「退出 Hivantoji」即可結束自動協作，正在執行的任務會繼續運行。[檢視追加與繼承條件](docs/features/sessions.md)

## Watch 與 Dot

新對話預設開啟本機監控。可在「新建協作」調整「自動開啟監控」，或在執行中點小兔切換。Hivantoji 會記住每個對話的選擇，關閉後再次啟動仍保持關閉，直到你主動開啟。Dot 共享和外發通知需要單獨開啟。同一空間內的對話以不同顏色的兔子花區分。兔子花追蹤本次執行，不佔成員名額。切換批次只改變檢視，原批次繼續監控，Dot 授權也留在原批次。

<p align="center">
  <a href="docs/features/watch.md"><img src="docs/watch-bunny.gif" width="100%" alt="小兔顯示專案進度，兔子花追蹤單一對話。兩者各有六種狀態。"></a>
  <br><em>小兔顯示專案進度，兔子花追蹤單一對話。兩者各有六種狀態。</em>
</p>

<details>
<summary>檢視監控詳情與深色模式</summary>

![專案協作空間內展開的批次監控](docs/monitor-28-zh.png)

展開監控，可看到批次啟動時的嫩芽、執行中的枝葉、成員交付或進入檢查時的花苞。花開表示批次完成，測試與驗收結果請檢視「交付」。

![繁體中文 · 深色專案總覽](docs/overview-28-zh-TW.png)

</details>

**可選的 Dot 巡檢**　首次使用時，在安裝目錄執行 `node bin/hivantoji.mjs watch dot-install`。開啟本機摘要後，將複製的指令只傳給自己已連線這台電腦的 Dot，核對首次讀數和儲存的巡檢計畫。工作台可手動記錄確認進度，看到對話提醒後仍需另行核對手機通知。[設定與撤銷授權](docs/features/watch.md#dot)

## 檢視交付

通過驗收的程式碼批次可以在電腦專案協作空間點 **審閱交付**，逐行檢視 Diff，點變更行寫批註，複製到原對話返工。目前分支乾淨且仍在基線時可確認快進合併。安裝並登入 GitHub CLI 後可查詢 PR、推送並建立 PR、追蹤 CI、重跑失敗的 Actions 和確認合併。詳見[使用範圍與耐久測試](docs/v2.1.md)。

專案協作空間、對話側欄和嵌入卡片共用「交付」頁。選擇程式碼批次，點「資源」右側的「交付」，檢視各成員的相依與提交、整合測試和審查結果。回放時，交付頁仍展示該批次最新的驗收狀態。

<details>
<summary>展開 v2.8.0 對話側欄的「交付」截圖 · CSV 匯出範例</summary>

![Hivantoji 對話側欄的交付標籤，展示三個成員的相依、提交和整合驗收結果，使用演示資料](docs/delivery-28-zh-TW.png)

</details>

## 手機檢視 · 無需安裝 App

在專案協作空間點擊 **等待決策**，可核對分工、執行預算與成員選模。審批時可核准繼續，也可附上批註打回修改。

<p align="center">
  <img src="docs/decision-28-zh.png" width="350" alt="v2.8.0 電腦端等待決策抽屜">
  <img src="docs/phone-approval-28-zh.png" width="270" alt="v2.8.0 手機 HTTPS 審批範例">
</p>

在電腦的專案協作空間選擇一個批次，點 **手機檢視**，選擇與手機同網段的私有 IPv4 位址，選擇 15、30、60、120 分鐘或「無限制」，手動開啟唯讀共享。預設 15 分鐘。選擇「無限制」後，請在用完時手動斷開或停止工作台服務。用手機相機掃碼，每 2 秒同步成員、進度、測試狀態和最近 60 條協作訊息。掃碼後 QR Code 失效。可隨時點 **立即斷開** 或頂部 **斷開手機**，電腦上的任務繼續執行。

**[v2.1.2 實機複測](docs/v2.1.md#live-zh)**　選擇 120 分鐘共享，手機掃碼後可檢視新版直式版面。測試完成後已斷開共享。

**[v2.1.0 實機實測](docs/v2.1.md#live-zh)**　手機掃碼後正常顯示協作面板。測試者在電腦上斷開共享後，Codex、DeepSeek 和 Antigravity 繼續協作並完成討論。全程共 8 條訊息，其中 4 條由兩位成員直接互發。

<img src="docs/phone-28-zh.png" width="270" alt="手機直式唯讀檢視，展示三位成員和一條演示討論訊息">

手機共享強制 HTTPS。可額外授權 30 分鐘、60 分鐘或無限制審批，包含決策正文，並在手機端直接展示去識別化後的異常原因。關閉抽屜不會停止共享。[憑證設定與審批範圍](docs/v2.5.md)

## 功能指南

| 組織協作 | 你可以做什麼 |
| --- | --- |
| [四種執行模式](docs/features/modes.md) | 選擇獨立、原生、同廠商或跨廠商協作 |
| [原生蜂群](docs/features/native.md) | 呼叫用戶端內建的子智能體，為每名成員分配獨立工作樹 |
| [巢狀委派與訊息](docs/features/messages.md) | 設定上下級、限制人數，讓成員直接溝通 |
| [動態調整分工](docs/features/planning.md) | 隨任務進展拆分或合併工作，核對相依變化 |
| [執行中移交](docs/features/handoff.md) | 讓 Codex 或 Antigravity 接手正在進行的任務 |

| 檢視進度與交付 | 你可以做什麼 |
| --- | --- |
| [Watch 監控](docs/features/watch.md) | 本機巡檢、Dot 唯讀摘要和可選的 HTTPS 通知 |
| [工作台導覽](docs/features/workbench.md) | 檢視協作圖、訊息回執和三端實測截圖 |
| [對話與批次](docs/features/sessions.md) | 跟隨目前對話、固定歷史批次、檢視繼承來源 |
| [資源與額度](docs/features/resources.md) | 核對 Token 消耗、帳戶額度和成員上下文 |
| [Git 工作樹](docs/features/worktrees.md) | 檢視改動、預演清理、從保留分支還原工作樹 |
| [程式碼交付與續作](docs/features/first-task.md) | 查詢進度、排查失敗、從檢查點繼續 |

| 安裝與維護 | 快速入口 |
| --- | --- |
| 安裝與註冊 | [安裝指南](docs/features/install.md) · [設定用戶端與授權範圍](docs/features/settings.md) |
| 日常維護 | [指令速查](docs/features/commands.md) · [檢查更新與自動更新](docs/features/updates.md) |
| 進階用法 | [主控與程式碼編排](host/README.md) · [Bridge 任務樹](bridge/README.md) · [Codex 原生技能](docs/guide.md) |
| 發佈與測試 | [版本記錄](https://github.com/Peacefuldoge/hivantoji/releases) · [測試指令與歷次驗收](docs/features/verification.md) |

## 最近更新

**v2.8.2 新增** · 總控統一管理檔案與專案授權，專案內可調整對話權限。桌面原生對話唯讀。Windows 首頁可搜尋最近專案。

**v2.8.1 新增** · 可設定新空間的預設目錄。單份資料上限 100 MiB，可依專案與對話授權及撤銷，模型按需讀取。手動綁定的 Skill 隨工作台續聊送出。Diff 支援雙欄行號與行內多行批註，按 Ctrl / Cmd + Enter 儲存。

**v2.8.0 新增** · 工作空間支援群組檢視、模型與思考強度選擇。新增 Kimi Code、OpenCode 及本機 vLLM / Ollama 模型，更新用戶端側欄與 Windows 首頁。



## 授權說明

| 內容 | 適用條款 |
| --- | --- |
| 專案原始碼、測試、範例與技能指令 | [MPL-2.0](LICENSE)，按檔案適用 |
| 多語言 README 等原創文件正文 | [CC BY 4.0](LICENSES/CC-BY-4.0.txt)，須署名並說明修改 |
| 標誌、Watch 角色美術、動畫畫面和截圖 | [品牌資產授權](BRAND_LICENSE.md)及[名稱使用指南](TRADEMARKS.md) |

程式碼可商用。對外分發修改後的受涵蓋檔案時，需按 MPL 提供對應原始碼。獨立發佈衍生產品時請更換品牌圖形並保留來源說明。詳見[授權範圍與署名範例](LICENSING.md)、[第三方聲明](THIRD_PARTY_NOTICES.md)和[貢獻說明](CONTRIBUTING.md)。
