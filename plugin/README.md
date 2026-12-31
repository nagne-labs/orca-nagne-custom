# Focus for Orca

Track agents, bots and Git workspaces across computers paired in [Orca](https://github.com/stablyai/orca). Open a row to switch your current window to that workspace. The other desktop stays on its current screen.

[Install](#install) · [Settings](#settings) · [Troubleshooting](#troubleshooting) · [Develop](#develop) · [Changelog](CHANGELOG.md) · [Korean guide](README.ko.md)

<img src="docs/focus-panel.png" width="377" alt="Focus showing one request for input, one completed task and three running tasks across Home, Work and Laptop">

## Install

Use Orca 1.4.259 or later. Enable **Settings → Plugins** on each desktop where you want the panel.

1. Download the plugin ZIP from the [latest release](https://github.com/nagne-labs/orca-nagne-custom/releases/latest). Extract it somewhere you can keep for updates.
2. Select the extracted `plugin` folder in Orca. It contains `orca-plugin.json`.
3. Review the source and permissions. Approve the installation if you trust the code, then select **Focus** in the right sidebar.

### Install from a checkout

```sh
git clone https://github.com/nagne-labs/orca-nagne-custom.git
cd orca-nagne-custom
orca plugin install ./plugin
```

Run the approval command Orca prints for this copy. To check the installation and open the panel, run these commands.

```sh
orca plugin list
orca plugin open local.nagne-custom --panel focus
```

The manifest ID is `nagne-custom`. A local folder install uses `local.nagne-custom`. If your installation uses another publisher, substitute the key shown by `orca plugin list`.

### Update a folder install

Update the files in the original folder, then run `orca plugin update local.nagne-custom`. Review any new approval request. Orca may ask again when the settings change.

### Access and privacy

Focus runs as a trusted worker on the Orca host. It can read workspace names, project paths, agent states, task titles and terminal lists. It uses Orca's bundled client and CLI to switch tabs, open shells and perform confirmed stop or removal actions. It reads a local bot's `bot.json` for its mascot.

The manifest requests `workspace:read`, `workspace:write`, `agent:read`, `storage:own`, `settings:own` and `notifications:show`. Desktop alerts are off by default. Each installation stores its own stars and follow-up history.

## Read the panel

| Status | Meaning |
| --- | --- |
| **Needs you** · orange dot | An agent is waiting for your input. |
| **Working** · spinner | An agent or bot is running. |
| **Done** · green check | A task finished and you have not opened the result in Focus. |
| **Seen** · gray dot | You opened the result. Select the same row to continue. |
| **Idle** · hollow circle | No active task or follow-up is attached to the row. |

Focus groups workspaces by computer. Each row shows `project · workspace`, a task or tab title when available, and the age of the activity. If two rows have the same name on one computer, a short path distinguishes them. The current workspace has a highlighted background.

- **Fold the bots.** The **Bots** heading hides or shows every bot at once and keeps their counts. The status counts, search and refresh stay at the top while you scroll.
- **Open a row.** A worker that runs as a chat without a terminal opens on its chat tab. Otherwise Focus selects an existing terminal. If only sleeping tabs remain, Focus opens the workspace as Orca's sidebar does, which can resume its Claude or Codex session. If a Git workspace has no tabs at all, Focus opens a plain shell on the computer that owns the checkout.
- **Keep a follow-up.** By default a gray dot survives restarts and workspace switches. New work updates that row. Clear it with the follow-up control or the option on the first × screen. Unstar a pinned row first. Closing the last terminal also ends retention.
- **Star a workspace or bot.** Pinned workspaces stay at the top of their computer's section. Pinned bots stay visible above the collapsed bot list.
- **Expand Quiet.** Only unpinned idle workspaces with a known last activity at least 72 hours ago qualify. Recent or undated rows, retained follow-ups and unseen results stay visible. Hidden projects' idle rows are omitted. Focus remembers which sections you expand.
- **Follow a bot.** Active bots appear even without a star or an open terminal. A linked project appears under its bot when the bot name is unique on that computer. Focus counts the project once. For a remote bot, use **Bot mascots** to assign one of the 20 [bundled mascots](assets/mascots/). Otherwise the bot shows its initial.

### Stop terminals or remove a checkout

Hover over a row or move keyboard focus to it. Select **×** next to the star. Check the computer, path and terminal count before choosing an action. Stopped tabs appear separately during removal review. Running terminals whose tab was closed are listed and stop with the others.

| Action | Result |
| --- | --- |
| **Stop terminals only** | Interrupts commands and terminal agents, keeping the files. Detached processes and bot chats may continue. |
| **Remove workspace** | Stops the sessions and removes a secondary Git checkout folder. The branch remains. Focus protects the primary checkout and `main` and never forces removal of local changes. |

Both actions require two confirmations. Unsaved work can be lost. Cancel at either step. If the target changes or the 60-second review expires, start a new review. Focus returns to the list automatically and leaves warnings or partial results visible.

### Search and mark work as seen

Press the magnifying glass to search projects, workspaces, bots, tasks and agent names. Every
space-separated word must match somewhere in the row, including jobs beyond the first three.
Combine the search with a status filter, or pick a status on its own. Results include closed
sections and folded bots. Beyond the normal 30 quiet rows per machine, Focus shows up to 30
additional matching quiet rows. Close search to restore your usual folds.

**Mark N as seen** clears only the finished rows in expanded sections or in the current results.
It keeps the current workspace open and leaves Orca’s own unread flags alone. A newer completion
or an unreachable machine is skipped. Each installation maintains its own Focus marks.
The Idle filter includes recent idle workspaces and those in Quiet.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Environment names | empty | Enter `environment = name` on each line in display order. Use `local` for this machine and a paired server ID or name from `orca environment list`. The pencil button beside a section's title edits the same text. |
| Include paired Orca servers | on | Refresh paired workspaces every minute and check activity on open. Turn off for local work only. |
| Status bar workspace shortcuts | 0 | Show up to three optional shortcuts beside Focus. |
| Bot mascots | six default lines | Map a bot name to a mascot code on each line, for example `Video bot = L2`. |
| Orca CLI path | empty | Full path of the Orca CLI that reads paired servers. Empty finds it automatically (macOS, Windows). On Windows use `orca.exe`. |
| Keep a finished row after opening it (minutes) | -1 | Keep the gray dot until dismissed or work resumes. Choose 0 to skip the dot or 1–1440 to time it, including for bulk acknowledgments. The Quiet threshold stays at 72 hours. |
| Desktop notification when an agent finishes | off | Also show an Orca desktop notification when a row turns done. |
| Desktop notification when an agent needs input | off | Notify when a workspace starts waiting for you. Includes paired machines and active bots. Up to three desktop alerts per refresh, with input requests first. |

Pair the other computers in Orca first. Use their IDs or names on the left and choose your own display labels on the right.

```text
local = 🏠 Home
orca-Work = 🏢 Work
orca-Laptop = 💻 Laptop
```

### Status bar and shortcuts

The status bar shows one button by default. Orange means an agent needs input. Green means a result is ready with no pending input requests. Its number adds up requests for input, unseen completions
and running items across environments. Hover for a breakdown. The 0.9.9 worker uses Korean for this tooltip in every locale. With no such items it reads `Focus`.

Up to three optional buttons beside `Focus` open workspaces in this window. Requests for input (`!`) come
first, followed by unseen completions (`✓`) and running agents (`●`). Hover over a button to see
the machine and full workspace title. Paired worktrees and active bots use the same shortcuts.
Selecting a paired row or shortcut switches this desktop and leaves the other computer's screen
in place. Commands `focus.go1` through `focus.go3` still work with the buttons hidden.

Press `Focus` or run **Focus: show the panel** (`focus.show`) to open it. No key is assigned by default. You can bind `plugin:local.nagne-custom/focus.show` in `keybindings.json`.

## Troubleshooting

For version-specific behavior, see the [changelog](CHANGELOG.md).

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
  Orca app on macOS and Windows (`resources\bin\orca.exe`; Node cannot
  start the `orca.cmd` wrapper without a shell). Elsewhere `orca` must be on the worker's `PATH`, or
  set `Orca CLI path`. Verified on Windows 11 with Orca 1.4.x; Linux is not verified.
- **Back after opening a bot from the panel skips a step.** Orca's `workspace.open` shows a folder
  workspace (every bot is one) without adding it to the back/forward history, unlike a click in its
  sidebar, so Back from the bot goes one place further back than the screen you came from (read
  from Orca 1.4.304's code). The CLI cannot open folder workspaces either, so the plugin cannot
  work around it; it needs a fix in Orca.
- **Paired navigation depends on Orca's desktop client.** Focus can open a live host-qualified
  workspace from `workspace.list`. Otherwise it reads the paired terminal list on click and calls
  `terminal.reveal` on the current desktop with the host, worktree and actual tab ids. A headless
  worker's chat is first published for this computer with `agentSession.reveal`, then revealed as its
  `agent-session:<id>` tab. These internal interfaces can change with Orca updates. Paired folder workspaces use `workspace.open` directly.
- **A `Done` mark on a paired server** clears when you open it through Focus, mark it as seen or its
  agent starts again. A failed switch keeps the mark.
- **A stop is noticed only while Orca runs.** The mark is set when the worker sees a busy
  workspace go quiet, so work that ends while Orca is closed is not marked.
- **Automations inside your own workspaces**: an automation that runs in one of your project
  workspaces looks the same as your own agent there, so it is shown.

## Develop

Run these commands in `plugin/`. For a catalog entry, run `orca plugin release-entry plugin --json` from the repository root. The catalog source path is `plugin`.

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

The plugin is licensed under MIT. The [bundled bot mascots](assets/mascots/) come from stablyai/orca under the [MIT license](assets/mascots/LICENSE).
