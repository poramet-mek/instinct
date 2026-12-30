---
name: log-work
description: "Keep and read the worklog: what was done, why, and what came of it, by project, project group, task, ticket, or date range. Use for /log-work, 'what did I do this week', 'show the worklog for <project or ticket>', or when a playbook says to add a worklog entry."
disable-model-invocation: true
---

# Log work

The worklog answers three questions for any project, group, task, ticket, or date range: what was done, why, and what came of it. The operator's reports are written from it, so work nobody logged is missing from the report.

**Log every piece of work when it ends, before the reply that says so.** One result, one entry. This holds for code and for work with no code: an investigation, a test round, a training, a manual, a call. It holds in a repository nobody recorded too.

The script is `../instinct/scripts/project/worklog.mjs`, from this skill's folder. Run it with `node`.

```
node worklog.mjs add --kind done --task <task name> --ticket <id or NO-TICKET> --work <kind> \
  --text "<one or two plain sentences>" --evidence <commit> --evidence <run id>
```

## When to add an entry

| Moment | `--kind` | Say |
|---|---|---|
| Work ends, with or without a task file | `done` | What changed for the user, or what was found, and what remains |
| Work starts that will not end in this session | `start` | What it is for |
| A part is finished and the whole is not | `milestone` | The result so far |
| A problem cost real time | `problem` | What went wrong, and what solved it |
| You made a choice and no ADR records it | `decision` | The choice and its reason |
| The work cannot continue | `blocked` | What stops it, and who can unblock it |
| Work outside the code: a meeting, a call, a setup | `note` | What was settled |

Rules for an entry.

- Only the lead writes entries. A subagent or a worker reports, and the lead writes one entry that covers the reports. Two entries never describe the same result.
- Write the outcome, not the activity. "Refunds now round like charges do" is an entry. "Edited three files" is not.
- Say how far the work got, in the same text. Name each of these that holds: one side is built and the other is not, it was tested with a mock or with simulated hardware only, it is on a branch and not merged. "Refunds round like charges do (app side only, tested with the mock server, on `fix/refund`)" is an entry. Without the level, a report reads it as ready for use.
- What someone else did is its own result: give it its own entry, and name them in the text.
- Leave out `--task` when the work has no task file.
- Write it so that a report can use it in a month: name the feature, not "the bug from before".
- Give evidence with every `done`. The owner's page shows work without it as reported only. Repeat `--evidence` for each pointer: a commit, the `run id:` that `test-runs.mjs run` printed, a file or a screenshot inside the project, or an address. Put `before:` in front of what shows the state before the work. It never proves the work, so give a run from after it too.
- Give only evidence of this work. A run that passed on other files, or a commit of other work, is shown as such. When there is none, log the entry without it and say in the text what was not checked. Never make one up.
- Name the kind with `--work`: `bug`, `feature`, `ui`, `docs`, `investigation`, `decision` or `other`. The last three have no test, and the owner settles them. Add `--needs-owner` when the owner must decide on any other work.
- Evidence that comes later: `node ../instinct/scripts/project/evidence.mjs add --for <the printed id, or task:name> --evidence <pointer>`. `accept` and `reject` belong to the owner. Never run them.
- Never put a secret, a credential, or customer data in an entry.
- An entry is never edited. A wrong one gets a new entry that corrects it.

## Which project it goes to

- Inside a repository, the entry goes to that repository's project. When nobody recorded it, the entry is kept under the folder's name, and the **setup-project** skill takes it along later. Say so once and go on.
- For work with no repository, or to log from another folder, pass `--project <name>`, with `--group <group>` the first time.
- For work the operator tells you about later, pass `--at <yyyy-mm-dd>`, the day it happened.

## What the script reads by itself

`query` puts these beside the entries: commits by the repository's git user, a task file added with a `**Goal:**` line, a box ticked in a task file, and an Orca worker started. They help to check the entries and to find a day nobody logged. They do not replace an entry: a commit says what changed in the code, not what it was for. `--no-derive` leaves them out.

## Read the worklog

```
node worklog.mjs query                                  # this project, the last 7 days
node worklog.mjs query --group <group> --from 2026-12-21 --to 2026-12-27
node worklog.mjs query --project <name> --task <task name>
node worklog.mjs query --all --ticket PAY-12 --json
```

With no filter, the query covers the project you stand in. `--all` covers every project, the unrecorded ones too. `--all-authors` adds commits by other people.

The output ends with a Gaps section. A gap is a day with commits and no entry or task step, or a block nobody closed. A gap is a question for the operator. Never fill one with a guess. Log the answer with `--at`.

## Where it lives

Entries are JSON lines in `~/.instinct/worklog/<group>/<project>/<yyyy-mm>.jsonl`, outside every repository. The lasting record of a project stays in its repository: the task files, the specs, and the ADRs.

**Reply:** for a query, the timeline grouped by project and day, then the gaps. For an entry, the line the script printed.
