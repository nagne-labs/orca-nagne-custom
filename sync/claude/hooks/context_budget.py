#!/usr/bin/env python3
"""Global Claude Code SessionStart hook: warn when a project's auto-loaded context breaks
the global CLAUDE.md rules. Prints nothing when everything is fine.

Checks (deterministic, read-only):
  1. Budget: CLAUDE.md + its ``@`` imports (recursive) + AGENTS.md when present
     (every project CLAUDE.md here says "read AGENTS.md first") must stay <= 300 lines.
  2. Language: those files should be English; warn when > 25% of non-empty lines
     contain Hangul (Korean trigger-map keywords are expected and stay under that).
  3. Precedence: model/role names in project files conflict with the global
     "Model & Orchestration" section, which wins; warn so the stale rule gets removed.
     A file containing ``context-budget: allow-models`` opts out of this check
     (for role tables that belong to another tool, e.g. T3 orchestration).

Usage: as a hook (reads project dir from $CLAUDE_PROJECT_DIR or cwd), or
``python3 context_budget.py <project_dir>`` for a manual check.
"""

from __future__ import annotations

import os
import re
import sys

BUDGET = 300
KOREAN_RATIO = 0.25
ALLOW_MODELS = "context-budget: allow-models"
HANGUL = re.compile(r"[가-힣]")
MODEL_WORDS = re.compile(r"\b(opus|sonnet|haiku|fable|opusplan|gpt-?\d|codex|sol high|astra)\b", re.I)
IMPORT = re.compile(r"^@(\S+)")


def _collect(root: str) -> list[str]:
    seen: list[str] = []

    def add(path: str) -> None:
        path = os.path.normpath(path)
        if path in seen or not os.path.isfile(path):
            return
        seen.append(path)
        try:
            for line in open(path, encoding="utf-8", errors="replace"):
                m = IMPORT.match(line.strip())
                if m:
                    add(os.path.join(os.path.dirname(path), m.group(1)))
        except OSError:
            pass

    add(os.path.join(root, "CLAUDE.md"))
    add(os.path.join(root, "AGENTS.md"))
    return seen


def check(root: str) -> list[str]:
    files = _collect(root)
    if not files:
        return []
    total = 0
    hangul = 0
    nonblank = 0
    model_hits: list[str] = []
    for f in files:
        rel = os.path.relpath(f, root)
        text = open(f, encoding="utf-8", errors="replace").read()
        allow_models = ALLOW_MODELS in text
        for n, line in enumerate(text.splitlines(), 1):
            total += 1
            s = line.strip()
            if not s:
                continue
            nonblank += 1
            if HANGUL.search(s):
                hangul += 1
            if not allow_models and MODEL_WORDS.search(s) and len(model_hits) < 3:
                model_hits.append(f"{rel}:{n}")
    out: list[str] = []
    names = ", ".join(os.path.relpath(f, root) for f in files)
    if total > BUDGET:
        out.append(f"context budget: {total} lines auto-loaded ({names}) > {BUDGET}; move detail to on-demand docs.")
    if nonblank and hangul / nonblank > KOREAN_RATIO:
        out.append(f"context language: {hangul}/{nonblank} lines contain Korean; global rule says English.")
    if model_hits:
        out.append(
            "context precedence: model/role names in project files ("
            + ", ".join(model_hits)
            + "); the global Model & Orchestration section wins; remove the project rule."
        )
    return out


def main() -> int:
    root = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    try:
        warnings = check(root)
    except Exception:
        return 0
    for w in warnings:
        print("[context-budget] " + w)
    return 0


if __name__ == "__main__":
    sys.exit(main())
