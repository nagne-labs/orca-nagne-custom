#!/usr/bin/env python3
"""Global Claude Code hook (SessionStart and UserPromptSubmit): put the owner's default
model and effort levels back when ~/.claude/settings.json drifted from the sync baseline.

/model and /effort save the pick into ~/.claude/settings.json, which changes every later
session on this machine. The owner's rule: a raise lasts for one session. Claude Code reads
these keys once, at session start, so SessionStart alone repairs the file too late for the
session it runs in; UserPromptSubmit repairs it at the next prompt of the session that saved
the pick, and that session keeps its level.

The values live only in sync/claude/settings.baseline.json of the checkout named in
~/.claude/sync-source. Silent when nothing drifted; exits 0 and writes nothing when a file is
missing or unreadable (sync_check.py reports a missing pointer). Runs on Python 3.9+.
"""

from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile

CLAUDE = os.path.join(os.path.expanduser("~"), ".claude")
SETTINGS = os.path.join(CLAUDE, "settings.json")


def _load(path: str) -> dict:
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict):
        raise ValueError(f"{path}: not an object")
    return data


def restore(base: dict, data: dict) -> list[str]:
    """Set the baseline model and effort levels in ``data``; return what changed."""

    changes = []

    def put(target: dict, key: str, want: str, label: str) -> None:
        if target.get(key) != want:
            changes.append(f"{label} {target.get(key)!r} -> {want!r}")
            target[key] = want

    for key in ("model", "effortLevel"):
        if key in base:
            put(data, key, base[key], key)
    for name, entry in base.get("modelSettings", {}).items():
        if "effortLevel" in entry:
            local = data.setdefault("modelSettings", {}).setdefault(name, {})
            put(local, "effortLevel", entry["effortLevel"], f"{name} effort")
    return changes


def main() -> int:
    tmp = None
    try:
        with open(os.path.join(CLAUDE, "sync-source"), encoding="utf-8") as f:
            repo = f.read().strip()
        if not os.path.isabs(repo):  # damaged: a relative path would read the current project's files
            return 0
        base = _load(os.path.join(repo, "sync", "claude", "settings.baseline.json"))
        data = _load(SETTINGS)
        changes = restore(base, data)
        if not changes:
            return 0
        target = os.path.realpath(SETTINGS)  # keep a symlink into a dotfiles repo
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(target), prefix=".settings.", suffix=".tmp")
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
        shutil.copymode(target, tmp)
        os.replace(tmp, target)
    except (OSError, ValueError, TypeError, AttributeError):
        if tmp and os.path.exists(tmp):
            os.unlink(tmp)
        return 0
    msg = (
        f"Global defaults restored in ~/.claude/settings.json: {', '.join(changes)}. "
        "A running session keeps the model and effort it has now. To change one session only, "
        "press s in the /model picker or the /effort slider; for one project, set \"model\" in "
        "its .claude/settings.local.json."
    )
    print(json.dumps({"systemMessage": msg}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
