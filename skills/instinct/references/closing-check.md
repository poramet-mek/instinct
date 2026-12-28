# Closing check

Run this when a task that changed files is ending, before the final reply. It looks outside the task for what the work revealed. Its result is advice in the reply, never a gate.

| Signal | How to measure | Suggest |
|---|---|---|
| A file in the diff had three or more bug fixes in 90 days | `git log --since="90 days ago" --oneline -- <file>` | **find-better-architecture** on that module |
| The operator corrected the same kind of mistake twice in this session | Read your own chat | **prevent-mistakes** |
| A lesson from this session will still hold in six months | Read your own chat | **learn-lessons** |
| The diff changes a name, flag, or path that a doc mentions | Search the docs and the README for it | Name the lines to update. Fix them now when the edit is small |
| The task made a choice that is hard to undo, and no ADR records it | The test in `adr-template.md` | Write the ADR |
| `node ../scripts/project/test-runs.mjs since` prints `DUE` on trunk | Its own list of what landed | The Integration check playbook, by an agent that wrote none of it |
| A step took more than one round | The Done by column | Say that its level was rated too low |
| The newest period report for this project group is older than seven days | `node ../scripts/project/worklog.mjs last-report` | The skill after `written by:` for the period, or **write-report** when the line names none. `unknown` is no signal |

Rules.

- Give at most three suggestions. Each one states the evidence that raised it and what it costs.
- "No suggestions" is a valid result. Never invent one.
- Never start a suggestion that spawns subagents without the operator's go. Do a small doc fix yourself.
- A task whose every step is `S` checks only the doc row.
- A worker never runs this check. The lead does.
- Inside Orca, when this session started workers, run `node ../scripts/orca/team.mjs cleanup` once their work is in your branch. It removes the worker worktrees and branches that hold nothing more, and keeps the rest. When it keeps one only for untracked files, look at the files it names: when they are scratch whose content already reached you in the worker's report, run it again with `--drop-untracked`. Put what it kept, and why, in the reply.
- Parked questions are not suggestions and do not count toward the three. When `node ../scripts/project/questions.mjs list` prints any for this project, put them first in the reply.
