### Visual parity

**You own pixel-exact equivalence. The baseline is the spec. You do not touch it.** Equivalence is verified by image diff, not by eye.

**Task file.** Put these in the todo list as the first and last items. First: open `docs/task/<name>.md`, or run `playbooks/plan-task.md` if the task has none. Last: tick each box whose evidence exists and note what changed during the work.

1. Establish the baseline first, before any migration: a visual regression harness that screenshots the current component across its states, plus the target when matching two implementations. No baseline, no parity claim. A blocking prerequisite, not a follow-up.
2. Anti-shortcut clauses, stated and held: no harness modifications, no baseline tampering, no component restructuring to make a diff pass. If the baseline looks wrong, stop and ask, don't edit it.
3. Migrate one component at a time, copying the source component's code rather than rebuilding it from the picture (**principle-copy-existing-code-first**). Parallelize across worktrees, one owner per component (the **avoid-shared-writes** principle skill). Shared primitives migrate first as a blocking phase.
4. Verify each component against its baseline via image diff on the matching surface via the control skill. Capture the component you migrated and nothing else. A nonzero diff is a fail. Investigate the pixel delta. `/loop` per component until the diff is zero.
5. Image diff proves pixels, not behavior. When the reference also defines interactions (press result, transition, next step), drive the `Parity with <reference>` table from **create-verification-skill** section 3b as well.
6. Run **Opening a PR** per component or per safe batch.

**Reply:** components migrated, the diff result for each, the baseline harness location, what's left.
