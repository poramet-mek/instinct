---
name: prove-change
description: "Pick the right check for the exact spot a change altered, run it before and after, and hand back a small proof table. Use after a bug fix, a feature, an improvement or a refactoring, for 'verify what I changed', 'what should I check here', or 'before and after proof'."
disable-model-invocation: true
---

# Prove a change

Prove the spot you changed, and only that spot. Whether the rest of the app still works is the job of the **Integration check** playbook (`../instinct/playbooks/integration-check.md`), run by one agent on the branch that gathers the work. A run over screens or commands you did not change is not evidence of your change, however large it is.

## 1. List the spots before you edit

Read the goal and the planned diff. Write one line per spot a user or a caller would notice:

`<spot> | <how to open it> | <what is read there now> | <what must be read there after>`

The list goes in the task file's verification section. A worker, or work with no task file, keeps it in `.scratch/<task or branch name>/proof/spots.md`.

- For a bug, the spot is the repro. For a feature, it is each new or altered control, output or value.
- Name the control you must operate. A new choice in a list is proven by opening the list and picking it, not by a picture of the closed list.
- A diff line that maps to no spot is either a refactoring, or it does not belong in the change.
- When you cannot say what must be read after, the requirement is unclear. Settle that first.

## 2. Pick the check for each spot

Find the row by what the spot is, not by which file changed. One change can need two rows.

| The spot is | Check it by | It passes when | Not enough |
|---|---|---|---|
| Look or layout | Capture of the piece, cropped, the changed part marked, before above after | The difference is visible and is the one asked for. No new overlap or cut text | A full-page capture where nobody can see the change |
| A control or a flow | Operate it as a user does, then read the state it leads to. Reload when the state must last. When the result can be seen, add the look row's capture | The end state is right, and still right after the reload | A capture of the control before it is used |
| A bug | The same repro steps on the base and on the change | It fails on the base and passes on the change | A pass on the change alone |
| A calculated value | A test with fixed inputs and expected results taken from the requirement, edges included | It fails on the old code, or the old value is shown to be wrong | Expected values copied from the new output |
| An API | The same request on both sides: status, the fields that changed, one refused request | Only the intended fields differ | A 200 status |
| Stored data or a migration | Read the rows back after the write. Run the migration on a copy, count rows before and after, run it twice | The rows hold what was meant, and the second run changes nothing | "The command succeeded" |
| Access or a permission | One actor who may, one who may not | The second is refused by the server | A hidden button |
| A CLI or a script | The same command on both sides: output, exit code, files written | Only the intended lines differ | `--help` output |
| A job, a retry or timing | Trigger it for real, then read its effect and its log. Trigger it twice | One effect, at the right time | Reading the code |
| Speed | The **check-benchmark** skill | The number holds on both sides | One run |
| Config, a flag or a dependency | Start the app and use the one thing the setting controls, with the setting on and off | The behavior follows the setting | "It builds" |
| Structure only (refactoring) | The pin: the same inputs on the old and the new code | The outputs are identical | Type check and lint |
| Text or docs | Read it where it is shown, in each language that changed. Open each link | It is right in place | Reading the source file |

Add a viewport, a language or a theme only when the spot can look or act differently there. Name the reason.

## 3. Take the before

Run the check on the base commit, with the data, steps and viewport you will use after. For a bug, keep the failing repro from the first step. A spot that is wholly new has no before. Write `new`.

## 4. Take the after

Run the same check once the change is ready. Use the project's `verify-<app>` skill to drive the app, and its script for before and after when it has one. When it has none, drive by hand the first time. The second time, add the script to that skill (**principle-automate-lessons**). Captures go in `.scratch/<task or branch name>/proof/`, with a `-` for each slash in a branch name, unless the project names another place.

For anything a person can see, make one picture per spot: the before on top and the after below it, each labelled, cropped to the piece, with a box around what changed. The reader must find the change without being told where to look. When a native list cannot be captured while it is open, write its choices in the proof table as text and capture the result of picking one.

## 5. Judge it

Open every capture and look at it. A script that says pass can have taken the picture at the wrong moment. The proof fails when:

- the spot is not in the capture
- before and after read the same, except for a refactoring
- the text you read and the picture come from different moments
- the after has an error, an overlap or cut text that the before does not have

"Inconclusive" is a fail. Fix the change or the check, then retake only the spots the fix touched. Never widen the check to make up for a weak one.

## 6. Stop

Run what `node ../instinct/scripts/project/test-runs.mjs policy --event task-complete` answers, per `../instinct/references/test-scope.md`. A worker runs only the tier its kickoff names. Run it, and the checks of section 4 that are a command, through `test-runs.mjs run`, and keep each `run id:` line: it is the evidence for the worklog entry, with the failing run of section 3 as `before:<run id>`. Then stop. Start no sweep of the whole app, and re-verify nothing another task owns. When you see something broken outside your spots, report it in one line and leave it.

**Reply:** the proof table, then what you did not check.

| Spot | Check | Before | After | Result |
|---|---|---|---|---|
| Sort list, choice "Team" | picked it, reloaded | choice absent | heroes grouped by team, kept after reload | pass, `proof/sort.png` |

`Not checked: <what is outside the spots>. The integration check covers it.`
