<a name="hivantoji"></a>
<p align="center"><a href="README.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.en.md">English</a> · <strong>日本語</strong> · <a href="README.ko.md">한국어</a> · <a href="README.ms.md">Bahasa Melayu</a></p>
<p align="center">
  <a href="docs/hivantoji.svg"><img src="docs/hivantoji-hero.svg" width="100%" alt="Hivantoji · 紫とミントの波が流れる庭で花を抱くウサギ"></a>
</p>

<p align="center">
  <a href="#ライセンス"><img alt="Code license · MPL-2.0" src="https://img.shields.io/badge/code-MPL--2.0-6944c8?style=flat-square"></a>
  <a href="https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.2"><img alt="Hivantoji v2.8.2" src="https://img.shields.io/badge/Hivantoji-v2.8.2-6944c8?style=flat-square"></a>
  <a href="#インストールとアップグレード"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="Native MCP chat" src="https://img.shields.io/badge/MCP-Native_chat-8058b8?style=flat-square"></a>
  <a href="docs/features/worktrees.en.md"><img alt="Git worktrees" src="https://img.shields.io/badge/Git-worktree-a56426?style=flat-square"></a>
</p>

<p align="center"><strong>最初の議論からプロジェクト納品まで、クライアント横断でエージェントを協調</strong></p>

**Codex、Antigravity、DeepSeek Harness、WorkBuddy、Claude Code、Kimi Code、または OpenCode** から目標を伝えるだけで、現在のクライアントが役割分担を行います。単一クライアントのネイティブエージェントだけを使うことも、実装・テスト・レビューを複数クライアントで分担することも可能です。ワークベンチ上で会話、独立した Git worktree、納品前の変更内容をリアルタイムに確認できます。

<p align="center">
  <a href="https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Hivantoji-Setup.exe"><strong>Windows 版をダウンロード</strong></a> · <a href="CHANGELOG.md">変更履歴</a>
</p>

<p align="center">
  <a href="#tour"><strong>操作デモ</strong></a> ·
  <a href="#インストールとアップグレード"><strong>インストールとアップグレード</strong></a> ·
  <a href="#ai-アシスタントでインストール">AI でインストール</a> ·
  <a href="#最初のタスク">最初のタスク</a> ·
  <a href="#hivantoji-を開く場所">ビューを選ぶ</a> ·
  <a href="#free-workspace">フリーワークスペース</a> ·
  <a href="#watch-と-dot">Watch と Dot</a> ·
  <a href="#機能ガイド">機能ガイド</a>
</p>

<a id="tour"></a>
## 操作デモ

サンプルデータを使用しています。画像をクリックすると拡大できます。

<table>
  <tr>
    <td width="44%" valign="middle">
      <h3>グループから会話を始める</h3>
      <p>同じグループのプロジェクトがひとつの色枠にまとまります。Orchard を開き、Codex、gpt-6.3 astra、low を選びます。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/hub-en.gif"><img src="docs/tour/hub-en.gif" alt="グループから会話を始める" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>過去のバッチを探す</h3>
      <p><kbd>Ctrl</kbd> + <kbd>K</kbd> でプロジェクト、会話、バッチ、ファイルを横断検索。「CSV」と入力し、前回の出力を担当したバッチを開きます。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/search-en.gif"><img src="docs/tour/search-en.gif" alt="過去のバッチを探す" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>会話ごとにモデルを選ぶ</h3>
      <p>CSV 出力の会話を開き、入力欄のモデル名から推論の強度を確認します。返信が成功すると設定が保存されます。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/chat-en.gif"><img src="docs/tour/chat-en.gif" alt="会話ごとにモデルを選ぶ" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>チームの作業を再生する</h3>
      <p>Codex が分担を決め、Antigravity が実装し、DeepSeek がテストする様子を再生。メッセージや納品結果も確認できます。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/team-en.gif"><img src="docs/tour/team-en.gif" alt="チームの作業を再生する" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>リポジトリなしで始める</h3>
      <p>フリーワークスペースで計画をまとめ、プレビューで選んだファイルだけをプロジェクトに取り込めます。下書きと会話は元の場所に残ります。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/space-en.gif"><img src="docs/tour/space-en.gif" alt="リポジトリなしで始める" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>変更行から修正を依頼する</h3>
      <p>Git Diff で行を選び、足りないテストについてコメントします。注釈はバッチごとに保存され、エージェントに修正を依頼できます。</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/review-en.gif"><img src="docs/tour/review-en.gif" alt="変更行から修正を依頼する" width="100%"></a>
    </td>
  </tr>
</table>

プロジェクトを選んで目標を入力します。「Hi vantoji, このレポートを確認して」で協作設定を開けます。ローカルの vLLM や Ollama にも接続できます。

![グループから会話を始める](docs/hub-28-en.png)

**総合ワークスペースを開く** · `node bin/hivantoji.mjs hub --open --app`

## インストールとアップグレード

### AI アシスタントでインストール

Codex、Antigravity、DeepSeek Harness などローカルコマンドを実行できる AI アシスタントに以下のプロンプトを貼り付けてください。完了後は[Hivantoji を起動](#hivantoji-を起動)へ進んでください。

```text
Please install Hivantoji. First check for Git, Node.js 22.16+ and npm.
For a fresh install, clone https://github.com/Peacefuldoge/hivantoji.git into a separate Hivantoji folder under my home directory.
If already installed, verify the repository origin and preserve local changes, settings and grants. Do not clone it again.
In the installation directory, run node bin/hivantoji.mjs setup --dry-run first. If the checks pass, run node bin/hivantoji.mjs setup.
Do not grant access to any new projects or directories. Report the version, registered clients and any login or restart steps.
```

### Windows インストーラー

1. [Git](https://git-scm.com/downloads) と [Node.js 22.16+](https://nodejs.org/)（npm 含む）をインストールし、新しいターミナルで `git --version`、`node --version`、`npm --version` を確認してください。インストーラーには同梱されていません。
2. Windows で [Hivantoji-Setup.exe](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Hivantoji-Setup.exe) をダブルクリックし、**Install** をクリックします。`%LOCALAPPDATA%\Hivantoji\app` にダウンロード・依存導入・クライアント検出・MCP 登録を行います（未署名 EXE、リリースページに SHA-256 あり）。コマンドライン版の [Install-Hivantoji.cmd](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Install-Hivantoji.cmd) も利用できます。
3. **セットアップ時のプロジェクト選択は不要です。** 初回インストールで作業ディレクトリが自動認可されることはなく、再インストール時も既存認可を保持します。協調にはサインイン済みクライアントが 1 つ以上必要です。登録後はアイドル時にクライアントを再起動してください。

### 既存インストールのアップグレード

> **v2.3.1 以前からのアップグレード**　旧アップデータはリポジトリのリダイレクトに追従できません。タスク完了後にクライアントを閉じ、[最新リリース](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.2)から導入してください。旧データディレクトリは保持されます。既定は `~/.hivantoji` で、既存スペースを引き継ぐ場合はセットアップ前に環境変数 `HIVANTOJI_HOME` を旧ディレクトリの絶対パスに設定してください。

Project Workspace の **Settings → Version and updates** を開くか、インストール先で `node bin/hivantoji.mjs update` を実行します。[アップグレードガイド](docs/features/updates.en.md)

### Hivantoji を起動

インストール後に **Open home** をクリックするか、Windows スタートメニューから起動します。

![Hivantoji プロジェクトホーム](installer/home-en.png)

- **New workspace**：会話・資料・成果物用の管理ディレクトリを作成。
- **Open folder**：信頼できるローカルフォルダを確認付きで認可。
- **Import Git repo**：初回コミット済みのリポジトリルートを開き、コード協調・worktree・レビューを利用。
- **Recent**：ワークスペースの開く・改名・アーカイブ・復元を一括管理。一般フォルダでは **Enable Git** で初期化を確認できます。

ソース導入の場合はインストール先で `node bin/hivantoji.mjs setup` を実行します。新規スペースは `node bin/hivantoji.mjs space create`、単一クライアント登録は `node bin/hivantoji.mjs init --client codex` を参照してください。[セットアップとプロジェクト管理](docs/features/install.en.md)

## 最初のタスク

**リポジトリなしでも始められます。** ホームで **New workspace** を選び、ブラウザで新規コラボレーションを作成してクライアントとモデルを選び、目標（例：「開発とテストの観点で初回リリースチェックリストを作成する」）を入力します。実行にはモデルクレジットを消費します。

コードプロジェクトでは以下の読み取り専用タスクを試せます。

1. Git リポジトリをインポートし、登録済みクライアントでプロジェクトを開いて新規チャットを作成します。
2. 次のプロンプトを送信します。

   > Use Hivantoji to open the workbench and start a native swarm. Ask one agent to find the test entry point. Follow up by asking how to run a single test. Wait for its reply and report the command and supporting evidence. Do not run tests or change files.

3. **Graph** でコーディネーターとエージェントを確認し、**Messages** でやり取りを確認します。

> **実行前に認可範囲を確認してください。** 実際のタスクはモデルクォータを消費し、認可範囲内の関連ファイルが選択プロバイダへ送信されます。[境界と検証](docs/features/verification.en.md)

## Hivantoji を開く場所

| ビュー | 用途 | チャットでの呼び出し例 |
| --- | --- | --- |
| **Project Workspace** | ブラウザ上で複数チャット・バッチ・納品・Watch を閲覧、または新規協調を開始 | 「ブラウザで Hivantoji Project Workspace を開いて」 |
| **Conversation Panel** | 主控との対話と並行して、認可範囲内の協調状況を追跡 | 「Hivantoji のサイドパネルを開いて」 |
| **Inline Card** | メッセージ内にチームグラフ・メッセージ・納品要約を表示（MCP Apps 対応環境） | 「この協調をインラインカードで表示して」 |

**過去のチャットを探す**　Project Workspace は起動レシートにより過去のバッチを自動グルーピングします。**Settings → Local chats** で **Show native chat titles** を有効にすると、各クライアント元のタイトルで検索できます。[履歴の仕組み](docs/features/workbench.en.md#project-workspace)

既存バッチの閲覧だけでは新しいエージェントは起動しません。納品結果へ直接移動するには「ブラウザで現在のバッチの Delivery タブを開いて」と指示してください。[納品を確認](#納品を確認)

<details>
<summary>プロジェクト・会話・バッチの関係と CLI 起動例を展開</summary>

1 つの **ワークスペース** は複数の **会話** を束ね、各協調実行が 1 つの **バッチ** を生成します。

![3 つの会話と 5 つのバッチを表示するプロジェクト概要](docs/overview-28-en.png)

インストールディレクトリで以下を実行します（パスは対象 Git ルートに置換）。

```powershell
node bin/hivantoji.mjs start --open --root "D:\Projects\MyProject"
```

同じプロジェクトを再度開くとバックグラウンドサービスを再利用します。アクティブなジョブや接続がない状態が約 5 分続くと自動終了します（ブラウザを閉じても独立した Watch は継続）。[コマンドリファレンス](docs/features/commands.en.md)

</details>

<details>
<summary>インラインカードでのメンバー間メッセージ表示を展開</summary>

![CSV エクスポートにおけるインラインカードのサンプル表示](docs/card-28-en.png)

</details>

## ファイルの権限と会話ごとの Skills

ハブのファイル管理で名前やパスを検索し、管理対象のファイルを選んで共有先のプロジェクトを変更します。追加したプロジェクトでは既存および今後の会話にアクセスを許可します。既存の共有先の制限は維持されます。プロジェクト内ではそのプロジェクトのファイルだけが表示され、会話単位で権限を変更できます。最初から一つの会話だけに共有する場合は、アップロード前に対象の会話を選択します。

上限は 1 ファイル 100 MiB です。モデルは必要に応じて資料を読み、手動で割り当てた Skill はハブでの返信ごとに送信されます。デスクトップの会話は閲覧専用です。続けるには元のアプリを開きます。Windows のホームでは Ctrl + F で名前やパスを検索し、Enter で開けます。[ファイル一覧の例](docs/file-library-282-zh.png)

<a name="free-workspace"></a>

## フリーワークスペース · 先に議論し、成果を選んでプロジェクト化

ホームで **New workspace** を選ぶか、クライアントで「$hivantoji、今回はフリーワークスペースで調査方針を議論して」と伝えます。

1. **議論を整理。** 同一スペース内に複数の会話（例：文献レビュー／結果検証）を作成してバッチを整理できます。
2. **成果を選別。** **Files and workspace** で資料追加・プレビュー・ドラフト公開を行い、選んだファイル（例：`plan.md`）を認可済みプロジェクトへ **Import outputs** で安全にコピー（既存ファイルは上書きしません）。
3. **プロジェクト化。** Windows ホームから **Turn into project** で選択成果物を新規プロジェクト化し、Git 初期化と初回コミットを段階確認できます。

[![2 つの会話と 5 つのバッチを含むフリーワークスペース](docs/free-space-28-en.png)](docs/free-spaces.en.md)

[会話概要を見る](docs/space-overview-28-en.png) · [スペース・プロジェクト連携とファイル管理](docs/free-spaces.en.md)

## Git プロジェクトでの協調

[![Hivantoji v2.8.0 Project Workspace · チームグラフと Watch ステータス](docs/workspace-28-en.png)](docs/features/workbench.en.md)

*Project Workspace（サンプルデータ）。Codex が 3 名のエージェントに CSV エクスポートの実装・テスト・レビューを分担。メンバー選択でワークフローを、Delivery タブでコミットと検証結果を確認できます。*

## 会話とバッチの引き継ぎ

**1 つのチャットで Hivantoji を呼ぶのは最初の一度だけ。** 実行中に「境界テストを追加して」と送れば現在のバッチに追加され、納品成功後に「さらに最適化して」と送れば短い引き継ぎ要約付きで新バッチを開始します。「最初からやり直す」と言えば旧要約を引き継がずチーム構成のみ再利用します。質問や進捗確認だけでは新バッチは作られません。[セッションと引き継ぎ](docs/features/sessions.en.md)

## Watch と Dot

新規チャットではローカル Watch が既定でオンになります。同一スペース内の同時監視チャットは花の色で区別され、動きで監視・異常・承認待ち・完了などの状態を示します。

<p align="center">
  <a href="docs/features/watch.en.md"><img src="docs/watch-bunny.gif" width="100%" alt="ウサギはプロジェクト、花は個々の会話を表します。それぞれに 6 種類の状態があります。"></a>
  <br><em>ウサギはプロジェクト、花は個々の会話を表します。それぞれに 6 種類の状態があります。</em>
</p>

<details>
<summary>Watch の詳細表示とダークモードを展開</summary>

![Project Workspace 内の Watch 詳細](docs/monitor-28-en.png)

開始時の芽、実行中の茎葉、提出・検証時のつぼみ、完了時の開花へと変化します。テストと承認結果は Delivery タブで確認してください。

</details>

**任意の Dot 監視**　インストール先で `node bin/hivantoji.mjs watch dot-install` を実行し、ローカルサマリーを有効にして自分の接続済み Dot へ手順を共有します。[設定と権限取り消し](docs/features/watch.en.md#dot)

## 納品を確認

承認済みコードバッチで **Review changes** を開くと、行単位の Diff 閲覧、ローカル注釈の記述、元チャットへのフィードバック貼り付けが行えます。クリーンなベースからの Fast-forward マージに加え、認証済み GitHub CLI による PR 確認・作成、CI 追跡、失敗 Actions の再実行、マージ確認に対応します。

<details>
<summary>v2.8.0 Conversation Panel の Delivery タブを展開</summary>

![Conversation Panel の Delivery タブ（サンプルデータ）](docs/delivery-28-en.png)

</details>

## 意思決定とスマホ閲覧 · アプリ不要

**Execution limits**（承認待ち）を開いて役割分担・実行予算・モデル設定を確認し、承認またはコメント付きで差し戻せます。

<img src="docs/decision-28-en.png" width="360" alt="Hivantoji v2.8.1 計画承認・予算・モデル選択">

Project Workspace でバッチを選び **Phone view** から同一サブネットのプライベート IPv4 と共有時間（15 / 30 / 60 / 120 分または無制限）を選択し、ワンタイム QR コードをスマホカメラで読み取ります。2 秒ごとにメンバー・進捗・テスト・最新 60 件のメッセージが同期され、デスクトップ側からいつでも切断してもジョブは継続します。

HTTPS が必須で、カスタム証明書未設定時はインメモリ一時証明書を自動生成します。承認共有では意思決定本文やマスキング済みの失敗理由もスマホ上で確認・承認できます。[セットアップ詳細](docs/v2.5.md#english)

## 機能ガイド

詳細な機能ガイドは英語および簡体字中国語で提供されています。

| チーム協調 | できること |
| --- | --- |
| [実行モード](docs/features/modes.en.md) | 単独・ネイティブ・同一プロバイダ・複数プロバイダ実行を選択 |
| [ネイティブエージェント](docs/features/native.en.md) | 内蔵エージェントごとに独立した worktree を割り当て |
| [委任とメッセージ](docs/features/messages.en.md) | 上下関係の設定、人数制限、メンバー間直接通信 |
| [分担の動的調整](docs/features/planning.en.md) | 進行に応じたタスク分割・統合と依存関係の確認 |
| [ライブハンドオフ](docs/features/handoff.en.md) | 進行中タスクを Codex や Antigravity へ引き継ぎ |

| 進捗と納品の追跡 | できること |
| --- | --- |
| [Watch 監視](docs/features/watch.en.md) | ローカル監視、Dot 読み取り専用サマリー、任意の HTTPS 通知 |
| [ワークベンチ案内](docs/features/workbench.en.md) | チームグラフとメッセージ配信確認の読み方 |
| [会話とバッチ](docs/features/sessions.en.md) | 会話追従、バッチ固定、引き継ぎ元の追跡 |
| [リソースとクォータ](docs/features/resources.en.md) | トークン消費、アカウント残クォータ、コンテキスト確認 |
| [Git Worktree](docs/features/worktrees.en.md) | 変更確認、クリーンアップのプレビュー、worktree 復元 |
| [納品とリカバリ](docs/features/first-task.en.md) | 失敗診断とチェックポイントからの再開 |

| セットアップと保守 | リファレンス |
| --- | --- |
| 登録・設定 | [インストール](docs/features/install.en.md) · [クライアントと権限](docs/features/settings.en.md) |
| 保守 | [CLI リファレンス](docs/features/commands.en.md) · [アップデート](docs/features/updates.en.md) |
| 上級向け | [オーケストレーション](host/README.md) · [Bridge タスクツリー](bridge/README.md) · [Codex スキル](docs/guide.md) |
| リリースと検証 | [リリース一覧](https://github.com/Peacefuldoge/hivantoji/releases) · [テストコマンドと検証報告](docs/features/verification.en.md) |

## 最近のリリース

**New in v2.8.2** · ハブでファイルとプロジェクトの権限を管理し、各プロジェクトで会話の権限を設定できます。デスクトップの会話は読み取り専用です。

**New in v2.8.1** · 新規ワークスペースの保存先を選べます。ファイルは 1 件 100 MiB まで。プロジェクト・会話単位でアクセスを許可、解除でき、モデルは必要な時だけ読み取ります。指定した Skill は続きのメッセージに毎回含まれます。差分では新旧の行番号を比較し、複数行のコメントを Ctrl / Cmd + Enter で保存できます。

**New in v2.8.0** · グループ表示と、会話ごとのモデル・推論強度の選択に対応しました。Kimi Code、OpenCode、ローカルの vLLM / Ollama を追加し、サイドバーと Windows ホームを刷新しました。



## ライセンス

| 対象 | 適用条件 |
| --- | --- |
| ソースコード、テスト、サンプル、スキル指示 | [Mozilla Public License 2.0](LICENSE)（ファイル単位） |
| 各言語 README などのオリジナル文書本文 | [CC BY 4.0](LICENSES/CC-BY-4.0.txt)（帰属表示および変更明記） |
| ロゴ、Watch アートワーク、アニメーション、スクリーンショット | [ブランドアセット規約](BRAND_LICENSE.md) · [名称・商標ガイドライン](TRADEMARKS.md) |

コードの商用利用は可能です。変更した対象ファイルを配布する場合は MPL に従いソースコードを提供してください。独立ブランドでフォークする場合はブランド画像を差し替え、帰属表示を保持してください。詳細は [LICENSING.md](LICENSING.md)、[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)、[CONTRIBUTING.md](CONTRIBUTING.md) を参照してください。
