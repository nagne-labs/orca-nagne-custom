#!/usr/bin/env python3
"""Global Claude Code PreToolUse hook (Bash): block destructive commands deterministically.

Generalised from RSI_Kiwoom_Paper_Bot_v0.3.0/scripts/agent_guard.py. Reads the hook JSON
from stdin (``tool_input.command``) and either allows (exit 0, silent) or blocks (exit 2,
reason on stderr). No LLM, no network, never crashes: any parse error allows.
PreToolUse deny holds in every permission mode, including bypass.

The command is tokenised with shell punctuation, so every segment split on
``&& || ; | & ( )``, newlines, backticks and ``$( ... )`` is checked on its own, and
the script of ``bash/sh/zsh -c`` and ``eval`` is checked recursively. Heredoc bodies
are data and are skipped.

Blocked:
  - rm / unlink / trash / shred whose target is protected: a ``state`` directory or
    anything under it, ``.env`` / ``.env.*``, ``config.json`` / ``config.toml``,
    or a database file (``.sqlite3`` ``.sqlite`` ``.db``).
  - find with -delete, or -exec/-execdir/-ok running one of the rm commands, when a
    start path or a -name/-path pattern matches a protected path.
  - an output redirect (``>`` ``>>`` ``&>`` ...) or ``tee`` writing ``.env`` / ``.env.*``.
  Literal paths under /tmp, /private/tmp and /var/folders are scratch space and exempt.
  - git (after global options such as ``-C dir``, ``-c k=v``, ``--git-dir=``):
    clean with -x / -X; push with -f / --force / --force-with-lease /
    --force-if-includes or a ``+refspec``; reset --hard.

Not blocked on purpose: ``mv`` (ledger resets and config backups rename files),
``docker build``, plain ``git commit --amend``. Projects add stricter rules in their
own ``.claude/settings.json`` hook.

Self-test: ``python3 agent_guard.py --selftest``.
"""

from __future__ import annotations

import fnmatch
import json
import re
import shlex
import sys

RM_COMMANDS = {"rm", "unlink", "trash", "shred"}
PREFIX_COMMANDS = {"sudo", "command", "env", "nice", "time", "xargs", "nohup", "exec", "timeout", "builtin", "{", "!"}
SHELLS = {"sh", "bash", "zsh", "dash", "ksh"}
DB_SUFFIXES = (".sqlite3", ".sqlite", ".db")
PROTECTED_BASENAMES = {"config.json", "config.toml"}
FORCE_PUSH_FLAGS = {"-f", "--force", "--force-with-lease", "--force-if-includes"}
GIT_OPTS_WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env", "--super-prefix"}
FIND_EXEC = {"-exec", "-execdir", "-ok", "-okdir"}
FIND_PATTERN = {"-name", "-iname", "-path", "-ipath", "-wholename", "-iwholename"}
# Representative names a find pattern is matched against.
PROTECTED_SAMPLES = ["state", "x/state/y", ".env", ".env.local", "config.json", "config.toml", "x.db", "x.sqlite", "x.sqlite3"]
ASSIGNMENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")
HEREDOC = re.compile(r"<<-?\s*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\1")
MAX_DEPTH = 5
# Literal temp paths are scratch space, never project state.
TEMP_ROOTS = ("/tmp/", "/private/tmp/", "/var/folders/", "/private/var/folders/")


def _strip_heredocs(command: str) -> str:
    out: list[str] = []
    delims: list[str] = []
    for line in command.split("\n"):
        if delims:
            if line.strip() == delims[0]:
                delims.pop(0)
            continue
        out.append(line)
        delims.extend(m.group(2) for m in HEREDOC.finditer(line))
    return "\n".join(out)


def _substitutions(command: str) -> list[str]:
    """Bodies of ``$( ... )``, including ones inside double quotes."""

    bodies: list[str] = []
    i = command.find("$(")
    while i != -1:
        depth, j = 1, i + 2
        while j < len(command) and depth:
            depth += {"(": 1, ")": -1}.get(command[j], 0)
            j += 1
        bodies.append(command[i + 2 : j - 1])
        i = command.find("$(", i + 2)
    return bodies


def _tokens(command: str) -> list[str]:
    text = _strip_heredocs(command).replace("\n", " ; ").replace("`", " ; ")
    try:
        lex = shlex.shlex(text, posix=True, punctuation_chars=True)
        lex.whitespace_split = True
        lex.commenters = ""
        return list(lex)
    except ValueError:
        return text.split()


def _is_punct(tok: str) -> bool:
    return bool(tok) and all(c in "();<>|&" for c in tok)


def _segments(tokens: list[str]) -> list[tuple[list[str], list[str]]]:
    """Split into (args, output-redirect targets) per simple command."""

    segments: list[tuple[list[str], list[str]]] = [([], [])]
    skip_next = False
    for i, tok in enumerate(tokens):
        if skip_next:
            skip_next = False
            continue
        if _is_punct(tok):
            if "(" in tok or ")" in tok or not ("<" in tok or ">" in tok):
                segments.append(([], []))
            elif ">" in tok:
                if i + 1 < len(tokens):
                    segments[-1][1].append(tokens[i + 1])
                skip_next = True
            else:
                skip_next = True
            continue
        segments[-1][0].append(tok)
    return [s for s in segments if s[0] or s[1]]


def _strip_prefixes(seg: list[str]) -> list[str]:
    while seg:
        if ASSIGNMENT.match(seg[0]):
            seg = seg[1:]
            continue
        head = seg[0].rsplit("/", 1)[-1]
        if head not in PREFIX_COMMANDS:
            break
        seg = seg[1:]
        while seg and (seg[0].startswith("-") or ASSIGNMENT.match(seg[0])):
            seg = seg[1:]
        if head in {"timeout", "nice"} and seg and seg[0][:1].isdigit():
            seg = seg[1:]
    return seg


def _parts(arg: str) -> list[str]:
    return [p for p in arg.replace("\\", "/").split("/") if p not in ("", ".")]


def _is_protected_path(arg: str) -> bool:
    parts = _parts(arg)
    if not parts or arg.startswith(TEMP_ROOTS):
        return False
    base = parts[-1]
    if "state" in parts:
        return True
    if base == ".env" or base.startswith(".env."):
        return True
    if base in PROTECTED_BASENAMES:
        return True
    return base.endswith(DB_SUFFIXES)


def _is_write_protected(arg: str) -> bool:
    parts = _parts(arg)
    if not parts or arg.startswith(TEMP_ROOTS):
        return False
    base = parts[-1]
    return base == ".env" or base.startswith(".env.")


def _find_reason(args: list[str]) -> str | None:
    starts: list[str] = []
    for a in args:
        if a.startswith("-") or a in {"!", "("}:
            break
        starts.append(a)
    patterns = [args[i + 1] for i, a in enumerate(args[:-1]) if a in FIND_PATTERN]
    deletes = "-delete" in args
    for i, a in enumerate(args[:-1]):
        if a in FIND_EXEC and _strip_prefixes(args[i + 1 :])[:1] and _strip_prefixes(args[i + 1 :])[0].rsplit("/", 1)[-1] in RM_COMMANDS:
            deletes = True
    if not deletes:
        return None
    hit = [s for s in starts if _is_protected_path(s)]
    hit += [p for p in patterns if any(fnmatch.fnmatch(s, p) or fnmatch.fnmatch(s.rsplit("/", 1)[-1], p) for s in PROTECTED_SAMPLES)]
    if hit:
        return f"blocked: find deleting protected path {hit[0]} (state/, .env, config.*, *.db)."
    return None


def _git_reason(args: list[str]) -> str | None:
    while args and args[0].startswith("-"):
        args = args[2:] if args[0] in GIT_OPTS_WITH_VALUE else args[1:]
    if not args:
        return None
    sub, flags = args[0], args[1:]
    if sub == "clean":
        short = [a for a in flags if a.startswith("-") and not a.startswith("--")]
        if any("x" in f or "X" in f for f in short):
            return "blocked: git clean -x/-X wipes gitignored state and secrets."
    if sub == "push" and (
        any(a in FORCE_PUSH_FLAGS or a.startswith(("--force-with-lease=", "--force=")) for a in flags)
        or any(a.startswith("-") and not a.startswith("--") and "f" in a for a in flags)
        or any(a.startswith("+") for a in flags)
    ):
        return "blocked: force push (-f, --force*, +refspec) is forbidden; ask the user to run it manually."
    if sub == "reset" and "--hard" in flags:
        return "blocked: git reset --hard discards work; use git stash or ask the user."
    return None


def _shell_script(args: list[str]) -> str | None:
    for i, a in enumerate(args):
        if a.startswith("-") and not a.startswith("--") and "c" in a[1:]:
            rest = [x for x in args[i + 1 :] if not x.startswith("-")]
            return rest[0] if rest else None
    return None


def blocked_reason(command: str, depth: int = 0) -> str | None:
    """Return a reason string if the command must be blocked, else None."""

    if depth > MAX_DEPTH:
        return None
    for body in _substitutions(command):
        reason = blocked_reason(body, depth + 1)
        if reason:
            return reason
    for raw, targets in _segments(_tokens(command)):
        hit = [t for t in targets if _is_write_protected(t)]
        if hit:
            return f"blocked: redirect writes protected file {hit[0]} (.env); ask the user to edit it."
        seg = _strip_prefixes(raw)
        if not seg:
            continue
        base = seg[0].rsplit("/", 1)[-1]
        args = seg[1:]
        if base in RM_COMMANDS:
            hit = [a for a in args if not a.startswith("-") and _is_protected_path(a)]
            if hit:
                return f"blocked: {base} on protected path {hit[0]} (state/, .env, config.*, *.db). Archive or reconcile instead."
        elif base == "tee":
            hit = [a for a in args if not a.startswith("-") and _is_write_protected(a)]
            if hit:
                return f"blocked: tee writes protected file {hit[0]} (.env); ask the user to edit it."
        elif base == "find":
            reason = _find_reason(args)
            if reason:
                return reason
        elif base == "git":
            reason = _git_reason(args)
            if reason:
                return reason
        elif base in SHELLS:
            script = _shell_script(args)
            if script:
                reason = blocked_reason(script, depth + 1)
                if reason:
                    return reason
        elif base == "eval":
            reason = blocked_reason(" ".join(args), depth + 1)
            if reason:
                return reason
    return None


BLOCKED = [
    "rm -rf state/",
    "rm state/market/market.sqlite3",
    "cd app && rm -f .env",
    "sudo rm /srv/bot/config.json",
    "trash ./data/app.db",
    "git clean -fdx",
    "git clean -X",
    "git push --force origin main",
    "git push -f",
    "git push --force-with-lease=main origin main",
    "git reset --hard HEAD~1",
    "ls | xargs rm state/x.sqlite3",
    # Bypasses found in the 2026-12-10 review.
    "git -C repo reset --hard",
    "git -C /tmp/repo push --force origin main",
    "git -c a=b push --force",
    "git --git-dir=.git --work-tree=. reset --hard",
    "git push origin +main",
    "git push origin +HEAD:main",
    'bash -c "rm -rf state"',
    "sh -c 'git push -f origin main'",
    "/bin/zsh -lc 'git reset --hard'",
    "(rm -rf state)",
    "(cd x && rm -rf state)",
    "echo $(rm -rf state)",
    'echo "$(git reset --hard)"',
    "echo `rm .env`",
    "eval 'rm -rf state'",
    "ls\nrm -rf state",
    "FOO=1 git push --force",
    "timeout 10 git reset --hard",
    'find . -name "*.db" -delete',
    "find state -delete",
    "find . -name .env -exec rm {} \\;",
    "find . -path '*/state/*' -exec /bin/rm -f {} +",
    "echo x > .env",
    "echo x>.env",
    "printf 'A=1' >> app/.env.local",
    "echo x > ~/.hermes/.env",
    "echo SECRET=1 | tee .env",
    "cmd &> .env",
]

ALLOWED = [
    "rm -rf node_modules",
    "rm build/output.txt",
    "rm /tmp/scratch.txt",
    "mv state/ledger.sqlite3 state/ledger.sqlite3.reset-20261018",
    "cp config.json config_backups/config.json",
    "git clean -fd",
    "git push origin main",
    "git push -u origin feature/x",
    "git push --tags",
    "git push origin main --follow-tags",
    "git -C repo push origin main",
    "git -C repo status",
    "git -c core.pager=cat log --oneline",
    "git reset --soft HEAD~1",
    "git commit --amend --no-edit",
    "docker build -t x .",
    "rm -rf .venv && python3 -m venv .venv",
    "cat state/ledger.sqlite3 | wc -c",
    "ls -la",
    'bash -c "echo hi"',
    "sh -c 'npm test'",
    "(cd sub && ls)",
    "find . -name '*.pyc' -delete",
    "find build -type f -delete",
    "find . -name .env",
    "echo x > out.txt",
    "git log --format=%H > /tmp/log.txt 2>&1",
    "grep -r foo . 2>/dev/null",
    'echo "rm -rf state"',
    "echo 'git push --force'",
    "python3 -c 'print(1)'",
    "cat .env.example",
    "git commit -m 'docs: explain git reset --hard and rm -rf state'",
    "git commit -F - <<'EOF'\nfix guard\nrm -rf state is now blocked\nEOF",
    "cat <<EOF > notes.md\ngit push --force\nEOF",
    "sqlite3 app.db .dump > backup.sql",
    "ssh host 'cat /data/room.db' > room.db",
    "rm -f /private/tmp/claude-501/x/scratchpad/board.db",
    "rm -rf /tmp/run/state",
    "echo A=1 > /tmp/test/.env",
    "tee out.log",
]


def _selftest() -> int:
    bad = [("should block", c) for c in BLOCKED if blocked_reason(c) is None]
    bad += [("should allow", c) for c in ALLOWED if blocked_reason(c) is not None]
    for why, c in bad:
        print(f"SELFTEST FAIL ({why}): {c!r}")
    total = len(BLOCKED) + len(ALLOWED)
    print(f"selftest: {total - len(bad)}/{total} ok")
    return 1 if bad else 0


def main() -> int:
    if "--selftest" in sys.argv:
        return _selftest()
    try:
        payload = json.load(sys.stdin)
        command = payload.get("tool_input", {}).get("command", "")
        if not isinstance(command, str):
            return 0
        reason = blocked_reason(command)
    except Exception:
        return 0
    if reason:
        print(reason, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
