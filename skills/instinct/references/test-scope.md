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
| `task-merge` | The task lands on trunk. Also before you push commits made on trunk itself, with `--from <trunk> --to <trunk>` |
| `pr-create`, `pr-update` | A pull request opens, or its head moves |
| `integration` | Several landed changes meet on the gathering branch |
| `promote` | The gathering branch goes up to `upstream` |
| `release`, `deploy` | As named |
| `explicit-request` | The operator asked for a run. Add `--scope <tier>` when they named one |

Do what the first line says:

- `RUN <tier>`: do each `next:` line in order.
- `REUSE <tier>`: a recorded pass still holds. Cite its line and run nothing.
- `RECHECK <tier>`: a pass of that tier holds, but a check failed on the same files. Run only the `next:` lines, which name what failed, then ask again. `run --again <id>` repeats one failed run exactly. Do not run the whole tier.
- `ASK the operator`: the record lacks an answer only they can give. Ask once, and record it with the command on the `missing:` line. In `mode: auto`, park it as a gate per `park-questions.md`.
- `NOTHING to run`: go on.

Put the `not checked:` lines in your reply.

## Name the branch

The `files:` line says which commit the answer is about. `origin/<branch>` means the server's branch as of the last fetch, `refs/heads/<branch>` means the one here, and a bare name leaves it to `policy`:

| Here against `origin` | `task-merge`, `promote`, `pr-create`, `pr-update`, `release` | `deploy` | Other events |
|---|---|---|---|
| The same files, or only one of them exists | That one | That one | That one |
| Here is ahead | `ASK` for `promote` and `release`, and for a pull request from trunk or `upstream`. Else here, which you push first | `ASK` | Here |
| Here is behind | The server's | `ASK` | Here |
| Each has commits the other lacks | `ASK`, or this checkout when it is your own task branch and you gave no `--from` | `ASK` | Here |

The branch in `--to` follows the same rules on its own. An exact name that does not exist gives `ASK`, never the other side. `HEAD` alone means the branch checked out, the same as `refs/heads/<that branch>`, or the commit when the checkout is on no branch. `promote` from a commit on no branch gives `ASK`, because `full_on` goes by the name of the branch: pass `--from <branch>`. `pr-create`, `pr-update`, `task-merge` and `release` from such a commit give `ASK` when the name could change the answer: a pull request with no `--to`, because its target depends on the branch, a rule that names a source for that target, or a `full_on` nobody has settled. When the name changes neither the target nor the test, the commit is judged as it is, and any open failure on its files blocks it, because it may be the gathering branch. A ref that is only another name for a branch, such as `origin/HEAD`, gives `ASK`: name the branch itself. When the question is which side, and you know which one the step takes, name it and ask again: a step on the server, such as merging a pull request or a deploy from CI, takes `origin/<branch>`. `policy` never fetches, so run `git fetch` before a step on the server.

When you chose the test targets yourself, pass the exact command with `--cmd`, from the folder it runs in. Without it, only the project's recorded command counts as `affected`. The same words in another folder are another check. `full` is always the recorded command at the top of the repository: `check --tier full` refuses another `--cmd`, and `policy` says on a `note:` line that yours was not used.

One full pass serves the merge, the release and the deploy, while the files and the environment stay the same and no failure is open. Ask at each step, and `policy` says so.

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

Run every test through `node ../scripts/project/test-runs.mjs run --tier <tier> -- "<command>"`, or leave out the `--` part to run the recorded command. When the command has quotes of its own, leave out the outer ones: `-- node --test "--name=a b"`. PowerShell drops quotes inside quotes. `--dry-run` before the `--` shows what would run and runs nothing. Exit code 2 with "Nothing was done" means that the command line itself is wrong, so correct it and ask again. The runner runs the command unchanged, times it, and records the result against the tree it ran on, in a file every worktree of the repository shares. `policy` and `check` read those results.

A pass counts again only when all of these hold:

- `run` made it, and no file changed while it ran.
- Its files were those of the commit by content, not only by `git status`, and none was left out by a sparse checkout. A pass that an older runner recorded does not show that, so it needs one new run.
- The files, the folder and the environment are the same. A tool whose version cannot be read counts as unknown, and unknown is never the same. A squash keeps a pass, because the files are the same. A tree with uncommitted changes never reuses one.
- No newer result may be lost. When a line of the record after the pass cannot be read, it may be a failure, so the answer is a run. It names the file and the line. Run the test again and the new result counts. Leave the line as it is, and do not repair or delete anything in the record.
- Its tier is the one needed or a wider one. A narrower run never stands in for a wider one, even with the same command.
- It ran the command you need: the same command, or a `&&` chain that has it as a step, as `npm run lint && npm test` has `npm test`. Each step has to start with a known test, lint or build program, such as `npm` or `pytest`. Any other shell sign makes the chain prove nothing. The name of a tier proves nothing. A full pass whose command does not show the `affected` command in it does not stand in for `affected`, so `policy` answers `RUN affected`. To let one full run serve both, record `full` as a chain that names the `affected` command.
- The same check has no open failure on these files.

A pass written with `record`, a CI address included, is a note and is never reused: the script did not see which commit, job and tests it covers. When CI runs the tier on this head, open its run yourself, check the commit, the job, the command and the result, and cite it in the reply in place of a local run.

When a result depends on a tool's version, the project records the command that prints it with `project.mjs set --test-env "<command>"`. `test-runs.mjs stats` prints how long each tier takes, and how many runs repeated a command on the same files. `test-runs.mjs since` prints what landed since the last full pass and the files two of those changes share. It names the run that proves the pass, also when that ran on another commit with the same files. Each run also notes its branch and its task, which the dashboard reads to say when the task was tested. The task is the one task file the branch adds or changes. Pass `--task <name>` when the branch touches more than one.

## Open failures

A recorded failure stays open for its files until the same command passes in a run that began after the failure, in the same folder, on the same kind of system, and with the tools you have now. No other pass closes it: not a wider one, not another command, not one that was already running, not a typed one. A failure noted from CI is closed only by a later note about the same CI run: `record` with the same `--ci` address and `--cmd`. Changed files are a new state and need their own run.

`policy` lists each one on an `open failure:` line and says whether it blocks this step. A step that ships, and every `full`, is blocked by any open failure on its files. A task that lands on the gathering branch is blocked by its own check and by any `focused` or `affected` failure. A red `full` does not stop it, and the line still says so: copy that line into your reply. Never report work as ready to merge, release or deploy while a failure that blocks the step is open.

A failure that came from outside the code, such as a dead network, can be set aside with `test-runs.mjs void --run <id> --why "<reason>"`. Only the operator does this, in a terminal of their own. Never do it for them or around the terminal check: park it as a question with the evidence and that line. Rerun the check first, since a pass closes the failure and needs no one. A failure set aside stays in the record, is still listed, and never counts as a pass.

## While it runs

Read the source or the docs of a script you do not know before you try it, also with `--help`: some start the work anyway. Give a run that takes minutes to your shell as a background command, because the shell has a limit of its own. Start no second copy of a run that is on its way, and never raise the number of workers or browsers without a measured reason.

| The run says | Exit | What it means and what to do |
|---|---|---|
| `WAITING`, `QUEUED` | | It starts or answers by itself. Let it wait, or do other work |
| `SHARED PASS`, `SHARED FAIL` | As the run | Another agent's run of the same test on the same committed files answered. Use it as your own. `--fresh` runs it anyway |
| `TIMEOUT` | 124 | It was stopped at its limit, and stands in the way as a failure does. Find out what it waits for before any rerun, also when `policy` names the rerun on a `next:` line. While the cause is not fixed, report the check as open and do not land. The limit goes by the tier, whatever the command. Raise `--timeout` only for a suite that is known to need longer |
| `CANCELLED`, `INTERRUPTED`, `ERROR` | 130, 137, 125 | It did not finish, so report that check as not done |
| `BUSY` | 75 | It never started. Try later, or do `focused` work first. Never go around the runner to get past it |

After a stop, read the `processes:` line. Name what would not stop or could not be told in your reply, and end only a process that you started. The word decides and not the number, since a test may exit with 124 by itself. Heavy runs of all projects take turns, and that counts runs, not what a script opens. To write or change a browser test, read [`browser-tests.md`](browser-tests.md).

## Flaky tests

A test that fails once and passes on a rerun gets one rerun. Report it as flaky. Never rerun until green.
