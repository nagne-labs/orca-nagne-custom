# Focus changelog

These notes describe each version at the time it shipped. For current behavior, see the [plugin guide](README.md). Download packaged builds from [GitHub Releases](https://github.com/nagne-labs/orca-nagne-custom/releases).

## 0.9.14

### Keep the top bar in view and fold every bot

- The status counts, search and refresh stay at the top while the list scrolls. An open search field stays with them.
- A **Bots** heading folds every bot at once, including starred and running ones. The line under it still counts bots that need input, finished or are running. The panel remembers the fold. **Mark as seen** covers visible rows only, so it skips folded bots.

### Open a paired computer's running chat without an extra tab

- Selecting a paired workspace whose agent runs as a chat, such as a bot's worker, opens that chat. Before, the paired computer refused Focus's request, so Focus opened a new shell beside the running chat.
- Focus no longer opens a shell in any workspace that has a running chat.

## 0.9.13

### Open sleeping workspaces

- Selecting a workspace whose tabs are all asleep opens it, as a click in Orca's sidebar does. Before, Focus said it could not open the workspace, because current Orca lists a sleeping tab as disconnected. This works for local and paired workspaces.
- Opening such a workspace can now resume its Claude or Codex session. Focus used to leave agents stopped and open a new shell. It still opens a plain shell when a Git workspace has no tabs.

### Find the Orca CLI on Windows again

- Reading paired computers on Windows no longer fails with `ENOENT ... runtime\bun-aot\resources\bin\orca.exe`. Current Orca runs plugins on a bundled runtime instead of `Orca.exe`, and Focus looked for the CLI next to that runtime. It now uses the resources folder Orca names, or works it out from the runtime's path.
- The same fix restores the path to Orca's desktop client on Windows, which Focus uses to open paired workspaces and chat tabs. Checked on Windows 11: the paired computers load again and the desktop client answers.

## 0.9.12

### Headless workers show as working and open their chat

- A worker that Orca runs without a terminal (a structured chat, such as an orchestration worker) now shows as **Working** or **Needs input** on this computer and on paired computers. Before, Focus treated a workspace with no terminal as stopped and hid it. A terminal agent whose terminal was closed still reads as stopped.
- Opening such a row selects the worker's chat tab instead of the workspace's first terminal. If the chat is gone, Focus falls back to the terminal as before.

## 0.9.11

### Korean search and reattaching a running session

- Search works while you type in Korean. Results follow each syllable as it is composed, and **×** closes search even while a syllable is unfinished. Before, the panel stopped redrawing until the syllable was committed.
- Opening a paired computer's workspace no longer fails when its only terminal is still running but has lost its tab, for example after that computer's Orca restarted. Focus reveals that terminal, and Orca gives it a tab again. Focus still never opens a second shell next to a running process.

## 0.9.10

### Stop terminals whose tab was closed

- A terminal that keeps running after its tab was closed no longer blocks **×**. The review says how many such terminals there are, and they stop with the others after the same two confirmations.
- A terminal Orca reports as exited counts as a stopped tab. Focus never stops it, and it does not block removal. If it restarts during the review, Focus stops and asks you to review again.

## 0.9.9

### One status bar button and clearer removal errors

- Focus now shows one button by default. For example, **Focus 5** can mean one request for input, one unseen result and three running tasks. Hover for the counts or click to open the panel. The number disappears when there is nothing to review.
- Use **Status bar workspace shortcuts** to restore up to three project buttons. The commands `focus.go1`, `focus.go2` and `focus.go3` still work when the buttons are hidden.
- If Focus confirms that a registered project folder is missing, it shows the old path so you can check the registration in Orca. Git startup failures and removal timeouts each have their own message. Focus never unregisters a project automatically or discards local edits.

## 0.9.8

### Reopen closed terminals and review inactive tabs

- Select a local or paired Git workspace to activate a running terminal in the current window. If all terminals have closed or only stopped tabs remain, Focus opens one plain shell in the checkout. It does not rerun the previous command or restart an agent. Repeated clicks share one request.
- Stopped tabs appear separately during removal review and do not increase the terminal count. Focus stops if it detects a changed or restarted tab during confirmation.
- Separate messages explain an expired review, changed terminals, an unverified checkout, a connection problem or a failed switch. Two confirmations, branch preservation and protection for the primary checkout and `main` still apply.

## 0.9.7

### Subtler Quiet controls and file paths for blocked removals

- Quiet now has a transparent background, lighter text and a softer border. Hover or move keyboard focus to the control for more contrast. The three-day threshold stays the same.
- If Git reports modified or untracked files, Focus shows the computer, workspace and first blocking path. Other messages distinguish locks, submodules, sessions that could not stop, removal already in progress and a different checkout at the same path.
- If Orca cannot confirm the result, Focus leaves it unresolved and never retries removal automatically. The primary checkout and `main` remain protected. Removing a secondary checkout still requires two confirmations and keeps the branch.

## 0.9.6

### Three-day Quiet groups, bot activity and workspace controls

- Quiet now groups only idle workspaces with at least 72 hours of inactivity. Recent workspaces, rows with no activity timestamp, pins and pending results stay visible. The same threshold applies when you unpin, acknowledge results in bulk, close the last terminal or reopen a saved list.
- When a linked project is working or needs input, its status also appears under the matching bot. Focus requires a unique bot name on the same computer and counts the project once.
- Hover over a row or focus it with the keyboard to reveal **×** beside the star. The age and star stay aligned. The spinner is 12 px. Quiet uses a regular-weight label, an arrow, a count and a three-day threshold.
- Review the computer, path and terminal count. Choose to stop only the terminals or remove a secondary Git checkout, then confirm again. You can cancel at either step. A changed target or an expired 60-second review stops further actions. A separate control clears only the follow-up dot.
- The primary checkout and `main` are protected. Removing a checkout preserves the branch. Unsaved work can be lost. Focus returns to the list automatically and keeps partial results and failures visible.
- Moving to the HTML panel may reset collapsed sections once. Stars and completion history survive the change.

## 0.9.5

### Aligned workspace rows and fewer remote requests

- Project and bot rows share fixed columns for age, × and star. Pinning a row or opening a result no longer moves the other columns.
- Orca's native spinner shows running work. A single green check marks a result and a gray dot marks a follow-up. The panel no longer redraws just to animate the spinner.
- Removed the five-second remote poll. The full list refreshes once a minute. Opening Focus, expanding a paired section or switching to its workspace rechecks the relevant computer. Focus reuses results for 15 seconds and shares in-flight requests.
- A fresh signal from the matching terminal takes precedence over a previous acknowledgment.

## 0.9.4

### Compact activity indicators and remote status updates

- Rotating dots indicate work in progress. A green check marks a result. Opening it leaves a gray dot on the same row so you can return to it.
- In this release, an open panel checked existing remote workspaces every five seconds and refreshed the full inventory once a minute. Version 0.9.5 removed the five-second poll.
- Activity updates match the computer, workspace and terminal. New runs supersede old results, and stale replies cannot overwrite newer activity. Animation stops when the panel or running rows are hidden.

## 0.9.3

### Faster opening, active bots and distinct project paths

- Focus shows the cached list or local work first, then updates paired computers. The automatic remote refresh interval remains one minute.
- A spinner and a matching green checkbox show working and completed tasks. Opening a result leaves a gray dot. Select it again to continue or use × to dismiss the follow-up.
- Running and waiting bot chats appear without a star. Linked projects show their bot's name. Paths distinguish duplicate workspace names, and terminal identity checks filter out titles from other projects.
- Existing settings carry over. No new permissions are required.

## 0.9.2

### Keep completed work visible for follow-ups

- Open a completed row to keep it in the list with a check mark. The result leaves the Done count. You can return after switching workspaces or restarting Orca. New work updates the same row.
- Use × to dismiss the follow-up without closing the workspace. Closing the last terminal also dismisses it. **Mark N as seen** retains its bulk cleanup behavior by default.
- **Keep a finished row after opening it (minutes)** now defaults to `-1`. Choose `0` to dismiss immediately or `1`–`1440` for a time limit. Orca may ask for approval because the accepted range changed. No new permissions are required.

## 0.9.1

### Open paired workspaces in the current window

- Select a running workspace on another computer from the panel or a status bar shortcut. It opens in the current Orca window and leaves the other desktop in place. This replaces the temporary message introduced in 0.7.7.
- When you select several rows quickly, the last selection wins. A failed switch preserves the Done mark.
- On Orca 1.4.305, Focus uses the bundled desktop client's `terminal.reveal`. Switching to a workspace with no open tabs depends on Orca's internal behavior. No new permissions are required.

## 0.9.0

### Search, filter and acknowledge results across computers

- Use the magnifying glass to find projects, workspaces, bots, task titles and agents. A query such as `api login` requires both words. Combine it with **Needs you**, **Working**, **Done**, **Seen** or **Idle**, or filter without a query.
- Search includes collapsed sections and up to 30 extra matching idle rows per computer. Closing search restores the previous layout. The status bar keeps its global totals.
- **Mark N as seen** clears only visible results in expanded sections or the current search. It leaves the active workspace and remote unread flags alone. Focus skips unreachable hosts, new completions and restarted tasks.
- Enable **Desktop notification when an agent needs input** to get an alert when a request arrives. The default is off. Restarts and brief disconnections do not repeat a request. Orca asks for approval for the new setting. System permissions and commands are unchanged.

## 0.8.0

### Choose up to three status bar shortcuts

- Set **Status bar workspace shortcuts** from zero to three. This version defaults to three. Zero leaves the totals button. Version 0.9.9 changed the default to zero.
- Shortcuts prioritize requests for input, unseen results and running work in that order. Hover to see the computer and full workspace name.
- Only workspaces that can open in this window qualify. Remote projects still contribute to counts and tooltips. Their rows show the notice from 0.7.7. Pinned remote bots can open in the current window.
- Shortcuts and their targets return after restart even if the list is unchanged. A failed button update disables that shortcut and retries it on the next refresh. A failed switch preserves the completion.
- The new setting requires approval. The existing commands and system permissions are unchanged. Installation instructions now point to this repository's `plugin/` folder.

## 0.7.7

### Keep the paired desktop in place

- Selecting another computer's Git workspace no longer changes that computer's active window. In this version a four-second notice explains that the current window cannot open it yet. Selecting the row still clears its Done mark. Local rows and paired bot folders continue to open here.
- Removed the unused `orca worktree activate --environment` call. Orca 1.4.304 rejected remote worktree IDs through `workspace.open`. See the [upstream discussion](https://github.com/stablyai/orca/issues/51917#issuecomment-7613344184) and [proposed API change](https://github.com/stablyai/orca/pull/51918).
- Regression coverage in `worker.test.ts` and `panel.test.tsx` checks that selecting a paired Git row opens neither window and shows the notice. Version 0.9.1 added current-window navigation.

## 0.7.6

### Keep the panel steady during refresh

- The refresh button and the native spinner now share a 32 × 32 px slot. The previous loading label shrank the header to about 20 px and moved every row. The spinner's label remains available to screen readers.
- The component API in Orca 1.4.304 could not rotate an icon button with CSS. `REFRESH_SLOT` keeps the built-in spinner in place. The panel regression test checks the slot size and row order.
- Investigation confirmed that selecting a paired Git workspace changed the remote desktop. The host API rejected both path-based and identity-based remote IDs. This version retained that behavior for projects. Paired bot folders already opened locally.

## 0.7.5

### Open paired bot folders in the current window

- After 0.7.4, selecting a bot from a paired computer stopped working.
  Selecting a bot on the home Mac from the Windows desktop should switch the current window
  to the bot, as the sidebar does.
- Investigated on the company PC (Orca 1.4.304, host API 1.10) with a throwaway development plugin:
  `workspace.list` still returns only this PC's rows (13, all `hostId: local`, no `runtime:` row; Orca's handler
  asks only the local runtime for `worktree.list`, `repo.list` and `folderWorkspace.list`). But `workspace.open`
  with a home-Mac bot's own `folder:<id>` (the id `orca worktree ps --environment` gives) answered
  `{ opened: true }`, and the Windows desktop switched between two bot chats. Orca hands a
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

### A smaller rename button

- The request was to halve the pencil size.
- The pencil next to each section name was `IconButton size="sm"`: a 16 px icon in a 32 px button. Orca's
  IconButton sizes are only `xs`, `sm` and `md` (`xs` = 12 px icon in 24 px, `sm` = 16 in 32, `md` = 16 in 36, from
  Orca 1.4.304's button styles), so exactly half (8 px in 16) is not available; it is now `xs`, the smallest,
  75% of before. The save and cancel buttons while renaming are unchanged.

## 0.7.4

### Disable unavailable remote folder actions

- Selecting a bot showed a notice that the bot's Home chat had opened on the other computer.
  The notice suggested opening the bot folder in the sidebar. The current window did not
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

### Open a paired bot’s Home chat

- The 0.7.2 notice directed users to the sidebar on the other computer.
  Selecting a bot from the home Mac should at least go to the
  bot's main (Home) chat.
- Investigated: the plugin API `workspace.list` returns only this Orca's own rows (logged on the company PC:
  13 rows, all `local`), so `workspace.open` cannot open a paired server's bot folder, which the sidebar of
  this window can. The CLI can list a paired server's bot chats (`orca bot chats --bot <name> --environment <id>`
  works from this PC, and the Home chat is the one titled `Home`) and `orca bot chats open <id> --bot <name>
  --environment <id> --focus` answered `ok` for a test chat (without `--focus`: `focused:false`).
- Fix: `openBot()` in `src/focus/remote.ts` runs those two commands; `openRemoteBot()` in `src/focus/worker.ts`
  uses it for a bot row of a paired server, in the panel (`focus.open`) and for the status bar buttons, and the
  panel tells the user where the Home chat opened and how to find it in the sidebar.
  The 0.7.2 notice now applies only to folder workspaces without a bot Home chat.
  See `remote.test.ts` for commands and `worker.test.ts` for bot and folder rows.
- Limit, not verified: the CLI documents `--focus` as making the chat "the active tab in the host's Orca
  window", the host being the paired computer (the home Mac), so the chat is opened and activated there; I could
  not check from here whether this window follows it (that needs the owner's window), which is why the message
  says "if it is not shown here, open it from the sidebar's bot folder". Run with `--focus` only after the
  test above; I did not run `--focus` against the home Mac.

## 0.7.2

### Handle paired bot folders separately from Git worktrees

- Symptom (owner pasted it): "Activating a folder workspace from the CLI is not supported yet. Open it
  from the Orca sidebar, or inspect it with orca worktree show --worktree
  folder:5536a70f-43c8-4bac-b30b-0d491a88f808 --json." The folder is the home Mac's bot folder
  (👑 Bob-bot); pressing a bot row or a row under a bot folder on a paired server showed this as a red error.
- Cause: the `focus.open` handler in `src/focus/worker.ts` ran `orca worktree activate --environment <id>`
  for every row of a paired server (`remote.open()` in `src/focus/remote.ts`), and Orca's CLI refuses a
  `folder:` workspace.
- Fix: `folderHint()` in `worker.ts` recognizes a paired server's `folder:` row (the selector Orca gives
  it) and `focus.open` and the status bar buttons (`go()`) no longer call the CLI for it; they answer
  `{ opened: false, hint }` with a prompt to open the item in the remote sidebar, which `open()` in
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

- A row remained visible even though the workspace had no agent and only an empty PowerShell
  prompt (`orca worktree ps`: active, `live:1 pty:yes`, no agent), so it stayed in the list as
  "recent activity". This version kept only active tasks, requests for input and unseen results at the top.
  An empty shell or a recently closed agent belonged in Quiet regardless of the last activity time.
- Cause: `buildSnapshot()` in `src/focus/model.ts` kept quiet rows newer than `foldDays` (3 days) in a
  `recent` list under the live rows, so any workspace touched lately stayed on top.
- Fix: `recent` and the `foldDays` setting are gone. A row is on top only when its status is working,
  waiting, finished-not-opened (or seen, lingering) or it is starred; every other row is in the
  `Quiet N` fold (`EnvSection.older`, `labels.older()` in `src/focus/panel.tsx`). Tests: `model.test.ts`
  (a recent `active` shell and a fresh `inactive` go to the fold), `panel.test.tsx`.
- Checked on the real workspace: after the install `server-task · Srv2 qwen mtp speculative` is in the fold,
  not under the live rows (screenshot below).

### Fixed: the refresh button did not show it was reading

- The refresh button stayed still while the worker read the list.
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

- Users wanted to open a running task directly. The bottom button previously brought the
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

- Two active jobs in the same project appeared as one.
- Cause: a row is one workspace, and `summaryOf()` in `src/focus/model.ts` keeps only the first agent of
  it (most urgent, then newest). Two agents working in one workspace showed one spinner, one summary line and
  counted once; the second job was invisible. (Two workspaces of one project were already two rows, titled
  `project · workspace`.)
- Fix: `jobsOf()` lists every working, blocked or waiting agent of the workspace in `FocusItem.jobs`
  (`toItem()`); `Line()` in `src/focus/panel.tsx` shows one line per job (three at most, then `+N`) and
  `×N` before the age. The status bar tooltip adds the job count (`tooltipText()`). The totals
  still count workspaces. Tests cover this in `worker.test.ts` and `panel.test.tsx`.
- If one job is waiting while another is working, the row shows the waiting status.
  Each job line has its own `!` or `●`.

## 0.6.2

### Fixed: a closed terminal or an exited agent stays alive in the list

- A terminal closed with `exit` could leave its workspace marked as working or done.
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
  row’s layout (Orca rejected the panel layout when I tried a
  `Button` around the row and around the title inside it), and `Text`, `ListItem` and `Image` have no
  tooltip or title. So a shortened name cannot show its full text on hover. The full list with names is in the
  status bar tooltip; widening the sidebar shows more of a name.

### Changed: status bar tooltip includes working rows

- Users wanted to see running work in the tooltip as well.
- `tooltipText()` in `src/focus/worker.ts` lists waiting, unseen and running work in that order.
  Each workspace gets one `• environment · name · age` entry, up to 12 lines followed by the remaining count.
  Empty tooltips indicate there is nothing to review. See `worker.test.ts`.

## 0.6.1

### Fixed: bot pictures missing for every bot

- Bot pictures were missing on the local PC, home Mac and laptop.
- Cause: the six bots all live on the home Mac. `createAvatars().of()` in `src/focus/avatar.ts` read
  `bot.json` only from this machine's disk, so a paired server's bot never got a picture
  (`orca worktree ps` and `orca bot list` return no avatar for a paired server). The pictures
  themselves came from `scripts/mascots.mjs`, which used macOS `sips` and `/Applications`, and had
  never been run on this PC, so `assets/mascots/` did not exist here at all.
- Fix: the 20 mascots are committed as `assets/mascots/<code>.webp`, copied unchanged from
  stablyai/orca `src/shared/bot-mascots` (MIT, Copyright (c) 2026 Lovecast Inc., see
  `assets/mascots/LICENSE`; panels accept the webp directly, so no conversion), `scripts/mascots.mjs`
  and the gitignore line are gone. New setting `Bot mascots` (`botMascots`): one `bot name = code`
  per line. The six defaults mapped the owner's bots to `H1`, `N1`, `L2`, `K2`, `P3` and `H1`.
  `parseMascots()` / `mascotByName()` in `avatar.ts` match a name apart from emoji, case and
  punctuation; the worker (`src/focus/worker.ts`) gives a bot without a `bot.json` picture the table's
  mascot; a bot with neither shows its initial (`initialOf()` in `panel.tsx`). Test: `avatar.test.ts`,
  `panel.test.tsx`. Checked on this PC: the Bob-bot row of the home Mac shows its H1 mascot. The
  other five use the same path (covered by tests); open the bot fold to see them.
- Known limit: the table must be kept by hand when a bot is added or its mascot changes; Orca does not
  hand a paired server's bot picture to another computer.

### Restore panel imports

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
  one `• environment · name · age` line each (up to 10, then `• +N`) followed by a working count.
  An empty tooltip reports no pending work. Each `•` separates entries even when the host flattens lines.
  `ago()` reports elapsed time in minutes, hours or days. See `worker.test.ts`.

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
- In `src/focus/worker.ts`, `statusBarText()` shows the working, waiting and completed counts (only nonzero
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

- A bot row could repeat its name in the summary underneath.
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

- The Quiet header took up too much space in the list.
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
  a status, title and environment. Pressing the button shows the panel, where the rows are clickable and open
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

Orca on Windows displayed `This Mac` as the default name of the local section.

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
- A `local = ...` line in `Environment names` still takes precedence. For example, `local = 🏢 Work` shows `🏢 Work`.
- Tests: `model.test.ts` (`localName` for each platform and the default; the unnamed-section test).

### Known limits

- (Fixed in 0.5.0: names can be set from the panel.) The company names had to be entered once in Settings → Plugins → Environment names:
  `local = 🏢 Work`, `home-server = 🏠 Home`,
  `laptop-server = 💻 Laptop`.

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
