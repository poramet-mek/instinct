---
name: log-work
description: "Keep and read the worklog: what was done, why, and what came of it, by project, project group, task, ticket, or date range. Use for /log-work, 'what did I do this week', 'show the worklog for <project or ticket>', or when a playbook says to add a worklog entry."
disable-model-invocation: true
---

# Log work

The worklog answers three questions for any project, group, task, ticket, or date range: what was done, why, and what came of it. The **write-report** skill writes reports from it.

Most of the worklog is never written by hand. The script reads it from records that already exist: commits, the history of the task files, and the Orca ledger. You add an entry only for what those records cannot show.

The script is `../instinct/scripts/project/worklog.mjs`, from this skill's folder. Run it with `node`. It needs the project to be recorded, per the **setup-project** skill. For a project nobody recorded, `add` prints `skipped` and changes nothing. Say so once and go on.

## What the script reads by itself

| Record | Becomes |
|---|---|
| A commit by the repository's git user | What changed, with the ticket id when the subject carries one |
| A task file added with a `**Goal:**` line | The task started, and why |
| A box ticked in a task file | A step finished, with its date |
| An Orca worker started | Who did the step, at which level |

Add no entry for any of these.

## When to add an entry

| Moment | `--kind` | Say |
|---|---|---|
| A problem cost real time | `problem` | What went wrong, and what solved it |
| You made a choice and no ADR records it | `decision` | The choice and its reason |
| The work cannot continue | `blocked` | What stops it, and who can unblock it |
| A task ends | `done` | What changed for the user, and what remains |
| Work with no task file ends: an investigation, a review, research | `start`, then `done` | The question, then the finding |
| A result that has no box to tick | `milestone` | The result |
| Work outside the code: a meeting, a call, a setup | `note` | What was settled |

```
node worklog.mjs add --kind done --task <task name> --ticket <id or NO-TICKET> \
  --text "<one or two plain sentences>" --evidence <commit, PR, or path>
```

Rules for an entry.

- Only the lead writes entries. A subagent or a worker reports, and the lead writes one entry that covers the reports. Two entries never describe the same result.
- Write the outcome, not the activity. "Refunds now round like charges do" is an entry. "Edited three files" is not.
- Give evidence as a pointer: a commit, a PR number, or a path. Repeat `--evidence` for each one.
- Never put a secret, a credential, or customer data in an entry.
- An entry is never edited. A wrong one gets a new entry that corrects it.

## Read the worklog

```
node worklog.mjs query                                  # this project, the last 7 days
node worklog.mjs query --group <group> --from 2026-12-21 --to 2026-12-27
node worklog.mjs query --project <name> --task <task name>
node worklog.mjs query --all --ticket PAY-12 --json
```

With no filter, the query covers the project you stand in. `--all` covers every recorded project. `--all-authors` adds commits by other people.

The output ends with a Gaps section. A gap is a day with commits and no stated purpose, or a block nobody closed. A gap is a question for the operator. Never fill one with a guess.

## Where it lives

Entries are JSON lines in `~/.instinct/worklog/<group>/<project>/<yyyy-mm>.jsonl`, outside every repository. The lasting record of a project stays in its repository: the task files, the specs, and the ADRs.

**Reply:** for a query, the timeline grouped by project and day, then the gaps. For an entry, the line the script printed.
