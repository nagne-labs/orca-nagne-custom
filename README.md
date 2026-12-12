# Focus for Orca

See which AI agents need an answer, which are still working, and which have finished across your paired computers. Select a workspace to open its terminal in the Orca window you're using. The other computer keeps its current view.

[Download the latest plugin](https://github.com/nagne-labs/orca-nagne-custom/releases/latest) · [Installation](#install-focus) · [Plugin guide](plugin/README.md) · [Changelog](plugin/CHANGELOG.md) · [Korean guide](README.ko.md)

![Orca with the project list on the left, a TypeScript file in the editor, and Focus on the right showing Home, Work and Laptop](docs/screenshots/focus-window.png)

In this example, **Focus 5** means one workspace needs input, one has a result to review, and three are running. The video bot and its linked project refer to the same task, so they count once.

## Install Focus

Use [Orca](https://orca.dev) 1.4.259 or later and enable **Settings → Plugins**. Download the attached `orca-nagne-custom-<version>.zip` from [Releases](https://github.com/nagne-labs/orca-nagne-custom/releases/latest), extract it to a permanent location, and select the **`plugin`** folder in Orca. The sidebar presets and config sync are optional.

For a Git checkout, run these commands from a terminal with the Orca CLI on your path.

```sh
git clone https://github.com/nagne-labs/orca-nagne-custom.git
cd orca-nagne-custom
orca plugin install ./plugin
```

Review the source and permissions, then run the approval command Orca prints. Open **Focus** in the right sidebar or run `orca plugin open local.nagne-custom --panel focus`. For an existing folder install, update the files in that folder and run `orca plugin update local.nagne-custom`.

## Find the next task

| What you see | What to do |
| --- | --- |
| Orange dot | Open the workspace to answer the agent. |
| Spinner | Check the running task, including work linked to a bot. |
| Green check | Open the result. A gray dot keeps the row available for a follow-up. |
| Matching project names | Compare the short paths, such as `studio/api` and `shop/api`. |
| Quiet | Expand idle workspaces after 72 hours. Star a workspace to keep it visible. |

Search across computers by project, task, agent or path. Select a Git workspace with no running terminal to open a new shell in that checkout. The previous command stays stopped.

Hover over a row or focus it with the keyboard to reveal **×**. You can stop terminals or remove a secondary Git checkout. Both actions require two confirmations. Focus protects the primary checkout and `main`, keeps the branch, and never forces removal of changed files.

See the [plugin guide](plugin/README.md) for pairing, status bar shortcuts, refresh timing and access requirements. The [code map](docs/CODEMAP.md) traces each feature to its implementation and tests.

## Sidebar presets

| Environment | Preset key | Group color |
| --- | --- | --- |
| 🏠 Home | `home` | Green |
| 🏢 Work | `work` | Blue |

The bundled [sidebar presets](sidebar.json) use Korean display names. Edit the `name` fields to use your own labels. Use each preset on the Orca runtime that owns the projects. A desktop paired with both runtimes can show both groups. The project lists stay independent.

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

The presets contain no project paths, runtime IDs, account identifiers or credentials.

### Worktree setup and Agent Dashboard

This repository uses [`orca.yaml`](orca.yaml) to check the Git worktree during setup and open an Agent tab followed by a Git status tab. Adapt this file at the root of each project where you want these defaults. New worktrees read it from their checked-out revision. [Orca configuration reference](https://github.com/stablyai/orca/blob/main/docs/site/content/docs/model/orca-yaml.mdx)

In each desktop client, enable **Settings → Experimental → Agent Dashboard** and select **In-window**. The board can show sessions on both paired hosts, with host badges on remote sessions. [Agent Dashboard](https://orca.dev/docs/model/agents-sessions#agent-dashboard)

When one project runs on both hosts, register a checkout of the same Git remote on each. Orca can show one canonical project with multiple host setups. Choose the host when creating a workspace. Use distinct branches when editing in parallel. To continue an existing session from the other desktop, open its original host and workspace. [Remote servers](https://orca.dev/docs/remote-servers)

## Global config sync

[Config sync](sync/README.md) compares global Claude Code and Codex settings with the baseline in this repository. Run `python3 sync/check.py` to preview differences. Review the file list and backup behavior before applying changes.

The baseline archives Unity skills in `~/.claude/skills-archive/unity/`. To enable them for one Unity project, run the following from that project’s root.

```sh
mkdir -p .claude/skills
cp -R ~/.claude/skills-archive/unity/* .claude/skills/
```
