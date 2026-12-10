"""Tests for sync/check.py. Run: python3 -I sync/test_check.py

Fixture homes are hand-written (an Orca-style settings.json and a Codex config.toml
with machine-local tables), not produced by check.py, so a broken merge or a check
that always passes makes these tests fail.
"""

from __future__ import annotations

import io
import json
import shutil
import sys
import tempfile
import tomllib
import unittest
from contextlib import redirect_stdout
from pathlib import Path

SYNC = Path(__file__).resolve().parent
sys.path.insert(0, str(SYNC))
import check  # noqa: E402

ORCA_HOOK = {"type": "command", "command": "if [ -n \"${HOME-}\" ]; then /Users/someone/.orca/agent-hooks/claude-hook.sh; fi"}

CODEX_LOCAL = """model = "gpt-6.2-sol"
model_reasoning_effort = "high"
personality = "pragmatic"
plan_mode_reasoning_effort = "high"
approval_policy = "never"
sandbox_mode = "workspace-write"

[features]
multi_agent = true

[projects."/Users/someone/Documents/Project/a b"]
trust_level = "trusted"

[sandbox_workspace_write]
network_access = true
writable_roots = [{roots}, '/extra/local']

[hooks.state."/Users/someone/.codex/hooks.json:stop:0:0"]
enabled = true
"""


# The baseline roots as check.py expands them on this machine (backslashes on Windows).
HOME_ROOTS = [str(Path.home() / "Downloads"), str(Path.home() / "orca"), str(Path.home() / "Documents" / "Project")]


def toml_literal(path: str) -> str:
    """A TOML literal string: no escapes, so Windows backslashes stay as they are."""

    assert "'" not in path
    return f"'{path}'"


class SyncCheckTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp())
        self.claude = self.tmp / "claude"
        self.codex = self.tmp / "codex"
        for rel, kind, target in check.FILES:
            dst = (self.claude if kind == "claude" else self.codex) / target
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(SYNC / rel, dst)
        base = json.loads((SYNC / "claude" / "settings.baseline.json").read_text(encoding="utf-8"))
        settings = {
            "permissions": {
                "allow": base["permissions"]["allow"] + ["Read(//Users/someone/**)"],
                "deny": base["permissions"]["deny"],
                "defaultMode": "bypassPermissions",
                "additionalDirectories": ["/tmp"],
            },
            "model": base["model"],
            "hooks": {
                "PreToolUse": [
                    base["hooks"]["PreToolUse"][0],
                    {"matcher": "*", "hooks": [ORCA_HOOK]},
                ],
                "SessionStart": base["hooks"]["SessionStart"] + [{"hooks": [ORCA_HOOK]}],
                "Stop": [{"hooks": [ORCA_HOOK]}],
            },
            "statusLine": {"type": "command", "command": "python3 ~/.claude/statusline.py"},
            "effortLevel": base["effortLevel"],
            "modelSettings": base["modelSettings"],
            "advisorModel": base["advisorModel"],
            "fastMode": False,
            "skipDangerousModePermissionPrompt": True,
            "theme": "light",
        }
        self.write_settings(settings)
        (self.codex / "config.toml").write_text(CODEX_LOCAL.replace("{roots}", ", ".join(toml_literal(r) for r in HOME_ROOTS)))

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp)

    def write_settings(self, data: dict) -> None:
        (self.claude / "settings.json").write_text(json.dumps(data, indent=2) + "\n")

    def settings(self) -> dict:
        return json.loads((self.claude / "settings.json").read_text())

    def run_check(self, *extra: str) -> tuple[int, str]:
        buf = io.StringIO()
        with redirect_stdout(buf):
            rtk = [] if any(e.startswith("--rtk") for e in extra) else ["--rtk", "no"]
            code = check.main(["--claude-home", str(self.claude), "--codex-home", str(self.codex), *rtk, *extra])
        return code, buf.getvalue()

    def test_complete_home_passes(self) -> None:
        self.assertEqual(self.run_check(), (0, "sync check: ok\n"))

    def test_missing_deny_rule_fails(self) -> None:
        s = self.settings()
        s["permissions"]["deny"].remove("Read(~/.ssh/**)")
        self.write_settings(s)
        code, out = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn("Read(~/.ssh/**)", out)

    def test_missing_scalar_key_fails(self) -> None:
        s = self.settings()
        del s["fastMode"]
        self.write_settings(s)
        code, out = self.run_check("--quiet")
        self.assertEqual(code, 1)
        self.assertIn("[sync-check] 1 owner config item(s) differ", out)

    def test_wrong_value_and_missing_hook_fail(self) -> None:
        s = self.settings()
        s["fastMode"] = True
        s["hooks"]["SessionStart"] = [{"hooks": [ORCA_HOOK]}]
        self.write_settings(s)
        code, out = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn("fastMode: have true want false", out)
        self.assertIn("missing python3 -I \"$HOME/.claude/hooks/keep_global_model.py\"", out)

    def test_codex_key_and_root_fail(self) -> None:
        cfg = self.codex / "config.toml"
        cfg.write_text(cfg.read_text().replace('approval_policy = "never"\n', "").replace(toml_literal(HOME_ROOTS[0]) + ", ", ""))
        code, out = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn("approval_policy: missing", out)
        self.assertIn("writable_roots: missing items", out)

    def test_changed_file_fails_and_crlf_passes(self) -> None:
        guard = self.claude / "hooks" / "agent_guard.py"
        guard.write_bytes(guard.read_bytes().replace(b"\r\n", b"\n").replace(b"\n", b"\r\n"))  # autocrlf checkouts are CRLF already
        self.assertEqual(self.run_check()[0], 0)
        guard.write_text(guard.read_text() + "# local edit\n")
        code, out = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn("agent_guard.py: differs", out)

    def test_apply_merges_keys_and_preserves_local(self) -> None:
        s = self.settings()
        del s["permissions"]["deny"][0]
        s["fastMode"] = True
        s["hooks"]["PreToolUse"] = [{"matcher": "*", "hooks": [ORCA_HOOK]}]
        del s["skipDangerousModePermissionPrompt"]
        self.write_settings(s)
        cfg = self.codex / "config.toml"
        cfg.write_text(
            cfg.read_text()
            .replace('approval_policy = "never"\n', "")
            .replace('sandbox_mode = "workspace-write"', 'sandbox_mode = "read-only"')
            .replace("network_access = true\n", "")
        )
        (self.claude / "RTK.md").write_text("old\n")
        code, _ = self.run_check("--apply")
        self.assertEqual(code, 0)
        after = self.settings()
        self.assertIn("Read(//Users/someone/**)", after["permissions"]["allow"])
        self.assertEqual(after["permissions"]["additionalDirectories"], ["/tmp"])
        self.assertEqual(after["theme"], "light")
        self.assertIn({"matcher": "*", "hooks": [ORCA_HOOK]}, after["hooks"]["PreToolUse"])
        self.assertEqual(after["hooks"]["Stop"], [{"hooks": [ORCA_HOOK]}])
        self.assertFalse(after["fastMode"])
        t = tomllib.loads(cfg.read_text())
        self.assertEqual(t["approval_policy"], "never")
        self.assertEqual(t["sandbox_mode"], "workspace-write")
        self.assertTrue(t["sandbox_workspace_write"]["network_access"])
        self.assertIn("/extra/local", t["sandbox_workspace_write"]["writable_roots"])
        self.assertEqual(t["personality"], "pragmatic")
        self.assertEqual(t["projects"]["/Users/someone/Documents/Project/a b"]["trust_level"], "trusted")
        self.assertTrue(t["hooks"]["state"]["/Users/someone/.codex/hooks.json:stop:0:0"]["enabled"])
        self.assertTrue(list(self.claude.glob("settings.json.bak-sync-*")))
        self.assertTrue(list(self.claude.glob("RTK.md.bak-sync-*")))
        self.assertEqual((self.claude / "sync-source").read_text().strip(), str(SYNC.parent))

    def test_global_unity_skill_fails_and_apply_archives_it(self) -> None:
        skill = self.claude / "skills" / "unity-cli"
        skill.mkdir(parents=True)
        (skill / "SKILL.md").write_text("---\nname: unity-cli\n---\n")
        code, out = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn("unity-cli: should be archived", out)
        self.assertEqual(self.run_check("--apply")[0], 0)
        self.assertFalse(skill.exists())
        self.assertTrue((self.claude / "skills-archive" / "unity" / "unity-cli" / "SKILL.md").exists())

    def test_apply_creates_missing_codex_table(self) -> None:
        cfg = self.codex / "config.toml"
        text = cfg.read_text()
        start = text.index("[sandbox_workspace_write]")
        end = text.index("[hooks.state.")
        cfg.write_text(text[:start] + text[end:])
        self.assertEqual(self.run_check("--apply")[0], 0)
        t = tomllib.loads(cfg.read_text())
        self.assertEqual(t["sandbox_workspace_write"]["writable_roots"][0], str(Path.home() / "Downloads"))

    RTK_COMMAND = "rtk hook claude"

    def rtk_hook_count(self) -> int:
        return sum(
            1
            for g in self.settings()["hooks"].get("PreToolUse", [])
            if g.get("matcher") == "Bash"
            for h in g.get("hooks", [])
            if h.get("command") == self.RTK_COMMAND
        )

    def test_rtk_hook_not_required_without_rtk(self) -> None:
        self.assertEqual(self.rtk_hook_count(), 0)
        self.assertEqual(self.run_check("--rtk", "no"), (0, "sync check: ok\n"))

    def test_rtk_hook_required_with_rtk_and_apply_adds_it_once(self) -> None:
        code, out = self.run_check("--rtk", "yes")
        self.assertEqual(code, 1)
        self.assertIn(f"hooks.PreToolUse: missing {self.RTK_COMMAND}", out)
        self.assertEqual(self.run_check("--rtk", "yes", "--apply")[0], 0)
        self.assertEqual(self.run_check("--rtk", "yes", "--apply")[0], 0)
        self.assertEqual(self.rtk_hook_count(), 1)
        self.assertIn({"matcher": "*", "hooks": [ORCA_HOOK]}, self.settings()["hooks"]["PreToolUse"])
        self.assertEqual(self.run_check("--rtk", "yes"), (0, "sync check: ok\n"))

    def test_rtk_detection_uses_fixed_paths_when_not_on_path(self) -> None:
        fake = self.tmp / "bin" / "rtk"
        orig_which, orig_paths = check.shutil.which, check.RTK_BINARIES
        try:
            check.shutil.which = lambda name: None
            check.RTK_BINARIES = (str(fake),)
            self.assertFalse(check.rtk_installed())
            fake.parent.mkdir()
            fake.write_text("#!/bin/sh\n")
            self.assertTrue(check.rtk_installed())
        finally:
            check.shutil.which, check.RTK_BINARIES = orig_which, orig_paths


if __name__ == "__main__":
    unittest.main(verbosity=1)
