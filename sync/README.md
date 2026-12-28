# Global config sync

One baseline for the owner's global Claude Code and Codex config on every machine (home Mac mini, MacBook Pro, work Windows PC, a Linux server). `check.py` compares a machine against this folder and, with `--apply`, merges the baseline in. Standard library only. The hooks must run on Python 3.9+, because they start with whatever `python3` the machine has. `check.py` needs 3.11+ and, on macOS and Linux, re-runs itself under a newer `python3.N` from PATH when `python3` is older.

| In this folder | On the machine | How it syncs |
| --- | --- | --- |
| `claude/CLAUDE.md` | `~/.claude/CLAUDE.md` | whole file (SHA-256, CRLF-insensitive) |
| `claude/RTK.md` or `claude/RTK.no-rtk.md` | `~/.claude/RTK.md` | whole file; the first on workstations with rtk installed, the second everywhere else, so `@RTK.md` in `CLAUDE.md` is true on every machine |
| `claude/hooks/*.py` | `~/.claude/hooks/` | whole file |
| `claude/agents/{Explore,runner}.md` | `~/.claude/agents/` | whole file |
| `codex/AGENTS.md` | `~/.codex/AGENTS.md` | whole file |
| `claude/skills-archived.txt` | `~/.claude/skills/` | listed skills must be absent; `--apply` moves them to `~/.claude/skills-archive/unity/` |
| `claude/settings.baseline.json` | `~/.claude/settings.json` | baseline keys only, every machine |
| `claude/settings.workstation.json` | `~/.claude/settings.json` | baseline keys only, `workstation` profile |
| `claude/settings.rtk.json` | `~/.claude/settings.json` | baseline keys, only on workstations with rtk installed (`which rtk`, `/opt/homebrew/bin`, `/usr/local/bin`, `~/.cargo/bin`, `~/.local/bin`); `--rtk yes/no` forces it |
| `claude/settings.absent.txt`, `claude/settings.absent.server.txt` | `~/.claude/settings.json` | listed keys must be absent; the second file applies to the `server` profile only |
| `codex/config.baseline.toml` | `~/.codex/config.toml` | baseline keys only, `workstation` profile; on a server the file is neither read nor written |

Key-level rules: objects compare recursively, scalars must be equal, lists must contain every baseline item (machine extras stay), and each owner hook (`agent_guard`, `keep_global_model`, `context_budget`, `sync_check`) must exist under its event with the same matcher and fields. `--apply` never rewrites `settings.json` or `config.toml` wholesale, so Orca's hooks, absolute paths, `[projects.*]`, `[hooks.state]` and every other key stay as they are. A `~/` at the start of a Codex `writable_roots` entry expands to the machine's home directory.

Never synced: `~/.claude.json`, `.credentials*`, `~/.codex/auth.json`, `projects/`, sessions and history, Codex `[projects.*]` trust, `[hooks.state]`, `rules/default.rules`, and the Orca-managed Codex homes under `orca/codex-accounts/` (Orca copies `~/.codex/config.toml` keys into them when it starts Codex).

## Use

```sh
python3 sync/check.py --apply --profile workstation   # first apply on a machine (or: server)
python3 sync/check.py                                 # list drift, exit 1 when anything differs
python3 sync/check.py --apply                         # back up, merge, re-check (exit 0 when in sync)
python3 -I sync/test_check.py                         # tests; need Python 3.11+ (python3.11 -I ... where python3 is older)
```

`--apply` saves `<file>.bak-sync-YYYYMMDD` before it overwrites anything (a second `--apply` on the same day keeps that day's first backup) and records this checkout in `~/.claude/sync-source`. The `sync_check.py` SessionStart hook then runs `check.py --quiet` from that checkout and prints one warning line when the machine drifts, has no stored profile, or the check itself fails. It never blocks a session. Run `--apply` from a stable checkout (not a disposable worktree) so the pointer stays valid.

To change the baseline, edit the files here, commit, then run `--apply` on each machine. A file edited on a machine shows as drift until it is copied back here or overwritten by `--apply`.

## Profiles

| Profile | Gets |
| --- | --- |
| `workstation` | everything in the table above except the server-only absent list |
| `server` | `CLAUDE.md`, agents, hooks and their registration, deny rules, model and effort defaults, `fastMode: false`, Codex `AGENTS.md`. Not the permission mode, the allow list, the Codex `config.toml` keys or the rtk hook |

`--apply --profile <name>` stores the choice in `~/.claude/sync-profile`; later runs and the SessionStart hook read it from there. `check.py` never guesses. With no stored profile and no flag, an unknown stored value, or a flag that differs from the stored one, it prints one `[sync-check]` line, writes nothing and exits 2. It also exits 2 before writing anything when `settings.json` or `config.toml` cannot be parsed or merged.

A new key for every machine goes in `settings.baseline.json`; one for workstations only goes in `settings.workstation.json`.

To change a machine's profile, first take back the apply that brought in the old one. On a workstation, use [the undo below](#undo-an-apply-on-a-workstation). On a server, restore `settings.json` and delete `~/.claude/sync-profile`. If other applies followed it, skip the restore and remove the leftovers by hand (below). Restore a file only from the backup of the apply you are reverting, the `.bak-sync-YYYYMMDD` with that date. No backup with that date means that apply did not change the file (or created it), so leave the file alone: an older backup can be weeks old, and restoring it drops real config. Then apply with the new profile.

The merge only adds keys, so without the restore it does not remove what the other profile set. The check does not see all of it either: on a server it reports a leftover bypass mode, but not a leftover allow list, and no profile reports an rtk hook that should no longer be there (after a move to `server`, or `--rtk no`). Remove those by hand if you skip the restore.

## Keys that must be absent

The merge cannot take a key away, so keys to remove are listed in `settings.absent.txt` (every machine) and `settings.absent.server.txt`. One entry per line; `#` starts a comment line:

- `dotted.path`: the key must not exist, whatever its value.
- `dotted.path = <JSON value>`: only that value is forbidden.

A key that is present counts as drift, and `--apply` removes it after the usual backup. This covers `settings.json` keys only, not single list items or retired hooks. A key whose own name contains a dot cannot be listed.

## Model and effort pin

`/model` and `/effort` save the pick into `~/.claude/settings.json`, which changes every later session. `keep_global_model.py` puts `model`, `effortLevel` and `modelSettings.<id>.effortLevel` back to the values in `settings.baseline.json`, for every model listed there. It reads that file from the checkout in `~/.claude/sync-source`, so the values live in one place. Other keys and unlisted models are left alone.

It runs at session start and at every prompt. Claude Code reads the effort once, when a session starts, so a session that raised its level keeps it, and its next prompt repairs the file for the sessions after it.

To raise one session without touching the file, press `s` in the `/effort` slider or start it with `claude --effort <level>`.

Known gaps: a session opened after a raise was saved but before the raising session's next prompt starts at the raised level. A new model is pinned only once the baseline lists it. At session start the hooks run in parallel, so `sync_check.py` can report a drift that the pin has just repaired.

## Per-machine steps

Do these on the machine itself. Close running Claude and Codex sessions afterwards so new sessions load the new settings.

Existing workstations have no stored profile yet: pass `--profile workstation` on the first check and apply. Before applying, confirm that `codex debug models` lists `gpt-6.3-astra` with the effort `persistent`; update Codex if it does not.

### MacBook Pro (macOS)

```sh
cd ~/Documents/Project/orca-nagne-custom   # or wherever this repo is checked out
git pull
cp ~/.claude/settings.json ~/.claude/settings.json.bak-$(date +%Y%m%d)
cp ~/.codex/config.toml ~/.codex/config.toml.bak-$(date +%Y%m%d)
python3 sync/check.py --profile workstation  # read the drift first
python3 sync/check.py --apply --profile workstation; echo "exit=$?"
python3 -I ~/.claude/hooks/agent_guard.py --selftest
python3 -I -m json.tool ~/.claude/settings.json >/dev/null && echo json-ok
python3 -I -c "import tomllib,os;tomllib.load(open(os.path.expanduser('~/.codex/config.toml'),'rb'));print('toml-ok')"
```

Then start one new Claude session and one Codex worker and check that `cat .env` is denied, `ls` and `git status` run, and Codex writes to `~/Downloads` without asking.

### Work PC (Windows)

Run in Git Bash (Claude Code runs hooks through it, so `$HOME` in the hook commands resolves there). If `python3` is not on PATH, install Python 3.11+ from python.org or use `py -3` in the commands below and add a `python3` alias; the hook commands call `python3`.

```sh
cd ~/orca-nagne-custom
git pull
cp ~/.claude/settings.json ~/.claude/settings.json.bak-$(date +%Y%m%d)
cp ~/.codex/config.toml ~/.codex/config.toml.bak-$(date +%Y%m%d)
python3 sync/check.py --profile workstation
python3 sync/check.py --apply --profile workstation; echo "exit=$?"
python3 -I ~/.claude/hooks/agent_guard.py --selftest
```

On Windows, create `~/Downloads`, `~/Documents/Project` and `~/orca` first (`mkdir -p`) if they are missing; how Codex treats a missing writable root was not tested. `check.py` normalises CRLF, so `core.autocrlf=true` checkouts do not show as drift.

### Linux server

The repo is public, so the clone needs no login. `python3` may be 3.9 as long as a `python3.11` or newer is installed beside it.

```sh
git clone https://github.com/nagne-labs/orca-nagne-custom.git ~/src/orca-nagne-custom
cd ~/src/orca-nagne-custom
python3 sync/check.py --profile server                     # read the drift first, writes nothing
python3 sync/check.py --apply --profile server; echo "exit=$?"
python3 -I ~/.claude/hooks/agent_guard.py --selftest
python3 sync/check.py                                      # later checks need no flag
grep -c bypassPermissions ~/.claude/settings.json          # must print 0
```

Then start one new Claude session and check that `cat .env` is denied and `ls` runs. A later `git pull` in this checkout changes the code the hooks run, so read the diff first.

The undo below is only for a machine that had no hooks before its first apply. Never run it on a workstation: `settings.json` there registered the guard before the apply too, so moving `hooks/` away blocks every Bash call, and `agents/` holds files the sync does not own. Use [the workstation undo](#undo-an-apply-on-a-workstation) there.

To undo the first apply, in this order. Restoring `settings.json` first unregisters the guard; removing the guard's file first would block every Bash call. The steps are joined with `&&`, so a wrong date stops the block before anything moves. Set `d` to the date in the `.bak-sync-*` names of the first apply, and diff `settings.json` against its backup first, because later changes to it are lost. The files moved in the last step had no earlier version on the server.

```sh
d=YYYYMMDD
cp -p ~/.claude/settings.json.bak-sync-$d ~/.claude/settings.json &&
cp -p ~/.claude/CLAUDE.md.bak-sync-$d ~/.claude/CLAUDE.md &&
mkdir ~/.claude/sync-undone-$d &&
mv ~/.claude/hooks ~/.claude/agents ~/.claude/RTK.md ~/.claude/sync-source ~/.claude/sync-profile ~/.codex/AGENTS.md ~/.claude/sync-undone-$d/
```

Then start a new session.

### Undo an apply on a workstation

For macOS and for Git Bash on Windows. Set `d` to the date of the apply to undo, as in its `.bak-sync-*` names. Only the latest apply can be undone; the backups of a day hold the state before that day's first apply. Changes made to these files since then are lost, so diff `settings.json` and `config.toml` against their backups first. Close running Claude and Codex sessions, then paste this into a terminal:

```sh
d=YYYYMMDD
newest=$(find -L "$HOME/.claude" "$HOME/.codex" -maxdepth 2 -name '*.bak-sync-????????' 2>/dev/null | sed 's/.*-//' | sort | tail -n 1)
if [ "$d" = "$newest" ] && [ -f "$HOME/.claude/settings.json.bak-sync-$d" ]; then
  ok=yes
  for f in .claude/settings.json .claude/CLAUDE.md .claude/RTK.md \
    .claude/agents/Explore.md .claude/agents/runner.md \
    .claude/hooks/agent_guard.py .claude/hooks/context_budget.py \
    .claude/hooks/keep_global_model.py .claude/hooks/sync_check.py \
    .codex/AGENTS.md .codex/config.toml; do
    if [ -f "$HOME/$f.bak-sync-$d" ]; then
      cp -p "$HOME/$f.bak-sync-$d" "$HOME/$f" && echo "restored $f" || ok=no
    fi
  done
  if [ $ok = yes ]; then rm -f "$HOME/.claude/sync-profile"; else echo "not finished: fix the error above and run it again"; fi
else
  echo "nothing changed: settings.json has no backup dated $d, or that is not the newest backup date (${newest:-none})"
fi
```

It restores only files the sync installs, each from its backup of that date, and removes the stored profile once every copy worked. It changes nothing when `settings.json` has no backup of that date, or when any synced file has a newer backup: that date then belongs to an older apply, and its backups would drop config added since. If the date is the newest one and that apply only left `settings.json` as it was, copy the files that do have a backup of that date back by hand and delete `~/.claude/sync-profile`.

What it does not do:

- A file without a backup of that date is left alone. Either that apply did not change it, or it created it. Created files stay, and an unregistered hook file does nothing.
- Hook files are never removed, so no hook in `settings.json` loses its file.
- Skills that the apply archived stay in `~/.claude/skills-archive/unity/`, and `~/.claude/sync-source` keeps its value.

After the undo, `sync_check.py`, if the restored `settings.json` registers it, prints "no profile stored" at every session start until the next `--apply --profile workstation`.

## What the baseline sets

- `permissions.deny`: reads of `~/.ssh/**`, `~/.codex/auth.json`, `~/.claude/.credentials*`, any `.env` / `.env.*`; edits of `.env` / `.env.*`; Bash force push and `git reset --hard`. Deny rules hold in every permission mode, including bypass ([permissions](https://code.claude.com/docs/en/permissions)). `agent_guard.py` covers the shell forms deny rules miss (`git -C`, `sh -c`, subshells, `find -delete`, redirects).
- `fastMode: false`: on subscription plans fast mode is billed only from usage credits, even with plan usage left ([fast mode](https://code.claude.com/docs/en/fast-mode)).
- Workstations only: Codex `approval_policy = "never"`, `sandbox_mode = "workspace-write"`, network on, writable roots `~/Downloads`, `~/orca`, `~/Documents/Project` ([Codex config reference](https://learn.chatgpt.com/docs/config-file/config-reference)). Orca's structured Codex workers start their threads with `danger-full-access`, so the sandbox applies to direct `codex` use, not to those workers.
