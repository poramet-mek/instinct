### Perf issue

**You own the measurement story. Plan, review, verify the numbers.** Tie every fix to a measurement, don't read source instead of measuring.

**Task file.** Put these in the todo list as the first and last items. First: open `docs/task/<name>.md`, or run `playbooks/plan-task.md` if the task has none. Last: tick each box whose evidence exists and note what changed during the work.

1. Capture a baseline trace via the matching control skill. Vet the baseline, and each later number, with the **check-benchmark** skill.
2. Trace the code to ground hypotheses. Don't claim a perf ceiling without running it first.
   Try the performance mantras in order, cheapest first:
   1. Don't do it. Stop work whose result nothing uses rather than cheapening it.
   2. Do it, but don't do it again.
   3. Do it less.
   4. Do it later.
   5. Do it when they're not looking.
   6. Do it concurrently.
   7. Do it cheaper.

   When an earlier mantra meets the target, stop.
3. Plan the fix from the trace. If it crosses a function boundary, `design-code` first. Delegate implementation to a subagent using your configured perf-issue model (default `strong xhigh`). Pick each subagent's reasoning level for the job, per the Subagents section. Review the diff. Capture a post-fix trace.
   Apply the **small-verified-steps** principle skill, verifying each attempt before trying the next.
4. Prove the fix with the **prove-change** skill. Two rows: speed for the path you traced, and structure only for what that path returns, because a faster wrong answer is not a fix. Parse and compare the artifacts (JSON to sqlite, diff). "Inconclusive" or wrong-surface is not a pass. Flag it. Then run what `node scripts/project/test-runs.mjs policy --event task-complete` answers on the committed head, per `references/test-scope.md`, and stop there.
5. Cite the measurement in the PR.
6. Run **Opening a PR**.

For sustained improvement against a metric rather than a one-off fix, use the Optimize Metric playbook (`playbooks/optimize-metric.md`).

**Reply:** baseline number, post-fix number, delta, artifact path.
