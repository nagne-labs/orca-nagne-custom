# Orca Nagne Custom code map

This map covers Focus 0.9.13, the sidebar presets and the configuration sync tools. Start with the [project overview](../README.md), [plugin guide](../plugin/README.md) or [changelog](../plugin/CHANGELOG.md). A [Korean edition](CODEMAP.ko.md) is also available.

## Where to make a change

| Area | Entry points | Coverage |
| --- | --- | --- |
| Status, Quiet, seen history, duplicate names and sorting | [model.ts](../plugin/src/focus/model.ts) · `liveStatus`, `advanceFinished`, `reconcileCompletions`, `advanceSeen`, `buildSnapshot`, `groupByAge`, `locations` | [model.test.ts](../plugin/src/focus/model.test.ts) |
| Sections, search, keyboard actions, English and Korean labels | [panel.tsx](../plugin/src/focus/panel.tsx) · `Environment`, `Bots`, `StarRow`, `Line`, `StatusMark`, `resultsFor`, `visibleCompletions` | [panel.test.tsx](../plugin/src/focus/panel.test.tsx) |
| HTML rendering, layout and theme | [panel.html](../plugin/src/focus/panel.html) calls `mount` in [frame.ts](../plugin/src/focus/frame.ts). [panel.css](../plugin/src/focus/panel.css) controls columns and icons. | Check hover, focus, narrow widths and scroll position in Orca. |
| Terminal stop and checkout removal | [close-panel.tsx](../plugin/src/focus/close-panel.tsx) · `reviewClose`, `closeScreen`, `closeNotice`. [close.ts](../plugin/src/focus/close.ts) · `closeTarget`, `checkoutStamp`, `removalIssue`, `createCloser` | [close.test.ts](../plugin/src/focus/close.test.ts), panel and worker tests |
| Refresh, alerts, status bar and navigation | [worker.ts](../plugin/src/focus/worker.ts) · `activateFocus`, `localSources`, `readRemote`, `refreshHost`, `publish`, `statusBarText`, `updateJumpButtons`, `openRow` | [worker.test.ts](../plugin/src/focus/worker.test.ts) |
| Workspace identity, CLI responses and tab resolution | [remote.ts](../plugin/src/focus/remote.ts) · `sourcesFromPs`, `localActivityFromPs`, `agentsOf`, `createCliRemote` | [remote.test.ts](../plugin/src/focus/remote.test.ts) |
| Desktop client and paired workspace navigation | [desktop.ts](../plugin/src/focus/desktop.ts) · `inventory`, `readDesktopActivity`, `readPairedActivity`, `revealOnDesktop`, `revealChatOnHost`, `missingWorkspaceRoot` | Remote, navigation and removal tests |
| Bot mascots | [avatar.ts](../plugin/src/focus/avatar.ts) · `createAvatars`, `parseMascots`, [mascots and license](../plugin/assets/mascots/) | [avatar.test.ts](../plugin/src/focus/avatar.test.ts) and manifest defaults |
| Registration, permissions, commands, settings and version | [Manifest](../plugin/orca-plugin.json), [worker entry point](../plugin/src/worker.ts), [protocol](../plugin/src/protocol.ts) | [Developer commands](../plugin/README.md#develop) |

## How Focus builds a view

1. Orca calls `activate` in the worker entry point. It passes local activity, remote access and mascot lookup to `activateFocus`. On shutdown, `deactivate` disposes subscriptions and timers.
2. The worker returns a stored snapshot or renders local work first. It combines `workspace.list` with desktop activity, requesting missing records through the host API when necessary.
3. For each paired computer, the CLI supplies `worktree ps` and `terminal list`. Focus joins records by host and workspace selector, checks the actual workspace ID and disambiguates matching labels with a short path.
4. The model reconciles live states, completions and acknowledgments. `buildSnapshot` groups rows by host and separates bots. `groupByAge` classifies idle workspaces. The panel and status bar share these results. `updateJumpButtons` maintains up to three command targets even when the display limit is zero.
5. The panel requests `focus.list`. The worker emits `focus.changed` when the view changes. Search includes collapsed rows and calls `focus.searchQuiet` for matches beyond the initial limit.
6. A row and its shortcut share `openRow`. Repeated clicks on one row share a request. When the most urgent live agent is a headless (structured) chat (`chatSession`), `revealChatOnHost` asks its host to show that chat; then local rows use `workspace.open` and paired rows reveal the `agent-session:<id>` tab. If the host no longer has the chat, the terminal route follows. `resolveTerminal` looks up live tabs. With none, it picks a live PTY whose tab was closed (`detachedPty`); `terminal.reveal` reattaches it. If only sleeping tabs remain (`processless`), local rows use `workspace.open` and paired rows reveal the tab, so Orca wakes it. A complete empty result allows Focus to verify the checkout and open a plain shell. Local tabs use `terminal.focus`. Paired tabs use `terminal.reveal` on the current desktop. Folder workspaces and directly available remote workspaces use `workspace.open`. A failed switch preserves the completion.

### State and lifetime

| Location | Contents |
| --- | --- |
| `focus.state` | Working, waiting, completed and seen records. Completion tokens prevent an old acknowledgment from clearing a newer result. |
| `focus.snapshot` | Last full list. Focus recalculates the Quiet threshold against the current time on read. |
| `focus.pins` | Starred workspace and bot IDs. Renaming a computer preserves pins. |
| `focus.view` | Expanded or collapsed states for computers, Quiet and bots. Environment names and notifications live in Orca's plugin settings. |
| Worker memory | In-flight requests, last read times, shortcut destinations and extra Quiet search results. |

### Behavior to preserve

- **Quiet.** Only unstarred idle workspaces qualify after 72 hours. Use the later of workspace activity and terminal output. Keep unknown timestamps visible. Apply the same threshold after clearing a dot or unpinning. Render at most 30 Quiet rows per computer before search. Recent idle rows do not contribute to alerts or totals.
- **Bots.** Match the reported owner name to exactly one bot on the same machine. Show working or waiting projects through `linked`. Keep the bot chat's state independent so the project contributes only once to alerts and counts.
- **Stop.** The worker keeps the host, workspace and terminal identifiers. `focus.reviewClose`, `focus.confirmClose` and `focus.executeClose` use two single-use tokens in order within 60 seconds. `focus.cancelClose` cancels the flow. A live PTY whose tab was closed (`orphaned`, with tab and leaf both `pty:<ptyId>`) is stopped with the others and counted in `detachedCount`. A pane with a PTY, a null incarnation and an `exitCause` counts as inactive and is never stopped. Recheck the remaining terminals and PTY identities before each stop. Do not retry mismatches or partial failures automatically.
- **Remove.** Verify the host, checkout identity, path, Git metadata, branch and terminals at review and again before execution. `processless` requires both process identifiers to be explicitly null. Exclude those tabs from the stop count and compare them again in `checkPanes`. Protect the primary checkout and `main`. Run `worktree rm` without force only when the host supports branch preservation. Leave terminal shutdown to that operation. Return to the list afterward and dismiss success notices after three seconds.
- **Missing project.** If the branch and both HEAD values are empty, `checkoutStamp` looks up the primary checkout in that repository. Show the old path only when `missingWorkspaceRoot` confirms a matching stat failure with `ENOENT` on that host. Never unregister a project automatically.
- **Refresh.** Coalesce local events for 100 ms. Refresh the full list once a minute or on request. Opening Focus, expanding a paired section or switching to a remote workspace can reuse results for 15 seconds. That interval controls cache freshness.
- **Rendering.** `mount` patches the DOM in place (`morph`) instead of replacing it, so the search field keeps an IME composition (Hangul) across repaints. Handlers read `currentTarget`, never the element of the render that created them.
- **Layout.** Truncate long titles and keep age, × and star columns aligned across projects and bots. [frame-imports.test.ts](../plugin/src/focus/frame-imports.test.ts) guards the panel against Node-only dependencies.

## Sidebar and global settings

| Area | Execution path | How to check |
| --- | --- | --- |
| Sidebar groups | [sidebar.mjs](../bin/sidebar.mjs) reads [sidebar.json](../sidebar.json), then lists groups and repositories. Only `--apply` creates or restyles groups, moves ungrouped projects and reads back changes. | Preview on macOS with `node bin/sidebar.mjs home --all`. |
| Shortcuts and tabs | Merge the [macOS keybindings](../keybindings.macos.snippet.json) into existing settings. [orca.yaml](../orca.yaml) defines worktree checks and initial tabs. | See the [preset guide](../README.md#sidebar-presets) and inspect a new workspace. |
| Config sync | [check.py](../sync/check.py) compares [Claude settings, hooks and agents](../sync/claude/) and [Codex baselines](../sync/codex/). With `--apply` it backs up, merges and checks again. [sync_check.py](../sync/claude/hooks/sync_check.py) reports drift at session start. | Read the [sync guide](../sync/README.md). Run [the tests](../sync/test_check.py) with `python3 -I sync/test_check.py`. |

## Verification and distribution

- [fixtures.ts](../plugin/src/focus/fixtures.ts) supplies test data. [panel.check.ts](../plugin/src/focus/panel.check.ts) defines the sample views. [tsconfig.json](../plugin/tsconfig.json) extends generated Orca types. [node-builtins.d.ts](../plugin/src/node-builtins.d.ts) declares Node APIs used by the worker.
- For plugin changes, run the [developer checks](../plugin/README.md#develop) against the files to be shipped. Verify changed interactions in Orca. Use sample data for the [panel illustration](../plugin/docs/focus-panel.png) and [full-window example](screenshots/focus-window.png). Earlier captures remain in [screenshots](screenshots/).
- For a release, match the manifest version to the changelog and archive only the tagged `plugin/` directory. For folder installs, bring the source on each machine to the same revision before running `orca plugin update local.nagne-custom`. Compare versions, running status and content hashes.
- Update this map and the user guide when entry points, storage keys, timing rules or verification commands change.
