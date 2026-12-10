# Global config sync

One baseline for the owner's global Claude Code and Codex config on every machine (home Mac mini, MacBook Pro, work Windows PC). `check.py` compares a machine against this folder and, with `--apply`, merges the baseline in. Standard library only, Python 3.11+.

| In this folder | On the machine | How it syncs |
| --- | --- | --- |
| `claude/CLAUDE.md`, `claude/RTK.md` | `~/.claude/` | whole file (SHA-256, CRLF-insensitive) |
| `claude/hooks/*.py` | `~/.claude/hooks/` | whole file |
| `claude/agents/{Explore,runner}.md` | `~/.claude/agents/` | whole file |
| `codex/AGENTS.md` | `~/.codex/AGENTS.md` | whole file |
| `claude/skills-archived.txt` | `~/.claude/skills/` | listed skills must be absent; `--apply` moves them to `~/.claude/skills-archive/unity/` |
| `claude/settings.baseline.json` | `~/.claude/settings.json` | baseline keys only |
| `claude/settings.rtk.json` | `~/.claude/settings.json` | baseline keys, only on machines with rtk installed (`which rtk`, `/opt/homebrew/bin`, `/usr/local/bin`, `~/.cargo/bin`, `~/.local/bin`); `--rtk yes/no` forces it |
| `codex/config.baseline.toml` | `~/.codex/config.toml` | baseline keys only |

Key-level rules: objects compare recursively, scalars must be equal, lists must contain every baseline item (machine extras stay), and each owner hook (`agent_guard`, `keep_global_model`, `context_budget`, `sync_check`) must exist under its event with the same matcher and fields. `--apply` never rewrites `settings.json` or `config.toml` wholesale, so Orca's hooks, absolute paths, `[projects.*]`, `[hooks.state]` and every other key stay as they are. A `~/` at the start of a Codex `writable_roots` entry expands to the machine's home directory.

Never synced: `~/.claude.json`, `.credentials*`, `~/.codex/auth.json`, `projects/`, sessions and history, Codex `[projects.*]` trust, `[hooks.state]`, `rules/default.rules`, and the Orca-managed Codex homes under `orca/codex-accounts/` (Orca copies `~/.codex/config.toml` keys into them when it starts Codex).

## Use

```sh
python3 sync/check.py            # list drift, exit 1 when anything differs
python3 sync/check.py --apply    # back up, merge, re-check (exit 0 when in sync)
python3 -I sync/test_check.py    # tests
```

`--apply` saves `<file>.bak-sync-YYYYMMDD` before it overwrites anything and records this checkout in `~/.claude/sync-source`. The `sync_check.py` SessionStart hook then runs `check.py --quiet` from that checkout and prints one warning line when the machine drifts. It never blocks a session. Run `--apply` from a stable checkout (not a disposable worktree) so the pointer stays valid.

To change the baseline, edit the files here, commit, then run `--apply` on each machine. A file edited on a machine shows as drift until it is copied back here or overwritten by `--apply`.

## Per-machine steps

Do these on the machine itself. Close running Claude and Codex sessions afterwards so new sessions load the new settings.

### MacBook Pro (macOS)

```sh
cd ~/Documents/Project/orca-nagne-custom   # or wherever this repo is checked out
git pull
cp ~/.claude/settings.json ~/.claude/settings.json.bak-$(date +%Y%m%d)
cp ~/.codex/config.toml ~/.codex/config.toml.bak-$(date +%Y%m%d)
python3 sync/check.py                       # read the drift first
python3 sync/check.py --apply; echo "exit=$?"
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
python3 sync/check.py
python3 sync/check.py --apply; echo "exit=$?"
python3 -I ~/.claude/hooks/agent_guard.py --selftest
```

On Windows, create `~/Downloads`, `~/Documents/Project` and `~/orca` first (`mkdir -p`) if they are missing; how Codex treats a missing writable root was not tested. `check.py` normalises CRLF, so `core.autocrlf=true` checkouts do not show as drift.

## What the baseline sets

- `permissions.deny`: reads of `~/.ssh/**`, `~/.codex/auth.json`, `~/.claude/.credentials*`, any `.env` / `.env.*`; edits of `.env` / `.env.*`; Bash force push and `git reset --hard`. Deny rules hold in every permission mode, including bypass ([permissions](https://code.claude.com/docs/en/permissions)). `agent_guard.py` covers the shell forms deny rules miss (`git -C`, `sh -c`, subshells, `find -delete`, redirects).
- `fastMode: false`: on subscription plans fast mode is billed only from usage credits, even with plan usage left ([fast mode](https://code.claude.com/docs/en/fast-mode)).
- Codex `approval_policy = "never"`, `sandbox_mode = "workspace-write"`, network on, writable roots `~/Downloads`, `~/orca`, `~/Documents/Project` ([Codex config reference](https://learn.chatgpt.com/docs/config-file/config-reference)). Orca's structured Codex workers start their threads with `danger-full-access`, so the sandbox applies to direct `codex` use, not to those workers.
