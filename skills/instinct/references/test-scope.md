# Test scope

This file says which tests to run, who runs them, and when. The task file's Team table sets who checks a step. This file sets how much they run. Tests do not replace the proof of the changed spot from the **prove-change** skill, which every level needs.

## Tiers

| Tier | Runs | Who | When |
|---|---|---|---|
| `focused` | The tests of the files you changed and of their direct callers | Whoever wrote the step | After each unit of work |
| `affected` | The suite of each module the change touches, with lint and type checks | The lead, or one verifier | Once, at the head that is ready for its PR |
| `full` | The whole repository's suite, and the project's sweep over the screens or commands the task did not change | CI, or the one agent that runs the Integration check playbook | Only at a checkpoint |

The checkpoints for `full` are these.

- On the branch that gathers the work, when the Integration check playbook says it is due.
- Before that branch goes up to `upstream`, to a release or to a deploy.
- Before one change lands, only when it touches shared ground: build config, a lockfile, a shared type, a schema, or access control. Every other task branches from it, so a break there stops all of them.

A task that lands on the gathering branch does not run `full`. After a rebase that had conflicts, it runs `affected` and takes its proof again.

The gathering branch is trunk when the project record names an `upstream`. With no `upstream`, trunk is the last stop. Then a single change runs `full` once before it lands, and a run with several changes gathers them on `integration/<run>`, checks that branch once, and lands it under the record's `land` value.

When CI runs the full suite on the same head, use its result. Do not run the full suite again locally.

## By level

- `S`: the proof and `focused`, then CI. With no CI, stop there and say so. The Integration check playbook is the next run that covers the rest.
- `M`: the proof, `focused` and `affected`.
- `L`: the proof and all three tiers before the PR opens, because it is hard to take back.

## Parallel work

A worker runs `focused` for its own slice and nothing wider. The lead, or one verifier, runs the wider tiers once on the head that holds every slice. A kickoff names the test command the worker runs.

## When not to choose

Choosing tests can miss a regression. When the full suite ends in about two minutes, the lead runs it every time and skips the tiers. A worker still runs `focused`.

## Where the commands come from

The task file's verification section names the command for each tier. `node ../scripts/project/project.mjs show` prints the commands recorded for this project. With none recorded, find them in the package scripts and the CI config, then record them with `project.mjs set --test <tier>=<command>`, so the next task does not search again. When the project has a tool that picks tests by impact, such as `jest --findRelatedTests` or `nx affected`, use it for `focused`.

The result of the **check-impact** skill names the modules for `affected`.

## Reuse a result

Run a wide tier through `node ../scripts/project/test-runs.mjs run --tier <tier> -- <command>`. It times the run and records the result against the tree it ran on, in a file every worktree of the repository shares. Before you run `affected` or `full`, ask `test-runs.mjs check --tier <tier>`. A `HIT` means the same tree already passed, so reuse it and cite the line. A dirty tree never hits. `test-runs.mjs stats` prints how long each tier takes. `test-runs.mjs since` prints what landed since the last full pass, the files two of those changes share, and whether a full run is due. Each run also notes its branch and its task, which the dashboard reads to say when the task was tested. The task is the one task file the branch adds or changes. Pass `--task <name>` when the branch touches more than one.

## Flaky tests

A test that fails once and passes on a rerun gets one rerun. Report it as flaky. Never rerun until green.
