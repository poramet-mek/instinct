---
name: create-report-skill
description: "Generate your own report skill, such as create-<name>-report: it writes your daily, weekly or monthly report from what was logged, in the layout of the reports you already send, as a Word file. Use for /create-report-skill, 'make a skill for my weekly report', 'ทำ skill เขียน report ของผม', or to update one."
disable-model-invocation: true
---

# Create a report skill

Write one skill that turns a period of logged work into the report this operator already sends: same layout, same sections, same voice, same file name. The default layout is in [`references/default-template.md`](references/default-template.md). Use it as it is when the operator has no reports to copy. When there are reports, what they show replaces the default, part by part.

The generated skill holds a name, a folder and other private details. Write it in the operator's *user skill folder*, never in a repository, and send none of it anywhere.

The helper `scripts/report-docx.mjs` needs only `node`. `read` turns a Word report into a Markdown draft. `fill` turns a draft into a Word file that looks like an earlier report. `update` writes a draft into a report that exists: it keeps each paragraph that did not change, and every picture, and saves a backup first. Both can add tables of screenshots. `period` prints the dates to write. `fill` refuses to overwrite a file, and refuses a draft that leaves out a field of the template, so last week's date cannot stay in. `update` refuses a draft when the report changed after it was read, so an edit by the operator is never lost.

## 1. Look for one that exists

Search the *user skill folder* for a skill that writes this operator's report. When there is one, update it: read what changed in the newest reports, keep what the operator has not contradicted, and go to step 5.

## 2. Read the reports, not the operator

Ask for the folder when it was not given. Run `read` on the ten newest reports, or on all when there are fewer. The newest is the one with the latest period in its name, because a sync tool resets file times. Write down what they show:

- the fields at the top, the headings, the sections and their order
- the folder and the exact file name: spaces, dashes, the calendar of each year, and a leading zero on a day
- the days a report covers, and how its dates are written
- the language of the headings and of the items, how long an item is, how it starts, when sub-items or ticket prefixes appear
- what an empty section holds: a blank, `-`, or `None`
- which projects appear, and which kinds of work outside the code
- whether the operator prepares the file of the week, empty or half filled, or expects a new one
- where screenshots go, how they are grouped, and what their captions say

What differs between reports is not a rule. Follow the newest filled ones. List mistakes you find, such as a date in the file that disagrees with its name, for the operator. Do not fix an old report.

When `read` fails or loses text, the reports have another shape. Change the copy of the helper from step 4 until it reads them, or use the harness's own Word skill. For a report that is not a Word file, keep the Markdown draft and drop the helper.

## 3. Map the headings to the worklog, and ask once

The source is the worklog, per the **log-work** skill: the entries written as work ended, and the task files. Match each project heading to the worklog projects or groups that feed it. One heading can take several repositories. A heading with no repository, such as training or an on-site visit, is a worklog project by name, logged with `--project`.

Ask in one round, only for what the reports and `project.mjs list` do not show: headings you could not match, and work that no agent sees and so must be asked for each time. Ask too whether the history of a repository may count as a source where the log has nothing. Without a yes it may not.

## 4. Write the skill

Write `<user skill folder>/create-<name>-report/` with these files.

- `SKILL.md`, from the outline below, with every value filled in. Its `description` names the report in the words the operator uses. Leave out `disable-model-invocation`, so a plain request starts it.
- `report-docx.mjs`, a copy of the helper.
- `template.docx`, a copy of the newest filled report that has the usual layout. Without reports, leave it out: `fill` without `--template` builds the default look.

Then record the skill for each project it covers, from that project's folder: `node ../instinct/scripts/project/project.mjs set --report-skill create-<name>-report --report-dir "<folder of the reports>"`, with the script's full path. The closing check then points to this skill and sees the reports.

The outline of the generated `SKILL.md`:

1. **Period.** The default period, `period --from --to`, and the rule for a short week.
2. **Collect.** The exact `worklog.mjs query --from <date> --to <date> --json` commands for the mapped projects, with the script's full path. `journal` events and `task` events are the content. A `commit` event is not content: it only shows a day when work happened and nobody logged it. The exception is a repository whose history the operator named as a source. Then read the diff and the branch, not only the subject. Then `read` the newest report that ends before the period, and take its plan section.
3. **Ask, in one round.** Each day or project with nothing logged, each item of the last plan that no entry mentions, and the work no agent sees. Log each answer with `worklog.mjs add --at <date>`, so the next report has it. What stays unanswered stays out of the report and is named in the reply.
4. **Draft.** A Markdown draft in the operator's layout: the section rules, the voice with three of their own items as examples, and what an empty section holds. The rules in the default layout on how far work got, on blockers and on work by others hold unless the operator's own rules differ. Every item traces to an entry, a task file or an answer.
5. **Review.** Show the draft in the operator's language, with a code on each item (`S1`, `T3`, `W2`, `B1`, `P4`), so they can say which one to drop or reword. List what was left out, estimated or uncertain. Apply their edits to the draft.
6. **Save.** When the operator prepared the file, `read` it again just before writing, put the changes into that text, and run `update <draft> --file <report>`. With no file yet, `fill <draft> --template <skill folder>/template.docx --out <folder and file name>`. Then open the result in Word and look at the pages. Never replace a report with an older draft, and never send, post or email one.

## 5. Prove it

Work in a scratch folder.

1. Rebuild a real report: `read` a filled one, `fill` the draft with the template, and open both. When Word or LibreOffice is there, export both to PDF and look at the pages side by side. Every paragraph of the original must be in the rebuilt one, in order and in the same look. Links do not carry over into a new file, nor do pictures, and the space between two projects follows the template. Say so in the generated skill when the operator's reports use them.
2. `update` a copy of a filled report with one item changed. Only that item may differ, and every picture must still be there.
3. Run the generated skill for the newest period, up to the draft, even when a report for it exists: that report is then the one to compare with, never a source. Then `fill` it in the scratch folder. Check each item against its source.
4. When the worklog holds nothing for the period, say that the first full report needs a week of entries.

**Reply:** where the skill is, how to start it, the layout it learned, the heading map, the proofs, mistakes found in old reports, and what is still missing from the worklog.
