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

Proposed, not approved yet:

- [ ] Refuse an unknown option before anything starts, and answer `--help` in every script
- [ ] Say that the same check is already running on these files, and let the second agent wait for its result. A holder that died does not block
- [ ] Limit how many heavy runs go on at once on one computer, across projects and agents
- [ ] Give a run an optional time limit, and stop its whole process tree on the limit or an interrupt. Only what it started
- [ ] Tell agents in `test-scope.md`: read a runner's code before trying its `--help`, never raise its parallel count, check for leftovers after a stopped run, and treat a timeout on a busy computer as no result
- [ ] Add a review list for a project's own browser tests: frame limit, software drawing, cleanup, time limits, fixed waits, shared output folders
