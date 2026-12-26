# Default report layout

A weekly report, Monday to Friday, one block per project, five sections in a fixed order. Use it when the operator has no reports to copy. The report skill's reader opens it once a week and wants to know what moved, what is stuck and what comes next.

## File name

`[Weekly Report]  <name>  –  ประจำวันที่ <period>.docx`, in a folder `<year>/<month as two digits>/`. The month and the year are those of the last day. `report-docx.mjs period` prints the period as it is written: `21 – 25 ธันวาคม 2569`.

## Draft

This is what `report-docx.mjs fill` reads. Keep the headings as they are. An empty section stays, with no item under it.

```markdown
| | |
|---|---|
| ชื่อพนักงาน | <full name> |
| ประจำวันที่ | <period> |

## Project / Main Task: <project>

### Summary

- <the state of the project this week>

### Tasks Completed

- <what was finished, and what it does now>
  - <a detail, only when the item needs one>

### Work In Progress

- <what is under way, and what remains>

### Issues / Blockers

- <what stops the work, and who or what can clear it>

### Plan for Next Week

- <what comes next>
```

## What goes in each section

| Section | Holds | Comes from |
|---|---|---|
| Summary | One to three items: the main result of the week for this project, in words a manager follows | The other four sections. No fact of its own |
| Tasks Completed | Each result that is finished | `done` and `milestone` entries, task files closed in the period |
| Work In Progress | Work that started and did not finish, with what remains | `start` entries with no `done`, open boxes of the task files in progress |
| Issues / Blockers | What still stops the work, or a problem that cost real time | `blocked` entries nobody closed, `problem` entries. For a solved one, say how |
| Plan for Next Week | What the open work needs next, then what the operator adds | Open boxes, blockers to clear, the operator's answer |

- Merge steps into results. Five entries on one task are one item.
- Never repeat an item in two sections, the summary aside.
- Each item of last week's plan appears as completed, in progress, still planned, or dropped with a reason.

## Voice

Headings and items in short, plain English unless the operator writes another language. An item is one sentence that starts with the action: `Implemented`, `Fixed`, `Tested`, `Reviewed`. Name the thing that changed and what it now does, not the file or the function. A ticket goes first in brackets, such as `[PAY-12]`. Work outside the plan starts with `[Off-task work]`.
