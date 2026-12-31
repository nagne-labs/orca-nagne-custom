# orca-nagne-custom 코드맵

Focus 0.9.14 기준입니다. [English](CODEMAP.md) · 사용자 안내는 [한국어](../README.ko.md)와 [English](../README.md), 릴리스별 변경 내역은 [CHANGELOG](../plugin/CHANGELOG.md)에 있습니다.

## 변경할 곳 찾기

| 작업 | 시작 파일과 주요 함수 | 확인할 곳 |
| --- | --- | --- |
| 기기별 목록, Quiet, 완료·확인, 정렬, 이름 중복 | [model.ts](../plugin/src/focus/model.ts) · `liveStatus`, `advanceFinished`, `reconcileCompletions`, `advanceSeen`, `buildSnapshot`, `groupByAge`, `locations` | [model.test.ts](../plugin/src/focus/model.test.ts) |
| 행 표시, 열 너비, 아이콘, 접힘, 검색, 한국어·영어 문구 | [panel.tsx](../plugin/src/focus/panel.tsx) · `Environment`, `Bots`, `StarRow`, `Line`, `StatusMark`, `resultsFor`, `visibleCompletions` | [panel.test.tsx](../plugin/src/focus/panel.test.tsx) |
| 실제 패널 진입점, DOM, 테마, 마우스·키보드 | [panel.html](../plugin/src/focus/panel.html)에서 [frame.ts](../plugin/src/focus/frame.ts)의 `mount`로 TSX를 그립니다. 다시 그릴 때 DOM을 교체하지 않고 제자리에서 고쳐(`morph`) 한글 조합 중인 검색창을 유지합니다. [panel.css](../plugin/src/focus/panel.css)가 아이콘과 열의 표시 방식을 정합니다. | 설치한 패널에서 마우스·키보드, 좁은 폭과 스크롤 위치 확인 |
| × 종료·삭제 검토, 두 번의 확인과 삭제 차단 안내 | [close-panel.tsx](../plugin/src/focus/close-panel.tsx) · `reviewClose`, `closeScreen`, `closeNotice`와 [close.ts](../plugin/src/focus/close.ts) · `closeTarget`, `checkoutStamp`, `removalIssue`, `createCloser` | [close.test.ts](../plugin/src/focus/close.test.ts), 패널·워커 통합 테스트 |
| 로컬·원격 갱신, 알림, 상태 표시줄, 행 전환 | [focus/worker.ts](../plugin/src/focus/worker.ts) · `activateFocus`, `localSources`, `readRemote`, `refreshHost`, `publish`, `updateJumpButtons`, `openRow` | [worker.test.ts](../plugin/src/focus/worker.test.ts) |
| 작업공간 식별자, CLI 응답, 에이전트 상태, 원격 탭 선택 | [remote.ts](../plugin/src/focus/remote.ts) · `sourcesFromPs`, `localActivityFromPs`, `agentsOf`, `createCliRemote` | [remote.test.ts](../plugin/src/focus/remote.test.ts) |
| 데스크톱 클라이언트, 현재 창에서 원격 탭 열기 | [desktop.ts](../plugin/src/focus/desktop.ts) · `inventory`, `readDesktopActivity`, `readPairedActivity`, `revealOnDesktop`, `revealChatOnHost` | 원격 변환 테스트와 작업공간 전환 테스트 |
| 봇 그림과 기본 이름 매핑 | [avatar.ts](../plugin/src/focus/avatar.ts) · `createAvatars`, `parseMascots`, [마스코트와 라이선스](../plugin/assets/mascots/) | [avatar.test.ts](../plugin/src/focus/avatar.test.ts)와 플러그인 설정 기본값 |
| 패널·명령·설정·권한·버전 | [orca-plugin.json](../plugin/orca-plugin.json), [src/worker.ts](../plugin/src/worker.ts), [protocol.ts](../plugin/src/protocol.ts) | [플러그인 안내](../plugin/README.md), 타입 검사와 유효성 검사 |

## Focus 데이터 흐름

1. Orca가 [플러그인 진입점](../plugin/src/worker.ts)의 `activate`를 호출합니다. 여기서 로컬 조회, 페어링 서버, 봇 그림을 `activateFocus`에 연결합니다. 종료 시 `deactivate`가 구독과 타이머를 정리합니다.
2. 워커는 저장된 목록을 먼저 돌려주거나 로컬 결과를 먼저 그립니다. 로컬에서는 `workspace.list`와 데스크톱의 일괄 조회를 결합합니다. 일괄 응답에서 빠진 작업공간은 필요한 경우 호스트 API로 보완합니다.
3. 페어링한 기기는 CLI로 목록을 읽고 기기별로 `worktree ps`와 `terminal list`를 합칩니다. 기기 ID와 작업공간 선택자를 함께 사용합니다. 같은 이름의 프로젝트는 경로로 구분하고 터미널 상태를 합칠 때 실제 작업공간 ID도 확인합니다.
4. 모델이 작업 중·입력 대기·완료를 판정하고 확인 기록을 반영합니다. `buildSnapshot`이 기기별 행과 봇을 나누고, `groupByAge`가 비활성 행을 분류합니다. 패널과 상태 표시줄은 같은 결과를 사용합니다.
   `statusBarText`가 합계와 마우스를 올렸을 때 보이는 상태별 개수를 만듭니다. `updateJumpButtons`는 표시 개수(기본 0)와 별도로 명령용 대상을 최대 3개 유지합니다.
5. 패널이 `focus.list`로 목록을 요청합니다. 워커는 표시 내용이 바뀌면 `focus.changed`를 보냅니다. 검색은 접힌 행까지 읽고, 목록 한도를 넘긴 Quiet 항목만 `focus.searchQuiet`로 추가 조회합니다.
6. 행과 하단 바로가기는 `openRow`를 공유합니다. 같은 행의 동시 요청은 한 번만 처리합니다. 가장 급한 에이전트가 터미널 없는 채팅 워커(`chatSession`)면 `revealChatOnHost`로 해당 기기에 그 채팅을 띄우게 한 뒤, 로컬은 `workspace.open`, 원격은 `agent-session:<id>` 탭을 엽니다. 채팅이 없으면 아래 터미널 경로로 넘어갑니다. Git 작업공간은 `resolveTerminal`로 실제 탭을 조회합니다. 탭이 없으면 탭이 닫힌 채 실행 중인 PTY(`detachedPty`)를 골라 `terminal.reveal`로 다시 붙입니다. 잠든 탭(`processless`)만 남았으면 로컬은 `workspace.open`, 원격은 그 탭을 `terminal.reveal`로 열어 Orca가 깨우게 합니다. 탭이 하나도 없다는 완전한 응답을 받으면 체크아웃을 검증하고 명령 없이 셸 하나를 엽니다. 로컬은 `terminal.focus`, 원격은 현재 데스크톱에서 `terminal.reveal`을 호출합니다. 폴더와 Orca가 직접 제공하는 활성 원격 작업공간은 `workspace.open`을 씁니다. 전환 실패 시 완료 표시가 유지됩니다.

삭제를 검토할 때 브랜치와 두 HEAD 값이 모두 비어 있으면 `checkoutStamp`가 같은 저장소의 기본 작업공간을 찾습니다. `desktop.ts`의 `missingWorkspaceRoot`가 해당 기기에서 같은 경로의 파일 상태를 조회해 ENOENT를 확인한 경우에만 이전 등록 경로를 안내합니다. 프로젝트 등록을 자동 해제하지 않습니다.

### 상태와 저장 위치

| 위치 | 내용과 수명 |
| --- | --- |
| `focus.state` | 완료·확인·대기·작업 중 기록과 완료 토큰입니다. 이전 작업에 대한 확인 요청이 새 완료를 지우지 않게 합니다. |
| `focus.snapshot` | 다시 열 때 쓰는 마지막 전체 목록입니다. 읽을 때도 현재 시각으로 Quiet 경계를 계산합니다. |
| `focus.pins` | 별을 켠 작업공간과 봇 ID입니다. 기기 이름을 편집해도 유지됩니다. |
| `focus.view` | 패널이 저장한 기기·Quiet·봇 접힘 상태입니다. 기기 이름과 알림 등은 Orca 플러그인 설정에 따로 저장됩니다. |
| 워커 메모리 | 조회 중인 기기, 마지막 조회 시각, 바로가기 대상, Quiet 추가 검색 결과를 보관합니다. |

### 함께 지켜야 할 동작

- **Quiet**에는 별이 없는 비활성 작업공간만 들어갑니다. 마지막 활동 시각이 양수이고 72시간 이상 지나야 합니다. 작업공간 활동과 터미널 출력 중 더 최근 시각을 씁니다. 시각을 모르면 목록에 둡니다. 회색 점을 지우거나 고정을 풀 때도 같은 규칙을 적용합니다.
- **최근 비활성 행**은 진행 중인 작업 아래에 표시합니다. 알림이나 상태 표시줄의 작업 수에 더하지 않습니다. Quiet은 기기별 30개까지 그리며 초과분은 검색할 수 있습니다. 봇은 별도의 구역에서 관리합니다.
- **봇 연결**은 같은 기기 안에서 Orca가 보고한 소유 봇 이름이 하나의 봇 홈과 일치할 때만 표시합니다. 프로젝트의 실행·입력 대기를 `linked`에 담아 봇 행에도 표시합니다. 봇 채팅 자체의 상태와 프로젝트 상태를 독립적으로 유지해 알림과 집계가 중복되지 않습니다.
- **종료**는 `focus.reviewClose` → `focus.confirmClose` → `focus.executeClose` 순서로 진행합니다. 워커만 기기·작업공간·터미널 식별자를 보관합니다. 60초 안에 두 개의 일회용 토큰을 순서대로 사용해야 하며 `focus.cancelClose`로 취소할 수 있습니다. 탭이 닫힌 채 실행 중인 PTY(`orphaned`이고 탭과 leaf가 모두 `pty:<ptyId>`)는 다른 터미널과 함께 종료하고 `detachedCount`로 셉니다. PTY가 있고 incarnation이 null이며 `exitCause`가 있는 창은 실행이 끝난 탭으로 세고 종료하지 않습니다. 개별 종료 직전에 남은 터미널과 PTY 식별자를 다시 비교합니다. 불일치 또는 일부 실패 시 자동으로 재시도하지 않습니다.
- **작업공간 삭제**는 검토할 때와 실행 직전에 호스트와 체크아웃의 식별자, 경로, Git 상태, 브랜치와 터미널을 확인합니다. `processless`는 PTY와 실행 식별자가 모두 명시적으로 null인 탭을 분류합니다. 이 탭은 개별 종료에서 제외하고 `checkPanes`로 변경 여부를 재검증합니다. 기본 체크아웃과 `main`은 차단합니다. 브랜치 보존을 지원하는 기기에서만 `worktree rm`을 강제 옵션 없이 실행합니다. 터미널을 먼저 닫지 않습니다. 종료·삭제가 끝나면 자동으로 목록으로 돌아오며 성공 메시지는 3초 후 사라집니다.
- **갱신**은 로컬 이벤트를 100ms 동안 모아서 처리합니다. 전체 목록은 1분마다 읽고 사용자가 직접 새로고침할 수도 있습니다. 패널 열기, 원격 구역 펼치기, 원격 전환 시 해당 기기의 최근 15초 결과를 재사용합니다. 15초는 조회 주기가 아닙니다.
- **화면**에서 제목은 줄어들 수 있습니다. 시간·×·별은 모든 프로젝트와 봇에서 같은 열을 씁니다. 패널이 가져오는 코드에는 Node 전용 모듈을 포함하지 않습니다. [frame-imports.test.ts](../plugin/src/focus/frame-imports.test.ts)가 이 경계를 검사합니다.

## 사이드바와 전역 설정

| 영역 | 실행 흐름 | 확인 방법 |
| --- | --- | --- |
| 사이드바 그룹 | [sidebar.json](../sidebar.json)의 역할별 이름과 색을 [bin/sidebar.mjs](../bin/sidebar.mjs)가 읽습니다. 그룹과 저장소를 조회하고 `--apply`일 때만 그룹을 만들거나 스타일을 바꾸고 미지정 프로젝트를 옮긴 뒤 결과를 다시 읽습니다. | macOS에서 `node bin/sidebar.mjs home --all`로 미리 봅니다. |
| 단축키와 탭 | [keybindings.macos.snippet.json](../keybindings.macos.snippet.json)은 macOS 키 설정에 병합할 조각입니다. [orca.yaml](../orca.yaml)은 새 작업공간의 Git 확인과 기본 탭을 정의합니다. | [사이드바 안내](../README.ko.md)의 적용 절차와 새 작업공간 탭을 확인합니다. |
| 설정 동기화 | [sync/check.py](../sync/check.py)의 `main`이 [Claude 설정·훅·에이전트](../sync/claude/)와 [Codex 기준 파일](../sync/codex/)을 비교합니다. `--apply`는 백업 후 병합하고 다시 검사합니다. [sync_check.py](../sync/claude/hooks/sync_check.py)는 세션이 시작될 때 차이를 알립니다. | [동기화 안내](../sync/README.md)와 [테스트](../sync/test_check.py)를 참고합니다. `python3 -I sync/test_check.py`로 검사합니다. |

## 검증과 배포

- [fixtures.ts](../plugin/src/focus/fixtures.ts)는 테스트 입력, [panel.check.ts](../plugin/src/focus/panel.check.ts)는 화면 시나리오입니다. [tsconfig.json](../plugin/tsconfig.json)은 Orca가 생성한 타입을 확장하고 [node-builtins.d.ts](../plugin/src/node-builtins.d.ts)는 워커가 쓰는 Node API를 선언합니다.
- [개발 명령](../plugin/README.md#develop)은 `plugin/`에서 실행합니다. 배포 대상 파일로 유효성·타입·테스트·시나리오를 검사한 뒤 실제 화면에서 변경한 동작을 확인합니다. [문서용 예시](../plugin/docs/focus-panel.ko.png)는 샘플 데이터로 찍습니다. [이전 버전 캡처](screenshots/)도 참고할 수 있습니다.
- 릴리스는 버전과 [변경 내역](../plugin/CHANGELOG.md)을 맞추고 태그의 `plugin/`만 ZIP으로 묶습니다. 폴더 설치본은 해당 기기의 설치 원본을 같은 리비전으로 갱신한 뒤 `orca plugin update local.nagne-custom`을 실행합니다. 버전·실행 상태·콘텐츠 해시를 비교합니다.
- 진입점, 저장 키, 시간 기준, 검증 명령이 바뀌면 이 문서의 해당 행과 사용자 안내를 함께 갱신합니다.
