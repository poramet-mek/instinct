### Feature

**You own the design. Plan, review, verify.** Delegate implementation. Stay in the lead.

**Task file.** Put these in the todo list as the first and last items. First: open `docs/task/<name>.md`, or run `playbooks/plan-task.md` if the task has none. Last: tick each box whose evidence exists and note what changed during the work.

1. Trace the affected subsystem. Name the source of truth per **principle-copy-existing-code-first**: working code that already does the job gets copied and refactored, not rebuilt from a mockup. When a step is rated `M` or `L` and the change crosses a module boundary or changes a shared type, run the **check-impact** skill before any code. Its result names the modules for the `affected` test tier.
2. List the spots the feature adds or alters, per **prove-change** step 1, before any code. They are the success criteria step 4 hands to the subagent. Then settle the shape, with `design-code` when the change crosses a function boundary. One more entry in a table the code already has is not a new shape. A shape that is hard to undo gets an ADR per `references/adr-template.md`. Put the user's experience ahead of implementation convenience (**principle-user-experience-first**). Parse external data at the boundary and trust internal types (**principle-validate-at-boundaries**, **principle-make-invalid-states-impossible**). Commands, sync, and retries converge on rerun (**principle-safe-to-retry**).
3. Write the throughput checkpoint as four todo items. A dimension that genuinely does not apply (single file, no fan-out) keeps its item with `n/a: <reason>` rather than being dropped:
   - **Blocking first steps.** Gates run before fan-out.
   - **Independent workstreams.** Disjoint files, services, or layers parallelize. Shared writes serialize.
   - **Shared mutable state.** Default to splitting the target (the **avoid-shared-writes** principle skill). Serialize only for real invariants.
   - **Smallest safe decomposition.** If one worker is best, name why.
4. Delegate code-writing to a subagent using the model for *role: feature, refactoring* (default `strong xhigh`) with a specific scope (file paths, named data shape and its organizing structure per **principle-encode-rules-in-types**, a state machine over scattered booleans, a table/registry over branching, a typed model over repeated shape assumptions, chosen before the delegate writes logic, and success criteria). Pick each subagent's reasoning level for the job, per the Subagents section. When the implementation admits multiple valid shapes (error handling, abstraction layer, test structure), delegate via the **compare-solutions** skill instead so the runners surface the alternatives and the cross-judge guards the pick. Mandatory: no skip-with-reason escape, and Smallest Change does not override it (the gain is review separation, not lines saved). A subagent forbidden to spawn satisfies this by owning the diff directly: write it, then read the whole diff again as a reviewer would, before the proof. No "standing by" reply that waits on a nested agent. Surgical edits, re-ground against the source for upstream-derived files. Port shared-primitive improvements to all consumers and verify each. Commit liberally.
5. Prove each spot from step 2 with the **prove-change** skill, steps 2 to 5.
   - Every spot on the list gets a row in the proof table. A spot with no row is not done.
   - Operate the new control the way a user does and read the state it leads to.
   - Tests assert what users observe (**principle-test-what-users-see**). "Inconclusive" or wrong-surface is not a pass. Flag it.
6. Rebase into small, ordered commits. Stack follow-ups.
   Use the **small-verified-steps** principle skill, building, verifying, and committing each small unit before the next. On the last head, run what `node scripts/project/test-runs.mjs policy --event task-complete` answers on the committed head, per `references/test-scope.md`, and stop there. No sweep of the app. The Integration check playbook does that once for all the work.
7. If the design is contested, `stress-test` before shipping.
8. Run **Opening a PR**.

Code-coupled work (one feature, one migration) goes to a single owner with the checkpoint inline. That owner fans out internally after the blocking phase. Parent-level fan-out is for slices that produce independent artifacts (audits, cross-subsystem investigations, competing experiments). Rewrite the checkpoint at phase boundaries. Spawn a fresh owner rather than chaining interrupts.

**Reply:** what you built, what you chose and why, the proof table and what you did not check, the throughput checkpoint, open decisions. Tables for design alternatives.
