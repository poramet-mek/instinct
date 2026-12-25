# Adapter: GitHub Copilot (agent mode / cloud agent / CLI)

Read once per session, then map each neutral word with the table below. Sources: research notes kept outside this repository, tags [P1-P5].

## Mapping

| Neutral word | Copilot |
|---|---|
| subagent | custom agent via `/agent` or `--agent` (no confirmed programmatic spawn tool) → if you cannot call one, do the work in the main session |
| general subagent | same; else main session |
| named agent `<name>` | `.github/agents/<name>.agent.md` or `~/.copilot/agents/` |
| read-only | restrict `tools` in the agent file; else brief + check `git status` |
| writable | default |
| background / in parallel | not found → one task at a time |
| isolated workspace | whole session only (`copilot --cloud` or cloud agent); per worker use `git worktree add` |
| shared workspace | default |
| continue subagent | not found → spawn fresh, paste the earlier result |
| attach files | paths in the brief |
| model role / effort | `model` in the agent file works in the IDE only, not the cloud agent; effort not found → drop it |
| tier / panel seat | no fixed names here: `setup-models` asks the user (`/model`, `--model`); if unset, *inherit*; one-vendor panel → tell the user once in one line, continue |
| inherit | leave `model` unset |
| ask the user | `ask_user` (disabled by `--no-ask-user` → ask in text with numbered choices) |
| todo list | not found → keep the list in the reply |
| run skill `<name>` | read `<bundle>/skills/<name>/SKILL.md` |
| command `<name>` | `/instinct:<name>` as a plugin; skill name otherwise (unconfirmed) |
| model config file | `.github/instructions/instinct-models.instructions.md` (unverified) |
| project rules file | `.github/copilot-instructions.md` or `AGENTS.md` |
| project / user skill folder | `.github/skills/`, `.claude/skills/`, `.agents/skills/` / `~/.copilot/skills/`, `~/.agents/skills/` |
| transcript folder | `~/.copilot/session-state/<session>/` |
| schedule / loop / hosted automation | not found → skip line |
| PR review bot | review threads on GitHub (Copilot code review counts as one) |
| code cleanup pass / UI driving / skill authoring guide | fallback in `README.md` |

## Not available

- Parallel subagents, continue subagent, per-subagent model in the cloud agent, schedule, todo tool.

## Install

- `/plugin install` or `copilot plugin`.
- Or copy `skills/*` to `.github/skills/` or `.agents/skills/`, `agents/*` to `.github/agents/<name>.agent.md`.
- Cloud agent: personal skills must live in `.copilot/skills/` of the dotfiles repo.
