# Test scope

This file says which tests to run, who runs them, and when. The task file's Team table sets who checks a step. This file sets how much they run. Tests do not replace the proof of the changed spot from the **prove-change** skill, which every level needs.

## Tiers

| Tier | Runs | Who | When |
|---|---|---|---|
| `focused` | The tests of the files you changed and of their direct callers | Whoever wrote the step | After each unit of work |
| `affected` | The suite of each module the change touches, with lint and type checks | The lead, or one verifier | Once, at the head that is ready for its PR |
| `full` | The whole repository's suite, and the project's sweep over the screens or commands the task did not change | CI, or the one agent that runs the Integration check playbook | Only where `policy` answers `full` |

## Ask the policy

One command decides how much to run at each step. Every agent asks it, and no other file sets a rule of its own.

```
node ../scripts/project/test-runs.mjs policy --event <event> [--from <branch>] [--to <branch>] [--cmd <command>] [--json]
```

| Event | When |
|---|---|
| `task-start` | Before you make a branch. It names the branch to start from |
| `task-complete` | The change is ready, before its landing |
| `task-merge` | The task lands on trunk |
| `pr-create`, `pr-update` | A pull request opens, or its head moves |
| `integration` | Several landed changes meet on the gathering branch |
| `promote` | The gathering branch goes up to `upstream` |
| `release`, `deploy` | As named |
| `explicit-request` | The operator asked for a run. Add `--scope <tier>` when they named one |

Do what the first line says:

- `RUN <tier>`: do each `next:` line in order.
- `REUSE <tier>`: a recorded pass still holds. Cite its line and run nothing.
- `ASK the operator`: the record lacks an answer only they can give. Ask once, and record it with the command on the `missing:` line. In `mode: auto`, park it as a gate per `park-questions.md`.
- `NOTHING to run`: go on.

Put the `not checked:` lines in your reply.

When you chose the test targets yourself, pass the exact command with `--cmd`, from the folder it runs in. Without it, only the project's recorded command counts as `affected`. `full` is always the recorded command.

`full` comes from two places only: a step the operator listed in `full_on`, or the operator's own request. These never start one: a missing setting, the level of a task, the files it touches, the number of tasks that landed, the end of a run, and a shared trunk such as `main`.

## By level

The level sets who checks, not how much runs. Every task has its proof, runs `focused` as it goes, and `affected` once before it lands. An `L` step adds the review panel of the Team table. The panel carries the extra risk, not a wider run.

A change to shared ground (build config, a lockfile, a shared type, a schema, access control) touches every module that depends on it, so its `affected` covers those modules. That can be most of the repository, and it still leaves out the sweep over the screens.

## Parallel work

A worker runs `focused` for its own slice and nothing wider. The lead, or one verifier, runs the wider tiers once on the head that holds every slice. A kickoff names the test command the worker runs, written as a `test-runs.mjs run` line.

## When the choice is in doubt

Choosing tests can miss a regression, and the full run at a `full_on` step is what catches it. When no step has one, say so in the reply. When the impact of a change cannot be told, widen `affected` to the modules in doubt, and say so.

## Where the commands come from

The task file's verification section names the command for each tier. `node ../scripts/project/project.mjs show` prints the commands recorded for this project. With none recorded, find them in the package scripts and the CI config, then record them with `project.mjs set --test <tier>=<command>`, so the next task does not search again. When the project has a tool that picks tests by impact, such as `jest --findRelatedTests` or `nx affected`, use it for `focused`.

The result of the **check-impact** skill names the modules for `affected`.

## Reuse a result

Run every test through `node ../scripts/project/test-runs.mjs run --tier <tier> -- "<command>"`, or leave out the `--` part to run the recorded command. When the command has quotes of its own, leave out the outer ones: `-- node --test "--name=a b"`. PowerShell drops quotes inside quotes. It runs the command unchanged, times it, and records the result against the tree it ran on, in a file every worktree of the repository shares. `policy` reads those results. A pass counts again only when `run` made it, no file changed while it ran, the files, the command, the folder and the environment are the same, and no later run of it failed. A tool whose version cannot be read counts as unknown, and unknown is never the same. It survives a squash, because the files are the same. A tree with uncommitted changes never reuses one. A pass written with `record`, a CI address included, is a note and is never reused: the script did not see which commit, job and tests it covers. When CI runs the tier on this head, open its run yourself, check the commit, the job, the command and the result, and cite it in the reply in place of a local run. When a result depends on a tool's version, the project records the command that prints it with `project.mjs set --test-env "<command>"`. `test-runs.mjs stats` prints how long each tier takes, and how many runs repeated a command on the same files. `test-runs.mjs since` prints what landed since the last full pass and the files two of those changes share. Each run also notes its branch and its task, which the dashboard reads to say when the task was tested. The task is the one task file the branch adds or changes. Pass `--task <name>` when the branch touches more than one.

## Flaky tests

A test that fails once and passes on a rerun gets one rerun. Report it as flaky. Never rerun until green.
