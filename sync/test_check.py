"""Tests for sync/check.py. Run: python3 -I sync/test_check.py

Fixture homes are hand-written (an Orca-style settings.json and a Codex config.toml
with machine-local tables), not produced by check.py, so a broken merge or a check
that always passes makes these tests fail.
"""

from __future__ import annotations

import ast
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import tomllib
import unittest
from contextlib import redirect_stdout
from pathlib import Path, PureWindowsPath
from unittest import mock

SYNC = Path(__file__).resolve().parent
sys.path.insert(0, str(SYNC))
import check  # noqa: E402

ORCA_HOOK = {"type": "command", "command": "if [ -n \"${HOME-}\" ]; then /Users/someone/.orca/agent-hooks/claude-hook.sh; fi"}

CODEX_LOCAL = """model = "gpt-6.3-astra"
model_reasoning_effort = "persistent"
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
        for rel, kind, target in check.files(False):
            dst = (self.claude if kind == "claude" else self.codex) / target
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(SYNC / rel, dst)
        base = json.loads((SYNC / "claude" / "settings.baseline.json").read_text(encoding="utf-8"))
        workstation = json.loads((SYNC / "claude" / "settings.workstation.json").read_text(encoding="utf-8"))
        settings = {
            "permissions": {
                "allow": workstation["permissions"]["allow"] + ["Read(//Users/someone/**)"],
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
                "UserPromptSubmit": base["hooks"]["UserPromptSubmit"] + [{"hooks": [ORCA_HOOK]}],
                "Stop": [{"hooks": [ORCA_HOOK]}],
            },
            "statusLine": {"type": "command", "command": "python3 ~/.claude/statusline.py"},
            "effortLevel": base["effortLevel"],
            "modelSettings": base["modelSettings"],
            "fastMode": False,
            "skipDangerousModePermissionPrompt": True,
            "theme": "light",
        }
        self.write_settings(settings)
        (self.claude / "sync-profile").write_text("workstation\n")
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

    def test_absent_key_is_drift_and_apply_removes_only_it(self) -> None:
        s = self.settings()
        s["advisorModel"] = "fable"
        self.write_settings(s)
        code, out = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn("advisorModel: must be absent", out)
        self.assertNotIn("fable", out)
        self.assertIn("[sync-check] 1 owner config item(s) differ", self.run_check("--quiet")[1])
        self.assertEqual(self.run_check("--apply"), (0, "sync check: ok\n"))
        after = self.settings()
        self.assertNotIn("advisorModel", after)
        self.assertEqual(after["theme"], "light")
        self.assertEqual(after["statusLine"], {"type": "command", "command": "python3 ~/.claude/statusline.py"})
        for event in ("SessionStart", "UserPromptSubmit", "Stop"):
            self.assertIn({"hooks": [ORCA_HOOK]}, after["hooks"][event])
        (backup,) = self.claude.glob("settings.json.bak-sync-*")
        self.assertEqual(json.loads(backup.read_text())["advisorModel"], "fable")

        after["advisorModel"] = None
        self.write_settings(after)
        code, out = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn("advisorModel: must be absent", out)

    def test_absent_list_never_contradicts_the_same_profile(self) -> None:
        for profile in ("workstation", "server"):
            for rtk in (False, True):
                self.assertEqual(check.absent_keys(profile, check.settings_baseline(profile, rtk)), [], profile)
        # The matcher does fire: the server list hits what the workstation profile sets.
        self.assertEqual(
            check.absent_keys("server", check.settings_baseline("workstation", False)),
            ["permissions.defaultMode", "skipDangerousModePermissionPrompt"],
        )

    def test_broken_local_file_stops_apply_before_any_write(self) -> None:
        (self.claude / "RTK.md").write_text("old\n")  # would be rewritten by an apply that got that far
        good_settings = (self.claude / "settings.json").read_bytes()
        good_config = (self.codex / "config.toml").read_bytes()
        cases = [
            ("settings.json", b"{bad"),
            ("settings.json", b"[]\n"),
            ("settings.json", b'{"hooks": {"UserPromptSubmit": null}}'),
            ("settings.json", b'{"hooks": {"PreToolUse": ["x"]}}'),
            ("settings.json", b'{"hooks": {"SessionStart": {}}}'),
            ("settings.json", b'{"note": "\\ud83d"}'),  # valid JSON, but half an emoji cannot be written as UTF-8
            ("config.toml", b"model = \n"),
            ("config.toml", b"features = {multi_agent = false}\n"),  # valid, but the table cannot be appended
            ("config.toml", b"features = 1\n"),
            ("config.toml", b'model = "\xff"\n'),
            # The first `model =` line is text inside a string, not the key.
            ("config.toml", b'notes = """\nmodel = "example"\n"""\nmodel = "gpt-6.2-sol"\n'),
        ]
        for name, content in cases:
            with self.subTest(name=name, content=content):
                (self.claude / "settings.json").write_bytes(good_settings)
                (self.codex / "config.toml").write_bytes(good_config)
                ((self.claude if name == "settings.json" else self.codex) / name).write_bytes(content)
                before = tree(self.tmp)
                code, out = self.run_check("--apply")
                self.assertEqual(code, 2)
                self.assertIn(name, out)
                self.assertIn("nothing was written", out)
                self.assertEqual(tree(self.tmp), before)

    @unittest.skipUnless(os.name == "posix" and os.geteuid() != 0, "needs POSIX permissions")
    def test_unreadable_local_file_stops_apply_before_any_write(self) -> None:
        (self.claude / "RTK.md").write_text("old\n")
        for path in (self.claude / "settings.json", self.codex / "config.toml"):
            with self.subTest(path.name):
                before = tree(self.tmp)
                path.chmod(0)
                try:
                    code, out = self.run_check("--apply")
                finally:
                    path.chmod(0o600)
                self.assertEqual(code, 2)
                self.assertIn("nothing was written", out)
                self.assertEqual(tree(self.tmp), before)

    @unittest.skipUnless(os.name == "posix", "symlinks need extra rights on Windows")
    def test_apply_writes_through_a_symlinked_settings_file(self) -> None:
        link, target = self.claude / "settings.json", self.tmp / "dotfiles" / "claude.json"
        target.parent.mkdir()
        s = self.settings()
        s["fastMode"] = True
        link.unlink()
        target.write_text(json.dumps(s))
        link.symlink_to(target)
        self.assertEqual(self.run_check("--apply"), (0, "sync check: ok\n"))
        self.assertTrue(link.is_symlink())
        self.assertIs(json.loads(target.read_text())["fastMode"], False)
        (backup,) = self.claude.glob("settings.json.bak-sync-*")
        self.assertIs(json.loads(backup.read_text())["fastMode"], True)

    def test_apply_moves_an_older_codex_model_and_effort(self) -> None:
        cfg = self.codex / "config.toml"
        cfg.write_text(cfg.read_text().replace('"gpt-6.3-astra"', '"gpt-6.2-sol"').replace('"persistent"', '"high"')
                       .replace('plan_mode_reasoning_effort = "high"', 'plan_mode_reasoning_effort = "low"'))
        self.assertEqual(self.run_check("--apply"), (0, "sync check: ok\n"))
        t = tomllib.loads(cfg.read_text())
        self.assertEqual((t["model"], t["model_reasoning_effort"], t["plan_mode_reasoning_effort"]),
                         ("gpt-6.3-astra", "persistent", "high"))

    def test_rtk_detection_covers_windows_installs(self) -> None:
        # A Windows hook may run without Cargo on PATH; missing the .exe would swap RTK.md.
        for path in ("~/.cargo/bin/rtk.exe", "~/.local/bin/rtk.exe"):
            self.assertIn(path, check.RTK_BINARIES)

    def test_rtk_text_follows_the_rtk_choice(self) -> None:
        rtk_md = self.claude / "RTK.md"
        self.assertEqual(self.run_check("--rtk", "yes", "--apply")[0], 0)
        self.assertIn("rtk proxy <cmd>", rtk_md.read_text(encoding="utf-8"))
        code, out = self.run_check("--rtk", "no")
        self.assertEqual(code, 1)
        self.assertIn("RTK.md: differs", out)
        self.assertEqual(self.run_check("--rtk", "no", "--apply")[0], 0)
        self.assertIn("not rewritten", rtk_md.read_text(encoding="utf-8"))
        code, out = self.run_check("--rtk", "yes")
        self.assertEqual(code, 1)
        self.assertIn("RTK.md: differs", out)

    def test_profile_is_never_guessed(self) -> None:
        (self.claude / "sync-profile").unlink()
        (self.claude / "RTK.md").write_text("old\n")
        before = tree(self.tmp)
        for extra in ((), ("--quiet",), ("--apply",)):
            code, out = self.run_check(*extra)
            self.assertEqual(code, 2, extra)
            self.assertIn("--apply --profile", out)
            self.assertEqual(len(out.splitlines()), 1)
        self.run_check("--profile", "workstation")
        self.assertEqual(tree(self.tmp), before)  # a check never stores the profile
        self.assertEqual(self.run_check("--apply", "--profile", "workstation")[0], 0)
        self.assertEqual((self.claude / "sync-profile").read_bytes(), b"workstation\n")
        self.assertEqual(self.run_check(), (0, "sync check: ok\n"))

    def test_refusal_prints_a_command_a_shell_can_take(self) -> None:
        (self.claude / "sync-profile").unlink()
        with mock.patch.object(check, "SYNC", PureWindowsPath("D:\\my repo\\sync")):
            out = self.run_check("--quiet")[1]
        self.assertIn('python3 "D:/my repo/sync/check.py" --apply --profile', out)  # Git Bash eats backslashes
        self.assertNotIn("<", out)  # a redirection

    def test_profile_conflict_and_unknown_value_are_refused(self) -> None:
        for stored, flags in (("workstation\n", ("--profile", "server")), ("laptop\n", ()), ("", ()),
                              ("laptop\n", ("--profile", "server"))):
            with self.subTest(stored=stored, flags=flags):
                (self.claude / "sync-profile").write_text(stored)
                before = tree(self.tmp)
                for extra in ((), ("--quiet",), ("--apply",)):
                    code, out = self.run_check(*flags, *extra)
                    self.assertEqual(code, 2)
                    self.assertTrue(out.startswith("[sync-check] "), out)
                self.assertEqual(tree(self.tmp), before)


def tree(root: Path) -> dict[str, bytes]:
    return {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()}


def commands(settings: dict, event: str) -> list[str]:
    return [h["command"] for g in settings["hooks"].get(event, []) for h in g["hooks"]]


GUARD = 'python3 -I "$HOME/.claude/hooks/agent_guard.py"'
PIN = 'python3 -I "$HOME/.claude/hooks/keep_global_model.py"'
BUDGET = 'python3 -I "$HOME/.claude/hooks/context_budget.py"'
SYNC_HOOK = 'python3 -I "$HOME/.claude/hooks/sync_check.py"'


class ServerProfileTest(unittest.TestCase):
    """The start state is what the Linux server had before its first apply, typed by hand."""

    SETTINGS = (
        '{"model":"opus","enabledPlugins":{},"feedbackDrafts":"off","modelSettings":{"claude-opus-5-5":'
        '{"effortLevel":"medium"},"claude-fable-5-2":{"effortLevel":"high"},"claude-opus-5-6":'
        '{"effortLevel":"medium"}},"theme":"dark-daltonized"}'
    )
    CONFIG = b'model = "gpt-6.3-astra"\nmodel_reasoning_effort = "medium"\nservice_tier = "default"\n'

    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)
        self.claude, self.codex = self.tmp / "claude", self.tmp / "codex"
        self.claude.mkdir()
        self.codex.mkdir()
        (self.claude / "settings.json").write_text(self.SETTINGS)
        (self.codex / "config.toml").write_bytes(self.CONFIG)

    def run_check(self, *extra: str) -> tuple[int, str]:
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = check.main(["--claude-home", str(self.claude), "--codex-home", str(self.codex), *extra])
        return code, buf.getvalue()

    def settings(self) -> dict:
        return json.loads((self.claude / "settings.json").read_text(encoding="utf-8"))

    def test_apply_gives_guards_without_workstation_permissions(self) -> None:
        self.assertEqual(self.run_check("--apply", "--profile", "server", "--rtk", "yes")[0], 0)
        s = self.settings()
        self.assertEqual(s["permissions"], {"deny": [
            "Read(~/.ssh/**)",
            "Read(~/.codex/auth.json)",
            "Read(~/.claude/.credentials*)",
            "Read(**/.env)",
            "Read(**/.env.*)",
            "Edit(**/.env)",
            "Edit(**/.env.*)",
            "Bash(git push *--force*)",
            "Bash(git push -f*)",
            "Bash(git push * -f)",
            "Bash(git push * -f *)",
            "Bash(git push * +*)",
            "Bash(git reset *--hard*)",
        ]})
        self.assertNotIn("skipDangerousModePermissionPrompt", s)
        self.assertEqual(s["hooks"]["PreToolUse"], [
            {"matcher": "Bash", "hooks": [{"type": "command", "command": GUARD, "onFailure": "block"}]}])
        self.assertEqual(commands(s, "SessionStart"), [PIN, BUDGET, SYNC_HOOK])
        self.assertEqual(commands(s, "UserPromptSubmit"), [PIN + " || true"])
        self.assertNotIn("rtk hook claude", json.dumps(s))
        self.assertIs(s["fastMode"], False)
        self.assertEqual(s["effortLevel"], "medium")
        self.assertEqual(s["modelSettings"]["claude-opus-5-6"]["effortLevel"], "medium")
        self.assertEqual((s["theme"], s["feedbackDrafts"], s["enabledPlugins"]), ("dark-daltonized", "off", {}))
        for name in ("agent_guard", "context_budget", "keep_global_model", "sync_check"):
            self.assertTrue((self.claude / "hooks" / f"{name}.py").is_file(), name)
        self.assertTrue((self.claude / "CLAUDE.md").is_file())
        self.assertTrue((self.claude / "agents" / "runner.md").is_file())
        self.assertIn("not rewritten", (self.claude / "RTK.md").read_text(encoding="utf-8"))
        self.assertTrue((self.codex / "AGENTS.md").is_file())
        self.assertEqual((self.codex / "config.toml").read_bytes(), self.CONFIG)
        self.assertEqual((self.claude / "sync-profile").read_bytes(), b"server\n")
        self.assertEqual(self.run_check(), (0, "sync check: ok\n"))

    def test_config_toml_is_not_created(self) -> None:
        (self.codex / "config.toml").unlink()
        self.assertEqual(self.run_check("--apply", "--profile", "server")[0], 0)
        self.assertFalse((self.codex / "config.toml").exists())

    def test_bypass_mode_is_drift_and_a_stricter_mode_is_not(self) -> None:
        self.assertEqual(self.run_check("--apply", "--profile", "server")[0], 0)
        s = self.settings()
        s["permissions"]["defaultMode"] = "bypassPermissions"
        s["skipDangerousModePermissionPrompt"] = True
        s["advisorModel"] = "fable"  # the list for every machine applies here too
        (self.claude / "settings.json").write_text(json.dumps(s))
        code, out = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn("permissions.defaultMode: must be absent", out)
        self.assertIn("skipDangerousModePermissionPrompt: must be absent", out)
        self.assertIn("advisorModel: must be absent", out)
        self.assertEqual(self.run_check("--apply")[0], 0)
        s = self.settings()
        self.assertEqual(list(s["permissions"]), ["deny"])
        self.assertNotIn("skipDangerousModePermissionPrompt", s)
        self.assertNotIn("advisorModel", s)

        s["permissions"]["defaultMode"] = "plan"
        (self.claude / "settings.json").write_text(json.dumps(s))
        self.assertEqual(self.run_check(), (0, "sync check: ok\n"))
        self.assertEqual(self.run_check("--apply")[0], 0)
        self.assertEqual(self.settings()["permissions"]["defaultMode"], "plan")

    def test_interrupted_apply_never_registers_a_missing_guard(self) -> None:
        # A registered agent_guard.py that is not there blocks every Bash call.
        (self.claude / "hooks").write_text("in the way\n")
        with self.assertRaises(OSError):
            self.run_check("--apply", "--profile", "server")
        self.assertEqual((self.claude / "settings.json").read_text(), self.SETTINGS)
        self.assertEqual((self.claude / "sync-profile").read_bytes(), b"server\n")

    @unittest.skipUnless(os.name == "posix" and shutil.which("bash"), "runs the README's shell block")
    def test_readme_undo_stops_when_the_backup_is_missing(self) -> None:
        readme = (SYNC / "README.md").read_text(encoding="utf-8")
        block = "d=YYYYMMDD" + readme.split("```sh\nd=YYYYMMDD", 1)[1].split("```", 1)[0]
        self.claude, self.codex = self.claude.rename(self.tmp / ".claude"), self.codex.rename(self.tmp / ".codex")
        (self.claude / "CLAUDE.md").write_text("one rule\n")
        self.assertEqual(self.run_check("--apply", "--profile", "server")[0], 0)
        (backup,) = self.claude.glob("settings.json.bak-sync-*")

        def undo(date: str) -> None:
            subprocess.run(["bash", "-c", block.replace("YYYYMMDD", date)], env={**os.environ, "HOME": str(self.tmp)},
                           capture_output=True, timeout=30)

        undo("20000101")
        self.assertIn(GUARD, commands(self.settings(), "PreToolUse"))
        self.assertTrue((self.claude / "hooks" / "agent_guard.py").is_file())
        undo(backup.name.rpartition("-")[2])
        self.assertEqual((self.claude / "settings.json").read_text(), self.SETTINGS)
        self.assertEqual((self.claude / "CLAUDE.md").read_text(), "one rule\n")
        for gone in (self.claude / "hooks", self.claude / "sync-profile", self.codex / "AGENTS.md"):
            self.assertFalse(gone.exists(), gone)

    def test_stored_profile_selects_the_baseline(self) -> None:
        self.assertEqual(self.run_check("--apply", "--profile", "server")[0], 0)
        (self.claude / "sync-profile").write_text("workstation\n")
        code, out = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn('permissions.defaultMode: missing (want "bypassPermissions")', out)


@unittest.skipUnless(os.name == "posix" and shutil.which("bash"), "runs the README's shell block")
class WorkstationUndoTest(unittest.TestCase):
    """Runs the README's workstation undo after a real apply. The start state is typed by hand:
    an older sync with registered owner hooks, one of the owner's own agents, and three special files.
    runner.md is already current, so the apply makes no backup of it, but a stale one lies beside it.
    An older apply left a full set of backups, settings.json included. The home path has a space.
    context_budget.py is neither there nor registered, so the apply creates it."""

    STALE = "20000101"

    def setUp(self) -> None:
        self.home = Path(tempfile.mkdtemp(prefix="a home "))
        self.addCleanup(shutil.rmtree, self.home)
        guard = {"matcher": "Bash", "hooks": [{"type": "command", "command": GUARD}]}
        start = [{"hooks": [ORCA_HOOK]}, {"hooks": [{"type": "command", "command": PIN}]},
                 {"hooks": [{"type": "command", "command": SYNC_HOOK}]}]
        settings = {"model": "fable", "advisorModel": "fable", "theme": "light", "permissions": {"allow": ["Bash(ls:*)"]},
                    "hooks": {"PreToolUse": [guard], "SessionStart": start}}
        runner = (SYNC / "claude" / "agents" / "runner.md").read_text(encoding="utf-8")
        for name, text in {
            ".claude/settings.json": json.dumps(settings),
            f".claude/settings.json.bak-sync-{self.STALE}": '{"model": "stale"}',
            ".claude/CLAUDE.md": "old rules\n",
            f".claude/CLAUDE.md.bak-sync-{self.STALE}": "stale rules\n",
            ".claude/RTK.md": "old rtk\n",
            ".claude/agents/Explore.md": "old Explore\n",
            ".claude/agents/runner.md": runner,
            f".claude/agents/runner.md.bak-sync-{self.STALE}": "stale runner\n",
            ".claude/agents/my-own.md": "not from the sync\n",
            ".claude/hooks/agent_guard.py": "# old guard\n",
            ".claude/hooks/keep_global_model.py": "# old pin\n",
            ".claude/hooks/sync_check.py": "# old sync check\n",
            ".codex/AGENTS.md": "old codex rules\n",
            ".codex/config.toml": 'model = "gpt-6.2-sol"\npersonality = "pragmatic"\n',
            f".codex/config.toml.bak-sync-{self.STALE}": 'model = "stale"\n',
        }.items():
            (self.home / name).parent.mkdir(parents=True, exist_ok=True)
            (self.home / name).write_text(text, encoding="utf-8")

    def undo(self, date: str) -> None:
        readme = (SYNC / "README.md").read_text(encoding="utf-8")
        section = readme.split("\n### Undo an apply on a workstation\n", 1)[1].split("\n#", 1)[0]
        block = section.split("```sh\n", 1)[1].split("```", 1)[0]
        self.assertIn("d=YYYYMMDD\n", block)
        for _, kind, target in check.files(False):  # a file added to the sync must join the undo
            self.assertIn(f" .{kind}/{target}", block)
        subprocess.run(["bash", "-c", block.replace("d=YYYYMMDD\n", f"d={date}\n")],
                       env={**os.environ, "HOME": str(self.home)}, capture_output=True, timeout=30)

    def assert_registered_hooks_exist(self) -> None:
        settings = (self.home / ".claude" / "settings.json").read_text(encoding="utf-8")
        names = set(re.findall(r"\$HOME/\.claude/hooks/(\w+\.py)", settings))
        self.assertIn("agent_guard.py", names)
        for name in names:
            self.assertTrue((self.home / ".claude" / "hooks" / name).is_file(), name)

    def test_readme_undo_restores_exactly_one_apply(self) -> None:
        before = tree(self.home)
        with redirect_stdout(io.StringIO()):
            code = check.main(["--claude-home", str(self.home / ".claude"), "--codex-home", str(self.home / ".codex"),
                               "--rtk", "no", "--apply", "--profile", "workstation"])
        self.assertEqual(code, 0)
        applied = tree(self.home)
        (backup,) = {p.name for p in (self.home / ".claude").glob("settings.json.bak-sync-*")} - {
            f"settings.json.bak-sync-{self.STALE}"}
        date = backup.rpartition("-")[2]

        # A date no file has, the older apply's, none, and the placeholder left as it is.
        for wrong in ("20000102", self.STALE, "", "YYYYMMDD"):
            self.undo(wrong)
            self.assertEqual(tree(self.home), applied, wrong)

        # A later apply that changed only config.toml: its date has no settings.json backup, and
        # the date before it is no longer the latest.
        later = self.home / ".codex" / "config.toml.bak-sync-99991231"
        later.write_text("later\n", encoding="utf-8")
        for wrong in ("99991231", date):
            self.undo(wrong)
            self.assertEqual(tree(self.home), {**applied, ".codex/" + later.name: b"later\n"}, wrong)
        later.unlink()

        if os.geteuid() != 0:  # a copy that fails must not count as undone
            unreadable = self.home / ".claude" / f"CLAUDE.md.bak-sync-{date}"
            unreadable.chmod(0)
            self.undo(date)
            unreadable.chmod(0o600)
            self.assertTrue((self.home / ".claude" / "sync-profile").is_file())
            self.assert_registered_hooks_exist()

        self.undo(date)
        after = {name: data for name, data in tree(self.home).items() if not name.endswith(f".bak-sync-{date}")}
        created = {name: applied[name] for name in (".claude/hooks/context_budget.py", ".claude/sync-source")}
        self.assertEqual(after, {**before, **created})
        self.assert_registered_hooks_exist()


class HookTest(unittest.TestCase):
    """Runs the shipped hooks as Claude Code does, in a temp home that points at a
    hand-written checkout. The baseline there uses "low", a level the real one never sets."""

    LOCAL = {
        "model": "opus",
        "note": "\ud55c\uae00",
        "modelSettings": {
            "claude-opus-5-6": {"effortLevel": "high", "autoCompactWindow": "auto"},
            "claude-other": {"effortLevel": "xhigh"},
        },
    }

    def setUp(self) -> None:
        self.home = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.home)
        self.claude = self.home / ".claude"
        self.claude.mkdir()
        self.repo = self.home / "checkout"
        (self.repo / "sync" / "claude").mkdir(parents=True)
        self.baseline = self.repo / "sync" / "claude" / "settings.baseline.json"
        self.pointer = self.claude / "sync-source"
        self.local = self.claude / "settings.json"
        self.reset()

    def reset(self) -> None:
        self.baseline.write_text('{"model": "opus", "modelSettings": {"claude-opus-5-6": {"effortLevel": "low"},'
                                 ' "claude-new": {"effortLevel": "low"}}}')
        self.pointer.write_text(f"{self.repo}\n", encoding="utf-8")
        self.local.write_text(json.dumps(self.LOCAL, ensure_ascii=False), encoding="utf-8")

    def run_hook(self, name: str) -> tuple[int, str, str]:
        env = {**os.environ, "HOME": str(self.home), "USERPROFILE": str(self.home)}
        # In the checkout: a pointer read as a relative path would find a baseline and a check.py there.
        r = subprocess.run([sys.executable, "-I", str(SYNC / "claude" / "hooks" / name)], cwd=self.repo,
                           env=env, input="{}", capture_output=True, encoding="utf-8", timeout=30)
        return r.returncode, r.stdout, r.stderr

    def test_pin_restores_the_checkout_baseline(self) -> None:
        self.local.chmod(0o644)
        code, out, err = self.run_hook("keep_global_model.py")
        self.assertEqual((code, err), (0, ""))
        message = json.loads(out)
        self.assertEqual(list(message), ["systemMessage"])
        self.assertIn("'high' -> 'low'", message["systemMessage"])
        self.assertEqual(json.loads(self.local.read_text(encoding="utf-8")), {
            "model": "opus",
            "note": "\ud55c\uae00",
            "modelSettings": {
                "claude-opus-5-6": {"effortLevel": "low", "autoCompactWindow": "auto"},
                "claude-other": {"effortLevel": "xhigh"},
                "claude-new": {"effortLevel": "low"},
            },
        })
        if os.name == "posix":
            self.assertEqual(self.local.stat().st_mode & 0o777, 0o644)
        before = (self.local.read_bytes(), self.local.stat().st_mtime_ns)
        self.assertEqual(self.run_hook("keep_global_model.py"), (0, "", ""))
        self.assertEqual((self.local.read_bytes(), self.local.stat().st_mtime_ns), before)

    def test_pin_restores_model_and_top_level_effort(self) -> None:
        self.baseline.write_text('{"model": "opus", "effortLevel": "low"}')
        self.local.write_text('{"model": "fable", "effortLevel": "high", "theme": "light"}')
        self.assertEqual(self.run_hook("keep_global_model.py")[0], 0)
        self.assertEqual(json.loads(self.local.read_text()), {"model": "opus", "effortLevel": "low", "theme": "light"})

    @unittest.skipUnless(os.name == "posix", "symlinks need extra rights on Windows")
    def test_pin_writes_through_a_symlinked_settings_file(self) -> None:
        target = self.home / "dotfiles" / "claude.json"
        target.parent.mkdir()
        self.local.rename(target)
        self.local.symlink_to(target)
        self.assertEqual(self.run_hook("keep_global_model.py")[0], 0)
        self.assertTrue(self.local.is_symlink())
        self.assertEqual(json.loads(target.read_text(encoding="utf-8"))["modelSettings"]["claude-opus-5-6"]["effortLevel"], "low")

    def test_pin_failures_are_silent_and_write_nothing(self) -> None:
        def missing_checkout():
            self.pointer.write_text(str(self.home / "gone") + "\n")

        cases = {
            "missing pointer": self.pointer.unlink,
            "missing checkout": missing_checkout,
            "empty pointer": lambda: self.pointer.write_text("\n"),
            "relative pointer": lambda: self.pointer.write_text(".\n"),
            "pointer not UTF-8": lambda: self.pointer.write_bytes(b"\xff\n"),
            "missing baseline": self.baseline.unlink,
            "invalid baseline": lambda: self.baseline.write_text("{"),
            "baseline is a list": lambda: self.baseline.write_text("[]"),
            "missing settings": self.local.unlink,
            "invalid settings": lambda: self.local.write_text("{"),
            "settings not UTF-8": lambda: self.local.write_bytes(b'{"model": "\xff"}'),
            "settings is a list": lambda: self.local.write_text("[]"),
            "modelSettings is a string": lambda: self.local.write_text('{"modelSettings": "x"}'),
            "modelSettings is null": lambda: self.local.write_text('{"modelSettings": null}'),
            "model entry is a string": lambda: self.local.write_text('{"modelSettings": {"claude-opus-5-6": "x"}}'),
            # Drifted and valid JSON, but half an emoji cannot be written: fails after the temp file exists.
            "write fails": lambda: self.local.write_text('{"model": "fable", "note": "\\ud83d"}'),
        }
        if os.name == "posix" and os.geteuid() != 0:
            cases["unwritable directory"] = lambda: self.claude.chmod(0o500)
        for name, break_it in cases.items():
            with self.subTest(name):
                self.reset()
                break_it()
                before = tree(self.home)
                try:
                    self.assertEqual(self.run_hook("keep_global_model.py"), (0, "", ""))
                    self.assertEqual(tree(self.home), before)  # same bytes, no .tmp left
                finally:
                    self.claude.chmod(0o700)

    def test_pin_is_registered_on_both_events(self) -> None:
        shipped = json.loads((SYNC / "claude" / "settings.baseline.json").read_text(encoding="utf-8"))
        # The SessionStart string is already registered on every machine; a new one would run beside it.
        self.assertIn(PIN, commands(shipped, "SessionStart"))
        # Without "|| true" a missing hook file exits 2, which blocks the prompt.
        self.assertEqual(shipped["hooks"]["UserPromptSubmit"],
                         [{"hooks": [{"type": "command", "command": PIN + " || true", "timeout": 5}]}])
        for model in ("claude-opus-5", "claude-opus-5-5", "claude-opus-5-6"):
            self.assertEqual(shipped["modelSettings"][model]["effortLevel"], "medium")

    def test_sync_check_reports_a_crash_and_stays_silent_when_clean(self) -> None:
        stub = self.repo / "sync" / "check.py"
        stub.write_text('raise RuntimeError("boom")\n')
        code, out, err = self.run_hook("sync_check.py")
        self.assertEqual((code, err), (0, ""))
        self.assertEqual(len(out.splitlines()), 1)
        self.assertIn("failed (exit 1): RuntimeError: boom", out)
        stub.write_text("")
        self.assertEqual(self.run_hook("sync_check.py"), (0, "", ""))
        stub.write_text('import sys\nprint("[sync-check] stub line")\nsys.exit(2)\n')
        self.assertEqual(self.run_hook("sync_check.py"), (0, "[sync-check] stub line\n", ""))

    def test_sync_check_refuses_a_damaged_pointer(self) -> None:
        (self.repo / "sync" / "check.py").write_text('print("EXECUTED")\n')
        for content in (b"\n", b".\n", b"\xff\n"):
            with self.subTest(content):
                self.pointer.write_bytes(content)
                code, out, err = self.run_hook("sync_check.py")
                self.assertEqual((code, err), (0, ""))
                self.assertEqual(len(out.splitlines()), 1)
                self.assertIn("sync-source", out)

    def sync_check_main(self):
        path = SYNC / "claude" / "hooks" / "sync_check.py"
        scope = {"__name__": "sync_check", "__file__": str(path)}
        exec(compile(path.read_text(encoding="utf-8"), str(path), "exec"), scope)
        scope["POINTER"] = str(self.pointer)
        return scope["main"]

    def test_sync_check_reports_a_check_that_hangs_or_cannot_start(self) -> None:
        (self.repo / "sync" / "check.py").write_text("")
        main = self.sync_check_main()
        for error in (subprocess.TimeoutExpired("check.py", 10), PermissionError("no")):
            buf = io.StringIO()
            with mock.patch.object(subprocess, "run", side_effect=error), redirect_stdout(buf):
                self.assertEqual(main(), 0)
            self.assertEqual(len(buf.getvalue().splitlines()), 1)
            self.assertIn("could not run", buf.getvalue())
            self.assertIn(type(error).__name__, buf.getvalue())

    def test_sync_check_line_survives_a_korean_code_page(self) -> None:
        # check.py's error arrives in the console's code page and decodes to U+FFFD, which cp949 cannot print.
        (self.repo / "sync" / "check.py").write_text(
            "import sys\nsys.stderr.buffer.write(b'PermissionError: \\xb0\\xc5\\xba\\xce')\nsys.exit(1)\n")
        raw = io.BytesIO()
        console = io.TextIOWrapper(raw, encoding="cp949")
        with redirect_stdout(console):
            self.assertEqual(self.sync_check_main()(), 0)
        console.flush()
        self.assertIn("failed (exit 1): PermissionError", raw.getvalue().decode("utf-8"))


OLD_PYTHON = "/usr/bin/python3"


def python_version(exe: str) -> tuple[int, int] | None:
    try:
        r = subprocess.run([exe, "-I", "-c", "import sys; print(*sys.version_info[:2])"], capture_output=True, text=True)
        return tuple(map(int, r.stdout.split())) if r.returncode == 0 else None
    except OSError:
        return None


def newer_python(path: str | None = None) -> str | None:
    return next(filter(None, (shutil.which(f"python3.{n}", path=path) for n in range(11, 30))), None)


class OldPythonTest(unittest.TestCase):
    """The server's python3 is 3.9: hooks run on it, check.py hands over to a newer one."""

    def test_sources_parse_as_python_3_9(self) -> None:
        for path in [SYNC / "check.py", *sorted((SYNC / "claude" / "hooks").glob("*.py"))]:
            with self.subTest(path.name):
                ast.parse(path.read_text(encoding="utf-8"), feature_version=(3, 9))

    def test_hand_over_uses_exec_on_posix_only(self) -> None:
        path = SYNC / "check.py"
        code = compile(path.read_text(encoding="utf-8"), str(path), "exec")
        for system, calls in (("posix", 1), ("nt", 0)):
            with self.subTest(system), mock.patch.object(sys, "version_info", (3, 9, 25)), \
                    mock.patch.object(sys, "argv", ["check.py", "--quiet"]), \
                    mock.patch.object(shutil, "which", lambda name: "/opt/python3.12" if name == "python3.12" else None), \
                    mock.patch.object(os, "execv") as execv, mock.patch.object(os, "name", system), \
                    redirect_stdout(io.StringIO()) as out, self.assertRaises(SystemExit) as stop:
                exec(code, {"__name__": "__main__", "__file__": str(path)})
            self.assertEqual(stop.exception.code, 2)
            self.assertIn("needs Python 3.11+", out.getvalue())
            self.assertEqual(execv.call_args_list,
                             [mock.call("/opt/python3.12", ["/opt/python3.12", "-I", str(path), "--quiet"])] * calls)

    def run_old(self, path: str) -> tuple[int, str]:
        with tempfile.TemporaryDirectory() as tmp:
            r = subprocess.run(
                [OLD_PYTHON, str(SYNC / "check.py"), "--claude-home", f"{tmp}/claude", "--codex-home", f"{tmp}/codex",
                 "--apply", "--profile", "server"],
                env={**os.environ, "PATH": path, "HOME": tmp}, capture_output=True, encoding="utf-8", timeout=60)
            return r.returncode, r.stdout

    @unittest.skipUnless((python_version(OLD_PYTHON) or (9, 9)) < (3, 11), f"{OLD_PYTHON} is not older than 3.11")
    @unittest.skipUnless(newer_python(), "no python3.11+ on PATH under a versioned name")
    def test_check_hands_over_to_a_newer_python(self) -> None:
        self.assertEqual(self.run_old(os.environ["PATH"]), (0, "sync check: ok\n"))

    @unittest.skipUnless((python_version(OLD_PYTHON) or (9, 9)) < (3, 11), f"{OLD_PYTHON} is not older than 3.11")
    @unittest.skipIf(newer_python("/usr/bin:/bin"), "/usr/bin holds a newer Python")
    def test_check_says_so_when_there_is_no_newer_python(self) -> None:
        code, out = self.run_old("/usr/bin:/bin")
        self.assertEqual(code, 2)
        self.assertIn("[sync-check] check.py needs Python 3.11+", out)


if __name__ == "__main__":
    unittest.main(verbosity=1)
