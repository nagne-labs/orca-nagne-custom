# RTK

A hook rewrites shell commands through `rtk`, which compresses their output. Trust it for human-read output (build/test logs, `git diff`, `ls`, `ps`).
When exact output matters (output a script parses, search results, JSON), run `rtk proxy <cmd>` for the raw text; `grep`, `rg` and `curl` are already excluded from rewriting.
Details, known issues and `rtk gain` caveats: `~/.claude/docs/rtk-reference.md` (read on demand).
