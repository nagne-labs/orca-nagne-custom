#!/usr/bin/env python3
"""Global Claude Code SessionStart hook: warn when this machine's owner config drifts
from the orca-nagne-custom sync baseline. Never blocks and never edits anything.

``sync/check.py --apply`` writes the checkout path to ``~/.claude/sync-source``; this
shim runs ``check.py --quiet`` from there and prints its warning line, if any.
"""

from __future__ import annotations

import os
import subprocess
import sys

POINTER = os.path.join(os.path.expanduser("~"), ".claude", "sync-source")


def main() -> int:
    # check.py's error text may hold characters a Windows console code page cannot print.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    try:
        with open(POINTER, encoding="utf-8") as f:
            repo = f.read().strip()
    except (OSError, ValueError):
        repo = ""
    if not os.path.isabs(repo):  # a relative path would run the current project's sync/check.py
        print("[sync-check] ~/.claude/sync-source missing or damaged; run python3 <orca-nagne-custom>/sync/check.py --apply once.")
        return 0
    script = os.path.join(repo, "sync", "check.py")
    if not os.path.isfile(script):
        print(f"[sync-check] {script} not found; re-run check.py --apply from the current checkout.")
        return 0
    try:
        out = subprocess.run([sys.executable, "-I", script, "--quiet"], capture_output=True, timeout=10,
                             encoding="utf-8", errors="replace")
    except Exception as e:
        print(f"[sync-check] could not run {script}: {e.__class__.__name__}")
        return 0
    if out.stdout.strip():
        print(out.stdout.strip())
    elif out.returncode:
        reason = (out.stderr.strip().splitlines() or ["no output"])[-1]
        print(f"[sync-check] {script} failed (exit {out.returncode}): {reason}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
