# Adapter: Claude Code

Read once per session, then map each neutral word in a skill (see `README.md`) with the table below. Never pass a field the tool schema rejects. Sources: the earlier Claude Code adapter and research notes kept outside this repository.

## Mapping

| Neutral word | Claude Code |
|---|---|
| subagent | tool `Agent` |
| general subagent | `subagent_type: "general-purpose"` |
| named agent `<name>` | `subagent_type: "instinct:<name>"` (e.g. `instinct:poteto-agent`, `instinct:comment-sicko`); bare `<name>` if copied into `.claude/agents/` |
| read-only | `subagent_type: "Explore"` (still has `Bash`): brief says "do not edit files", then check `git status` after it returns |
| writable | `general-purpose` or a named agent (sees the session's MCP servers) |
| background / in parallel | default; send several `Agent` calls in one message |
| isolated workspace | `isolation: "worktree"` (or `"remote"` where available); name the branch/commit in the brief |
| shared workspace | omit `isolation` |
| base branch | brief tells the worker to check out `<branch>` first |
| continue subagent | `SendMessage` to the agent ID |
| attach files | put paths in the brief |
| model role / effort | `model` and `effort` (`low`..`xhigh`) on the `Agent` call, read from the model config file |
| tier `top` / `strong` / `fast` | no fixed names here: `setup-models` reads the `model` enum in the `Agent` schema and asks the user which alias fills each tier |
| panel seat `other-vendor` | not available (one vendor): use the tiers or *inherit*, vary seats by stance in the brief, tell the user once in one line, continue |
| inherit | omit `model` |
| ask the user | `AskUserQuestion`; absent in `-p` mode → ask in text with numbered choices |
| todo list | `TodoWrite` if present, else keep the list in the reply |
| run skill `<name>` | `Read` `<bundle>/skills/<name>/SKILL.md` and follow it (the `Skill` tool refuses `disable-model-invocation` skills) |
| command `<name>` | `/instinct:<name>` as a plugin; `/<name>` when copied into `.claude/skills/` |
| model config file | `~/.claude/rules/instinct-models.md` (no frontmatter; loaded every session). A project's `.claude/rules/instinct-models.md` adds to it and wins role by role |
| project rules file | `CLAUDE.md` (does not read `.mdc`) |
| project / user skill folder | `.claude/skills/` / `~/.claude/skills/` |
| plugin cache | `~/.claude/plugins/` |
| transcript folder | `~/.claude/projects/<slug>/<session>.jsonl`, slug = cwd with `/`, `\`, `.`, `:` replaced by `-`; subagents in `<session>/subagents/` |
| schedule / loop | `/loop`; `/schedule` (cloud) |
| hosted automation | `/schedule` cloud scheduled task if available, else skip line |
| PR review bot | ordinary review threads on the forge (`gh`) |
| code cleanup pass | `simplify` skill if present, else review the diff yourself (fallback) |
| UI / CLI driving | `run` skill or Claude in Chrome if present, else drive via `Bash` |
| skill authoring guide | `skill-creator` skill if present, else the Agent Skills format |
| plan mode | Claude Code plan mode |
| coordinator project | none: the main session is the coordinator |

## Not available

- Other-vendor panel seats → one vendor, one-line notice. Inside Orca they are available, see `orca.md`.
- True read-only flag → `Explore` + `git status` check.

## Install

- Plugin: `/plugin marketplace add <repo>`, then `/plugin install instinct@<marketplace>` (manifest at `.claude-plugin/plugin.json`).
- Or copy/symlink `skills/*` to `.claude/skills/` (Claude Code does not read `.agents/skills/`) and `agents/*` to `.claude/agents/`.
- `setup-models` writes `~/.claude/rules/instinct-models.md` as `<role>: <model> <effort>` lines.
