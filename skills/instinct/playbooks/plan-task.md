### Plan task

**You own the task file, not the code. It is the one checklist every agent works from and the operator audits from the evidence.** Writing it is the deliverable of this playbook. Do not implement here.

Every task that will change files in the project gets a task file before work starts. Reading and answering (explaining code, restating, summarizing) does not.

1. Name the task in kebab case. If `docs/task/<name>.md` exists, open it and continue from it instead of starting over. The place of the task file, and of every other doc, comes from `references/docs-map.md`: the project record or a project rules file can move it from `docs/task/`.
2. Settle open questions by prototype before you write, per `playbooks/prototype.md`. Ask the operator only about a product or preference call that no run can settle. If the work met the **write-spec** conditions (unclear requirement, code ported or merged from another project, several PRs) and has no spec yet, run **write-spec** first.
3. Write `docs/task/<name>.md`, sized to the task:
   - **Always:** the frontmatter block from `references/docs-map.md` with `type: task`, the status, and the ticket. When the project record names a ticket system and the operator gave no id, ask once. `NO-TICKET` is a valid answer. Then the goal in one or two sentences on a line that starts `**Goal:**`, a link to the spec when there is one, the source of truth per **principle-copy-existing-code-first**, a checklist of the steps, the Team table from step 3a, a `## Decisions` section when the task made a choice, each line with who decided it per the Claim labels in `references/docs-map.md`, and how the result is verified on the real surface.
   - **A task with an `M` or `L` step:** a line that starts `**Stop:**`. It names the measure that says the goal is met, and the budget after which you stop and report instead of going on: a number of rounds, or a length of time. The operator's own numbers win. With none given, write `3 rounds per step` and say so in the reply.
   - **One PR:** keep it to that. No dependency graph.
   - **Several PRs:** add the PR ids in landing order and the dependency graph, which says which PRs are independent and branch from trunk, which wait for which, and the files each may touch. Then one section per PR. One PR is one change with its own evidence (the **small-verified-steps** principle skill), and each PR moves toward the target architecture with no throwaway compatibility states (**principle-go-straight-to-target**). Each section has checkboxes for what it depends on, the files it edits, the one change it builds, the result you see, and its verification.
3a. Rate each checklist step and write the `## Team` table under the goal. A task with one `S` step writes one line instead: `**Team:** S, <why>, <who>, checked by <check>, done by <empty>`.

   | Step | Level | Why | Who | Check | Done by |
   |---|---|---|---|---|---|

   - **Level.** Reason about what the step changes, not how many lines it is. Ask in order and stop at the first yes.
     1. Is it hard to undo, or does it act on real data? A migration, a delete, a change to access, a release, real money or real game resources moving, or a contract other systems already call → `L`.
     2. Does it change how a value is worked out: an amount, VAT or another tax, a discount, a fee, a payment, a refund, or a game resource such as currency, items, drop rates, or experience? → `M`, and a test that fails on a wrong result must exist before the change. When none does, writing it is the first step.
     3. Is the cause unknown, does the change span several parts, or would no test catch a mistake? → `M`.
     4. Otherwise the scope is clear, the change is easy to undo, and there is a way to check it → `S`.

     Risk outranks size: one line that deletes rows is `L`, and one line in a VAT formula is `M`. Code that works out money is not `L` for that reason alone.
   - **Why.** The question that said yes, in a few words. For a value, name the value and the test that covers it.
   - **Who.** The step's *model role* at that level, read from the *model config file*: the line `<role> <level>` (such as `bug-fix S`) when it exists, else the role's line with its effort one step lower for `S`, unchanged for `M`, and one step higher, up to xhigh, for `L`. Write the agent, model and effort this resolves to today. The level is the record. The name is a hint that the config may change later.
   - **Check.** `S` → the lead runs the tests. `M` → one verifier on the `swarm workers` model. `L` → the `interrogate reviewers` panel. A checker never wrote the step it checks, and comes from another vendor where the harness allows.
   - **Done by.** Empty until the step's evidence exists. Then the agent, model and effort that did the step, and how many rounds it took.
4. Add the verification upkeep boxes that apply:
   - **No verification skill in the project** → one box: ask the operator whether to run **create-verification-skill**. Once per project. Skip it when the operator already declined.
   - **The task adds or changes a user-facing feature** → one box: add or edit that feature's own file under the verification skill's `features/` and drive it once to prove it. When the feature must match a mockup or reference, that file carries the `Parity with <reference>` table from **create-verification-skill** section 3b, and every row is driven. Edit only that file, never the `features/README.md` index or another feature's file, so parallel tasks do not collide (**principle-avoid-shared-writes**). Two tasks on the same feature wait for each other in the dependency graph.
   - **The task touches code a formal check covers** → one box before its PR: run **maintain-formal-verification-skill** scoped to this task's commits. A check that drifted from the code still passes and proves nothing.
   - **The task adds risky logic with no formal check** (concurrency, retries, sync, a state machine, a parser) → one box: propose **create-formal-verification-skill** to the operator. Their call.
   - **A task with several PRs** → a last box: run **maintain-verification-skill** in full once after the final PR, by the lead alone.
5. Name the test command for each tier the task's level calls for, per `references/test-scope.md`. Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Each live box drives the real surface with a concrete scenario and a pass predicate. The perf box names the metric, the probe, the trunk baseline measured first, and the number that fails, or `n/a: <reason>`. A PR that changes an interaction waits for the operator's review before merge.
6. Set the task's `status` in its frontmatter (`open`, `in progress`, `blocked`, `done`), then run `node scripts/project/docs-check.mjs index`, with the path taken from the instinct skill's folder. It writes the task index `docs/task/README.md` from the task files. Never edit the index by hand.
7. Commit the task file with the index, so a new session or another agent picks it up.
8. For one PR, continue straight into the matching playbook (Feature, Bug fix, Refactoring), unless a step is `L`: then show the operator the Team table and wait for their go. For several PRs, hand back the task path and stop. Execution starts on the operator's explicit go.

**Keeping it current.** Only the lead agent, the one the operator talks to, edits the task file. Subagents report back and the lead checks their boxes, per **principle-avoid-shared-writes**. Tick a box when its evidence exists, not when the work is merely written. When the operator adds, changes, or drops work mid-task, edit the checklist first, then act. When you tick a box, fill its Done by cell from what ran, not from the plan. A step whose check fails twice moves up one level: change its Level, say why in Why, and send it to the new Who. Never give the same model a third try at the same level. When the budget on the `**Stop:**` line is spent and the measure is not met, stop: set the status to `blocked`, and tell the operator what was tried and what you would try next. Never raise the budget yourself. When the task ends, set its status to `done` in its frontmatter and run the index command again. Add a worklog entry per the **log-work** skill when the work blocks, when a problem costs time, and when the task ends.

**Reply:** the task path, the Team table, the PR ids with their dependencies and the review-gated set, and what stays unproven.
