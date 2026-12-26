---
name: write-report
description: "Write a daily, weekly, monthly, or progress report, or a release report, from the worklog and the project's own records, in Thai or English, humanized into the operator's voice. Every sentence traces to a record. Use for /write-report, 'weekly report', 'monthly report', 'รายงานประจำสัปดาห์', 'สรุปงานวันนี้', or a release summary."
disable-model-invocation: true
---

# Write report

Turn recorded work into a report a person would have written. The report states only what a record shows. It reports outcomes, not the count of things done.

When the operator has a report skill of their own, such as `create-<name>-report`, use that one for the report it covers. When they send the same report every week and have no such skill, name **create-report-skill** once in the reply.

The humanizer in `references/humanizer.md` is a copy of the `humanizer` skill by blader, version 3.1.0, under the MIT License. See `THIRD_PARTY_NOTICES.md` at the plugin root. Never edit the copy. Replace the whole file to update it.

The scripts are in `../instinct/scripts/project/`, from this skill's folder. Run them with `node`.

## 1. Settle the four inputs

- **Period.** A day, a week, a month, or a date range. Default: the seven days that end today.
- **Scope.** One project, one project group, or every project. Default: the group of the project you stand in.
- **Reader.** A manager, a client, the team, or the operator's own notes. Ask when it was not given, because the reader sets the depth and the terms.
- **Language.** Thai or English. Take it from the request, else from the project record, else ask.

## 2. Collect

Run `worklog.mjs query --json` with the period and the scope, per the **log-work** skill. Read the task file of each task the events name, for its status and its open boxes. Read each ADR and spec accepted in the period.

The entries and the task files are the source. A commit is not: it shows that something happened on a day, and `gaps` turns it into a question when no entry covers it. Do not run the code or search the repositories for news. When you notice something the records do not hold, such as a fault in another project, list it for the operator under the report. It enters the report only when the operator says so.

## 3. Close the gaps or name them

Read the `gaps` list. Ask the operator about them in one round. Whatever stays unanswered is written as "no record". Never fill a gap with a guess, and never report an assumption, a proposal, or work in progress as done.

## 4. Build the facts table

Write the table to a working file before any prose. One row is one outcome.

| Project | Task and ticket | State | What changed for the user | Evidence |
|---|---|---|---|---|

- State is `done`, `in progress`, or `blocked`.
- Merge activity into outcomes. Ten entries on one task are one row.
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

## 6. Humanize

Rewrite the draft so it reads like the operator wrote it, not like a model.

1. Find the operator's voice. Read the two newest reports in the folder `worklog.mjs last-report` names. The operator edited them, so they are the writing sample. With no earlier report there is no sample: take the voice from the kind of text, a plain work report.
2. Run the humanizer on the draft. When the harness has the `humanizer` skill installed, run that skill. Otherwise read `references/humanizer.md` and follow it in full: mark the tells, draft the rewrite, check the draft, write the final version. Give it the writing sample from step 1. Use its embedded mode, and keep its list of remaining patterns for the review.
3. The facts table is the humanizer's only source. The rewrite adds no fact, name, number, or date that is not in a row, and drops no row's claim.
4. For Thai text, the humanizer's patterns apply by what they do, not by their English words. Then apply `references/thai.md` of the **clean-prose** skill.
5. Apply the **clean-prose** skill last. Where it and the writing sample disagree, the sample wins.
6. With no earlier report, tell the operator that their edits to this one become the sample for the next.

## 7. Check the facts

Check the humanized text, not the first draft, because a rewrite can add or drop a claim. Hand the text and the facts table to one *read-only* *subagent* on the `judgment and prose` *model role*. It marks each sentence as supported by a row, or as unsupported. Remove or correct every unsupported sentence. Pick the subagent's reasoning level for the job, per the Subagents section of the **instinct** skill.

## 8. Review, then save

Show the operator the report. Under it, list what you left out, what has no record, and any pattern the humanizer could not remove. Apply their edits. Never send, post, or email a report. The operator does that.

Save a period report at the path `worklog.mjs report-path --name <period>` prints. Name the period `2026-12-25` for a day, `2026-W52` for a week, and `2026-12` for a month. Save the operator's edited text, not your draft.

## Other kinds of report

- An investigation report is the output of the Investigation playbook of the **instinct** skill, saved as a `research` doc.
- A development summary is the PR body, or the **catch-up** skill for the current chat.

**Reply:** the draft, what was left out, what has no record, and the path once saved.
