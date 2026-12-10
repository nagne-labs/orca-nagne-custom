"""SessionStart guard: the global default model stays "opus".

Claude Code's /model saves the picked model into ~/.claude/settings.json, which
changes every new session on this machine. Per-project models belong in that
project's .claude/settings.local.json instead. If the global value drifted,
put it back and tell the session.
"""
import json
import os
import sys
import tempfile

WANT = "opus"
PATH = os.path.expanduser("~/.claude/settings.json")


def main() -> int:
    try:
        with open(PATH, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return 0
    have = data.get("model")
    if have == WANT:
        return 0
    data["model"] = WANT
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(PATH), prefix=".settings.", suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(tmp, PATH)
    msg = (
        f"Global default model was {have!r}; reset to {WANT!r}. "
        "To use another model in one project, set \"model\" in that project's "
        ".claude/settings.local.json, or pick 'this session only' in /model."
    )
    print(json.dumps({"systemMessage": msg}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
