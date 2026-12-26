### Integration check

**You own the whole, not the parts. Each task proved its own spot. You prove that everything still works together.** One agent does this, alone, and it wrote none of the changes.

It runs on trunk, the branch that gathers the work. Many teams give each person one, such as `develop-<user>`, with the shared branch (`develop`) above it. The project record names the branch above as `upstream`. Paths here start at the instinct skill's folder. Evidence goes in `.scratch/integration-<short SHA>/` of the operator's own checkout, so it outlives the worktree of step 1.

**When.** `node scripts/project/test-runs.mjs since` prints `DUE` or `NOT DUE`, and lists what landed since the last full pass. Run this playbook when one of these holds.

- It prints `DUE`: ten changes landed, or the number the operator set with `--every`.
- Trunk is about to go up to `upstream`, to a release or to a deploy.
- A run that landed more than one change is ending.
- The operator asks.

1. **Pin the head.** Fetch when there is a remote, and check out trunk's head in a worktree of its own. Write the SHA down. The result covers that SHA and nothing later, so tasks may go on landing while you work.
2. **Skip what already passed.** `test-runs.mjs check --tier full`. On a `HIT` for this tree, skip step 4. Step 3 still runs: a recorded pass does not say that anyone looked where the changes meet.
3. **Look where two changes meet.** `since` lists the files that two or more landed changes touched. For each, open the proof tables of those tasks and run their checks again with the **prove-change** skill. With no task file or proof table, take the spots from the diff and the subject of each landed change, with the before from the last full pass. A file nobody runs, such as a README, needs only a look that both edits are there. Each proof was taken without the other change, so this is where the parts break each other. Do not repeat the other proofs.
4. **Run everything once.** The `full` tier through `test-runs.mjs run --tier full -- <command>`, then the project's `verify-<app>` skill over every feature file in its map. With no such skill, list the features from the README, the routes and the commands, drive the main path of each, and suggest **create-verification-skill**. When one command chains the tests and the sweep and stops at the first red, a red run needs the sweep on its own too, so one failure does not hide the next. Open what a sweep captured before you count it. A sweep that says pass and left no captures, or captures that show nothing, did not run: record it with `test-runs.mjs record --tier full --cmd <command> --result fail`, so nobody reuses the pass. Split independent lanes over read-only subagents on the same SHA when that is faster.
5. **When something is red, find the change that did it.**
   - Rerun it once. A pass is a flake: report it, and go on.
   - Run the failing check on the last head that passed. Red there too means it is older than this batch. Report it on its own line.
   - Bisect over the landed changes, not over single commits inside them, with that one check and not the full suite.
   - Hand the culprit to a fresh subagent as a Bug fix, with the failing check as its repro and the original task's file. When you may not start agents, put that brief in your reply and say that nobody has the fix yet. Do not fix it yourself: the one who checks never wrote what is checked. When the fix will not be quick and others are blocked, propose to revert the change. A fix or a revert lands under the record's `land` value like any other change.
   - Until it is green, nothing goes up to `upstream`. Work that does not touch the broken part goes on landing.
   - After the fix, run the failing check first, then step 4 at the new head.
6. **Report, and stop at the gate.** Remove the worktrees you made. A green result says trunk is ready to go up. A red one says it is not, and names what must land first. Park a question only when a person has to choose, such as between a fix and a revert. Taking it up is the operator's order, whatever `land` says, per `references/park-questions.md`.

**Reply:** the SHA, green or red, what landed since the last full pass, the places where two changes met and their result, each failure with the change that caused it and who has it, flakes, and what the check did not cover.
