### Bug fix

**You own this task. Plan, review, verify.** Delegate investigation and the fix to subagents, stay in the lead. When you are the subagent or the worker, do the steps yourself. Pick each subagent's reasoning level for the job, per the Subagents section.

**Task file.** Put these in the todo list as the first and last items. First: open `docs/task/<name>.md`, or run `playbooks/plan-task.md` if the task has none. Last: tick each box whose evidence exists and note what changed during the work.

Be scientific. Every shipped line traces to runtime evidence. Belt-and-suspenders that "might help" is a hypothesis, not a fix. It does not ship. When evidence refutes a hypothesis, revert what it motivated. The smallest change the evidence justifies ships, nothing more.

1. Reproduce it yourself on the matching surface via the control skill (Non-negotiables), even when a debug or instrumentation protocol says to ask the user to reproduce. Ask the user only with a stated, specific reason the control surface cannot reach the target, and only after driving it as far as it goes. If it won't reproduce directly, synthesize the trigger, tighten conditions, or instrument until it fires. Keep the failing capture. It is the *before* of the proof. Write the spot down per **prove-change** step 1.
2. Binary-search the cause. Form the candidate hypotheses, then rule them out until one survives. Seed them with a trace of the affected subsystem and the **explain-history** skill for regression history. Each pass, take the split that cuts the most remaining problem space, get runtime evidence, eliminate. When program state is unclear, add instrumentation or logging and read it as the code runs. Don't guess. Drive a long or stubborn hunt with a *loop*. When two fixes that share one premise have failed, stop and test the premise (**principle-question-the-assumption**). Confirm the surviving *mechanism* with runtime evidence before step 3's `design-code` or an `stress-test` fan-out.
3. Plan the fix. If it crosses a function boundary, `design-code` first. Delegate implementation to a subagent using your configured bug-fix model (default `strong xhigh`) with a specific scope.
4. Prove the fix at the spot, with the **prove-change** skill, steps 2 to 5.
   - Run the repro from step 1 again, on the same surface, with the same data. It failed on the base and passes now.
   - Add the row for what the fix touched: a wrong amount also needs the calculated-value row, a lost write also needs the stored-data row.
   - "Inconclusive" or wrong-surface is not a pass. Flag it. Unit tests show branch behavior, not bug absence.
5. Stage the commits so the failing repro lands before the fix in git history. The test commit is red on its own, so the two land together. When a red test for this bug is already on the base, it is the repro: add no second one. The test asserts the behavior the user saw broken (**principle-test-what-users-see**). See the **write-test-first** skill for the failing-test-first cadence when the bug has a cheap local test path. Skip it when the test would be expensive, integration-heavy, or unclear.
   This is the canonical **small-verified-steps** principle skill, the failing test first and the fix on top.
6. Run what `node scripts/project/test-runs.mjs policy --event task-complete` answers on the committed head, per `references/test-scope.md`, and stop there. No sweep of the app. The Integration check playbook does that once for all the work.
7. Run **Opening a PR**.

**Reply:** what was broken, root cause, fix, how you verified. Paste failing-then-passing repro output verbatim. Then the proof table, and what you did not check.
