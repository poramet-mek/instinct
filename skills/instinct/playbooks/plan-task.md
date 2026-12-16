### Plan task

**You own the task file, not the code. It is the one checklist every agent works from and the operator audits from the evidence.** Writing it is the deliverable of this playbook. Do not implement here.

Every task that will change files in the project gets a task file before work starts. Reading and answering (explaining code, restating, summarizing) does not.

1. Name the task in kebab case. If `docs/task/<name>.md` exists, open it and continue from it instead of starting over. A project rules file that names another task folder wins over `docs/task/`.
2. Settle open questions by prototype before you write, per `playbooks/prototype.md`. Ask the operator only about a product or preference call that no run can settle. If the work met the **write-spec** conditions (unclear requirement, code ported or merged from another project, several PRs) and has no spec yet, run **write-spec** first.
3. Write `docs/task/<name>.md`, sized to the task:
   - **Always:** the goal in one or two sentences, a link to the spec when there is one, the source of truth per **principle-copy-existing-code-first**, a checklist of the steps, and how the result is verified on the real surface.
   - **One PR:** keep it to that. No dependency graph.
   - **Several PRs:** add the PR ids in landing order and the dependency graph, which says which PRs are independent and branch from trunk, which wait for which, and the files each may touch. Then one section per PR. One PR is one change with its own evidence (the **small-verified-steps** principle skill), and each PR moves toward the target architecture with no throwaway compatibility states (**principle-go-straight-to-target**). Each section has checkboxes for what it depends on, the files it edits, the one change it builds, the result you see, and its verification.
4. Add the verification upkeep boxes that apply:
   - **No verification skill in the project** → one box: ask the operator whether to run **create-verification-skill**. Once per project. Skip it when the operator already declined.
   - **The task adds or changes a user-facing feature** → one box: add or edit that feature's own file under the verification skill's `features/` and drive it once to prove it. When the feature must match a mockup or reference, that file carries the `Parity with <reference>` table from **create-verification-skill** section 3b, and every row is driven. Edit only that file, never the `features/README.md` index or another feature's file, so parallel tasks do not collide (**principle-avoid-shared-writes**). Two tasks on the same feature wait for each other in the dependency graph.
   - **The task touches code a formal check covers** → one box before its PR: run **maintain-formal-verification-skill** scoped to this task's commits. A check that drifted from the code still passes and proves nothing.
   - **The task adds risky logic with no formal check** (concurrency, retries, sync, a state machine, a parser) → one box: propose **create-formal-verification-skill** to the operator. Their call.
   - **A task with several PRs** → a last box: run **maintain-verification-skill** in full once after the final PR, by the lead alone.
5. Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Each live box drives the real surface with a concrete scenario and a pass predicate. The perf box names the metric, the probe, the trunk baseline measured first, and the number that fails, or `n/a: <reason>`. A PR that changes an interaction waits for the operator's review before merge.
6. Add or update the task's line in `docs/task/README.md`: name, one-line goal, status (`open`, `in progress`, `blocked`, `done`), link.
7. Commit the task file with the index, so a new session or another agent picks it up.
8. For one PR, continue straight into the matching playbook (Feature, Bug fix, Refactoring). For several PRs, hand back the task path and stop. Execution starts on the operator's explicit go.

**Keeping it current.** Only the lead agent, the one the operator talks to, edits the task file. Subagents report back and the lead checks their boxes, per **principle-avoid-shared-writes**. Tick a box when its evidence exists, not when the work is merely written. When the operator adds, changes, or drops work mid-task, edit the checklist first, then act. When the task ends, set its status to `done` in the index.

**Reply:** the task path, the PR ids with their dependencies and the review-gated set, and what stays unproven.
