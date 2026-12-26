### Autonomous run

**You own the exit condition. Define done, then drive to it without stopping.**

**Task file.** During long work and before any stop, write progress and the next step into `docs/task/<name>.md`, so a cold start resumes from it.

1. State the exit condition as a checkable predicate before the first iteration (tests green, repro fixed, all N PRs merged, pixel-diff zero).
2. Pick the wake mechanism using the harness's *schedule / loop* (a built-in, not a pstack skill). An event to watch (CI, a merge, a ref advancing) gets a watcher subagent that wakes you on the event, with a long time-based heartbeat as fallback. No event gets a fixed-interval heartbeat sized to when the result is worth re-checking. Pick each subagent's reasoning level for the job, per the Subagents section.
3. Each iteration makes the smallest change the evidence justifies, verifies the spot it changed (the **prove-change** skill) and then the predicate, commits if it advanced, discards changes that didn't help. Belt-and-suspenders that "might help" gets reverted, not left to ride.
   Sequence the work via the **small-verified-steps** principle skill, verifying each unit before the next instead of batching checks at the end.
4. Mid-run discoveries that support the goal are yours. Address broken skills, related bugs, flaky verifiers, review noise, tooling failures, orphaned follow-ups, and fixable drift yourself via instinct. Put out-of-band fixes in their own PR. Do not stop for reversible work or *ask the user*. A product or preference call no experiment can settle, and every irreversible action, goes through `references/park-questions.md`: take the default that is easy to take back, or park the question and go on with the steps it does not block. Keep the predicate as the main drive, and return to it after each side fix.
5. Checkpoint every iteration via the **log-decisions** skill, a row for what changed and whether the predicate moved.
6. Stop when the predicate is met, when the budget on the task file's `**Stop:**` line is spent, or when every step left is parked: then report what was tried and what you would try next, and close the run as `references/park-questions.md` says. When the run landed more than one change, run `playbooks/integration-check.md` once before you report. Short of that budget, a plateau is not a stop, so keep going and pivot your approach to push past it. Surface a genuine dead end rather than spinning, and never relax the predicate to declare victory.

**Reply:** the questions still open, then the exit condition, iterations run, what landed, what was discarded, final predicate state.
