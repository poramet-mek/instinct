---
type: task
status: open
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

**Approved by the owner, not started.** The work begins after Phase 3C passes its external review, and each part first gets a design for the owner to approve. The six points of the first proposal are all in the four parts below.

## A. No run by accident

- [ ] Check for unknown options before any side effect
- [ ] Answer `--help` and `-h` in every command line script it concerns
- [ ] `--dry-run` never runs a test
- [ ] Pass everything after `--` to the command as it is
- [ ] Tell agents to read the usage or the code of an unknown script before they try `--help` on it

## B. Time limit and process life

- [ ] A time limit that can be set
- [ ] Stop the process tree that the runner started, and no other process of the user
- [ ] Handle Ctrl+C, cancellation and an abnormal stop
- [ ] Record `timeout`, `cancelled` and `interrupted` apart from a failed assertion
- [ ] A run that did not finish never counts as a pass, and never closes an open failure
- [ ] Consider how Windows, Linux and macOS differ

## C. Duplicate runs and load

- [ ] Do not run the same command on the same input twice at once without need
- [ ] The second agent waits, then checks the result of the first
- [ ] Compare tree, uncommitted changes, command, folder and environment before a result is shared
- [ ] Go on when the holder of a lock or a place in the queue died
- [ ] A limit on heavy runs for each computer, which can be set
- [ ] No deadlock and no starvation
- [ ] Projects never share a result by mistake
- [ ] `--again` and an explicit rerun behave as they do now

## D. Guidance for agents, and a list for browser tests

- [ ] Read a script before trying an option that can have a side effect
- [ ] Look for leftover processes after a cancelled run
- [ ] Do not raise parallelism without weighing the load
- [ ] Check time limits, cleanup, number of browsers, shared output, fixed waits, frame rate and software rendering
- [ ] Keep general rules apart from the rules of one project
