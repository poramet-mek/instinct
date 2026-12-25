# Adapter: Codex CLI

Read once per session, then map each neutral word with the table below. Sources: research notes kept outside this repository, tags [X1-X5]. **[X5] is an unofficial source**; rows citing it are unconfirmed.

## Mapping

| Neutral word | Codex |
|---|---|
| subagent | no callable tool name: ask in prose, "spawn a subagent to ..." |
| general subagent | spawn in prose without naming an agent |
| named agent `<name>` | `.codex/agents/<name>.toml` or `~/.codex/agents/` (convert `agents/*.md` to TOML) |
| read-only | none: subagents inherit the parent sandbox → brief "do not edit files" + check `git status` |
| writable | default |
| background / in parallel | supported (capped by `max_concurrent_threads_per_session`) |
| isolated workspace | not found per subagent → parent runs `git worktree add` per worker |
| shared workspace | default |
| base branch | in `git worktree add <path> <branch>` |
| continue subagent | route the follow-up to the same subagent; list with `/subagents` |
| attach files | paths in the brief |
| model role / effort | `model` + `model_reasoning_effort` (`low`..`ultra`) in the agent's TOML |
| tier `top` / `strong` / `fast` | no fixed names here: `setup-models` asks the user which available model fills each tier |
| panel seat `other-vendor` | not available (one vendor): use different models per seat, tell the user once in one line, continue |
| inherit | leave `model` unset |
| ask the user | `request_user_input` in Plan mode only [X5]; otherwise ask in text with numbered choices |
| todo list | `update_plan` [X5]; else keep the list in the reply |
| run skill `<name>` | read `<bundle>/skills/<name>/SKILL.md` |
| command `<name>` | `/instinct:<name>` as a plugin; otherwise `$<name>` or the skill name (unconfirmed) |
| model config file | `~/.codex/instinct-models.md`, referenced from `~/.codex/AGENTS.md` so it loads every session (Codex has no rules folder) |
| project rules file | `AGENTS.md` (or `AGENTS.override.md`) |
| project / user skill folder | `.agents/skills/` / `$HOME/.agents/skills/` |
| plugin cache | path not found in docs |
| transcript folder | `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl` (maybe `.jsonl.zst`) [X5] |
| schedule / loop | Codex app Automations (cron, thread heartbeat); CLI has none → watcher subagent |
| hosted automation | Codex app Automations, else skip line |
| PR review bot | review threads on the forge |
| code cleanup pass / UI driving / skill authoring guide | none → fallback in `README.md` |

## Not available

- Read-only, per-subagent isolation, ask tool outside Plan mode, other-vendor models, a directly callable subagent tool.

## Install

- Copy `skills/*` to `.agents/skills/`; convert `agents/*.md` to `.codex/agents/*.toml`.
- Or install as a Codex plugin.
