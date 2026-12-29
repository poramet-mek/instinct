---
type: task
status: open
ticket: NO-TICKET
---

# Default pull request target of a detached HEAD when there is no upstream

**Goal:** decide whether `pr-create` and `pr-update` from a commit on no branch ask for the branch when `upstream` is `none`, as they do for the branch by its name.

**P2, accepted for now, follow-up.** Found in External Review 3.4.

With `upstream` none, `full_on` none, a detached HEAD at the tip of trunk and no `--to`:

| Question | Answer |
|---|---|
| `pr-create` | `REUSE affected`, to trunk |
| `pr-create --from refs/heads/<trunk>` | `ASK`, because there is no branch above trunk |

It is accepted because trunk is the only target a pull request can have here, and no case was found where a full test drops to affected. It is a matter of one consistent answer.

- [ ] Decide which answer is right for both questions
- [ ] Change `decide()` in `policy.mjs`, with a test, if the answer is `ASK`
