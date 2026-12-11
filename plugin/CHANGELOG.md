# Changelog

Focus panel plugin (`local.nagne-custom`). Newest first.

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
