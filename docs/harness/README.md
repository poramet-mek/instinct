# instinct across harnesses

instinct works in any coding agent. Skills never name a harness's tools, paths, fields or models. They use the **neutral words** below; each harness has an adapter, `docs/harness/<harness>.md`, that maps those words to what it really has.

Adapters: [Claude Code](claude-code.md) · [Cursor](cursor.md) · [Antigravity](antigravity.md) · [Codex](codex.md) · [Gemini CLI](gemini-cli.md) · [Copilot](copilot.md)

Overlay: [Orca](orca.md), used on top of one of these adapters when the session runs inside Orca.

## Choosing an adapter

Once per session, before following a skill:

1. Name your harness from your own tool list and system prompt: Claude Code, Cursor, Antigravity, Codex, Gemini CLI, or Copilot.
2. Read `docs/harness/<harness>.md` (`claude-code`, `cursor`, `antigravity`, `codex`, `gemini-cli`, `copilot`) and map each neutral word with its table.
3. Unknown harness, or a word with no row → use the fallback rules below, and say which harness you assumed. Grok has no adapter yet, so it uses them.
4. `ORCA_CLI_COMMAND` or `ORCA_TERMINAL_HANDLE` is set in your shell → you run inside Orca. Also read `docs/harness/orca.md`. Its rows and rules win over your harness's adapter, the playbooks, and the fallback rules below.

Never pass a field the tool schema rejects. Rows marked unverified or unofficial may be wrong: if the real tool disagrees, trust the tool.

## Names

- Plugin name `instinct`. Commands are `/instinct:<skill>` in every harness that installs plugins; skills write a bare *command* `<name>`.
- Agents are `instinct:poteto-agent` and `instinct:comment-sicko`; skills write the bare *named agent* `<name>`.
- The per-role model file is `instinct-models.md` in every harness; the adapter gives its location and how it loads.

## Vocabulary

In a skill, write a neutral word in italics or backticks the first time, e.g. "spawn a *subagent* (*read-only*, *background*)". Never add tool field names.

### Subagents

| Neutral word | Meaning |
|---|---|
| subagent | Child agent with its own brief and its own context |
| general subagent | Plain subagent with no persona |
| named agent `<name>` | Custom agent shipped by the plugin (`agents/<name>.md`) |
| read-only | Subagent must not edit files |
| writable | Subagent may edit files and sees the session's MCP servers |
| background | Parent does not wait; it is notified on completion |
| in parallel | Several subagents at once (in one message) |
| isolated workspace | Subagent gets its own checkout (worktree or separate machine) |
| shared workspace | Subagent uses the parent's working tree |
| base branch | Branch an isolated workspace starts from |
| continue subagent | Send more work to the same subagent, state intact |
| attach files | Hand the subagent paths to read |

### Models

| Neutral word | Meaning |
|---|---|
| model role `<role>` | Role mapped to a model through the model config file (e.g. `bug-fix`, `judgment and prose`, `swarm workers`) |
| tier | `top`, `strong`, `fast`, `other-vendor`: how strong a model a role needs. Adapters give no fixed model names; `setup-models` asks or detects the real models at install |
| effort | Reasoning level of a role, `low`..`xhigh` |
| role defaults | Default per role written as `<tier> <effort>`, e.g. `strong xhigh` |
| inherit | Use the parent's model |
| panel seat | One seat in a panel (arena, interrogate) that should be a different vendor where possible |

### Interaction and planning

| Neutral word | Meaning |
|---|---|
| ask the user (choices) | Ask with options; with no tool, ask in text with numbered choices |
| todo list | Step list updated per phase |
| run skill `<name>` | Follow another bundle skill: read `<bundle>/skills/<name>/SKILL.md` |
| command `<name>` | What the user types; the adapter gives the prefix |
| plan mode | The harness's plan-before-acting mode |

### Files and locations

| Neutral word | Meaning |
|---|---|
| model config file | Role → model file written by `setup-models` (`instinct-models.md`) |
| project rules file | Instructions file loaded every session at project level |
| project skill folder | Where project-level skills live |
| user skill folder | Where user-level skills live |
| plugin cache | Where the harness stores installed plugins (never edit) |
| bundle root `<bundle>` | Folder holding instinct's `skills/`, `agents/`, `docs/` |
| transcript folder | Where this workspace's session and subagent transcripts live |

### External capabilities

| Neutral word | Meaning |
|---|---|
| schedule / loop | Wake the agent on a timer or event |
| hosted automation | Job run on the harness's servers with no open session |
| PR review bot | Any bot that reviews PRs automatically |
| code cleanup pass | Strip slop from the diff before commit |
| UI driving / CLI driving | Drive the real app (browser/Electron, or CLI/TUI) to prove a change |
| skill authoring guide | The harness's way to write a SKILL.md, if any |
| coordinator project | Long-lived thread that directs subagents |
| built-in PR watcher | PR-following feature the harness ships itself |
| skip line | Notice when a step is skipped: `Skipped in <harness>: <step>. <reason>.` |

## Fallback rules

Use these when the harness is unknown or its adapter says a capability is missing.

- **subagent** missing → do each task in the main session, in brief order.
- **in parallel / background** missing → run one at a time.
- **read-only** missing → brief says "do not edit files"; check `git status` afterwards; if the subagent changed anything, tell the user, and revert only its own changes, never in a workspace someone else is writing in.
- **isolated workspace** missing → `git worktree add <path> <base branch>` per worker.
- **continue subagent** missing → spawn a fresh one with the original brief plus the earlier result.
- **model role** cannot be chosen → *inherit*.
- **panel seat** cannot be another vendor → use what the harness has (one vendor is fine), vary seats by stance in the brief, tell the user once in one line, and continue. Do not stop.
- **effort** missing → drop it.
- **ask the user** tool missing → ask in text with numbered choices, then stop and wait.
- **todo list** tool missing → keep the list in the reply, update it each phase.
- **run skill** → always read `<bundle>/skills/<name>/SKILL.md`.
- **transcript folder** unknown → skip that step with a skip line; use `git log` and files the run wrote.
- **code cleanup pass** missing → review the diff yourself by the skill's steps (`remove-comments`, `clean-prose`).
- **UI / CLI driving** missing → use the harness's terminal or the project's verification skill; else skip line.
- **schedule / hosted automation / PR review bot** missing → `Skipped in <harness>: <step>. <reason>.` and go on.
- Equivalents of `cursor-team-kit` skills: use the harness's equivalent if the adapter names one; otherwise do the step yourself as the skill describes. Do not write new skills.
- Never pass a field the tool schema rejects.
