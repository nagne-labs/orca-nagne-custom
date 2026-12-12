# orca-nagne-custom

Personal customizations for [Orca](https://orca.dev), in two parts. [한국어](README.ko.md)

- **Sidebar presets** (repository root): a two-environment sidebar, macOS tab shortcuts and worktree defaults. Static files and one script; nothing to install.
- The **Focus panel plugin** ([`plugin/`](plugin/README.md)) groups workspaces by machine. It shows agents that are working, waiting for you, or finished since your last visit. Quiet workspaces fold away immediately. Starred workspaces and bots stay on top.

![Focus panel](plugin/docs/focus-panel.png)

## Sidebar presets

| Environment | Heading | Group color |
| --- | --- | --- |
| Home | 🟩 🏠 집 | Green |
| Work | 🟦 🏢 회사 | Blue |

Use each preset on the Orca runtime that owns the projects. A desktop paired with both runtimes can show both groups. The project lists stay independent.

### Sidebar setup

Requires Node.js 18+ and a running macOS Orca desktop. Tested with Orca 1.4.272 and its paired runtime. The script uses Orca's bundled runtime client for group operations. Set `ORCA_APP_PATH` if the application is installed outside the default location.

```sh
node bin/sidebar.mjs home --all
node bin/sidebar.mjs work --environment "<paired-work-runtime>" --all
```

Preview is the default. Add `--apply` to save once you have checked the target. Pass `--repo "<exact display name>"` once per project to select specific projects, or omit the project flags to set up the heading only. Projects in another group keep their current placement. Run the same command after registering new projects to group them.

For two independent local setups, run each role on its own machine without `--environment`. To undo the layout, move projects out of the group and remove the empty group in Orca.

### Tab shortcuts

Merge the four macOS bindings from [the snippet](keybindings.macos.snippet.json) into the existing `platforms.darwin` object in `~/.orca/keybindings.json`. Keep any unrelated entries.

- **Cmd+Shift+[ / ]** cycles tabs of the same type.
- **Cmd+Option+[ / ]** cycles all tab types.

The two files above are static presets. Project names and paths, runtime IDs, accounts, and credentials stay on the machine where the script runs.

### Worktree setup and Agent Dashboard

This repository uses [`orca.yaml`](orca.yaml) to check the Git worktree during setup and open an Agent tab followed by a Git status tab. Adapt this file at the root of each project where you want these defaults. New worktrees read it from their checked-out revision. [Orca configuration reference](https://github.com/stablyai/orca/blob/main/docs/site/content/docs/model/orca-yaml.mdx)

In each desktop client, enable **Settings → Experimental → Agent Dashboard** and select **In-window**. The board can show sessions on both paired hosts, with host badges on remote sessions. [Agent Dashboard](https://orca.dev/docs/model/agents-sessions#agent-dashboard)

When one project runs on both hosts, register a checkout of the same Git remote on each. Orca can show one canonical project with multiple host setups. Choose the host when creating a workspace. Use distinct branches when editing in parallel. To continue an existing session from the other desktop, open its original host and workspace. [Remote servers](https://orca.dev/docs/remote-servers)

## Focus panel plugin

Needs Orca 1.4.259 or newer with plugins turned on (Settings → Plugins). The plugin lives in `plugin/`, not at the repository root, so install that folder.

To get a fresh copy, run the following commands. If you already have a clone, start the installation from its root.

```sh
git clone https://github.com/nagne-labs/orca-nagne-custom.git
cd orca-nagne-custom
```

Review the access Orca prints and use the fingerprint from its approval command.

```sh
orca plugin install "$PWD/plugin"                                  # prints what it may access and a fingerprint
orca plugin install "$PWD/plugin" --approve <fingerprint printed above>
orca plugin open local.nagne-custom --panel focus
```

For a folder install, update your checkout and run `orca plugin update local.nagne-custom`.

**Open a paired workspace in your current Orca window** from a Focus row or a status bar shortcut. For example, selecting a home project at work leaves the desktop at home on its current workspace.

**A spinner turns into a green checkbox when work finishes.** Open the row to mark it with a gray dot and keep it available for follow-up. Press it again to return, or use × to move it to Quiet while keeping the workspace open.

Running and waiting bots appear even without a star. A short path distinguishes identically named workspaces on the same machine.

The **Focus** status bar button shows totals across machines. Shortcuts beside it open workspaces in this window, prioritizing requests for input, then finished work, then running agents. Set **Status bar workspace shortcuts** to 0–3. Choose 0 to keep just the totals button.

Use the **magnifying glass** to search across folds and filter by status. **Mark N as seen** clears the visible completions. Turn on **Desktop notification when an agent needs input** to get alerts for new requests.

See [plugin/README.md](plugin/README.md) for settings, access, and development commands.

Known limits:

- **Paired servers are read once a minute.** The plugin API returns only this Orca's own workspaces (checked on Orca 1.4.304), so the worker reads each paired server through the Orca CLI bundled with Orca. This Mac updates at once; a paired server can be up to a minute behind. The Orca CLI is found automatically inside the Orca app on macOS and Windows (`resources\bin\orca.exe`); on Linux, or for a non-standard install, set `Orca CLI path` in the plugin settings (on Windows point it to `orca.exe`, not `orca.cmd`).
- **A finished row on a paired server clears when you open it through Focus**, mark it as seen, or its agent starts again. A failed switch keeps the mark.
- **Rename a section from the panel.** The pencil button beside a section's title (Enter saves, empty goes back to the default name); it writes the plugin's `Environment names` setting, so editing it in the plugin settings works too (`local = 🏠 집`, `orca-Work = 🏢 회사`, one per line). The status bar item `Focus ● 작업 N · 기다림 M` shows the totals and shows the panel when pressed. With no name, this machine shows as `This PC (computer name)` or `This Mac (computer name)` and paired servers keep Orca's names.

## Global config sync

[`sync/`](sync/README.md) holds the baseline for the global Claude Code and Codex config shared by all three machines, with `sync/check.py` to check and merge it.

Unity skills are archived out of the global list in `~/.claude/skills-archive/unity/`; for a Unity project, copy them in with `mkdir -p .claude/skills && cp -R ~/.claude/skills-archive/unity/* .claude/skills/` from the project root.
