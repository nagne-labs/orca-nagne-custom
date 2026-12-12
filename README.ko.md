# orca-nagne-custom

[Orca](https://orca.dev) 개인 설정 모음입니다. [English](README.md) · [전체 코드맵](docs/CODEMAP.ko.md)

- **사이드바 프리셋**은 집·회사 프로젝트 그룹, macOS 탭 단축키, 작업공간 기본값을 관리합니다.
- **[Focus 패널](plugin/README.ko.md)**은 이 컴퓨터와 페어링한 기기의 진행 중인 작업, 확인할 결과, 최근 작업공간을 보여줍니다.
- **[전역 설정 동기화](sync/README.md)**는 세 기기의 Claude Code와 Codex 설정을 비교하고 병합합니다.

![Focus 패널](plugin/docs/focus-panel.ko.png)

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

**Focus에서 행을 누르면** 다른 기기의 작업공간도 현재 Orca 창에 열립니다. 초록색 ✓를 확인하면 회색 점으로 바뀝니다. 봇이 연결된 프로젝트에서 작업 중이면 봇 행에도 프로젝트와 진행 상태가 보입니다.

**작업공간 행에 마우스를 올리거나 키보드로 이동하면 별 옆에 ×가 나타납니다.** 터미널만 종료하거나 보조 Git 작업공간의 체크아웃 폴더까지 삭제할 수 있습니다. 두 번 확인하고 실행하면 바로 목록으로 돌아옵니다. 기본 체크아웃과 `main`은 삭제할 수 없습니다. Git 브랜치는 유지됩니다.

**Quiet에는 마지막 활동 후 72시간 이상 지난 비활성 작업공간만 들어갑니다.** 최근 작업은 진행 중인 작업 아래에 남습니다. 고정한 행, 확인할 결과, 회색 점으로 남긴 행은 계속 표시됩니다.

[플러그인 안내](plugin/README.ko.md)에서 검색, 봇, 상태 표시줄, 원격 갱신과 설정을 확인할 수 있습니다.

## 전역 설정 동기화

[`sync/`](sync/README.md)에 세 기기가 함께 쓰는 Claude Code·Codex 전역 설정 기준과, 이를 검사하고 병합하는 `sync/check.py`가 있습니다.

Unity 스킬은 전역 목록에서 빼 `~/.claude/skills-archive/unity/`에 보관합니다. Unity 프로젝트에서는 프로젝트 루트에서 `mkdir -p .claude/skills && cp -R ~/.claude/skills-archive/unity/* .claude/skills/`로 복사합니다.
