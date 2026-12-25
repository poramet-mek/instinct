# Adapter: Gemini CLI

Read once per session, then map each neutral word with the table below. Sources: research notes kept outside this repository, tags [G1-G5].

## Mapping

| Neutral word | Gemini CLI |
|---|---|
| subagent | call the tool named after the agent (`.gemini/agents/<name>.md`); subagents cannot spawn subagents |
| general subagent | needs a general agent in `.gemini/agents/` (proposal: ship `general.md` with the bundle); else do the work in the main session |
| named agent `<name>` | `.gemini/agents/<name>.md` or `~/.gemini/agents/` |
| read-only | no flag: restrict the agent's `tools`; else brief + check `git status` |
| writable | default |
| background / in parallel | not found in docs → one subagent at a time |
| isolated workspace | not found → `git worktree add` per worker |
| shared workspace | default |
| continue subagent | not found → spawn fresh, paste the earlier result into the brief |
| attach files | paths in the brief |
| model role / effort | `model` in the agent file (default inherit); effort not found → drop it |
| tier `top` / `strong` / `fast` | no fixed names here: `setup-models` asks the user; until set, *inherit* |
| panel seat `other-vendor` | not available: all seats *inherit*, vary seats by stance, tell the user once in one line, continue |
| inherit | leave `model` unset |
| ask the user | `ask_user` (1-4 multiple-choice questions) |
| todo list | `write_todos` (and `tracker_*`) |
| run skill `<name>` | read `<bundle>/skills/<name>/SKILL.md` |
| command `<name>` | `/instinct:<name>` when installed as an extension; skill name otherwise (unconfirmed) |
| model config file | `~/.gemini/instinct-models.md`, imported from `~/.gemini/GEMINI.md` (`@instinct-models.md`) so it loads every session (unverified) |
| project rules file | `GEMINI.md` (or set `context.fileName` to read `AGENTS.md`) |
| project / user skill folder | `.gemini/skills/` or `.agents/skills/` / `~/.gemini/skills/`, `~/.agents/skills/` |
| plugin cache | extensions (path not found) |
| transcript folder | `~/.gemini/tmp/<project_hash>/chats/` |
| schedule / loop / hosted automation | not found → skip line; continue long work in one session |
| PR review bot | review threads on the forge |
| code cleanup pass / UI driving / skill authoring guide | fallback in `README.md` |

## Not available

- Parallel subagents, nested subagents, continue subagent, isolation, effort, other-vendor models, schedule.

## Install

- Copy `skills/*` to `.agents/skills/` or `.gemini/skills/`, `agents/*` to `.gemini/agents/`.
- Or wrap as an extension.
