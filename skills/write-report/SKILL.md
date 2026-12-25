---
name: write-report
description: "Write a daily, weekly, monthly, or progress report, or a release report, from the worklog and the project's own records, in Thai or English, in the operator's voice. Every sentence traces to a record. Use for /write-report, 'weekly report', 'monthly report', 'รายงานประจำสัปดาห์', 'สรุปงานวันนี้', or a release summary."
disable-model-invocation: true
---

# Write report

Turn recorded work into a report a person would have written. The report states only what a record shows. It reports outcomes, not the count of things done.

The scripts are in `../instinct/scripts/project/`, from this skill's folder. Run them with `node`.

## 1. Settle the four inputs

- **Period.** A day, a week, a month, or a date range. Default: the seven days that end today.
- **Scope.** One project, one project group, or every project. Default: the group of the project you stand in.
- **Reader.** A manager, a client, the team, or the operator's own notes. Ask when it was not given, because the reader sets the depth and the terms.
- **Language.** Thai or English. Take it from the request, else from the project record, else ask.

## 2. Collect

Run `worklog.mjs query --json` with the period and the scope, per the **log-work** skill. Read the task file of each task the events name, for its status and its open boxes. Read each ADR and spec accepted in the period.

## 3. Close the gaps or name them

Read the `gaps` list. Ask the operator about them in one round. Whatever stays unanswered is written as "no record". Never fill a gap with a guess, and never report an assumption, a proposal, or work in progress as done.

## 4. Build the facts table

Write the table to a working file before any prose. One row is one outcome.

| Project | Task and ticket | State | What changed for the user | Evidence |
|---|---|---|---|---|

- State is `done`, `in progress`, or `blocked`.
- Merge activity into outcomes. Ten commits on one task are one row.
- A row with no evidence is removed.
- Add the decisions made and the problems solved that the reader would want to know, each as a row with its evidence.

## 5. Draft

Write from the table only.

A period report reads in this order.

1. Open with the state of things in two or three sentences: what moved, and what is stuck.
2. For each project, say what was finished and what it changed. Then say what is in progress and what remains. Then say what is blocked and what would unblock it.
3. Name the decisions and the problems solved that matter to this reader.
4. Close with the next period's priorities and the risks, each tied to a row.

Write prose first. Use a list only for four or more parallel items, and a table only to compare numbers. Give no heading to a part that holds one sentence. Fit the depth to the reader: a manager gets outcomes and risks, the team gets the technical cause and the fix.

A release report says what shipped, what users will notice, how to roll back, and what is known to be wrong. Take what shipped from the tags and the merged PRs. Save it in the project's `report` place, per `../instinct/references/docs-map.md`.

## 6. Check the facts

Hand the draft and the facts table to one *read-only* *subagent* on the `judgment and prose` *model role*. It marks each sentence as supported by a row, or as unsupported. Remove or correct every unsupported sentence. Pick the subagent's reasoning level for the job, per the Subagents section of the **instinct** skill.

## 7. Make it sound like the operator

1. Apply the **clean-prose** skill. For Thai, its `references/thai.md` applies too.
2. Read the two newest reports in the folder `worklog.mjs last-report` names. Match their length, their tone, and their terms. The operator edited them, so they are the voice.
3. With no earlier report, write plainly and tell the operator that their edits to this one become the sample for the next.

## 8. Review, then save

Show the operator the draft. Under it, list what you left out and what has no record. Apply their edits. Never send, post, or email a report. The operator does that.

Save a period report at the path `worklog.mjs report-path --name <period>` prints. Name the period `2026-12-25` for a day, `2026-W52` for a week, and `2026-12` for a month. Save the operator's edited text, not your draft.

## Other kinds of report

- An investigation report is the output of the Investigation playbook of the **instinct** skill, saved as a `research` doc.
- A development summary is the PR body, or the **catch-up** skill for the current chat.

**Reply:** the draft, what was left out, what has no record, and the path once saved.
