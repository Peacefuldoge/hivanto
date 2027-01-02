<a name="hivantoji"></a>
<p align="center"><a href="README.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a> · <strong>한국어</strong> · <a href="README.ms.md">Bahasa Melayu</a></p>
<p align="center">
  <a href="docs/hivantoji.svg"><img src="docs/hivantoji-hero.svg" width="100%" alt="Hivantoji · 라벤더색과 민트색 물결이 흐르는 정원에서 꽃을 안은 토끼"></a>
</p>

<p align="center">
  <a href="#라이선스"><img alt="Code license · MPL-2.0" src="https://img.shields.io/badge/code-MPL--2.0-6944c8?style=flat-square"></a>
  <a href="https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.2"><img alt="Hivantoji v2.8.2" src="https://img.shields.io/badge/Hivantoji-v2.8.2-6944c8?style=flat-square"></a>
  <a href="#설치-및-업그레이드"><img alt="Node.js 22.16+" src="https://img.shields.io/badge/Node.js-22.16%2B-27835c?style=flat-square"></a>
  <a href="host/README.md"><img alt="Native MCP chat" src="https://img.shields.io/badge/MCP-Native_chat-8058b8?style=flat-square"></a>
  <a href="docs/features/worktrees.en.md"><img alt="Git worktrees" src="https://img.shields.io/badge/Git-worktree-a56426?style=flat-square"></a>
</p>

<p align="center"><strong>첫 논의부터 프로젝트 납품까지, 클라이언트 간 멀티 에이전트 협업 오케스트레이션</strong></p>

**Codex, Antigravity, DeepSeek Harness, WorkBuddy, Claude Code, Kimi Code 또는 OpenCode**에서 목표를 말하면 현재 클라이언트가 역할 분담을 맡습니다. 단일 클라이언트의 기본 서브 에이전트만 활용할 수도 있고, 구현·테스트·리뷰를 여러 클라이언트에 나누어 맡길 수도 있습니다. 워크벤치에서 협업 메시지, 격리된 Git worktree, 납품 결과를 실시간으로 확인하세요.

<p align="center">
  <a href="https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Hivantoji-Setup.exe"><strong>Windows용 다운로드</strong></a> · <a href="CHANGELOG.md">변경 기록</a>
</p>

<p align="center">
  <a href="#tour"><strong>기능 둘러보기</strong></a> ·
  <a href="#설치-및-업그레이드"><strong>설치 및 업그레이드</strong></a> ·
  <a href="#ai-어시스턴트로-설치">AI로 설치</a> ·
  <a href="#첫-작업-시작하기">첫 작업</a> ·
  <a href="#hivantoji-여는-방법">보기 선택</a> ·
  <a href="#free-workspace">자유 워크스페이스</a> ·
  <a href="#watch-및-dot">Watch 및 Dot</a> ·
  <a href="#기능-가이드">기능 가이드</a>
</p>

<a id="tour"></a>
## 기능 둘러보기

예시 데이터를 사용했습니다. GIF를 클릭하면 크게 볼 수 있습니다.

<table>
  <tr>
    <td width="44%" valign="middle">
      <h3>그룹에서 대화 시작하기</h3>
      <p>같은 그룹의 프로젝트를 한 색상 영역에서 볼 수 있습니다. Orchard를 고른 뒤 Codex, gpt-6.3 astra, low를 선택하세요.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/hub-en.gif"><img src="docs/tour/hub-en.gif" alt="그룹에서 대화 시작하기" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>이전 배치 찾기</h3>
      <p><kbd>Ctrl</kbd> + <kbd>K</kbd>로 프로젝트, 대화, 배치와 파일을 검색하세요. CSV를 입력하면 보고서를 내보낸 배치를 바로 열 수 있습니다.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/search-en.gif"><img src="docs/tour/search-en.gif" alt="이전 배치 찾기" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>대화별 모델 설정</h3>
      <p>CSV 내보내기 대화를 열고 입력창 옆 모델을 눌러 추론 강도를 확인하세요. 답변을 받으면 해당 대화에 설정이 저장됩니다.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/chat-en.gif"><img src="docs/tour/chat-en.gif" alt="대화별 모델 설정" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>팀 협업 과정 다시 보기</h3>
      <p>Codex가 작업을 나누고 Antigravity가 구현한 뒤 DeepSeek가 테스트합니다. 시간대를 옮겨 가며 메시지와 결과물을 확인하세요.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/team-en.gif"><img src="docs/tour/team-en.gif" alt="팀 협업 과정 다시 보기" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>저장소 없이 시작하기</h3>
      <p>자유 작업 공간에서 계획을 작성하세요. 파일을 미리 보고 필요한 것만 프로젝트로 가져오면 나머지 초안과 대화는 그대로 남습니다.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/space-en.gif"><img src="docs/tour/space-en.gif" alt="저장소 없이 시작하기" width="100%"></a>
    </td>
  </tr>
  <tr>
    <td width="44%" valign="middle">
      <h3>코드 변경 줄에 수정 요청 남기기</h3>
      <p>Git Diff에서 줄을 선택해 빠진 테스트를 알려 주세요. 주석은 배치별로 저장되고 에이전트에게 재작업을 요청할 수 있습니다.</p>
    </td>
    <td width="56%" valign="middle">
      <a href="docs/tour/review-en.gif"><img src="docs/tour/review-en.gif" alt="코드 변경 줄에 수정 요청 남기기" width="100%"></a>
    </td>
  </tr>
</table>

프로젝트를 선택한 뒤 목표를 입력하세요. “Hi vantoji, 이 보고서를 검토해 줘”라고 입력하면 협업 설정이 열립니다. 로컬 vLLM이나 Ollama에도 연결할 수 있습니다.

![그룹에서 대화 시작하기](docs/hub-28-en.png)

**통합 작업 공간 열기** · `node bin/hivantoji.mjs hub --open --app`

## 설치 및 업그레이드

### AI 어시스턴트로 설치

로컬 명령을 실행할 수 있는 Codex, Antigravity, DeepSeek Harness 등의 AI 어시스턴트에 아래 프롬프트를 붙여넣으세요. 설치가 끝나면 [Hivantoji 실행](#hivantoji-실행)으로 이동합니다.

```text
Please install Hivantoji. First check for Git, Node.js 22.16+ and npm.
For a fresh install, clone https://github.com/Peacefuldoge/hivantoji.git into a separate Hivantoji folder under my home directory.
If already installed, verify the repository origin and preserve local changes, settings and grants. Do not clone it again.
In the installation directory, run node bin/hivantoji.mjs setup --dry-run first. If the checks pass, run node bin/hivantoji.mjs setup.
Do not grant access to any new projects or directories. Report the version, registered clients and any login or restart steps.
```

### Windows 설치 프로그램

1. [Git](https://git-scm.com/downloads)과 [Node.js 22.16+](https://nodejs.org/)(npm 포함)를 설치하고 새 터미널에서 `git --version`, `node --version`, `npm --version`을 확인하세요. 설치 프로그램에는 포함되어 있지 않습니다.
2. Windows에서 [Hivantoji-Setup.exe](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Hivantoji-Setup.exe)를 더블클릭하고 **Install**을 누릅니다. `%LOCALAPPDATA%\Hivantoji\app`에 다운로드·의존성 설치·클라이언트 감지·MCP 등록을 자동 수행합니다(미서명 EXE, 릴리스 페이지에 SHA-256 제공). 명령줄 설치용 [Install-Hivantoji.cmd](https://github.com/Peacefuldoge/hivantoji/releases/download/v2.8.2/Install-Hivantoji.cmd)도 사용할 수 있습니다.
3. **설치 시 프로젝트를 선택할 필요가 없습니다.** 최초 설치 시 작업 디렉터리 권한은 자동으로 부여되지 않으며, 재설치 시 기존 권한을 유지합니다. 협업을 위해 로그인된 클라이언트가 최소 1개 필요하며, 등록 완료 후 유휴 상태에서 클라이언트를 재시작하세요.

### 기존 설치 업그레이드

> **v2.3.1 이하에서 업그레이드하는 경우**　구버전 업데이터는 저장소 리디렉션을 따르지 못합니다. 작업 종료 후 클라이언트를 닫고 [최신 릴리스](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.8.2)에서 설치하세요. 기존 데이터 디렉터리는 유지됩니다. 기본 경로는 `~/.hivantoji`이며 기존 공간을 유지하려면 설치 전 환경 변수 `HIVANTOJI_HOME`을 이전 데이터 디렉터리의 절대 경로로 설정하세요.

Project Workspace의 **Settings → Version and updates**를 열거나 설치 디렉터리에서 `node bin/hivantoji.mjs update`를 실행하세요. [업그레이드 가이드](docs/features/updates.en.md)

### Hivantoji 실행

설치 후 **Open home**을 클릭하거나 Windows 시작 메뉴에서 실행합니다.

![Hivantoji 프로젝트 홈](installer/home-en.png)

- **New workspace**: 대화·입력 자료·산출물을 위한 관리 디렉터리를 생성합니다.
- **Open folder**: 신뢰할 수 있는 로컬 폴더를 확인 후 권한 부여합니다.
- **Import Git repo**: 커밋이 있는 저장소 루트를 열어 코드 협업·worktree·리뷰를 사용합니다.
- **Recent**: 워크스페이스 열기, 이름 변경, 보관 및 복원을 관리합니다. 일반 폴더에서 **Enable Git**으로 Git 초기화를 확인할 수 있습니다.

소스 설치 시 설치 디렉터리에서 `node bin/hivantoji.mjs setup`을 실행하세요. 새 공간 생성은 `node bin/hivantoji.mjs space create`, 단일 클라이언트 등록은 `node bin/hivantoji.mjs init --client codex`를 참고하세요. [설치 및 프로젝트 관리](docs/features/install.en.md)

## 첫 작업 시작하기

**저장소가 없어도 시작할 수 있습니다.** 홈에서 **New workspace**를 선택하고 브라우저에서 새 협업을 만든 뒤 클라이언트와 모델을 골라 목표(예: “개발과 테스트 관점에서 첫 릴리스 체크리스트 작성”)를 입력하세요. 실제 실행 시 모델 크레딧이 소모됩니다.

코드 프로젝트에서는 다음 읽기 전용 작업으로 바로 체험해 볼 수 있습니다.

1. Git 저장소를 가져온 뒤 등록된 클라이언트에서 해당 프로젝트를 열고 새 대화를 시작합니다.
2. 아래 요청을 보냅니다.

   > Use Hivantoji to open the workbench and start a native swarm. Ask one agent to find the test entry point. Follow up by asking how to run a single test. Wait for its reply and report the command and supporting evidence. Do not run tests or change files.

3. **Graph**에서 코디네이터와 에이전트를, **Messages**에서 질의응답을 확인하세요.

> **실행 전 권한 범위를 확인하세요.** 실제 작업은 모델 할당량을 사용하며 승인 범위 내 관련 파일이 선택한 제공사로 전송됩니다. [경계 및 검증](docs/features/verification.en.md)

## Hivantoji 여는 방법

| 보기 | 용도 | 채팅 요청 예시 |
| --- | --- | --- |
| **Project Workspace** | 브라우저에서 여러 대화·배치·납품·Watch를 조회하거나 새 협업 시작 | “브라우저에서 Hivantoji Project Workspace 열어줘” |
| **Conversation Panel** | 코디네이터와 대화하면서 승인 범위 내 협업 진행 상황을 나란히 추적 | “Hivantoji 사이드 패널 열어줘” |
| **Inline Card** | 메시지 안에 팀 그래프·메시지·납품 요약 표시 (MCP Apps 지원 호스트) | “이번 협업을 인라인 카드로 보여줘” |

**이전 대화 찾기**　Project Workspace는 실행 영수증을 기준으로 이전 배치를 자동 그룹화합니다. **Settings → Local chats**에서 **Show native chat titles**를 켜면 각 클라이언트의 원래 대화 제목으로 검색할 수 있습니다. [기록 복원 안내](docs/features/workbench.en.md#project-workspace)

기존 배치를 조회하는 것만으로는 새 에이전트가 시작되지 않습니다. 결과로 바로 이동하려면 “브라우저에서 현재 배치의 Delivery 탭 열어줘”라고 말하세요. [납품 확인](#납품-확인)

<details>
<summary>프로젝트 · 대화 · 배치 관계 및 CLI 실행 명령 펼치기</summary>

하나의 **워크스페이스**는 여러 **대화**를 묶으며, 각 협업 실행은 하나의 **배치**를 생성합니다.

![3개 대화와 5개 배치를 보여주는 프로젝트 개요](docs/overview-28-en.png)

설치 디렉터리에서 아래 명령을 실행하세요(경로는 대상 Git 루트로 변경).

```powershell
node bin/hivantoji.mjs start --open --root "D:\Projects\MyProject"
```

같은 프로젝트를 다시 열면 백그라운드 서비스를 재사용하며, 활성 작업과 연결된 페이지가 없는 상태로 약 5분이 지나면 자동 종료됩니다(브라우저를 닫아도 Watch는 계속 실행). [CLI 레퍼런스](docs/features/commands.en.md)

</details>

<details>
<summary>인라인 카드의 멤버 메시지 예시 펼치기</summary>

![CSV 내보내기 인라인 카드 샘플 화면](docs/card-28-en.png)

</details>

## 파일 권한과 대화별 Skills

허브의 파일 관리에서 이름이나 경로를 검색하고 관리 파일을 선택해 공유할 프로젝트를 변경합니다. 새로 추가한 프로젝트의 기존 대화와 앞으로 만들 대화에 읽기 권한이 부여됩니다. 기존 프로젝트의 대화별 제한은 유지됩니다. 프로젝트 안에서는 해당 프로젝트의 파일만 보이며 대화 권한만 변경할 수 있습니다. 처음부터 한 대화에만 공유하려면 업로드 전에 해당 대화를 선택하세요.

파일당 최대 100 MiB까지 지원합니다. 모델은 필요할 때 파일을 읽고 직접 지정한 Skill은 허브에서 메시지를 보낼 때마다 전달됩니다. 데스크톱 대화는 읽기 전용입니다. 원래 앱을 열어 대화를 이어가세요. Windows 홈에서 Ctrl + F로 이름이나 경로를 검색하고 Enter로 열 수 있습니다. [파일 목록 예시](docs/file-library-282-zh.png)

<a name="free-workspace"></a>

## 자유 워크스페이스 · 먼저 논의하고 결과만 프로젝트로 가져오기

홈에서 **New workspace**를 누르거나 클라이언트에서 “$hivantoji, 자유 워크스페이스로 연구 계획을 논의해줘”라고 요청하세요.

1. **논의 분리.** 한 공간 안에 여러 대화(예: 문헌 검토, 결과 검증)를 만들어 배치를 깔끔하게 정리할 수 있습니다.
2. **결과 선별.** **Files and workspace**에서 자료를 추가·미리보기하고 멤버 초안을 발행한 뒤, 선택한 파일(`plan.md` 등)을 **Import outputs**로 승인된 프로젝트의 독립 하위 폴더에 안전하게 복사합니다(기존 파일 미덮어쓰기).
3. **프로젝트 전환.** Windows 홈에서 **Turn into project**로 선택한 산출물을 새 프로젝트로 만들고 Git 초기화와 첫 커밋을 단계별로 확인할 수 있습니다.

[![2개 대화와 5개 배치가 포함된 자유 워크스페이스](docs/free-space-28-en.png)](docs/free-spaces.en.md)

[대화 개요 보기](docs/space-overview-28-en.png) · [워크스페이스 · 프로젝트 연결 및 파일 관리](docs/free-spaces.en.md)

## Git 프로젝트에서 협업하기

[![Hivantoji v2.8.0 Project Workspace · 팀 그래프 및 Watch 상태](docs/workspace-28-en.png)](docs/features/workbench.en.md)

*Project Workspace(샘플 데이터). Codex가 3명의 에이전트에게 CSV 내보내기 구현·테스트·리뷰를 배정했습니다. 멤버를 클릭해 워크플로를 보고 Delivery 탭에서 커밋과 검증 결과를 확인하세요.*

## 대화 및 배치 이어가기

**한 대화에서 Hivantoji는 한 번만 호출하면 됩니다.** 실행 중 “경계 테스트를 추가해줘”라고 하면 현재 배치에 이어 붙고, 납품 완료 후 “계속 최적화해줘”라고 하면 짧은 인수인계 요약과 함께 새 배치를 시작합니다. “처음부터 다시 해줘”라고 하면 이전 요약 없이 호환되는 팀 설정만 재사용합니다. 단순 질문이나 진행 확인은 새 배치를 만들지 않습니다. [세션 및 이어가기](docs/features/sessions.en.md)

## Watch 및 Dot

새 대화에서는 로컬 Watch가 기본으로 켜집니다. 같은 공간에서 동시에 모니터링되는 대화는 서로 다른 색의 꽃으로 구분되며, 동작으로 정상 감시·이상 감지·의사결정 대기·완료 상태를 알려줍니다.

<p align="center">
  <a href="docs/features/watch.en.md"><img src="docs/watch-bunny.gif" width="100%" alt="토끼는 프로젝트를, 꽃은 개별 대화를 나타냅니다. 각각 여섯 가지 상태를 표시합니다."></a>
  <br><em>토끼는 프로젝트를, 꽃은 개별 대화를 나타냅니다. 각각 여섯 가지 상태를 표시합니다.</em>
</p>

<details>
<summary>Watch 상세 화면 및 다크 모드 펼치기</summary>

![Project Workspace의 Watch 상세 화면](docs/monitor-28-en.png)

배치 시작 시 새싹, 실행 중 줄기, 제출·검증 시 꽃봉오리, 완료 시 개화로 표시됩니다. 테스트와 승인 상태는 Delivery 탭에서 확인하세요.

</details>

**선택적 Dot 모니터링**　설치 디렉터리에서 `node bin/hivantoji.mjs watch dot-install`을 실행하고 로컬 요약을 켠 뒤 복사한 지침을 본인의 연결된 Dot에만 공유하세요. [설정 및 권한 해제](docs/features/watch.en.md#dot)

## 납품 확인

검수를 통과한 코드 배치에서 **Review changes**를 열면 줄 단위 Diff를 확인하고 변경 행에 로컬 주석을 남겨 원래 대화로 복사해 재작업을 요청할 수 있습니다. 깨끗한 베이스에서 Fast-forward 병합을 확인하거나, 인증된 GitHub CLI로 PR 조회·생성, CI 추적, 실패 Actions 재실행 및 병합을 수행할 수 있습니다.

<details>
<summary>v2.8.0 Conversation Panel의 Delivery 탭 예시 펼치기</summary>

![Conversation Panel의 Delivery 탭 샘플 화면](docs/delivery-28-en.png)

</details>

## 의사결정 및 모바일 보기 · 앱 설치 불필요

**Execution limits**(승인 대기)를 열어 역할 분담·예산·선택 모델을 검토하고 승인하거나 코멘트와 함께 반려할 수 있습니다.

<img src="docs/decision-28-en.png" width="360" alt="Hivantoji v2.8.1 계획 승인, 예산 및 모델 선택">

Project Workspace에서 배치를 선택하고 **Phone view**에서 같은 서브넷의 사설 IPv4와 공유 시간(15 / 30 / 60 / 120분 또는 무제한)을 고른 뒤 일회용 QR 코드를 휴대폰 카메라로 스캔하세요. 2초마다 멤버·진행률·테스트·최근 60개 메시지가 동기화되며, 데스크톱에서 언제든 연결을 끊어도 작업은 계속 진행됩니다.

HTTPS가 필수이며, 별도 인증서가 없으면 인메모리 임시 인증서를 자동 생성합니다. 승인 공유를 켜면 의사결정 본문과 민감 정보가 제거된 실패 사유를 휴대폰에서 바로 확인하고 승인할 수 있습니다. [설정 안내](docs/v2.5.md#english)

## 기능 가이드

상세 기능 가이드는 영어와 간체 중국어로 제공됩니다.

| 팀 협업 구성 | 할 수 있는 일 |
| --- | --- |
| [실행 모드](docs/features/modes.en.md) | 단독, 네이티브, 단일 제공사, 다중 제공사 실행 선택 |
| [네이티브 에이전트](docs/features/native.en.md) | 내장 에이전트마다 독립된 worktree 할당 |
| [위임과 메시지](docs/features/messages.en.md) | 보고 체계 설정, 인원 제한, 멤버 간 직접 메시지 |
| [동적 분담 조정](docs/features/planning.en.md) | 진행에 따른 작업 분할·통합 및 의존성 변화 확인 |
| [실시간 핸드오프](docs/features/handoff.en.md) | 진행 중인 작업을 Codex 또는 Antigravity로 인계 |

| 진행 및 납품 추적 | 할 수 있는 일 |
| --- | --- |
| [Watch 모니터링](docs/features/watch.en.md) | 로컬 감시, Dot 읽기 전용 요약 및 선택적 HTTPS 알림 |
| [워크벤치 둘러보기](docs/features/workbench.en.md) | 팀 그래프와 메시지 수신 확인 방법 |
| [대화와 배치](docs/features/sessions.en.md) | 대화 추적, 배치 고정 및 인수인계 이력 확인 |
| [리소스 및 할당량](docs/features/resources.en.md) | 토큰 사용량, 계정 잔여 할당량 및 컨텍스트 확인 |
| [Git Worktree](docs/features/worktrees.en.md) | 변경 확인, 정리 미리보기 및 worktree 복원 |
| [납품 및 복구](docs/features/first-task.en.md) | 실패 진단 및 체크포인트에서 재개 |

| 설치 및 유지보수 | 참고 문서 |
| --- | --- |
| 등록 및 설정 | [설치 가이드](docs/features/install.en.md) · [클라이언트 및 권한](docs/features/settings.en.md) |
| 유지보수 | [CLI 레퍼런스](docs/features/commands.en.md) · [업데이트](docs/features/updates.en.md) |
| 고급 활용 | [오케스트레이션](host/README.md) · [Bridge 작업 트리](bridge/README.md) · [Codex 스킬](docs/guide.md) |
| 릴리스 및 검증 | [릴리스 목록](https://github.com/Peacefuldoge/hivantoji/releases) · [테스트 명령 및 리포트](docs/features/verification.en.md) |

## 최근 릴리스

**New in v2.8.2** · 허브에서 파일과 프로젝트 권한을 관리하고 프로젝트별로 대화 권한을 지정하세요. 데스크톱 원본 대화는 읽기 전용입니다.

**New in v2.8.1** · 새 작업 공간의 기본 폴더를 선택할 수 있습니다. 파일당 최대 100 MiB까지 프로젝트와 대화별로 읽기 권한을 부여하거나 취소할 수 있습니다. 모델은 필요할 때 파일을 읽고, 지정한 Skill은 후속 메시지마다 전달됩니다. 변경 전후 줄 번호를 비교하고 Ctrl / Cmd + Enter로 여러 줄 주석을 저장하세요.

**New in v2.8.0** · 프로젝트 그룹과 대화별 모델 및 추론 강도 선택을 지원합니다. Kimi Code, OpenCode, 로컬 vLLM 및 Ollama를 추가하고 클라이언트 사이드바와 Windows 시작 화면을 개선했습니다.



## 라이선스

| 항목 | 적용 조건 |
| --- | --- |
| 프로젝트 소스 코드, 테스트, 예제 및 스킬 지침 | [Mozilla Public License 2.0](LICENSE) · 파일 단위 카피레프트 |
| 다국어 README 등 오리지널 문서 본문 | [CC BY 4.0](LICENSES/CC-BY-4.0.txt) · 출처 표시 및 변경 명시 |
| 로고, Watch 아트워크, 애니메이션 및 스크린샷 | [브랜드 자산 라이선스](BRAND_LICENSE.md) · [명칭 및 상표 가이드](TRADEMARKS.md) |

코드의 상업적 이용이 가능합니다. 수정된 대상 파일을 배포할 때는 MPL에 따라 해당 소스 코드를 제공해야 합니다. 별도 브랜드로 포크할 경우 브랜드 그래픽을 교체하고 출처 표시를 유지하세요. 자세한 내용은 [LICENSING.md](LICENSING.md), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), [CONTRIBUTING.md](CONTRIBUTING.md)를 참고하세요.
