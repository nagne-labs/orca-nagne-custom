#!/usr/bin/env python3
"""Check (and with --apply, merge) the owner's global Claude Code and Codex config
against the baseline in this folder. Standard library only; Python 3.11+.

  python3 sync/check.py            # report drift, exit 1 when anything differs
  python3 sync/check.py --quiet    # one warning line on drift (SessionStart hook)
  python3 sync/check.py --apply    # copy files, merge baseline keys, then re-check

Skills listed in ``claude/skills-archived.txt`` must not be in ``~/.claude/skills/``;
--apply moves them to ``~/.claude/skills-archive/unity/`` (never deletes).
Whole files (CLAUDE.md, RTK.md, hooks/*.py, agents, codex/AGENTS.md) must match by
SHA-256 after CRLF->LF normalisation. ``claude/settings.baseline.json`` and
``codex/config.baseline.toml`` are key-level baselines: dicts compare recursively,
scalars must be equal, lists must contain every baseline item (local extras are kept),
and each baseline hook must exist under its event with the same matcher and fields.
``claude/settings.rtk.json`` (the rtk PreToolUse hook) joins the settings baseline only
on machines where rtk is installed (``--rtk auto``, the default; ``yes``/``no`` force it).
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
import tomllib
from pathlib import Path

SYNC = Path(__file__).resolve().parent
REPO = SYNC.parent

# (path under sync/, home kind, path under that home)
FILES = [
    ("claude/CLAUDE.md", "claude", "CLAUDE.md"),
    ("claude/RTK.md", "claude", "RTK.md"),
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


RTK_BINARIES = ("/opt/homebrew/bin/rtk", "/usr/local/bin/rtk", "~/.cargo/bin/rtk", "~/.local/bin/rtk")


def rtk_installed() -> bool:
    """True when an rtk binary exists. Checks fixed install paths too, because the
    SessionStart hook may run with a PATH that lacks Homebrew or Cargo."""

    if shutil.which("rtk"):
        return True
    return any(Path(_expand(p)).is_file() for p in RTK_BINARIES)


def settings_baseline(rtk: bool) -> dict:
    base = json.loads((SYNC / "claude" / "settings.baseline.json").read_text(encoding="utf-8"))
    if rtk:
        extra = json.loads((SYNC / "claude" / "settings.rtk.json").read_text(encoding="utf-8"))
        base = merge_keys(extra, base)
    return base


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


ARCHIVED = SYNC / "claude" / "skills-archived.txt"


def _archived_names() -> list[str]:
    return [n.strip() for n in ARCHIVED.read_text(encoding="utf-8").splitlines() if n.strip() and not n.startswith("#")]


def check(homes: dict[str, Path], verbose: bool, rtk: bool = False) -> list[str]:
    problems: list[str] = []
    for name in _archived_names():
        if (homes["claude"] / "skills" / name).exists():
            problems.append(f"skill {homes['claude'] / 'skills' / name}: should be archived in skills-archive/unity/")
    for rel, kind, target in FILES:
        src, dst = SYNC / rel, homes[kind] / target
        if _sha(src) != _sha(dst):
            problems.append(f"file {dst}: differs from sync/{rel}" if dst.exists() else f"file {dst}: missing")
            if verbose and dst.exists():
                a = _norm(dst.read_bytes()).decode("utf-8", "replace").splitlines()
                b = _norm(src.read_bytes()).decode("utf-8", "replace").splitlines()
                diff = list(difflib.unified_diff(a, b, str(dst), f"sync/{rel}", lineterm="", n=1))
                problems.extend("    " + d for d in diff[:40])
    settings = homes["claude"] / "settings.json"
    base = settings_baseline(rtk)
    try:
        local = json.loads(settings.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        problems.append(f"{settings}: unreadable ({e.__class__.__name__})")
    else:
        problems.extend(f"{settings}: {d}" for d in diff_keys(base, local))
    config = homes["codex"] / "config.toml"
    tbase = _expand(tomllib.loads((SYNC / "codex" / "config.baseline.toml").read_text(encoding="utf-8")))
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


def apply(homes: dict[str, Path], rtk: bool = False) -> None:
    archive = homes["claude"] / "skills-archive" / "unity"
    for name in _archived_names():
        src = homes["claude"] / "skills" / name
        if src.exists() and not (archive / name).exists():
            archive.mkdir(parents=True, exist_ok=True)
            shutil.move(str(src), str(archive / name))
    for rel, kind, target in FILES:
        src, dst = SYNC / rel, homes[kind] / target
        if _sha(src) != _sha(dst):
            _backup(dst)
            _atomic_write(dst, _norm(src.read_bytes()).decode("utf-8"))
    settings = homes["claude"] / "settings.json"
    base = settings_baseline(rtk)
    local = json.loads(settings.read_text(encoding="utf-8")) if settings.exists() else {}
    if diff_keys(base, local):
        merged = merge_keys(base, local)
        text = json.dumps(merged, indent=2, ensure_ascii=False) + "\n"
        json.loads(text)
        _backup(settings)
        _atomic_write(settings, text)
    config = homes["codex"] / "config.toml"
    tbase = _expand(tomllib.loads((SYNC / "codex" / "config.baseline.toml").read_text(encoding="utf-8")))
    text = config.read_text(encoding="utf-8") if config.exists() else ""
    tlocal = tomllib.loads(text)
    if diff_keys(tbase, tlocal):
        for table, key, value in _flatten(tbase):
            have = (tlocal.get(table, {}) if table else tlocal).get(key)
            if isinstance(value, list) and isinstance(have, list):
                value = have + [v for v in value if v not in have]
            if have != value:
                text = toml_upsert(text, table, key, value)
        tomllib.loads(text)  # refuse to write invalid TOML
        _backup(config)
        _atomic_write(config, text)
    pointer = homes["claude"] / "sync-source"
    _atomic_write(pointer, str(REPO) + "\n")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--quiet", action="store_true")
    ap.add_argument("--claude-home")
    ap.add_argument("--codex-home")
    ap.add_argument("--rtk", choices=("auto", "yes", "no"), default="auto",
                    help="require the rtk hook: auto = only when rtk is installed")
    args = ap.parse_args(argv)
    homes = _homes(args)
    rtk = rtk_installed() if args.rtk == "auto" else args.rtk == "yes"
    if args.apply:
        apply(homes, rtk)
    problems = check(homes, verbose=not args.quiet, rtk=rtk)
    if not problems:
        if not args.quiet:
            print("sync check: ok")
        return 0
    if args.quiet:
        n = sum(1 for p in problems if not p.startswith("    "))
        print(f"[sync-check] {n} owner config item(s) differ from {SYNC}; run python3 {SYNC / 'check.py'} for details.")
    else:
        print("\n".join(problems))
    return 1


if __name__ == "__main__":
    # Diffs carry non-ASCII text; a Windows console/pipe defaults to cp949/cp1252.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
