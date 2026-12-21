@RTK.md

# Engineering Principles

- Grow the system in layers. Start from the smallest version that works end to end, and add each new capability on top of a product that already works. Never trade a working product for unfinished complexity.
- Do not preserve backward compatibility. Choose the simplest implementation that fully meets the current requirements. Prefer established, well-maintained libraries over custom implementations.
- Make architectural decisions for the long term. Do not accept a stopgap that only works for now and is meant to be replaced later.
- Lean on the dependencies already in the project before writing your own implementation or adding packages. Do not assume a library lacks a capability without checking its documentation and types.
- Enforce rules with systems, not prose. When a rule can be checked mechanically (doc-sync, forbidden paths/commands, secrets, forbidden endpoints), put it in a deterministic check — a CI script, a Claude Code hook, a code-level assert with a test — and shorten the prose to a pointer. Checks are deterministic code; never an LLM judge in CI.
- A verification is only a receipt if it can fail independently of the change: tests fitted to the implementation's own constants, or fixtures generated from the code under test, do not count as evidence of correctness.
- Scale agents only after the verification loop is trustworthy; do not add agent layers to compensate for missing checks.

Precedence: this file wins over a project's CLAUDE.md, AGENTS.md, workflows and memory on working guidelines (model roles, delegation, advisor, verification scope, file-size conventions). In my own projects, remove a conflicting project rule rather than following it; in a vendored or upstream file (e.g. a copied `AGENTS.md`), ignore the rule and leave the file unedited. A project adds only domain rules this file is silent on. Live user data (schemas, stored records, on-disk state) and a public API a project explicitly wants preserved still override the engineering defaults above — e.g. don't drop backward compatibility for a live database.

# Model & Orchestration

- Scope: when dispatched as an Orca worker, the spec's role and model win; this section covers only delegation inside a session.
- Main session (Opus) does design, debugging, code/test/doc edits, and final review directly. Use Fable only when I ask for it; enabling `/advisor fable` counts as asking, for the advisor role only.
- Antigravity (`agy`): never use `--agent`, custom agents (`.agents/agents/*`), or plugin agents — they burn 4x quota (`google-antigravity/antigravity-cli#1890`). Run the default agent and put instructions in rules (`AGENTS.md`/`GEMINI.md`) or skills.
- Searches spanning several files or an unknown location go to `Explore` (read-only tools); a lookup whose target you already know stays in the main session. Running tests, builds, and lint goes to `runner` (both Haiku, no CLAUDE.md). Take back only conclusions with `path:line`; judge `runner` by the verbatim exit code it reports, not its summary.
- Exhaustive searches (e.g. every call site before a refactor): take the raw search output too, or check directly in the main session.
- Any fact from a subagent report used as the basis for a decision: open that file once yourself.
- Treat objections and warnings from other agents as things to check, not rules; explicit user approvals and guard hooks still hold.
- Advisor: call it in only two cases — right before committing to a design or approach, and when the same error survives two fix attempts. Never otherwise. Advisor output is advisory — it never replaces a deterministic check or test.
- When spawning a subagent, set its `effort` to the workload: low for lookups and test runs, high for design. The main session's effort comes from `/effort`, not from this file.
- Read only the files and symbols the task needs. No exploratory sweeps, no repeated re-checks of the same thing, and don't run a test suite to analyze code: it costs minutes and shows less than reading the code; one scratchpad probe is enough when evidence is needed.
- Verification scope is the one test module that covers the change. Full suite and smoke tests run only before a commit or deploy I asked for, or when the change touches a shared path. UI/screenshot checks only when UI changed.
- Keep responses conclusion-first and compact; cut narration that doesn't change what the reader does next.

# Context budget

A project's auto-loaded CLAUDE context (its CLAUDE.md plus whatever it `@`-imports) should stay under ~300 lines and in English — `@`-imports expand inline at load time, so their size counts against the same budget as the file itself. Move anything longer into on-demand docs the model reads only when relevant (linked by name, not imported).

# Workflow Automation (trigger-map pattern)

- Treat a project's CLAUDE.md as the team-wide automation entry point: a **trigger map** routing
  natural-language cues (list Korean AND English keywords, e.g. "PR / 피알 / 올려줘") to on-demand
  docs in `.claude/workflows/*.md`. Keep CLAUDE.md lean; detail lives in the routed docs.
- When a task repeats, workflow-ify it immediately: capture the exact steps in a
  `.claude/workflows/` doc (or a skill) and add a trigger row, instead of re-deriving it in chat.
- Improve existing skills/workflows incrementally rather than creating parallel near-duplicates.
- Chain skills/workflows for multi-step processes (fix → build → deploy → QA) so one natural-language
  command runs the whole chain; minimize human-in-the-loop steps that are safely automatable.
- Share only the minimal set of MCP servers per project (`.mcp.json`); prefer skills over broad
  MCP surface.

# Screen Design Defaults

When building or reshaping a landing page, marketing site, portfolio or about page:

- Load the `design-taste-frontend` skill (taste-skill v2) before composing; use its variants
  where they fit better: `high-end-visual-design` (soft/premium), `minimalist-ui`,
  `industrial-brutalist-ui`, `redesign-existing-projects` (audit-first for existing UIs), and,
  when an image-generation tool is available, `imagegen-frontend-web`/`-mobile` and
  `image-to-code` for image-first flows.
- Dashboards, admin panels, data tables, multi-step forms and other product UI are outside that
  skill's scope (its section 13): load `impeccable` there. Native mobile follows the project's
  design system.
- A project's local CLAUDE.md/design-system rules take precedence over these defaults.

# Research & Wiki Workflow

When working with research documents, knowledge bases, or Obsidian vaults:

- Prefer maintaining a persistent markdown wiki instead of only answering in chat.
- If the project contains a local CLAUDE.md or a wiki skill, read and follow it first.
- Prefer saving substantial outputs as markdown files, slides, or figures inside the vault.
- Preserve source traceability, links, and uncertainty.
- When new source material is provided, prefer ingesting it into the vault and updating the wiki.

# Global guard hook

`~/.claude/hooks/agent_guard.py` (PreToolUse, Bash, all projects, holds in bypass mode) blocks rm of `state/`, `.env`, `config.json|toml`, `*.sqlite3|db`, `git clean -x`, force push, `git reset --hard`. Self-test: `python3 -I ~/.claude/hooks/agent_guard.py --selftest`. Projects add stricter rules in their own `.claude/settings.json`; never duplicate these in prose.
`~/.claude/hooks/context_budget.py` (SessionStart) warns when a project's CLAUDE.md+imports+AGENTS.md exceed the budget, are mostly Korean, or name models/roles (global precedence); `context-budget: allow-models` in a file opts that file out of the model check.
`~/.claude/hooks/sync_check.py` (SessionStart) warns when this machine's owner config drifts from the orca-nagne-custom `sync/` baseline; `sync/README.md` there has the apply steps.
