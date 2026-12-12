# Changelog

Focus panel plugin (`local.nagne-custom`). Newest first.

## 0.9.9

- 하단에 기본으로 버튼 하나만 남겼습니다. `Focus 5`에 마우스를 올리면 입력 필요, 완료, 작업 중인 항목 수를 따로 볼 수 있습니다. 바로가기 버튼은 설정에서 최대 3개까지 켤 수 있고, 숨겨도 키보드 명령은 동작합니다.
- 작업공간 삭제가 막혔을 때 이전 프로젝트 폴더가 사라진 경우 등록 경로를 표시합니다. Git 실행 실패와 삭제 응답 시간 초과도 구분합니다. 프로젝트 등록은 자동으로 해제하지 않습니다.

## 0.9.8

- 로컬과 페어링 기기에서 Git 작업공간을 누르면 기존 터미널을 활성화합니다. 실행 중인 터미널이 없으면 해당 작업공간에서 새 셸을 엽니다. 연속 클릭은 한 번으로 처리합니다.
- 실행이 끝난 탭이 남은 보조 작업공간의 삭제 확인 오류를 수정했습니다. 해당 탭은 종료 개수에서 제외하고 삭제 전에 따로 표시합니다. 확인 중 탭이 다시 실행되거나 바뀌면 작업을 중단합니다.
- 전환 실패, 확인 시간 만료, 작업공간 변경, 터미널 확인 실패와 기기 연결 문제를 구분해 안내합니다.

## 0.9.7

- Quiet 버튼의 배경을 투명하게 하고 글자와 테두리를 옅게 조정했습니다. 마우스를 올리거나 키보드로 이동하면 더 선명하게 보입니다.
- 작업공간 삭제가 막히면 기기와 작업공간 이름, Orca가 알려 준 원인을 표시합니다. Git 변경 사항이나 미추적 항목은 첫 번째 경로도 함께 보여 줍니다. 응답이 불확실하면 자동으로 재시도하지 않습니다.

## 0.9.6

### Quiet 분류, 작업 종료와 봇 상태

- 마지막 활동 후 72시간이 지난 비활성 작업공간만 Quiet으로 이동합니다. 최근 작업과 시각을 알 수 없는 작업은 목록에 남깁니다.
- 일괄 확인, 고정 해제, 마지막 터미널 종료, 저장된 목록을 다시 열 때도 같은 시간 기준을 적용합니다.
- 마우스를 올리거나 키보드로 이동한 행에만 별 옆 × 아이콘이 나타납니다. 시간과 별 위치는 그대로입니다. 상태 회전 아이콘을 12px로 줄였습니다.
- 터미널만 종료하거나 보조 Git 체크아웃 폴더까지 삭제할 수 있습니다. 기본 체크아웃과 `main`은 삭제할 수 없으며 Git 브랜치는 유지합니다. 두 번 확인 후 실행하고 목록으로 바로 돌아옵니다.
- 봇과 연결된 프로젝트 상태를 해당 봇 행에도 표시합니다. 같은 기기에서 이름이 일치하는 봇이 하나일 때만 연결하고 작업 수는 한 번만 집계합니다.
- Quiet을 화살표, 개수, 3일 기준과 펼치기·접기 문구가 있는 일반 굵기의 버튼으로 바꿨습니다. 봇 목록의 중복 설명과 불필요한 빈 목록 안내를 없앴습니다.
- HTML 패널로 전환하면서 기존 섹션의 접힘 상태가 한 번 초기화될 수 있습니다. 별과 완료 기록은 유지됩니다.

## 0.9.5

### Focus 목록 정렬과 원격 조회 개선

- 프로젝트와 봇의 시간, ×, 별을 같은 열에 맞췄습니다. 별이 노란색으로 바뀌거나 ×가 나타나도 시간이 밀리지 않습니다.
- 작업 중에는 Orca 기본 회전 아이콘을 씁니다. 완료된 행에는 초록색 ✓만 표시하고, 열어 본 행에는 회색 점을 표시합니다.
- 5초마다 실행하던 원격 조회와 애니메이션을 위한 패널 전체 갱신을 없앴습니다. 전체 목록은 기존처럼 1분마다 갱신합니다.
- Focus를 열거나 원격 기기를 펼치거나 원격 작업공간으로 전환하면 해당 기기만 다시 확인합니다. 15초 이내의 결과는 재사용하고 진행 중인 요청은 중복 실행하지 않습니다.

## 0.9.4

### 작업 상태 아이콘과 원격 갱신

- 작업 중에는 작은 점들이 회전합니다. 완료된 행에는 초록색 ✓만 표시하고, 열어 본 행은 회색 점으로 남깁니다.
- 패널을 보고 있을 때 연결된 기기의 기존 작업공간 상태를 5초마다 확인합니다. 전체 목록은 1분마다 갱신합니다.
- 확인한 프로젝트에서 새 작업을 시작하면 이전 완료 기록보다 최신 실행 신호를 우선합니다.
  같은 작업공간과 터미널에서 나온 신호인지 확인하고, 오래된 응답이 최신 상태를 덮어쓰지 않게 했습니다.

## 0.9.3

### Focus 표시 속도와 작업 상태 개선

- 처음 열 때 저장된 목록이나 로컬 작업을 먼저 표시하고, 연결된 기기의 결과를 이어서 채웁니다.
- 작업 중에는 16픽셀 회전 표시가, 완료되면 같은 크기의 초록색 체크박스가 보입니다.
  눌러서 확인한 행은 회색 점으로 바뀌고 목록에 남습니다.
- 터미널 없이 실행되는 봇 채팅과 입력 대기 중인 봇도 고정 없이 표시합니다.
  봇에 연결된 프로젝트는 해당 작업공간에 봇 이름을 표시합니다.
- 같은 기기에 이름이 같은 작업공간이 여러 개면 경로를 함께 표시합니다.
  다른 프로젝트명이 붙은 탭의 제목이 섞이지 않도록 작업공간과 터미널 식별자를 대조합니다.

## 0.9.2

### 열어 본 완료 작업을 목록에 유지

- 초록색 완료 행을 누르면 확인함(✓)으로 바뀌고 목록에 남습니다. 다른 작업공간을 보거나 Orca를
  재시작한 뒤에도 다시 열 수 있습니다. 후속 작업을 시작하면 같은 행에 새 상태가 표시됩니다.
- 확인한 행의 ×를 누르면 작업공간을 닫지 않고 비활성으로 접습니다. 마지막 터미널을 닫아도 접힙니다.
  일괄 확인은 기본 설정에서 기존처럼 목록을 정리합니다.
- 유지 시간의 기본값은 직접 접을 때까지(-1)입니다. 기존에 직접 지정한 0분(즉시 접기)과
  1~1440분 설정은 유지합니다. 추가 권한은 없습니다.

## 0.9.1

### 다른 기기의 작업공간을 현재 창에서 열기

- Focus 패널과 상태 표시줄 바로가기에서 페어링한 기기의 프로젝트를 누르면 지금 쓰는 Orca 창이
  해당 작업공간으로 이동합니다. 다른 기기의 화면은 유지되고 기존 전환 불가 안내는 사라졌습니다.
- 클릭할 때 터미널 목록을 다시 확인합니다. 이전 클릭의 조회가 늦게 끝나도 마지막 선택을 유지합니다.
  전환에 실패하면 완료 표시가 남습니다.
- Orca 1.4.305에서 앱에 포함된 데스크톱 클라이언트의 `terminal.reveal`을 사용합니다. 추가 권한은 없습니다.

## 0.9.0

### 작업 검색, 상태 필터, 완료 일괄 확인

- 상단 돋보기에서 프로젝트, 작업공간, 봇, 작업 제목, 에이전트를 검색합니다. 공백으로 나눈 단어가 모두 들어간
  작업을 기기별로 보여줍니다. 입력 필요, 작업 중, 완료, 확인함, 비활성 필터를 함께 쓸 수 있습니다.
- 접힌 항목도 검색합니다. 기본 목록에서 생략한 비활성 작업은 일치하는 항목을 최대 30개 더 보여줍니다.
  검색을 닫으면 이전 접힘 상태로 돌아갑니다. 하단 상태 표시줄은 계속 전체 합계를 보여줍니다.
- **완료 N개 확인**은 현재 펼쳐 둔 목록 또는 검색 결과에 보이는 완료 표시만 지웁니다. 작업공간을 열거나
  다른 기기의 읽음 상태를 바꾸지 않습니다. 그사이 새로 끝난 작업과 다시 시작한 작업은 건드리지 않습니다.
- **Desktop notification when an agent needs input**을 켜면 새 입력 요청을 바탕 화면으로 알립니다.
  기본값은 꺼짐입니다. 재시작하거나 연결이 잠시 끊겨도 같은 입력 요청을 다시 알리지 않습니다.
- 새 알림 설정을 추가해 Orca가 업데이트 시 재승인을 요청합니다. 기존 시스템 권한과 명령은 동일합니다.

## 0.8.0

### 상태 표시줄 바로가기

- 설정의 `Status bar workspace shortcuts`에서 바로가기를 0~3개로 조절할 수 있습니다. 기본은 3개이고, 0이면
  모든 기기의 작업을 합산한 `Focus` 버튼만 남습니다.
- 이 창에서 열 수 있는 작업을 입력 필요, 미확인 완료, 작업 중 순으로 배치합니다. 버튼에 마우스를 올리면
  기기 이름과 전체 작업공간 이름이 보입니다. 다른 기기 프로젝트는 합계와 툴팁에 계속 표시됩니다.
  패널에서 해당 행을 누르면 0.7.7과 같이 안내만 뜨고, 다른 기기의 고정 봇은 이 창에서 열립니다.
- 재시작 후 작업 목록이 이전과 같아도 버튼과 이동 대상을 복원합니다. 버튼 갱신에 실패하면 해당 바로가기를
  비활성화하고 다음 갱신 때 다시 시도합니다. 작업공간을 여는 데 실패하면 완료 표시가 남습니다.
- 설치 설명을 현재 저장소와 `plugin/` 폴더 기준으로 바로잡았습니다. 기존 권한과 명령은 그대로입니다.

## 0.7.7

### 바뀜: 다른 기기 구역의 프로젝트 줄을 눌러도 어느 창도 움직이지 않음

- 오너 결정(12/11): 다른 기기(회사, 맥북 등) 구역의 프로젝트(워크트리) 줄을 누르면 그 기기의 Orca 창이 바뀌던 동작을
  없앤다. 이제는 어떤 창도 바뀌지 않고, 이 패널 위쪽에 "다른 기기 작업공간은 아직 이 창에서 열 수 없어요"라는 짧은
  안내가 4초 동안 떴다가 사라진다.
- 봇(폴더) 줄은 0.7.5처럼 이 창에서 그대로 열린다. 이 기기의 줄도 그대로다.
- 눌렀던 다른 기기 줄의 "완료" 표시는 전처럼 지워진다. 그래야 그 줄이 계속 완료로 남지 않는다.
- 쓰이지 않게 된 `orca worktree activate --environment` 호출(`src/focus/remote.ts`의 `open`)은 지웠다.
- Orca에 같은 요청이 이미 올라가 있어 우리 사례를 댓글로 남겼다:
  https://github.com/stablyai/orca/issues/51917#issuecomment-7613344184 . 이 기능(host API 1.11)이 나오면
  다른 기기 워크트리도 이 창에서 열도록 바꿀 수 있다.
- 테스트: `worker.test.ts`의 "pressing a paired server's worktree opens nothing…"(CLI activate도, `workspace.open`도
  부르지 않음)과 `panel.test.tsx`의 "pressing another computer's worktree row opens nothing and shows a short notice".
  둘 다 0.7.6 코드에서는 실패한다.

## 0.7.6

### 고침: 새로고침을 눌러도 패널이 움직이지 않음

- 증상(오너, 12/11): Focus 패널의 새로고침 버튼을 누르면 패널 전체가 위아래로 들썩인다. 바라는 것은 배치는 그대로이고
  새로고침 버튼 아이콘만 도는 것.
- 원인: `src/focus/panel.tsx`의 머리줄이 새로고침 중에는 새로고침 버튼(`IconButton size="sm"`, 32 px 정사각형)을 빼고
  그 자리에 `<Spinner label="불러오는 중…" />`를 넣었다. Orca의 Spinner는 16 px 원과 글자 "불러오는 중…"을 한 줄로
  그리므로 머리줄 높이가 32 px에서 약 20 px로 줄고 오른쪽 폭도 바뀌었다. 그래서 그 아래 모든 줄이 위로 올라갔다가
  새로고침이 끝나면 다시 내려왔다. 줄 목록 자체는 새로고침 동안에도 그대로 남아 있었다(지우고 다시 채우지 않음).
- 고침: 버튼과 스피너를 같은 32 × 32 px 칸(`REFRESH_SLOT`) 안에 두고, 새로고침 중에는 그 칸 안의 그림만 도는
  스피너로 바뀐다. 스피너의 글자는 화면에 보이지 않고 화면 읽기 프로그램에만 전해진다(`labelHidden`). 머리줄 높이와
  줄 위치는 새로고침 전, 도중, 후에 같다. 새 글자, 띠, 빈 틀은 없다.
- 한계: 이 패널은 Orca의 components 방식이라 플러그인이 CSS를 쓸 수 없고, `IconButton`에는 아이콘을 돌리는 속성이
  없다(Orca 1.4.304). 그래서 도는 것은 새로고침 화살표 자체가 아니라 같은 자리, 같은 크기의 Orca 기본 스피너(0.7.x와
  같은 부드러운 회전)다.
- 테스트: `panel.test.tsx`의 "a refresh keeps the rows and the header size; only the button glyph turns" — 새로고침
  도중에도 줄이 같은 순서로 남아 있고, 스피너가 버튼과 같은 32 px 칸에 글자 없이 들어가는지 본다. 0.7.5 코드에서는
  실패한다.

### 조사만 함: 다른 기기 구역의 프로젝트 줄을 눌러도 이 창이 그 작업공간으로 가지 않음

- 증상(오너, 12/11): 회사 PC에서 "집" 구역의 프로젝트(워크트리) 줄을 누르면 아무 일도 일어나지 않는다. 봇(폴더) 줄은
  0.7.5부터 이 창에서 열린다.
- 원인: `src/focus/worker.ts`의 `openRow()`는 다른 기기의 워크트리 줄을 `orca worktree activate --environment <기기>`
  (`src/focus/remote.ts`의 `open`)로 연다. Orca CLI는 이 요청에 `navigation: 'host'`를 붙이므로, 화면이 바뀌는 곳은
  지금 보고 있는 창이 아니라 그 기기(예: 집 Mac)의 Orca 창이다.
- 플러그인이 쓸 수 있는 `workspace.open`으로 이 창에서 여는 길도 실제로 시도했다. 집 Mac에서 임시 개발 플러그인으로
  맥북 워크트리 id(`<repoId>::<경로>`와 `identity:wt2:…` 둘 다)를 넘기자 Orca가 `action_failed`,
  "no workspace has this id"로 거절했다. Orca 1.4.304의 `workspace.open`은 폴더가 아닌 id를 이 기기의 런타임에만
  물어보기 때문이다. 다른 기기 워크트리를 이 창에서 여는 플러그인 API가 아직 없으므로 이번 판에서는 동작을 바꾸지
  않았다.

## 0.7.5

### Fixed: a bot row of another computer opens that bot in this window again

- Symptom (owner, after installing 0.7.4 on the company PC): "우측 포커스 플러그인 봇 누르면 이동 안하네?" Pressing a
  home-Mac bot row (👑 Bob-bot, 비서, 감사봇, 유튜브봇, 야귀봇, X봇) in the company window should switch that window
  to the bot, as the sidebar does.
- Investigated on the company PC (Orca 1.4.304, host API 1.10) with a throwaway development plugin:
  `workspace.list` still returns only this PC's rows (13, all `hostId: local`, no `runtime:` row; Orca's handler
  asks only the local runtime for `worktree.list`, `repo.list` and `folderWorkspace.list`). But `workspace.open`
  with a home-Mac bot's own `folder:<id>` (the id `orca worktree ps --environment` gives) answered
  `{ opened: true }`, and the company window really went to 비서 and back to Bob-bot (window captures). Orca hands a
  `folder:` id straight to the window (`open-folder-workspace`), which knows the paired server's folders. 0.7.3's
  "workspace.open cannot open a paired server's bot folder" was never tried and was wrong.
- Fix: `openRow()` in `src/focus/worker.ts` (used by the panel's `focus.open` and the status bar buttons) opens a
  paired server's folder workspace with `workspace.open` and the `folder:<id>` part of the row id; a paired
  worktree still goes through `orca worktree activate --environment`, and this PC's rows as before.
  `FocusItem.openable` and the unpressable row of 0.7.4 are removed (`src/focus/model.ts`, `src/focus/panel.tsx`),
  so bot rows are pressable again, in the fold too, and can get a status bar button. No note is shown.
- Tests: `worker.test.ts` (a paired bot opens with `workspace.open` and its folder id, no CLI call; a paired
  worktree still uses the CLI; a paired bot gets a status bar button that opens it), `panel.test.tsx` (a paired
  bot row is a button and sends `focus.open`). All three fail on 0.7.4.

### Changed: the rename pencil is smaller

- Owner: "연필 아이콘 크기 50%로 수정".
- The pencil next to each section name was `IconButton size="sm"`: a 16 px icon in a 32 px button. Orca's
  IconButton sizes are only `xs`, `sm` and `md` (`xs` = 12 px icon in 24 px, `sm` = 16 in 32, `md` = 16 in 36, from
  Orca 1.4.304's button styles), so exactly half (8 px in 16) is not available; it is now `xs`, the smallest,
  75% of before. The save and cancel buttons while renaming are unchanged.

## 0.7.4

### Changed: rows of another computer's folders are not pressable, and say nothing

- Symptom (owner): pressing a bot row showed "🏠 집의 Orca에서 👑 Bob-bot Home 채팅을 열었습니다. 이 화면에 보이지
  않으면 사이드바의 봇 폴더에서 열어 주세요", and the owner said "이거 안 보였으면 좋겠다". The company window did not
  change to that bot.
- Cause: 0.7.3 `openRemoteBot()` ran `orca bot chats open --focus`, which opens and activates the chat in the
  **home Mac's** window, with no effect here and a visible side effect over there; 0.7.2's note was the same dead end.
- Fix: both messages and `openBot()` are removed (`src/focus/worker.ts`, `src/focus/remote.ts`, the `hint` of
  `focus.open` in `src/protocol.ts`, the note in `src/focus/panel.tsx`). `FocusItem.openable` (set in `toItem()`
  in `src/focus/model.ts`) is false for a folder workspace of a paired server (bot homes, `folder:` ids); `StarRow()`
  draws such a row as a plain line (title, status, age and the star as before) without the pressable list item, so no
  pointer or press effect; `focus.open` does nothing for it. Ordinary workspaces of a paired server and everything
  on this PC open as before.
- Status bar buttons: a button cannot be made unpressable after the manifest, so rows that cannot be opened get
  no button of their own (`updateJumpButtons()`); the tooltip still lists them.
- Tests: `worker.test.ts` (no CLI call, nothing opened, the ordinary row still opens; buttons skip the row, fails
  without the filter), `panel.test.tsx` (the row keeps its text but has no button).

## 0.7.3

### Changed: a bot row of a paired server opens the bot's Home chat

- Symptom (owner, after the 0.7.2 note "이 항목은 🏠 집의 Orca 사이드바에서 열어 주세요"): "Bot 메인으로는 갈 수 있어야
  하는데." Pressing a home-Mac bot (👑 Bob-bot, 비서, 감사봇, 유튜브봇, 야귀봇, X봇) should at least go to the
  bot's main (Home) chat.
- Investigated: the plugin API `workspace.list` returns only this Orca's own rows (logged on the company PC:
  13 rows, all `local`), so `workspace.open` cannot open a paired server's bot folder, which the sidebar of
  this window can. The CLI can list a paired server's bot chats (`orca bot chats --bot <name> --environment <id>`
  works from this PC, and the Home chat is the one titled `Home`) and `orca bot chats open <id> --bot <name>
  --environment <id> --focus` answered `ok` for a test chat (without `--focus`: `focused:false`).
- Fix: `openBot()` in `src/focus/remote.ts` runs those two commands; `openRemoteBot()` in `src/focus/worker.ts`
  uses it for a bot row of a paired server, in the panel (`focus.open`) and for the status bar buttons, and the
  panel shows "<기기 이름>의 Orca에서 <봇> Home 채팅을 열었습니다. 이 화면에 보이지 않으면 사이드바의 봇 폴더에서 열어
  주세요". The 0.7.2 note is now only for a folder workspace that is not a bot with a Home chat. Tests:
  `remote.test.ts` (commands), `worker.test.ts` (bot row, folder row).
- Limit, not verified: the CLI documents `--focus` as making the chat "the active tab in the host's Orca
  window", the host being the paired computer (the home Mac), so the chat is opened and activated there; I could
  not check from here whether this window follows it (that needs the owner's window), which is why the message
  says "if it is not shown here, open it from the sidebar's bot folder". Run with `--focus` only after the
  test above; I did not run `--focus` against the home Mac.

## 0.7.2

### Fixed: pressing a bot folder of a paired server gave an error

- Symptom (owner pasted it): "Activating a folder workspace from the CLI is not supported yet. Open it
  from the Orca sidebar, or inspect it with orca worktree show --worktree
  folder:5536a70f-43c8-4bac-b30b-0d491a88f808 --json." The folder is the home Mac's bot folder
  (👑 Bob-bot); pressing a bot row or a row under a bot folder on a paired server showed this as a red error.
- Cause: the `focus.open` handler in `src/focus/worker.ts` ran `orca worktree activate --environment <id>`
  for every row of a paired server (`remote.open()` in `src/focus/remote.ts`), and Orca's CLI refuses a
  `folder:` workspace.
- Fix: `folderHint()` in `worker.ts` recognizes a paired server's `folder:` row (the selector Orca gives
  it) and `focus.open` and the status bar buttons (`go()`) no longer call the CLI for it; they answer
  `{ opened: false, hint }` with `이 항목은 <기기 이름>의 Orca 사이드바에서 열어 주세요`, which `open()` in
  `src/focus/panel.tsx` shows as a note (`notice`), not an error. Folder workspaces of this PC still open
  through `workspace.open`. Ordinary (worktree) rows of a paired server still open through the CLI as before
  (tests: opens `worktree activate`, a folder does not).
- Other ways to open it, investigated: the CLI has no way to open a folder workspace of another
  computer (the message above says so); the plugin API `workspace.open` takes an id of this Orca's own
  list, and `workspace.list` returns no row of a paired server on Orca 1.4.304 (its docs say it lists every host,
  which it does not do here), so there is nothing to pass it. A same-project row on this PC could not be
  matched reliably, so it is not tried.
- Tests: `worker.test.ts` (folder row: no CLI call, hint; status bar button: hint), `panel.test.tsx` (the note is
  shown, not an error).

## 0.7.1

(The owner asked for "0.6.3"; that number is taken, so this is 0.7.1.)

### Changed: only live work is on top; everything else folds at once

- Symptom (owner): "Srv2 qwen mt…가 여전히 보인다." The workspace had no agent and only an empty PowerShell
  prompt (`orca worktree ps`: active, `live:1 pty:yes`, no agent), so it stayed in the list as
  "recent activity". Expected rule: "에이전트가 일하는 중·기다림·끝났는데 안 본 것만 위에 보이고, 에이전트가 끝나
  닫혔거나 셸만 남은 워크스페이스는 바로 접힘으로 내려간다. '최근 활동 몇 분 전'만으로 위에 두지 않는다."
- Cause: `buildSnapshot()` in `src/focus/model.ts` kept quiet rows newer than `foldDays` (3 days) in a
  `recent` list under the live rows, so any workspace touched lately stayed on top.
- Fix: `recent` and the `foldDays` setting are gone. A row is on top only when its status is working,
  waiting, finished-not-opened (or seen, lingering) or it is starred; every other row is in the
  `Quiet N` fold (`EnvSection.older`, `labels.older()` in `src/focus/panel.tsx`). Tests: `model.test.ts`
  (a recent `active` shell and a fresh `inactive` go to the fold), `panel.test.tsx`.
- Checked on the real workspace: after the install `server-task · Srv2 qwen mtp speculative` is in the fold,
  not under the live rows (screenshot below).

### Fixed: the refresh button did not show it was reading

- Symptom (owner): "새로고침 버튼을 누르면 읽는 동안 돌아야 하는데 가만히 있다."
- Fix: `panel.tsx` `refreshing` atom, set in `load()` for the whole read (a paired server read can take
  seconds); the refresh button is Orca's `Spinner` while it runs and comes back after. Test:
  `panel.test.tsx` (spinner during a slow read, button back after).

### Changed: no 15-second polling

- Request (owner): manage the state without checking every 15 seconds.
- Finding: this machine's events are `agent.status.changed`, `workspace.changed`, `workspace.created`,
  `workspace.removed`. I logged them while creating and closing a terminal in a workspace
  (`orca terminal create --command 'sleep 6; exit'`): only another workspace's agent event arrived, so
  closing a terminal sends no event, and `liveTerminalCount` does change. A paired server's events never
  reach a plugin.
- Fix (`src/focus/worker.ts`): the 15 s timer (`POLL_MS`) is gone. Orca's events refresh this machine
  (debounced 300 ms). The only timer is `HEARTBEAT_MS` = 60 s: it reads the paired servers through the
  CLI and refreshes this machine at the same time (that is what catches a closed terminal). The panel
  opening, `Refresh`, and a changed setting also read at once. The one snapshot is kept in plugin storage
  (`focus.snapshot`) after every change and loaded again when the worker restarts, and the panel, the
  status bar text, its tooltip and its buttons are all built from it.

### Investigated: a file shared between devices

- Possible with Orca's official means: no. Plugin storage (`storage:own`) is private to one host; there is
  no CLI or API to read another host's plugin storage; a plugin cannot read Orca's internal files and I did
  not use any. `orca plugin list|logs --environment <id>` works against a paired server but shows only
  status and log lines. A folder synced by a third-party service would work but is outside Orca.
- Closest official option, not built: `orca plugin dev request --environment <id> <plugin> <handler>` calls
  a handler of a development-loaded plugin on the other computer, so each computer could run this plugin as
  a development plugin with a `snapshot` handler that returns its own event-driven state (and its own
  `bot.json` pictures), and the other computer would ask for it. It needs the plugin loaded in dev mode
  on every computer (the home Mac runs 0.3.0 today) and replaces the CLI `worktree ps` read; say if you want it.
- Not changed: the paired servers are still read with `orca worktree ps --environment`.

## 0.7.0

### New: status bar buttons that go straight to a workspace

- Question (owner): "하단 작업중의 task로 바로 갈 수는 없네?" Until now the bottom button only brought the
  panel back (`focus.show`); going to a task took a second press in the panel.
- Orca's status bar items have no menu or sub-items, so a list under one button is not possible. The
  official way is more items: `orca-plugin.json` declares three extra items (`focus-1` to `focus-3`)
  and the commands `focus.go1` to `focus.go3`. `updateJumpButtons()` in `src/focus/worker.ts` fills them
  with the most urgent rows in the tooltip's order (waiting, finished and not opened, working) as
  `● server-task` (`!` waiting, `✓` finished, `●` working; name cut to 14 letters, full title in the
  tooltip) and hides the unused ones with `statusBar.update visible:false`; pressing one runs
  `go()`: `workspace.open` here, or the Orca CLI `worktree activate` for a paired server's workspace
  (same path as a row in the panel), and counts as opening it.
- Known limits: three buttons at most; the buttons change as rows come and go, so the one under
  your mouse can change; they sit on the right of the bar. Not pressed for real here (needs the owner's
  window). The manifest now has more items and commands, so Orca asks for a new approval; the access is
  unchanged.
- Tests: `worker.test.ts` (buttons shown, hidden, `focus.go1` opens the workspace, `focus.go2` with
  nothing to go to).

## 0.6.3

### Fixed: two jobs under one project showed as one

- Symptom (owner): "같은 프로젝트 아래 두 개의 job 이 돌고 있어도 표현이 안되네."
- Cause: a row is one workspace, and `summaryOf()` in `src/focus/model.ts` keeps only the first agent of
  it (most urgent, then newest). Two agents working in one workspace showed one spinner, one summary line and
  counted once; the second job was invisible. (Two workspaces of one project were already two rows, titled
  `project · workspace`.)
- Fix: `jobsOf()` lists every working, blocked or waiting agent of the workspace in `FocusItem.jobs`
  (`toItem()`); `Line()` in `src/focus/panel.tsx` shows one line per job (three at most, then `+N`) and
  `×N` before the age; the status bar tooltip adds `(N개)` to such a row (`tooltipText()`). The counts
  (`작업 N`) still count workspaces, not jobs. Tests: `worker.test.ts`, `panel.test.tsx`.
- Known limit: Orca reports one `state` per agent, so a row with one waiting and one working job is
  `기다림` for the whole row; each job line is marked `!` or `●`.

## 0.6.2

### Fixed: a closed terminal or an exited agent stays alive in the list

- Symptom (owner): "'server-task / Srv2 qwen mt…' 줄이 있는데, 오너가 그 터미널에 가서 exit로 닫아도 계속 살아
  있는 것(작업 중이나 끝남 상태)으로 남는다."
- What was checked: the row is a workspace of this PC. `liveStatus()` in `src/focus/model.ts` took
  Orca's own `working` / `permission` state at its word, and the finished mark made in
  `advanceFinished()` stayed until the workspace was opened, whether or not any terminal was left. Orca
  does not always clear its state when an agent is left with `exit` or its terminal is closed, so the
  plugin showed it as working or finished for good. Not reproduced with a real agent: the
  `qwen` workspace read `active` with no agent when I looked, and a test terminal closed with `exit` took
  `liveTerminalCount` from 2 back to 1 at once, so the count can be trusted.
- Fix: `liveStatus(ws, agents, agentsKnown)` no longer counts Orca's `working`/`permission` (or agent
  rows) when the workspace has no live terminal (`status.terminalCount === 0`), or when Orca answered
  `agents.list` and no agent is working, blocked or waiting (a failed read, `agentsOf()` now returns
  null, does not decide). `src/focus/worker.ts` drops a finished mark when the workspace has no
  terminal left; the 15-second refresh applies the same rules even without an event. Tests:
  `model.test.ts` (stale states), `worker.test.ts` (closed terminal, exited agent, finished mark).
- Unchanged on purpose: a workspace you are looking at when its agent stops still shows done until you
  leave it (0.5.x behavior).

### Not possible: full name on hover for a shortened row

- Orca's panel components have a tooltip only on `Button` and `IconButton`. A `Button` cannot hold the
  row's layout (Orca refused the panel with "패널이 Orca에서 표시할 수 없는 레이아웃을 보냈습니다" when I tried a
  `Button` around the row and around the title inside it), and `Text`, `ListItem` and `Image` have no
  tooltip or title. So a shortened name cannot show its full text on hover. The full list with names is in the
  status bar tooltip; widening the sidebar shows more of a name.

### Changed: status bar tooltip includes working rows

- Symptom (owner): "작업 중인 워크스페이스도 확인해야 할 항목이다."
- `tooltipText()` in `src/focus/worker.ts`: order waiting, finished-not-opened, working; each
  `• environment · name · age` (working: time since it started); at most 12 lines, then `• 외 N개`;
  `확인할 것 없음` when empty. Tests: `worker.test.ts`.

## 0.6.1

### Fixed: bot pictures missing for every bot

- Symptom (owner): "Focus 패널의 모든 봇(이 PC·집 맥·노트북 봇 전부)에서 대표 이미지가 안 보인다."
- Cause: the six bots all live on the home Mac. `createAvatars().of()` in `src/focus/avatar.ts` read
  `bot.json` only from this machine's disk, so a paired server's bot never got a picture
  (`orca worktree ps` and `orca bot list` return no avatar for a paired server). The pictures
  themselves came from `scripts/mascots.mjs`, which used macOS `sips` and `/Applications`, and had
  never been run on this PC, so `assets/mascots/` did not exist here at all.
- Fix: the 20 mascots are committed as `assets/mascots/<code>.webp`, copied unchanged from
  stablyai/orca `src/shared/bot-mascots` (MIT, Copyright (c) 2026 Lovecast Inc., see
  `assets/mascots/LICENSE`; panels accept the webp directly, so no conversion), `scripts/mascots.mjs`
  and the gitignore line are gone. New setting `Bot mascots` (`botMascots`): one `bot name = code`
  per line, default `👑 Bob-bot = H1`, `감사봇 = N1`, `유튜브봇 = L2`, `야귀봇 = K2`, `비서 = P3`, `X봇 = H1`.
  `parseMascots()` / `mascotByName()` in `avatar.ts` match a name apart from emoji, case and
  punctuation; the worker (`src/focus/worker.ts`) gives a bot without a `bot.json` picture the table's
  mascot; a bot with neither shows its initial (`initialOf()` in `panel.tsx`). Test: `avatar.test.ts`,
  `panel.test.tsx`. Checked on this PC: the Bob-bot row of the home Mac shows its H1 mascot. The
  other five use the same path (covered by tests); open the bot fold to see them.
- Known limit: the table must be kept by hand when a bot is added or its mascot changes; Orca does not
  hand a paired server's bot picture to another computer.

### Fixed by this release: my own import mistake

- While adding the initial letter, `panel.tsx` imported a helper from `avatar.ts`, which imports a Node
  module; the panel runs in a browser frame, so it failed to load (`Failed to fetch dynamically imported module`). The
  helper (`plainName`) now lives in `model.ts`, and `frame-imports.test.ts` fails when the panel reaches a
  `node:` import, directly or through another file (checked by adding the bad import back).

### Changed: status bar tooltip

- Symptom (owner): hovering the bottom button showed no list of what to check.
- Findings: Orca does show an item's tooltip (a Radix tooltip whose text is the `tooltip` field plus the command's
  name, read from the Orca 1.4.304 renderer) and `statusBar.update` was sending ours, but the 0.6.0 text
  was a header plus every working row, and its line breaks may be shown as spaces. Whether Orca
  keeps the line breaks could not be seen without hovering (that needs the owner's window).
- Fix: `tooltipText()` in `src/focus/worker.ts`: waiting rows first, then finished ones not opened yet,
  one `• environment · name · age` line each (at most 10, then `• +N`), then `작업 중 N`; `확인할 것
  없음` when there is nothing. The leading `•` keeps the entries apart even if the lines run together.
  `ago()` gives `방금/분/시간/일`. Tests: `worker.test.ts`.

### Changed: star and age on the name's line

- Symptom (owner): name, age and star should be on one line.
- Finding: they were already one row at 416 px and at 260 px (long names end with `…`, age and star stay at the right),
  but the small star sat a few pixels above the first line. `StarRow()` in `panel.tsx` now pads the
  star (`Box paddingY="xs"`) so it lines up with the name. Checked at 260 px and at the normal width;
  narrower than that, or a bot row with a picture, was checked only at the normal width.

## 0.6.0

### New: status bar button and `Focus: show the panel` command

- Symptom/reason: the owner wanted to see the state at the bottom of Orca and get back to Focus
  from anywhere. The old status bar item showed bare symbols (`2…`) and pressing it did nothing.
- `src/focus/worker.ts` `statusBarText()`: `Focus ● 작업 N · 기다림 M · 완료 K` (only the non-zero
  parts; `Focus` alone when all are 0), totals over every environment (this PC and paired servers).
  `publish()` redraws it only when the text or tone changes (`lastBar`), not on every refresh.
- `orca-plugin.json`: new command `focus.show` (`Focus: show the panel`, in the command palette)
  and the status bar item's `command` is `focus.show`, so pressing it runs it.
- `src/focus/worker.ts` registers `focus.show` (`orca.commands.register`); `src/focus/remote.ts`
  `showPanel()` runs `orca plugin open local.nagne-custom --panel focus` through the same Orca CLI
  (and `Orca CLI path` setting) as the paired reads. That command shows the panel in the right
  sidebar and does nothing if it is already open, so unlike `sidebar.right.toggle` it never closes
  it. `createCliRemote(cli, run)` takes the runner so tests can check the call.
- Shortcut: the command is registered with no key. See the plugin README for the line to add.
- Tests: status bar text and redraw-only-on-change, `focus.show` passes the CLI path, `showPanel`
  builds `plugin open <key> --panel focus`.
- Approval: the new command needs a new approval fingerprint; the granted access is unchanged.

### Fixed: a bot's name shown twice

- Symptom (owner): "봇 줄에서 이름 아래에 같은 이름을 다시 보여 주지 않는다."
- Cause: a bot's agent chat is usually named after the bot, so `Line()` in `src/focus/panel.tsx`
  printed that chat title as a second line under the bot's name.
- Fix: `repeatsName()` in `src/focus/model.ts` (letters and digits only, emoji and case ignored);
  `Line()` drops the second line for a bot when it repeats the row's name or title. Other rows keep
  their summary. Tests: `model.test.ts`, `panel.test.tsx`.

### Changed: smaller star beside the age

- Symptom (owner): the star is too big and sits mid-row; it should be about 70% of the size and on
  the time's line.
- `src/focus/panel.tsx` `StarRow()`: the star `IconButton` is `size="xs"` (Orca's smallest size;
  panels have no pixel size) and the kept-row `⭐` is `Text size="xs"`; the row is top-aligned
  (`Row align="start"`) so the star sits on the first line, next to the age. Test: stars are `xs`.
  Before and after screenshots: `focus-spin/v050d.png` and `focus-spin/v060.png`.

### Changed: the fold header is small text

- Symptom (owner): the folded-group header `비활성 3일+ N` is too big; it should be about half.
- Orca's `Collapsible` title has one fixed size, so `Environment()` in `src/focus/panel.tsx` now draws the
  header as a pressable `ListItem` holding `Text size="xs" muted` (`▸`/`▾` shows open or closed), and the rows
  open and close under it; the open state is the same `older` view state as before. `xs` is the smallest
  text size panels have, so about half of the old size cannot be exact; it is the nearest official one.
  Test: the header is `xs` and muted; the fold test presses it.

### Changed: the status bar tooltip lists the workspaces

- Orca's status bar items take only `text`, `icon`, `tone`, `tooltip`, `visible` (`statusBar.update`) and a
  `command` when pressed; there is no hover popover, menu or sub-items, so a clickable list under the button is
  not possible. The nearest official thing: `tooltipLines()` / `statusBarText()` in `src/focus/worker.ts` put one
  line per working, waiting or finished workspace (up to 10, then `+N`) into the tooltip, as
  `작업 · title (environment)`, and pressing the button shows the panel, where the rows are clickable and open
  the workspace (paired-server rows over the CLI). Test: `worker.test.ts` tooltip lines.

### Known limits

- Bot pictures of paired servers: not fixed. A picture is named in the bot's own `bot.json` on its
  own computer, and neither `orca worktree ps` nor `orca bot list` returns it for another
  environment, so this PC cannot know which mascot a home-Mac bot has. Only bots on the computer
  the Orca runs on can show one, and `scripts/mascots.mjs` (copies Orca's mascots with macOS
  `sips`, from `/Applications`) works on macOS only. The Orca used on this PC keeps its mascots as
  `.webp` outfits, not the SVG list the script reads, so it needs a rework either way.
- Esc still does not cancel a rename (0.5.0): Orca's `Input` has no key handler; use the close
  button.
- `focus.show` uses the plugin key `local.nagne-custom` (a folder install); a catalog install gets
  another key and would need `PANEL_PLUGIN` in `src/focus/remote.ts` changed.

## 0.5.0

### New: rename a section from the panel

- A pencil button (`edit` icon) beside each section title opens a text field (Orca's `Input`).
  Enter or the check button saves, the close button cancels, an empty name goes back to the
  default (`This PC (computer name)` and so on, or Orca's name for a paired server). Emoji work.
- It writes the plugin's own `Environment names` setting with `settings.set` (`src/focus/panel.tsx`
  `saveName()`), the same text the Settings screen edits, so either place can change it. The new
  `setEnvLabel()` in `src/focus/model.ts` replaces only that environment's line (keyed by `local`,
  the environment id, or Orca's name for it; case ignored), keeps every other line, comment and
  the order, and removes the line for an empty name. `EnvSection.orcaName` carries Orca's name.
- `EnvSection.orcaName` is left out for this machine instead of set to `undefined`: with an
  `undefined` property Orca answered `focus.list answered with a non-JSON value` and the panel
  showed it as an error (seen once during the 0.5.0 install). Test: snapshot survives JSON unchanged.
- After saving the panel asks the worker for a fresh list, so the new name shows at once.
- Tests: `model.test.ts` (`setEnvLabel`: add, replace in place, empty removes, other names and
  comments kept, Orca-name key replaced by id key, round trip through `parseEnvLabels`) and
  `panel.test.tsx` (rename writes the setting, other names kept, empty removes, cancel writes
  nothing).

### Known limits

- Esc does not cancel: Orca's `Input` has no key handler, so use the close button.
- Orca's `Collapsible` title cannot hold a button, so the pencil sits beside the whole section, top-aligned with its title; the rows inside are about one button narrower.
- Editing a name in Settings while the field is open does not update the field until it is opened
  again.

## 0.4.2

### Symptom

On the company Windows PC this machine's section was called `This Mac`. The owner: "왜 회사 PC가
This Mac으로 보이지? 회사로 보여야 하는데."

### Cause

- `envName()` in `src/focus/model.ts` returned the fixed text `This Mac` for this machine whenever
  the `Environment names` setting had no `local = ...` line, on every platform.
- The setting was empty on this PC: Orca has no command to write a plugin's settings from
  outside, so it has to be typed in Settings → Plugins (a plugin can write its own settings with
  `orca.settings.set`, but nothing here triggers that, and Orca's stored settings are not edited
  by hand).

### Fix

- New `localName(platform, host)` in `src/focus/model.ts`: `This PC` on Windows, `This Mac` on
  macOS, `This computer` elsewhere, followed by the computer name, e.g. `This PC (BOB-BWG-EQR6)`.
  `src/focus/worker.ts` (`thisMachine()`, `node:os` `hostname()`) passes it to `buildSnapshot` as
  `options.localName`; `envName()` uses it only when no label names `local`.
- A `local = ...` line in `Environment names` still wins, so `local = 🏢 회사` shows as `🏢 회사`.
- Tests: `model.test.ts` (`localName` for each platform and the default; the unnamed-section test).

### Known limits

- (Fixed in 0.5.0: names can be set from the panel.) The company names had to be entered once in Settings → Plugins → Environment names:
  `local = 🏢 회사`, `080203ca-7e8a-4397-9c0b-237d2a86540f = 🏠 집`,
  `98b8a238-363e-4662-adca-e3162a84d398 = 💻 MBP`.

## 0.4.1

### Symptom

The panel showed a red box, `[plugin:local.nagne-custom] worker disconnected before responding`,
and kept showing it although the list underneath was current. Seen on the company Windows PC after
the plugin was reinstalled or restarted while the panel was open. The plugin log had no line for
it (the last line was the 0.3.0 `focus: paired environments not read: Command failed: orca
environment list --json` of 00:42Z), so the worker itself had not failed.

A second report: the turning mark of a working workspace moved in jerks.

### Cause (reproduced)

- Restarting the worker (`orca plugin restart local.nagne-custom`, a reinstall, an update, an idle
  recycle) while the panel is open fails the panel's pending `focus.list` request with that
  message. Reproduced on this PC: restart, then `orca plugin shot ... --panel focus`.
- `src/focus/panel.tsx` `load()` stored the error and never asked again, and the worker's later
  `focus.changed` update replaced the list but did not clear the error. So the box stayed for good.
- The jerky mark: `panel.tsx` drew a working row as one of four text glyphs (`◐◓◑◒`) advanced by a
  150 ms `setInterval` through an atom, so the panel re-rendered about 7 times a second and the
  mark stepped a quarter turn each time.

### Fix

- `src/focus/panel.tsx`: `load()` asks again every `RETRY_MS` (1.5 s), up to 5 times, after a
  failed read, and stops when the panel closes. The `focus.changed` handler clears the error.
- `src/focus/panel.tsx`: a working row shows Orca's own `Spinner` component, which Orca animates
  continuously, instead of the timer-driven glyphs. The timer, the `frame` atom and the glyph list
  are gone. Rows are keyed by workspace id, and the worker posts `focus.changed` only when the list
  changed, so a refresh does not restart the mark.
- `src/focus/worker.ts`: the `workspace.changed` handler and the paired read in `remoteSoon()` log
  and carry on instead of leaving a rejected promise.
- Tests: `panel.test.tsx` (retry after a failed first read; error cleared by `focus.changed`;
  Spinner rows, no glyph timer).

### Known limits

- Orca's `Spinner` has one fixed size, a little larger than the old glyph, and its label is hidden
  (it is read as "Working" by screen readers).
- A panel left open while the worker is down for longer than about 8 s keeps the error until the
  worker is back, then clears it on its next update.

## 0.4.0

### Symptom

On Windows paired servers (home Mac, laptop) never showed. The log had one line per minute:
`focus: paired environments not read: Command failed: orca environment list --json`.

### Cause and fix

- `src/focus/remote.ts` `resolveCli()` found the Orca CLI only on macOS and otherwise ran `orca`
  by name; the worker's `PATH` did not lead to it. On Windows `resolveCli()` now returns
  `resources\bin\orca.exe` next to `Orca.exe` (Node cannot start the `orca.cmd` wrapper without a
  shell). macOS is unchanged.
- New setting **Orca CLI path** (`orcaCli`, `orca-plugin.json`, `src/focus/worker.ts`
  `readSettings`). Default: empty, meaning the automatic lookup above (`orca` on `PATH` elsewhere).
  A full path overrides it; on Windows use `orca.exe`, not `orca.cmd`. Check it: the panel shows
  one section per paired server and `orca plugin logs local.nagne-custom` has no
  `paired environments not read` line.
- `brief()` in `remote.ts` adds the error code to that log line.

### Known limits

- Linux is not verified.
- Whether the `Environment names` setting saves on Windows was checked only by unit tests.

### Line endings

The 0.4.0 pull request first showed +1144/-1091 because five files were rewritten with CRLF on
Windows (`core.autocrlf=true`, and `plugin/.gitattributes` is `* -text`, so git did not
normalize them). They were converted back to LF, `core.autocrlf=false` was set in the repository,
and a root `.gitattributes` with `* text=auto eol=lf` was added. Write files with LF on Windows
(for example Python `open(..., newline='')`), because `plugin/.gitattributes` keeps the content
hash stable by disabling conversion.

## 0.3.0

- Focus panel: one section per environment (this machine and paired Orca servers) with live
  workspaces, recent quiet ones, and a fold for those quiet longer than `foldDays`; starred
  workspaces and bots on top, bots with their pictures; a status bar item and optional desktop
  notification when an agent finishes.
- Paired servers are read once a minute through the Orca CLI (`src/focus/remote.ts`); the CLI path
  was found automatically on macOS only.
- Settings: `Environment names`, `Include paired Orca servers`, fold days, seen linger minutes,
  notification on done.
