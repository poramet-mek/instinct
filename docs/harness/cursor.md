# Adapter: Cursor (agent + CLI)

Read once per session, then map each neutral word with the table below. Never pass a field the tool schema rejects. Sources: research notes kept outside this repository, tags [C1-C6] and the original pstack skills (written in Cursor terms). Cursor docs currently redirect to `docs.grok.com/build/agents-window/...`.

## Mapping

| Neutral word | Cursor |
|---|---|
| subagent | tool `Task` |
| general subagent | `subagent_type: generalPurpose` |
| named agent `<name>` | `subagent_type: "<name>"` (from `.cursor/agents/` or the plugin; plugin form `instinct:<name>` if required) |
| read-only | `readonly: true` (also strips MCP) |
| writable | `readonly: false` |
| background / in parallel | `run_in_background: true` (docs call it `is_background`); several `Task` calls in one message |
| isolated workspace | `environment: "cloud"` (cloud subagent) or a worktree |
| shared workspace | `environment: "local"` |
| base branch | `cloud_base_branch: <branch>` |
| continue subagent | `resume` with the agent ID |
| attach files | `file_attachments` |
| model role / effort | a model slug (effort is part of the slug, e.g. `-high`, `-xhigh`) |
| tier `top` / `strong` / `fast` / `other-vendor` | no fixed names here: `setup-models` lists slugs with `agent models` / `--list-models` and asks the user which fills each tier |
| panel seat | Cursor offers several vendors: give each seat a different vendor's slug |
| inherit | omit `model`, use `generalPurpose` |
| ask the user | `AskQuestion` |
| todo list | Cursor todo tool (not confirmed in docs this round); else keep the list in the reply |
| run skill `<name>` | `/<name>` or read `<bundle>/skills/<name>/SKILL.md` |
| command `<name>` | `/instinct:<name>` as a plugin; `/<name>` when copied into a skill folder |
| model config file | `~/.cursor/rules/instinct-models.md` (always-applied user rule; if Cursor only loads `.mdc` there, add `alwaysApply: true` frontmatter — unverified) |
| project rules file | `.cursor/rules/*.mdc` or `AGENTS.md` |
| project / user skill folder | `.agents/skills/` or `.cursor/skills/` / `~/.agents/skills/`, `~/.cursor/skills/` |
| plugin cache | `~/.cursor/plugins/` |
| transcript folder | `~/.cursor/projects/<slug>/agent-transcripts/` (from the earlier adapter, unverified) |
| schedule / loop | `/loop` |
| hosted automation | Cursor Automations |
| PR review bot | Bugbot (or any bot reviewing the PR) |
| code cleanup pass | `/deslop` from `cursor-team-kit` if installed, else review the diff yourself |
| UI / CLI driving | `control-ui` / `control-cli` from `cursor-team-kit` if installed, else the project's verification skill or the terminal |
| skill authoring guide | `/create-skill` (built-in) |
| plan mode | Cursor Plan Mode |
| coordinator project | Cursor Project |

## Not available

- Nothing major. Without `cursor-team-kit`, use the fallbacks above.

## Install

- `/add-plugin` or the marketplace (manifest at `.cursor-plugin/plugin.json`).
- Or copy `skills/*` to `.agents/skills/` and `agents/*` to `.cursor/agents/`.
