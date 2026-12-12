# orca-nagne-custom

Personal customizations for [Orca](https://orca.dev). [한국어](README.ko.md) · [Code map (한국어)](docs/CODEMAP.md)

- **Sidebar presets** manage home and work project groups, macOS tab shortcuts and worktree defaults.
- **[Focus](plugin/README.md)** lists live work, finished tasks and recent workspaces across paired computers.
- **[Global config sync](sync/README.md)** compares and merges Claude Code and Codex settings across machines.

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

**Select a row in Focus** to open a local or paired workspace in this Orca window. Opening a green ✓ turns it into a gray follow-up dot. Bot rows show activity in their linked projects.

**Hover or move keyboard focus to a workspace to reveal × beside the star.** Stop its terminals or remove a secondary Git checkout. Both actions require two confirmations and return to the list automatically. The primary checkout and `main` are protected from removal. Git branches are preserved.

**Quiet only includes workspaces idle for at least 72 hours.** Recent workspaces stay below live work. Stars, unacknowledged completions and retained follow-ups remain visible.

See the [plugin guide](plugin/README.md) for search, bots, status bar shortcuts, remote updates and settings.

## Global config sync

[`sync/`](sync/README.md) holds the baseline for the global Claude Code and Codex config shared by all three machines, with `sync/check.py` to check and merge it.

Unity skills are archived out of the global list in `~/.claude/skills-archive/unity/`; for a Unity project, copy them in with `mkdir -p .claude/skills && cp -R ~/.claude/skills-archive/unity/* .claude/skills/` from the project root.
