# orca-nagne-custom

[Orca](https://orca.dev) 개인 설정 모음으로, 두 부분으로 나뉩니다. [English](README.md)

- **사이드바 프리셋**(저장소 루트): 집·회사 프로젝트 그룹, Mac 탭 단축키, 작업 공간 기본값. 정적 파일과 스크립트 하나이며 설치가 필요 없습니다.
- **Focus 패널 플러그인**([`plugin/`](plugin/README.md))은 이 컴퓨터와 페어링한 Orca 서버의 작업을 기기별로 보여줍니다. 에이전트가 작업 중이거나, 내 입력을 기다리거나, 끝난 뒤 아직 확인하지 않은 워크스페이스가 보입니다. 비활성 작업은 바로 접히고, 별을 켠 프로젝트와 봇은 항상 위에 보입니다.

![Focus 패널](plugin/docs/focus-panel.png)

## 사이드바 프리셋

| 환경 | 사이드바 제목 | 그룹 색상 |
| --- | --- | --- |
| 집 | 🟩 🏠 집 | 초록 |
| 회사 | 🟦 🏢 회사 | 파랑 |

프로젝트를 등록한 Orca 런타임에 각 설정을 적용합니다. 양쪽 런타임이 페어링된 화면에서는 두 그룹을 함께 볼 수 있고, 프로젝트 목록은 환경별로 관리합니다.

### 사이드바 적용

Node.js 18 이상과 실행 중인 macOS Orca가 필요합니다. Orca 1.4.272 및 페어링된 런타임에서 확인했습니다. 그룹 조작에는 Orca에 포함된 런타임 클라이언트를 사용합니다. 앱 설치 위치가 다르면 `ORCA_APP_PATH`를 지정하세요.

```sh
node bin/sidebar.mjs home --all
node bin/sidebar.mjs work --environment "<회사 런타임 별칭>" --all
```

기본은 미리보기입니다. 적용 대상이 맞다면 `--apply`를 덧붙입니다. 일부만 선택하려면 `--repo "<정확한 표시 이름>"`을 프로젝트마다 넣습니다. 프로젝트 옵션을 빼면 그룹 제목과 색상만 설정합니다. 다른 그룹에 있는 프로젝트는 그곳에 둡니다. 새 프로젝트 등록 후 같은 명령을 실행하면 그룹에 추가됩니다.

서로 독립된 컴퓨터에서는 각 컴퓨터에서 `--environment` 없이 해당 역할을 실행합니다. 되돌릴 때는 Orca에서 프로젝트를 그룹 밖으로 옮긴 후 빈 그룹을 제거합니다.

### 탭 단축키

[단축키 스니펫](keybindings.macos.snippet.json)의 네 항목을 `~/.orca/keybindings.json`의 기존 `platforms.darwin`에 병합합니다.

- **Cmd+Shift+[ / ]** 같은 종류의 탭 순환
- **Cmd+Option+[ / ]** 모든 종류의 탭 순환

이 저장소에는 정적 설정만 넣습니다. 프로젝트 이름과 경로, 런타임 ID, 계정과 인증 정보는 각 환경에 남습니다.

### 작업 공간 초기화와 Agent Dashboard

이 저장소의 [`orca.yaml`](orca.yaml)은 초기화 때 Git 작업 트리를 확인하고 Agent 탭과 Git status 탭을 엽니다. 이 구성이 필요한 프로젝트의 루트에서 프로젝트에 맞게 적용합니다. 새 작업 공간이 체크아웃한 리비전에서 설정을 읽습니다. [Orca 설정 레퍼런스](https://github.com/stablyai/orca/blob/main/docs/site/content/docs/model/orca-yaml.mdx)

각 데스크톱에서 **Settings → Experimental → Agent Dashboard**를 켜고 **In-window**를 선택합니다. 페어링된 두 호스트의 세션을 보드에 띄울 수 있고 원격 세션에는 호스트 배지가 표시됩니다. [Agent Dashboard 문서](https://orca.dev/docs/model/agents-sessions#agent-dashboard)

같은 프로젝트를 두 환경에서 작업할 때는 같은 Git 원격의 체크아웃을 각각 등록합니다. Orca는 하나의 프로젝트 아래 여러 호스트의 작업 환경을 표시할 수 있습니다. 작업 공간 생성 시 호스트를 선택하고 동시 작업에는 서로 다른 브랜치를 사용합니다. 진행 중인 세션을 다른 데스크톱에서 이어갈 때는 원래 호스트의 작업 공간을 엽니다. [원격 서버 문서](https://orca.dev/docs/remote-servers)

## Focus 패널 플러그인

Orca 1.4.259 이상에서 플러그인을 켜야 합니다(Settings → Plugins). 플러그인은 저장소 루트가 아니라 `plugin/` 폴더에 있으므로 그 폴더를 설치합니다.

저장소를 처음 받을 때는 아래 명령을 실행합니다. 이미 받은 경우 저장소 루트에서 설치 단계로 넘어갑니다.

```sh
git clone https://github.com/nagne-labs/orca-nagne-custom.git
cd orca-nagne-custom
```

설치할 때는 Orca가 표시하는 권한을 확인하고 승인 명령에 해당 지문을 사용합니다.

```sh
orca plugin install "$PWD/plugin"                                  # 접근 권한과 지문(fingerprint)을 출력
orca plugin install "$PWD/plugin" --approve <위에서 출력된 지문>
orca plugin open local.nagne-custom --panel focus
```

같은 폴더에서 설치한 플러그인은 소스를 갱신한 뒤 `orca plugin update local.nagne-custom`으로 업데이트합니다.

**다른 기기의 작업공간도 지금 보고 있는 Orca 창에서 열립니다.** 예를 들어 회사 PC에서 집 프로젝트를 누르면 회사 PC에 해당 작업공간이 열리고 집 화면은 그대로 유지됩니다. 패널과 하단 바로가기 모두 같은 방식으로 전환합니다.

**작업 중에는 회전 표시가, 완료되면 초록색 체크박스가 보입니다.** 행을 누르면 회색 점으로 바뀌고 목록에 남습니다. 다시 눌러 이어가거나 오른쪽 ×로 작업공간을 닫지 않고 행만 접을 수 있습니다.

실행 중이거나 입력을 기다리는 봇은 고정하지 않아도 보입니다. 같은 기기에 이름이 같은 작업공간이 있으면 구분할 수 있는 경로를 함께 표시합니다.

하단 **Focus** 버튼은 모든 기기의 작업 수를 보여줍니다. 옆에는 이 창에서 열 수 있는 작업만 입력 필요, 완료, 작업 중 순서로 표시됩니다. 설정의 **Status bar workspace shortcuts**에서 바로가기를 0~3개로 조절할 수 있습니다. 0을 선택하면 합계 버튼만 남습니다.

상단 **돋보기**를 누르면 접힌 작업까지 검색하고 상태별로 볼 수 있습니다. **완료 N개 확인**은 지금 보이는 완료 표시만 지웁니다. 입력 대기 알림은 플러그인 설정의 **Desktop notification when an agent needs input**에서 켭니다.

설정, 권한, 개발 명령은 [plugin/README.md](plugin/README.md)에 있습니다.

알려진 한계:

- **페어링한 서버는 1분마다 읽습니다.** 플러그인 API는 이 Orca 자체의 워크스페이스만 돌려주므로(Orca 1.4.304에서 확인), 워커가 Orca에 들어 있는 CLI로 페어링한 서버를 읽습니다. 이 Mac은 바로 갱신되고, 페어링한 서버는 최대 1분 늦을 수 있습니다. CLI는 macOS와 Windows에서 Orca 앱 안(`resources\bin\orca.exe`)에서 자동으로 찾고, Linux나 설치 위치가 다르면 플러그인 설정의 `Orca CLI path`에 직접 지정합니다(Windows는 `orca.cmd`가 아니라 `orca.exe`).
- **페어링한 서버의 완료 표시는 Focus에서 작업공간을 열거나 일괄 확인하면 지워집니다.** 전환에 실패하면 표시가 남습니다. 에이전트가 다시 시작해도 지워집니다.
- **구역 이름은 패널에서 바로 고칩니다.** 구역 제목 옆 연필 버튼을 누르고 Enter로 저장하며, 비우면 기본 이름으로 돌아갑니다. 같은 값이 플러그인 설정 `Environment names`(`local = 🏠 집`, `orca-Work = 🏢 회사`, 한 줄에 하나)에 저장되므로 설정 화면에서 고쳐도 됩니다. 하단 상태 표시줄의 `Focus ● 작업 N · 기다림 M` 버튼은 전체 합계를 보여 주고, 누르면 패널을 엽니다. 이름이 없으면 이 컴퓨터는 `This PC (컴퓨터 이름)`/`This Mac (컴퓨터 이름)`, 페어링한 서버는 Orca가 쓰는 이름으로 보입니다.

## 전역 설정 동기화

[`sync/`](sync/README.md)에 세 기기가 함께 쓰는 Claude Code·Codex 전역 설정 기준과, 이를 검사하고 병합하는 `sync/check.py`가 있습니다.

Unity 스킬은 전역 목록에서 빼 `~/.claude/skills-archive/unity/`에 보관합니다. Unity 프로젝트에서는 프로젝트 루트에서 `mkdir -p .claude/skills && cp -R ~/.claude/skills-archive/unity/* .claude/skills/`로 복사합니다.
