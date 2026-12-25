# Park questions

How the lead works when the project record says `mode: auto`, or when the operator says "don't stop", "going to bed", "run until done" or "be fully autonomous" in the chat. The chat phrase turns on `auto` for this session only. Nothing said in the chat changes `land`.

In `mode: ask` none of this applies: ask the operator in the chat as usual.

## The rule

Never end a turn to ask. Take each question through these four steps, in order, and stop at the first that fits.

1. **A run can answer it.** A test, a query, a read of the code, a prototype, or a search settles it. Run that. It was never a question for a person.
2. **It has a default that is easy to take back.** Take the default, go on, and record it twice: a line under the task file's `## Decisions` with `Decided by: agent (<model>)` and `Confirmed by: none yet`, and a parked question with `--default` and `--undo`. A default is easy to take back when one revert, one flag or one config line restores the other choice and nothing outside the branch saw it.
3. **It blocks one step and nothing else.** Park the question with `--blocks`, mark that step `parked: Q<n>` in the task file, and go on with every step that does not depend on it.
4. **It is a gate.** Do all the work up to the gate, leave the result ready to use, and park the question with `--blocks`. Never pass a gate on your own.

## Gates

Each of these waits for the operator, whatever the mode:

- A merge into trunk, or a push to it, while the record says `land: never`. This holds even when the operator's own message tells you to merge. An order to merge is not a verdict, and `never` means the operator runs the merge. Finish the work, leave the branch ready, and park the merge with the exact command in `--context`. Say in the reply that `project.mjs set --land verified` lets a run merge what it verified. With `land: verified`, a merge still needs the verdicts the Shipping playbook asks for.
- A force-push to a branch other people use, a deploy, a release, deleted or migrated real data, and a change of access rights.
- A message to a customer or to anyone outside the run, and anything that spends money. Posting a review on a pull request, and opening, editing or commenting on an issue, are such messages.
- Sending this project's code to an AI vendor the project has not used before.
- Accepting a spec, an ADR or a brief. Write it as `proposed` and build on it only where the build is easy to take back.

In Claude Code a hook stops the commands that land on trunk while the record says `mode: auto` and `land: never`: a merge, a commit made on trunk, a push to trunk, a plain force-push. It reads the command text, so it catches a mistake and proves nothing. Other harnesses have no such hook, and the rule above is all there is. When the operator, in the chat, tells you to pass a gate the hook stops, record their answer and ask them to run the command themselves or to set `land: verified`.

These need no question and no pause: a commit, a push of a work branch, and opening a draft PR. Open the PR the way the project record says, and as a draft when its task has an open parked question, so nobody merges it before the operator has read them. With no remote, a forge the harness has no tool for, or a record that says `pull requests: none`, skip the PR and say so in the reply.

## An `L` step

Build an `L` step on its own branch with the full panel from the Team table. Do not run the part that touches real data. Park the merge as a gate with the panel's verdicts in `--context`.

## Parking a question

Only the lead writes the queue. A worker or subagent that meets a question puts it in its report, and the lead parks it.

```
node ../scripts/project/questions.mjs add --task <task name> --ticket <id> \
  --text "<the question, readable by someone who has not seen this chat>" \
  --context "<why it came up, with the file or the number that raised it>" \
  --choice "<option>" --choice "<option>" --recommend "<the option you would pick>" \
  --blocks "<the step or the gate that waits>"
```

For a default you took, replace `--blocks` with `--default "<what you did>" --undo "<how to take it back>"`. Write the text in the project's report language. One question per decision: two decisions in one question get half an answer.

## When the run ends

The run ends when the task's `**Stop:**` measure is met, when its budget is spent, or when every step left is parked. Then:

1. Set the task's status: `done` with nothing parked, `in progress` when a default still waits for its confirmation and the work is otherwise complete, `blocked` when a parked step or a gate remains. Write the next step into the task file.
2. Run `node ../scripts/project/questions.mjs list` and put its open questions first in the reply, before what was built.
3. Run `node ../scripts/project/dashboard.mjs` and give the path it prints.

## When the operator answers

Record the answer with `questions.mjs answer <id> --text "<answer>"`, adding `--by "tech lead: <name>"` when someone other than the operator gave it. Then change the `Decisions` line to `Decided by: operator` or that person, take back the default when the answer differs from it, and continue the step the question blocked. Never record an answer nobody gave.
