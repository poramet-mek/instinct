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

#### Screenshots: <which screens, and where the pictures come from>

![<short caption>](<path of a PNG or JPEG>)
```

The screenshots are optional. Wide pictures stand two in a row and tall ones four.

## What goes in each section

| Section | Holds | Comes from |
|---|---|---|
| Summary | One to three items: the main result of the week for this project, in words a manager follows | The other four sections. No fact of its own |
| Tasks Completed | Each result that is finished | `done` and `milestone` entries, task files closed in the period |
| Work In Progress | Work that started and did not finish, with what remains | `start` entries with no `done`, open boxes of the task files in progress |
| Issues / Blockers | Only what blocks the work now and the team cannot clear alone. `-` when there is nothing | `blocked` entries nobody closed. A solved `problem` goes with the task it belongs to |
| Plan for Next Week | What the open work needs next, then what the operator adds | Open boxes, blockers to clear, the operator's answer |

- A blocker waits for someone else: an answer, a decision between two specs that disagree, a device or an access right. Work that is only not done yet, such as an API not connected, hardware not tested or a branch not merged, is Work In Progress. Before each item ask: does something stop it, or did we not get there yet?
- Merge steps into results. Five entries on one task are one item.
- Never repeat an item in two sections, the summary aside.
- Each item of last week's plan appears as completed, in progress, still planned, or dropped with a reason.

## How far the work got

The reader takes an item under Tasks Completed for something that works in real use. When it does not yet, the item stays there and says so itself:

- only one side is built: `(POS side only)`
- tested against a mock and not the real service
- tested with simulated devices and not real hardware
- merged, or still on a branch, with its name

`Thai QR payment (POS side only): ... Tested with the mock backend only, not with a bank yet.` Never write an item so that it sounds more finished than it is. An estimated number takes `about`.

## Work by someone else

Name the person and what they did, as one item with sub-items: `<Name>'s work this week`. Between colleagues of the same level, never write that one assigned or approved the work of the other.

## Voice

Headings and items in short, plain English unless the operator writes another language. An item is one sentence that starts with the action: `Implemented`, `Fixed`, `Tested`, `Reviewed`. Name the thing that changed and what it now does, not the file or the function. A ticket goes first in brackets, such as `[PAY-12]`. Work outside the plan starts with `[Off-task work]`.
