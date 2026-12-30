---
type: task
status: done
ticket: NO-TICKET
---

# Test run safety

**Goal:** an agent that uses Instinct never starts, repeats or leaves behind a heavy test run by accident.

A study of one real project prompted this. An agent asked its test runner for `--help`. The runner did not know the word and started the full browser suite: four browsers with no frame limit, about 11 of 16 cores for over 20 minutes. Tests of other work on the same computer timed out meanwhile.

Three of its causes were reproduced in `test-runs.mjs` on Windows, with a suite that only sleeps:

| Tried | What happened |
|---|---|
| `run --tier affected --help`, `run --tier full --dry-run` | The unknown word is ignored and the suite runs |
| Two agents run the same command on the same files at once | Both run it. Nothing says that one is going on |
| The runner is stopped after 3 seconds | The suite goes on to its end, and no result is recorded |

There is also no time limit on a run. `docs-check.mjs --help` and `dashboard.mjs --help` do their normal work, which is light.

**ACCEPTED** by the owner on 2026-12-30, at commit `d1b1cba`: parts A to D, after the external review of the Linux round. It ran 200 of 200 tests on Linux and 10 of 10 integration cases, the docs check passed, and F1 to F4 are closed. Sharing results between runs on uncommitted files stays off. Turning it on needs a decision of its own. The design of all four parts, with the decisions of the owner, is in [test-run-safety](../proposals/test-run-safety.md). The six points of the first proposal are all in the four parts below.

## A. No run by accident

- [x] Check for unknown options before any side effect
- [x] Answer `--help` and `-h` in every command line script it concerns
- [x] `--dry-run` never runs a test
- [x] An option is never read as the value of the option before it, so `--who -h` asks for help
- [x] Pass everything after `--` to the command as it is
- [x] (with part D) Tell agents to read the usage or the code of an unknown script before they try `--help` on it

## B. Time limit and process life

- [x] A time limit that can be set
- [x] Stop the process tree that the runner started, and no other process of the user
- [x] Handle Ctrl+C, cancellation and an abnormal stop
- [x] Record `timeout`, `cancelled` and `interrupted` apart from a failed assertion
- [x] One main result for each run, also with several writers, a partial write, or several recoveries at once
- [x] A run that did not finish never counts as a pass, and never closes an open failure
- [x] Consider how Windows, Linux and macOS differ

## C. Duplicate runs and load

- [x] First: [evidence-integrity](evidence-integrity.md), so that a result is never reused for files that Git hides
- [x] Do not run the same command on the same input twice at once without need
- [x] The second agent waits, then checks the result of the first
- [x] Compare tree, uncommitted changes, command, folder and environment before a result is shared
- [x] Go on when the holder of a lock or a place in the queue died
- [x] A limit on heavy runs for each computer, which can be set
- [x] No deadlock and no starvation
- [x] Projects never share a result by mistake
- [x] `--again` and an explicit rerun behave as they do now

## D. Guidance for agents, and a list for browser tests

- [x] Read a script before trying an option that can have a side effect
- [x] Look for leftover processes after a cancelled run
- [x] Do not raise parallelism without weighing the load
- [x] Check time limits, cleanup, number of browsers, shared output, fixed waits, frame rate and software rendering
- [x] Keep general rules apart from the rules of one project
