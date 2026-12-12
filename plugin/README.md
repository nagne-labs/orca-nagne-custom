# orca-nagne-custom plugin

The Orca plugin part of [orca-nagne-custom](../README.md): personal customizations for
[Orca](https://github.com/stablyai/orca), shipped as one Orca plugin from this `plugin/` folder
(plugin id `nagne-custom`; ids starting with `orca-` are reserved by Orca, so the repository keeps
the `orca-` prefix and the plugin id does not).

**Focus** lists live and recent workspaces by computer. Idle workspaces fold into Quiet after three days.

![Focus panel](docs/focus-panel.png)

## 한국어 요약

**Focus 패널**: 집·회사·맥북의 작업을 한 패널에서 봅니다. 볼 것은 꺼내 두고, 나머지는 접습니다.

- **환경별 섹션**: 이 Mac과 페어링한 Orca 서버가 각각 한 섹션입니다(예: 🏠 집, 🏢 회사, 💻 맥북).
  현재 기기와 목록에 표시할 작업공간이 있는 기기를 펼쳐 둡니다. 손으로 접거나 펼친 상태는 기억합니다.
- **작업 중에는 회전 아이콘이 보이고 완료되면 초록색 ✓로 바뀝니다.** 행을 열면 회색 점으로 바뀌고 완료 개수에서 빠집니다. 기본 설정에서는
  다른 작업공간으로 이동하거나 Orca를 다시 열어도 이 행이 남습니다. 행을 다시 눌러 작업을 이어가세요.
  새 작업이 시작되면 같은 행이 작업 중으로 바뀝니다. 회색 점만 지울 때는 − 또는 ×의 첫 화면에서 해당 옵션을 누르세요. 고정한 행은 먼저 고정을 해제하세요.
- **터미널을 닫은 Git 작업공간도 행을 눌러 다시 열 수 있습니다.** 기존 터미널이 있으면 그 탭으로 이동합니다. 터미널이 없거나 실행이 끝난 탭만 남았으면 해당 기기의 작업공간에 새 셸을 열고 현재 창에서 활성화합니다. 이전 명령이나 에이전트는 다시 실행하지 않습니다.
- **작업공간 행에 마우스를 올리거나 키보드로 이동하면 별 옆에 × 아이콘이 나타납니다.** 기기, 경로와 터미널 수를 확인하세요. 실행이 끝난 탭은 종료 대상에서 제외하고 삭제 전에 별도로 표시합니다.
  - **터미널만 종료… → 터미널 N개 종료**를 누르면 실행 중인 명령과 터미널 에이전트를 중단하고 파일은 유지합니다. 분리 실행한 작업과 봇 채팅은 계속될 수 있습니다.
  - **작업공간 삭제… → 체크아웃 폴더 삭제**는 보조 Git 작업공간의 세션과 폴더를 제거하고 브랜치는 남깁니다. 기본 체크아웃과 `main`은 삭제할 수 없습니다. 변경 파일이 있는 폴더를 강제 삭제하지 않습니다.
  - 저장하지 않은 작업은 사라질 수 있습니다. 두 단계 모두 취소할 수 있습니다. 대상이 바뀌거나 60초가 지나면 확인을 다시 받아야 합니다. 완료 후 목록으로 바로 돌아옵니다. 실패하거나 일부만 종료되면 안내가 남습니다.
- **검색 및 필터**는 상단 돋보기에서 엽니다. 프로젝트, 작업공간, 봇, 작업 제목, 에이전트 이름으로 찾고
  상태를 고릅니다. 접힌 구역도 검색합니다. 검색을 닫으면 이전 접힘 상태가 복원됩니다.
- **완료 N개 확인**을 누르면 펼쳐 둔 구역이나 검색 결과에 보이는 완료 표시만 지워집니다.
  이때 작업공간을 열거나 Orca 자체의 읽음 상태를 바꾸지 않습니다.
- **Quiet N · 3일 이상** 버튼으로 비활성 목록을 펼치고 접습니다. 마지막 활동 후 72시간이 지난 행만 모입니다.
  최근 작업이나 활동 시각이 없는 행은 펼친 목록에 남습니다. 고정, 작업 중, 입력 대기, 미확인 완료, 회색 점이 남은 행은 접지 않습니다.
  회색 점을 지우거나 마지막 터미널을 닫거나 완료 표시를 일괄 확인해도 동일한 시간 기준을 적용합니다.
  숨긴 프로젝트의 비활성 행은 제외하고 봇은 별도 구역에서 관리합니다.
- **지금 연 워크스페이스**: Orca에서 지금 보고 있는 워크스페이스의 행은 바탕색으로 강조됩니다.
- **별(고정)**: 모든 행 오른쪽에 별이 있고, 켜면 노란 ⭐로 바뀝니다. 별을 켠 워크스페이스는 조용해도 그 환경 맨 위에
  항상 보이고, 별을 켠 봇은 봇 접힘 밖에 보입니다. 자주 여는 프로젝트에 켜 두면 됩니다.
- **작업 중이거나 입력을 기다리는 봇**은 별표 없이도 목록과 상태 표시줄에 표시됩니다.
  터미널이 없는 봇 채팅도 포함합니다. 연결된 프로젝트에서 작업 중이면 같은 기기에서 이름이 일치하는 봇 행에도 프로젝트와 상태를 표시합니다.
  같은 이름의 봇이 여럿이면 연결을 생략합니다. 연결된 작업은 프로젝트에서 한 번만 집계합니다.
- **같은 기기에 이름이 같은 작업공간이 여럿이면** 구분할 수 있는 경로를 함께 표시합니다. 경로로 검색할 수도 있습니다.
- **상태 표시줄**에는 기본으로 `Focus` 버튼 하나만 보입니다. 입력 필요, 미확인 완료, 작업 중인 항목 수를 더해
  `Focus 5`처럼 표시합니다. 0이면 숫자를 숨깁니다. 마우스를 올리면 상태별 개수를 볼 수 있습니다.
  입력이 필요하면 주황, 미확인 완료가 있으면 초록, 그 외에는 기본색입니다. 데스크톱 알림은 설정에서 따로 켭니다.
- **바로가기**가 필요하면 설정의 `Status bar workspace shortcuts`에서 1~3개를 선택합니다(기본 0개).
  입력 필요, 미확인 완료, 작업 중 순서입니다. 버튼을 숨겨도 `focus.go1`~`focus.go3` 명령은 동작합니다.
  다른 기기의 프로젝트도 패널이나 바로가기에서 누르면 지금 쓰는 Orca 창에 열립니다. 상대 기기의 화면은 유지됩니다.
- **환경 이름**: 구역 머리 옆 연필 버튼을 눌러 바로 고칩니다(Enter 저장, 비우면 기본 이름). 같은 값이
  설정 → Environment names에 `local = 🏠 집`, `orca-Work = 🏢 회사`처럼 한 줄씩 저장되므로 설정 화면에서
  고쳐도 됩니다. `local`은 이 컴퓨터이고, 적은 순서대로 나옵니다.
- **전체 목록은 1분마다 갱신합니다.** Focus를 열거나 원격 기기를 펼치거나 원격 작업공간으로 전환하면 해당 기기의 상태를 확인합니다. 15초 이내의 결과는 재사용합니다.
  두 조회 사이에 시작되고 끝난 작업은 놓칠 수 있습니다.

## Focus panel

- **One section per computer.** This computer and paired computers with visible workspaces start expanded. Focus remembers manual changes.
- **Live rows are listed.** A spinner indicates work in progress, an orange dot signals a request
  for input, and a green ✓ marks a finished task.
- **Return to finished work.** Open a green `Done` row to mark it `Seen` (gray dot). By default the row
  stays in the list across workspace switches and restarts. Press it again to continue. New work
  updates the same row. Use − or the separate clear-dot option on the first × screen. Unstar a pinned row first. Closing the last
  terminal also ends retention.
- **Reopen a Git workspace** by pressing its row. Focus activates a live terminal in this window. If none is running, it opens a plain shell on the owning computer without replaying commands or resuming agents.
- **Hover or move keyboard focus to a workspace to reveal × beside the star.** Check the computer, path and terminals. Inactive tabs are listed separately before removal and excluded from the stop count.
  - **Stop terminals only… → Stop N terminals** interrupts commands and terminal agents and keeps files. Detached processes and bot chats may keep running.
  - **Remove workspace… → Delete checkout folder** stops sessions and removes a secondary Git checkout. The branch stays. The primary checkout and `main` are protected from removal. Focus never forces deletion of uncommitted changes.
  - Unsaved work can be lost. Cancel at either step. Changes to the selection or a 60-second timeout require a new review. Focus returns to the list automatically and keeps any warning or partial result visible.
- **Quiet N · 3d+** contains unpinned idle workspaces with at least 72 hours since their last
  activity. Rows with recent or unknown activity times stay below live work. This also applies
  after clearing a dot, closing the last terminal or acknowledging results in bulk. Pinned rows,
  running tasks, requests for input, unseen completions and retained follow-ups stay out of Quiet.
  Hidden projects' idle rows are omitted. Bots have their own fold.
- **The workspace Orca shows now is highlighted** in the list.
- **Stars keep rows on top.** Every row has an outline star; a kept row shows a yellow ⭐. A starred workspace is always listed at the top
  of its section, quiet or not; a starred bot is listed outside the bot fold. Starred rows count
  toward the status bar like live ones.
- **Running and waiting bots appear above the fold** even without a star or an open terminal.
  An active linked project shows its bot's name. A unique bot with that name on the same computer
  also shows the project and its status. The project counts once. A bot on this
  machine whose `bot.json` names one of Orca's mascots shows it before its name. A bot of a paired server
  cannot be read from here, so its picture comes from the `Bot mascots` setting (`bot name = H1`, the
  six default lines are the owner's bots); a bot with no line shows its initial. The 20 mascot files are
  in `assets/mascots` (MIT, from stablyai/orca; see its LICENSE). Folded bots do not count toward the status bar.
- **Rows read `project · workspace`** with a short path when labels match on one host. Each row has
  its status, the agent's task or tab title, and its age. Press a row to open the workspace.
- **Notifies** through the status bar item `Focus` with a warning color when an agent needs you, success
  color when something finished and is unseen, and the default color otherwise. A desktop notification on
  finish is available as a setting (off by default).

### Search and mark work as seen

Press the magnifying glass to search projects, workspaces, bots, tasks and agent names. Every
space-separated word must match somewhere in the row, including jobs beyond the first three.
Combine the search with a status filter, or pick a status on its own. Results include closed
sections and folded bots. Beyond the normal 30 quiet rows per machine, Focus shows up to 30
additional matching quiet rows. Close search to restore your usual folds.

**Mark N as seen** clears only the finished rows in expanded sections or in the current results.
The Idle filter includes recent idle workspaces and those in Quiet.
It keeps the original workspace open and leaves Orca's own unread flags alone. A newer completion
or an unreachable machine is skipped. Each installation maintains its own Focus marks.

### Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Environment names | empty | One per line, `environment = name`, in the order to list them. `local` is this machine; a paired server goes by its id or name (`orca environment list`). The pencil button beside a section's title edits the same text. |
| Include paired Orca servers | on | Refresh paired workspaces every minute and check activity on open. Turn off for local work only. |
| Status bar workspace shortcuts | 0 | Show up to three optional shortcuts beside Focus. |
| Bot mascots | six default lines | One per line: `bot name = code` (a letter and a digit such as `H1`; `assets/mascots`). For bots of paired servers, whose `bot.json` cannot be read; no line: initial. |
| Orca CLI path | empty | Full path of the Orca CLI that reads paired servers. Empty finds it automatically (macOS, Windows). On Windows use `orca.exe`. |
| Keep a finished row after opening it (minutes) | -1 | Keep the gray dot until dismissed or work resumes. Choose 0 to skip the dot or 1–1440 to time it, including for bulk acknowledgments. The Quiet threshold stays at 72 hours. |
| Desktop notification when an agent finishes | off | Also show an Orca desktop notification when a row turns done. |
| Desktop notification when an agent needs input | off | Notify when a workspace starts waiting for you. Includes paired machines and active bots. Up to three desktop alerts per refresh, with input requests first. |

Example `Environment names` value:

```text
local = 🏠 집
orca-Work = 🏢 회사
orca-Laptop = 💻 맥북
```

### Status bar and shortcuts

The status bar shows one button by default. Its number adds up requests for input, unseen completions
and running items across environments. Hover for a breakdown. With no such items it reads `Focus`.

Up to three optional buttons beside `Focus` open workspaces in this window. Requests for input (`!`) come
first, followed by unseen completions (`✓`) and running agents (`●`). Hover over a button to see
the machine and full workspace title. Paired worktrees and active bots use the same shortcuts.
Selecting a paired row or shortcut switches this desktop and leaves the other computer's screen
in place. Commands `focus.go1` through `focus.go3` still work with the buttons hidden.

Press `Focus` to open the panel. The same action is the command `Focus: show the panel` (`focus.show`),
with no key assigned. To give it one, add a line like this to `keybindings.json` (the key is left
for you to choose; the `plugin:<key>/<command>` name is read from Orca's code, not documented):

```json
"plugin:local.nagne-custom/focus.show": ["<your key chord>"]
```

### Known limits

Version history and fixed problems: [CHANGELOG.md](CHANGELOG.md).

- **A moved project can leave a stale entry in Orca.** If removal reports a missing project
  folder, check the displayed path on that computer before unregistering the old project.
  Focus never unregisters a project automatically.

- **Focus shows the cached list or local work first.** Where supported, it opens the panel and
  reads local activity through Orca's bundled desktop client. The CLI and host API provide fallbacks.
  A tab label naming another known project is ignored when the terminal inventory is available.
- **Paired servers are read through the Orca CLI.** The plugin API's `workspace.list` returns
  only this Orca's own workspaces (checked on Orca 1.4.304), so the worker runs
  `orca worktree ps` and `orca terminal list` with `--environment <id> --json` once a minute per paired server
  (`src/focus/remote.ts`). Opening Focus, expanding a paired computer or switching to a remote
  workspace rechecks the relevant computers through the desktop client or configured CLI.
  These checks reuse results for 15 seconds and preserve the last state on failure. Work that starts
  and stops between two reads can go unnoticed. The CLI is found inside the
  Orca app on macOS and next to `Orca.exe` on Windows (`resources\bin\orca.exe`; Node cannot
  start the `orca.cmd` wrapper without a shell). Elsewhere `orca` must be on the worker's `PATH`, or
  set `Orca CLI path`. Verified on Windows 11 with Orca 1.4.x; Linux is not verified.
- **Back after opening a bot from the panel skips a step.** Orca's `workspace.open` shows a folder
  workspace (every bot is one) without adding it to the back/forward history, unlike a click in its
  sidebar, so Back from the bot goes one place further back than the screen you came from (read
  from Orca 1.4.304's code). The CLI cannot open folder workspaces either, so the plugin cannot
  work around it; it needs a fix in Orca.
- **Paired navigation depends on Orca's desktop client.** Focus can open a live host-qualified
  workspace from `workspace.list`. Otherwise it reads the paired terminal list on click and calls
  `terminal.reveal` on the current desktop with the host, worktree and actual tab ids. These internal
  interfaces can change with Orca updates. Paired folder workspaces use `workspace.open` directly.
- **A `Done` mark on a paired server** clears when you open it through Focus, mark it as seen or its
  agent starts again. A failed switch keeps the mark.
- **A stop is noticed only while Orca runs.** The mark is set when the worker sees a busy
  workspace go quiet, so work that ends while Orca is closed is not marked.
- **Automations inside your own workspaces**: an automation that runs in one of your project
  workspaces looks the same as your own agent there, so it is shown.

## Install

Needs Orca 1.4.259 or newer with plugins turned on (Settings → Plugins).

Clone the repository or unpack the plugin ZIP from the [latest release](https://github.com/nagne-labs/orca-nagne-custom/releases/latest).
For a fresh clone, run these commands.

```sh
git clone https://github.com/nagne-labs/orca-nagne-custom.git
cd orca-nagne-custom
```

From the directory containing `plugin/`, install the folder and review Orca's approval prompt.

```sh
orca plugin install "$PWD/plugin"
orca plugin install "$PWD/plugin" --approve <fingerprint printed above>
```

For an existing folder install, update the files in that same folder and run
`orca plugin update local.nagne-custom`. Keep the folder for future updates. Orca asks for
approval when a release adds a setting. Review the access and use the command it prints.

Open the panel: the `Focus` icon (activity) in the right sidebar, or

```sh
orca plugin open <publisher>.nagne-custom --panel focus   # e.g. local.nagne-custom for a folder install
```

### Access it asks for

`workspace:read` (list workspaces, projects and their agent status), `agent:read` (agent status
events and task titles), `workspace:write` (`workspace.open` and `terminal.focus`),
`storage:own` (remember what finished and which rows are starred), `settings:own`,
`notifications:show` (only when the setting is on). As a trusted worker it also runs the Orca CLI
bundled with Orca to read paired servers, show the Focus panel, open a plain shell when you
select a Git checkout with no running terminals and, after two explicit confirmations,
close the reviewed terminal handles or remove a verified secondary Git checkout on the selected machine. It uses the running app's bundled
client for local desktop navigation, and reads each local bot's `bot.json` for its picture.

## Develop

Run these from `plugin/`. For a catalog entry run `orca plugin release-entry plugin --json` from the
repository root; it prints `sourcePath: "plugin"` for the catalog's `source.path`.

```sh
orca plugin dev watch . --check                      # live reload and validation
orca plugin test . --json                            # node:test suites in src/**/*.test.ts(x)
orca plugin check . --json
orca plugin shot local.nagne-custom --panel focus --out /tmp/focus.png --json  # captures your installed panel and private workspace names
orca plugin validate . --json
orca plugin types . --json
npx --package=typescript tsc --noEmit -p .
```

The HTML entry renders the same TSX functions as the component tests. To run the seven sample
scenarios in `src/focus/panel.check.ts`, make a temporary copy of the plugin, change only that
copy's Focus panel to `"ui": "components"` and `"entry": "src/focus/panel.tsx"`, then run
`orca plugin check . --json` there. Verify hover, keyboard focus and column alignment in the HTML panel.

### Code map

The [repository code map](../docs/CODEMAP.md) connects the panel, worker, host integrations,
state, tests and deployment steps. Register new features in `src/worker.ts` and declare their
contributions in `orca-plugin.json`.

## License

MIT
