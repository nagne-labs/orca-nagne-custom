#!/usr/bin/env python3
"""Check (and with --apply, merge) the owner's global Claude Code and Codex config
against the baseline in this folder. Standard library only; Python 3.11+ (on an older
python3, such as the 3.9 of a Linux server, it re-runs itself under a newer python3.N).

  python3 sync/check.py                      # report drift, exit 1 when anything differs
  python3 sync/check.py --quiet              # one warning line on drift (SessionStart hook)
  python3 sync/check.py --apply              # copy files, merge baseline keys, then re-check
  python3 sync/check.py --apply --profile P  # first apply on a machine: also store its profile

Exit codes: 0 in sync, 1 drift, 2 refused (one ``[sync-check]`` line says why; nothing written).

A profile (``PROFILES``) says what a kind of machine gets: ``workstation`` or ``server``.
--apply stores it in ``~/.claude/sync-profile``; it is never guessed.
Skills listed in ``claude/skills-archived.txt`` must not be in ``~/.claude/skills/``;
--apply moves them to ``~/.claude/skills-archive/unity/`` (never deletes).
Whole files (CLAUDE.md, RTK.md, hooks/*.py, agents, codex/AGENTS.md) must match by
SHA-256 after CRLF->LF normalisation. ``claude/settings.baseline.json`` (every machine),
``claude/settings.workstation.json`` and ``codex/config.baseline.toml`` (workstations) are
key-level baselines: dicts compare recursively, scalars must be equal, lists must contain
every baseline item (local extras are kept), and each baseline hook must exist under its
event with the same matcher and fields.
Keys listed in ``claude/settings.absent*.txt`` must not be in settings.json; --apply removes them.
On workstations with rtk installed (``--rtk auto``, the default; ``yes``/``no`` force it)
``claude/settings.rtk.json`` (the rtk PreToolUse hook) joins the settings baseline and
``claude/RTK.md`` is installed; every other machine gets ``claude/RTK.no-rtk.md`` as RTK.md.
--apply never replaces settings.json or config.toml wholesale: Orca's hooks, absolute
paths and every key outside the baseline are preserved. Files it overwrites get a
``.bak-sync-YYYYMMDD`` copy first. It never reads credential files.
"""

from __future__ import annotations

import argparse
import datetime as _dt
import difflib
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path

if sys.version_info < (3, 11):  # no tomllib; everything above and this block must run on 3.9
    if __name__ != "__main__":
        raise ImportError("sync/check.py needs Python 3.11+")
    # Not on Windows: os.execv there detaches from the caller and loses the exit code.
    _newer = [shutil.which(f"python3.{minor}") for minor in range(11, 30)] if os.name == "posix" else []
    for _exe in filter(None, _newer):
        os.execv(_exe, [_exe, "-I", os.path.abspath(__file__), *sys.argv[1:]])
    print(f"[sync-check] check.py needs Python 3.11+; found only {sys.version.split()[0]}")
    sys.exit(2)

import tomllib

SYNC = Path(__file__).resolve().parent
REPO = SYNC.parent

# What each kind of machine gets. "settings" files are merged in order; "codex" None
# means config.toml is neither read nor written; "rtk" False never installs the rtk hook.
PROFILES = {
    "workstation": {
        "settings": ("settings.baseline.json", "settings.workstation.json"),
        "codex": "config.baseline.toml",
        "absent": ("settings.absent.txt",),
        "rtk": True,
    },
    "server": {
        "settings": ("settings.baseline.json",),
        "codex": None,
        "absent": ("settings.absent.txt", "settings.absent.server.txt"),
        "rtk": False,
    },
}


class Refused(Exception):
    """Nothing was written; the message says what to do."""


def files(rtk: bool) -> list[tuple[str, str, str]]:
    """(path under sync/, home kind, path under that home)"""

    return [
        ("claude/CLAUDE.md", "claude", "CLAUDE.md"),
        ("claude/RTK.md" if rtk else "claude/RTK.no-rtk.md", "claude", "RTK.md"),
        ("claude/agents/Explore.md", "claude", "agents/Explore.md"),
        ("claude/agents/runner.md", "claude", "agents/runner.md"),
        ("codex/AGENTS.md", "codex", "AGENTS.md"),
    ] + [(f"claude/hooks/{p.name}", "claude", f"hooks/{p.name}") for p in sorted((SYNC / "claude" / "hooks").glob("*.py"))]


def _norm(data: bytes) -> bytes:
    return data.replace(b"\r\n", b"\n")


def _sha(path: Path) -> str | None:
    try:
        return hashlib.sha256(_norm(path.read_bytes())).hexdigest()
    except OSError:
        return None


def _expand(value):
    """Expand a leading ~/ in baseline strings to this machine's home."""

    if isinstance(value, str) and value.startswith("~/"):
        return str(Path.home().joinpath(*value[2:].split("/")))
    if isinstance(value, list):
        return [_expand(v) for v in value]
    if isinstance(value, dict):
        return {k: _expand(v) for k, v in value.items()}
    return value


RTK_BINARIES = ("/opt/homebrew/bin/rtk", "/usr/local/bin/rtk", "~/.cargo/bin/rtk", "~/.local/bin/rtk",
                "~/.cargo/bin/rtk.exe", "~/.local/bin/rtk.exe")


def rtk_installed() -> bool:
    """True when an rtk binary exists. Checks fixed install paths too, because the
    SessionStart hook may run with a PATH that lacks Homebrew or Cargo."""

    if shutil.which("rtk"):
        return True
    return any(Path(_expand(p)).is_file() for p in RTK_BINARIES)


def settings_baseline(profile: str, rtk: bool) -> dict:
    base: dict = {}
    for name in PROFILES[profile]["settings"] + (("settings.rtk.json",) if rtk else ()):
        base = merge_keys(json.loads((SYNC / "claude" / name).read_text(encoding="utf-8")), base)
    return base


def codex_baseline(profile: str) -> dict | None:
    name = PROFILES[profile]["codex"]
    return _expand(tomllib.loads((SYNC / "codex" / name).read_text(encoding="utf-8"))) if name else None


# ---------- keys that must be absent ----------

def _lines(name: str) -> list[str]:
    text = (SYNC / "claude" / name).read_text(encoding="utf-8")
    return [n.strip() for n in text.splitlines() if n.strip() and not n.startswith("#")]


def absent_keys(profile: str, local) -> list[str]:
    """Dotted paths present in ``local`` that this profile forbids. A line is ``path``
    (any value) or ``path = <JSON>`` (only that value)."""

    found = []
    for name in PROFILES[profile]["absent"]:
        for line in _lines(name):
            path, _, value = (part.strip() for part in line.partition("="))
            node = local
            for key in path.split("."):
                if not isinstance(node, dict) or key not in node:
                    break
                node = node[key]
            else:
                if not value or node == json.loads(value):
                    found.append(path)
    return found


def remove_keys(paths: list[str], data: dict) -> dict:
    data = json.loads(json.dumps(data))
    for path in paths:
        *parents, last = path.split(".")
        node = data
        for key in parents:
            node = node[key]
        del node[last]
    return data


# ---------- key-level comparison ----------

def _same_matcher(group: dict, matcher) -> bool:
    return group.get("matcher") == matcher


def _hook_diffs(base_hooks: dict, local_hooks) -> list[str]:
    out: list[str] = []
    local_hooks = local_hooks if isinstance(local_hooks, dict) else {}
    for event, groups in base_hooks.items():
        for group in groups:
            for hook in group["hooks"]:
                found = None
                for lg in local_hooks.get(event, []) or []:
                    if not _same_matcher(lg, group.get("matcher")):
                        continue
                    for lh in lg.get("hooks", []) or []:
                        if lh.get("command") == hook["command"]:
                            found = lh
                if found is None:
                    out.append(f"hooks.{event}: missing {hook['command']}")
                elif any(found.get(k) != v for k, v in hook.items()):
                    out.append(f"hooks.{event}: {hook['command']} has {json.dumps(found)} want {json.dumps(hook)}")
    return out


def diff_keys(base, local, path: str = "") -> list[str]:
    out: list[str] = []
    if path == "hooks":
        return _hook_diffs(base, local)
    if isinstance(base, dict):
        if not isinstance(local, dict):
            return [f"{path or '<root>'}: want a table/object, have {type(local).__name__}"]
        for k, v in base.items():
            sub = f"{path}.{k}" if path else k
            if k not in local:
                out.append(f"{sub}: missing (want {json.dumps(v, ensure_ascii=False)})")
            else:
                out.extend(diff_keys(v, local[k], sub))
        return out
    if isinstance(base, list):
        if not isinstance(local, list):
            return [f"{path}: want a list, have {json.dumps(local, ensure_ascii=False)}"]
        missing = [v for v in base if v not in local]
        return [f"{path}: missing items {json.dumps(missing, ensure_ascii=False)}"] if missing else []
    if base != local:
        return [f"{path}: have {json.dumps(local, ensure_ascii=False)} want {json.dumps(base, ensure_ascii=False)}"]
    return []


def merge_keys(base, local, path: str = ""):
    if path == "hooks":
        return _merge_hooks(base, local if isinstance(local, dict) else {})
    if isinstance(base, dict):
        merged = dict(local) if isinstance(local, dict) else {}
        for k, v in base.items():
            sub = f"{path}.{k}" if path else k
            merged[k] = merge_keys(v, merged.get(k), sub) if k in merged else v
        return merged
    if isinstance(base, list):
        merged = list(local) if isinstance(local, list) else []
        return merged + [v for v in base if v not in merged]
    return base


def _merge_hooks(base_hooks: dict, local_hooks: dict) -> dict:
    merged = json.loads(json.dumps(local_hooks))
    for event, groups in base_hooks.items():
        target = merged.setdefault(event, [])
        for group in groups:
            for hook in group["hooks"]:
                placed = False
                for lg in target:
                    if not _same_matcher(lg, group.get("matcher")):
                        continue
                    for lh in lg.get("hooks", []) or []:
                        if lh.get("command") == hook["command"]:
                            lh.update(hook)
                            placed = True
                if not placed:
                    new = {k: v for k, v in group.items() if k != "hooks"}
                    new["hooks"] = [dict(hook)]
                    target.append(new)
    return merged


# ---------- TOML writing (only the shapes the baseline uses) ----------

def _toml_value(v) -> str:
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, str):
        return json.dumps(v, ensure_ascii=False)
    if isinstance(v, list):
        return "[" + ", ".join(_toml_value(x) for x in v) + "]"
    raise TypeError(f"unsupported TOML value {v!r}")


HEADER = re.compile(r"^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*(#.*)?$")


def _key_of(line: str) -> str | None:
    m = re.match(r'^\s*("(?:[^"\\]|\\.)*"|[A-Za-z0-9_-]+)\s*=', line)
    if not m:
        return None
    k = m.group(1)
    return json.loads(k) if k.startswith('"') else k


def toml_upsert(text: str, table: str | None, key: str, value) -> str:
    """Set ``key`` in ``table`` (None = root) to ``value``, keeping everything else."""

    lines = text.split("\n")
    line = f"{key} = {_toml_value(value)}"
    current: str | None = None
    start = 0 if table is None else None
    end = None
    for i, raw in enumerate(lines):
        m = HEADER.match(raw)
        if m:
            if current == table and start is not None and end is None:
                end = i
            current = m.group(1).strip()
            if current == table and start is None:
                start = i + 1
            continue
        if current == table and _key_of(raw) == key:
            lines[i] = line
            return "\n".join(lines)
    if start is None:
        body = "\n".join(lines).rstrip("\n")
        return body + f"\n\n[{table}]\n{line}\n"
    if end is None:
        end = len(lines) if current == table else start
    # insert after the last key line of the table (before trailing blank lines)
    j = end
    while j > start and not lines[j - 1].strip():
        j -= 1
    lines.insert(j, line)
    return "\n".join(lines)


def _flatten(base: dict) -> list[tuple[str | None, str, object]]:
    items: list[tuple[str | None, str, object]] = []
    for k, v in base.items():
        if isinstance(v, dict):
            items.extend((k, sk, sv) for sk, sv in v.items())
        else:
            items.append((None, k, v))
    return items


# ---------- main ----------

def _homes(args) -> dict[str, Path]:
    return {
        "claude": Path(args.claude_home) if args.claude_home else Path.home() / ".claude",
        "codex": Path(args.codex_home) if args.codex_home else Path.home() / ".codex",
    }


def _command() -> str:
    """This script as a command to paste; Git Bash drops unquoted backslashes."""

    return f'python3 "{(SYNC / "check.py").as_posix()}"'


def resolve_profile(claude_home: Path, flag: str | None) -> str:
    path = claude_home / "sync-profile"
    try:
        stored = path.read_text(encoding="utf-8", errors="replace").strip()
    except FileNotFoundError:
        stored = None
    names = "|".join(PROFILES)
    if stored is None and flag is None:
        raise Refused(f"no profile stored for this machine; add {' or '.join(PROFILES)} to: {_command()} --apply --profile")
    if stored is not None and stored not in PROFILES:
        raise Refused(f"{path} holds {stored!r}; expected {names}")
    if stored and flag and stored != flag:
        raise Refused(f"this machine is stored as {stored!r} in {path}, not {flag!r}; see 'Profiles' in sync/README.md")
    return stored or flag


def check(homes: dict[str, Path], verbose: bool, profile: str, rtk: bool) -> list[str]:
    problems: list[str] = []
    for name in _lines("skills-archived.txt"):
        if (homes["claude"] / "skills" / name).exists():
            problems.append(f"skill {homes['claude'] / 'skills' / name}: should be archived in skills-archive/unity/")
    for rel, kind, target in files(rtk):
        src, dst = SYNC / rel, homes[kind] / target
        if _sha(src) != _sha(dst):
            problems.append(f"file {dst}: differs from sync/{rel}" if dst.exists() else f"file {dst}: missing")
            if verbose and dst.exists():
                a = _norm(dst.read_bytes()).decode("utf-8", "replace").splitlines()
                b = _norm(src.read_bytes()).decode("utf-8", "replace").splitlines()
                diff = list(difflib.unified_diff(a, b, str(dst), f"sync/{rel}", lineterm="", n=1))
                problems.extend("    " + d for d in diff[:40])
    settings = homes["claude"] / "settings.json"
    base = settings_baseline(profile, rtk)
    try:
        local = json.loads(settings.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        problems.append(f"{settings}: unreadable ({e.__class__.__name__})")
    else:
        problems.extend(f"{settings}: {d}" for d in diff_keys(base, local))
        problems.extend(f"{settings}: {path}: must be absent" for path in absent_keys(profile, local))
    tbase = codex_baseline(profile)
    if tbase is None:
        return problems
    config = homes["codex"] / "config.toml"
    try:
        tlocal = tomllib.loads(config.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        problems.append(f"{config}: unreadable ({e.__class__.__name__})")
    else:
        problems.extend(f"{config}: {d}" for d in diff_keys(tbase, tlocal))
    return problems


def _backup(path: Path) -> None:
    if path.exists():
        stamp = _dt.date.today().strftime("%Y%m%d")
        bak = path.with_name(f"{path.name}.bak-sync-{stamp}")
        if not bak.exists():
            shutil.copy2(path, bak)


def _atomic_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    if path.exists():
        shutil.copymode(path, tmp)
    os.replace(tmp, path)


def apply(homes: dict[str, Path], profile: str, rtk: bool) -> None:
    # Work out every key-level change first: a broken local file must stop the run before any write.
    settings = homes["claude"] / "settings.json"
    config = homes["codex"] / "config.toml"
    base, tbase = settings_baseline(profile, rtk), codex_baseline(profile)
    settings_text = config_text = None
    try:
        local = json.loads(settings.read_text(encoding="utf-8")) if settings.exists() else {}
        if not isinstance(local, dict):
            raise ValueError("not a JSON object")
        if diff_keys(base, local) or absent_keys(profile, local):
            merged = merge_keys(base, local)
            merged = remove_keys(absent_keys(profile, merged), merged)
            settings_text = json.dumps(merged, indent=2, ensure_ascii=False) + "\n"
            settings_text.encode("utf-8")  # a lone surrogate would fail in the middle of the writes
    except (OSError, ValueError, TypeError, AttributeError) as e:  # unreadable, invalid, or a hooks shape we cannot edit
        raise Refused(f"{settings} cannot be merged ({e}); fix it first, nothing was written")
    if tbase is not None:
        try:
            text = config.read_text(encoding="utf-8") if config.exists() else ""
            tlocal = tomllib.loads(text)
            if diff_keys(tbase, tlocal):
                for table, key, value in _flatten(tbase):
                    have = (tlocal.get(table, {}) if table else tlocal).get(key)
                    if isinstance(value, list) and isinstance(have, list):
                        value = have + [v for v in value if v not in have]
                    if have != value:
                        text = toml_upsert(text, table, key, value)
                # toml_upsert works on lines, so a `key =` line inside a multi-line string fools it.
                if tomllib.loads(text) != merge_keys(tbase, tlocal):
                    raise ValueError("editing it by line would not give the baseline values")
                config_text = text
        except (OSError, ValueError, TypeError, AttributeError) as e:  # unreadable, invalid, or a shape toml_upsert cannot edit
            raise Refused(f"{config} cannot be merged ({e}); fix it first, nothing was written")

    # Profile first, so an interrupted run is re-checked with the right one. Hook files
    # before settings.json, because a registered agent_guard.py that is missing blocks Bash.
    _atomic_write(homes["claude"] / "sync-profile", profile + "\n")
    archive = homes["claude"] / "skills-archive" / "unity"
    for name in _lines("skills-archived.txt"):
        src = homes["claude"] / "skills" / name
        if src.exists() and not (archive / name).exists():
            archive.mkdir(parents=True, exist_ok=True)
            shutil.move(str(src), str(archive / name))
    for rel, kind, target in files(rtk):
        src, dst = SYNC / rel, homes[kind] / target
        if _sha(src) != _sha(dst):
            _backup(dst)
            _atomic_write(dst, _norm(src.read_bytes()).decode("utf-8"))
    for path, text in ((settings, settings_text), (config, config_text)):
        if text is not None:
            _backup(path)
            _atomic_write(Path(os.path.realpath(path)), text)  # keep a symlink into a dotfiles repo
    _atomic_write(homes["claude"] / "sync-source", str(REPO) + "\n")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--quiet", action="store_true")
    ap.add_argument("--claude-home")
    ap.add_argument("--codex-home")
    ap.add_argument("--rtk", choices=("auto", "yes", "no"), default="auto",
                    help="require the rtk hook: auto = only when rtk is installed")
    ap.add_argument("--profile", choices=tuple(PROFILES),
                    help="kind of machine; needed until --apply has stored it in ~/.claude/sync-profile")
    args = ap.parse_args(argv)
    homes = _homes(args)
    try:
        profile = resolve_profile(homes["claude"], args.profile)
        rtk = PROFILES[profile]["rtk"] and (rtk_installed() if args.rtk == "auto" else args.rtk == "yes")
        if args.apply:
            apply(homes, profile, rtk)
    except Refused as e:
        print(f"[sync-check] {e}")
        return 2
    problems = check(homes, verbose=not args.quiet, profile=profile, rtk=rtk)
    if not problems:
        if not args.quiet:
            print("sync check: ok")
        return 0
    if args.quiet:
        n = sum(1 for p in problems if not p.startswith("    "))
        print(f"[sync-check] {n} owner config item(s) differ from {SYNC}; run {_command()} for details.")
    else:
        print("\n".join(problems))
    return 1


if __name__ == "__main__":
    # Diffs carry non-ASCII text; a Windows console/pipe defaults to cp949/cp1252.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
