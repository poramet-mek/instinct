# Adapter: Antigravity

Read once per session, then map each neutral word with the table below. Sources: research notes kept outside this repository, tags [A1-A4]. Rows marked "not found in docs" use the fallback in `README.md`.

## Mapping

| Neutral word | Antigravity |
|---|---|
| subagent | `invoke_subagent` (define new kinds with `define_subagent`); nests up to 10 levels |
| general subagent | `invoke_subagent` with no custom agent |
| named agent `<name>` | `.agents/agents/<name>.md` or `~/.gemini/config/agents/`. For work that edits files or runs commands use the built-in `self` subagent instead, and have its brief read `<bundle>/agents/<name>.md`: as a plugin agent, `poteto-agent` got no write or shell tools (measured, agy 1.6.4) |
| read-only | no flag: restrict the agent's `tools` to non-writing tools; else brief "do not edit files" + check `git status` |
| writable | default |
| background / in parallel | async/background supported |
| isolated workspace | not found in docs → parent runs `git worktree add <path> <base branch>` per worker and puts the path in the brief |
| shared workspace | default |
| base branch | in `git worktree add <path> <branch>` |
| continue subagent | message the idle subagent, or `@name` |
| attach files | paths in the brief |
| model role / effort | tier only (`pro` / `flash` / `inherit`); no effort → drop it |
| tier `top` / `strong` / `fast` | `setup-models` asks the user which model option fills each tier; no fixed names here |
| panel seat `other-vendor` | not available (one vendor): mix tiers or *inherit*, vary seats by stance, tell the user once in one line, continue |
| inherit | `inherit` |
| ask the user | no tool found → ask in text with numbered choices and wait |
| todo list | no tool found → keep the list in the reply, update each phase |
| run skill `<name>` | read `<bundle>/skills/<name>/SKILL.md` |
| command `<name>` | `/instinct:<name>` as a plugin; skill name otherwise (slash invocation unverified) |
| model config file | `~/.gemini/config/rules/instinct-models.md` (global rule, loaded every session — unverified) |
| project rules file | `AGENTS.md` / `GEMINI.md` or `.agents/rules/*.md` |
| project / user skill folder | `.agents/skills/` / `~/.gemini/config/skills/` |
| plugin cache | `~/.gemini/config/plugins/<plugin>/` |
| transcript folder | not found in docs → skip line; use `git log` and files the run wrote |
| schedule / loop | `/schedule` |
| hosted automation | `/automation` (background automations) |
| PR review bot | review threads on the forge (`gh`) |
| code cleanup pass | none → review the diff yourself |
| UI / CLI driving | the harness's browser/terminal, or the project's verification skill |
| skill authoring guide | Agent Skills format |

## Not available

- Read-only flag, per-subagent isolation, ask tool, todo tool, transcript path, effort, other-vendor models.

## Install

- Customization budget is 20,000 tokens shared by skills, subagents, workflows and MCP. The full bundle may exceed it: **install only the skills you use**.
- Copy chosen `skills/<name>/` to `.agents/skills/` (or `~/.gemini/config/skills/`), `agents/*` to `.agents/agents/`.
- As a plugin (tested): `agy plugin install <dir>` converts this Claude Code plugin into `~/.gemini/config/plugins/instinct/` with skills, agents and docs. Install from a clean export (`git archive HEAD | tar -x -C <dir>`): installing from the working repo failed on Windows with "Access is denied" while renaming the temp folder.
- Or copy files: `node scripts/install.mjs antigravity`.
