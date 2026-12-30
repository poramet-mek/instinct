---
type: task
status: done
ticket: NO-TICKET
---

# Evidence integrity: Git flags and input identity

**Goal:** a recorded pass counts for a set of files only when those files are the ones it tested, also when `git status` says that nothing changed.

**P1, confirmed and fixed. ACCEPTED** by the owner on 2026-12-30, at commit `d1b1cba`, with [test-run-safety](test-run-safety.md). Checked on Windows and Linux. What was built is in section 17 of [test-run-safety](../proposals/test-run-safety.md).

## The problem

`state()` in `test-runs.mjs` calls a tree clean when `git status --porcelain` prints nothing, and then names the files by the tree of the commit. Git can print nothing while a file differs:

| Case | `git status` | The test now | `check --tier full` | Where it was seen |
|---|---|---|---|---|
| `skip-worktree`, then an edit | clean | fails | HIT | Windows, and Linux by the reviewer |
| `assume-unchanged`, then an edit | clean | fails | HIT | Windows, and Linux by the reviewer |
| An edit of the same size with the old modification time put back | clean | fails | HIT | Windows, and Linux when the edit falls in the same second as the index entry. Git keeps the change time in whole seconds there |
| A plain edit (control) | modified | fails | MISS | Windows |

The first two are the confirmed P1. The third was found while the first two were checked. It is rarer, because a tool has to put the time back.

It also goes wrong the other way round. A run on such files records its pass against the commit, so every other worktree of the repository may then reuse a pass that the commit never had.

## Who is affected

| Part | Effect |
|---|---|
| `run` | Records `dirty: false` and the tree of the commit. `steady` does not see an edit during the run |
| `check` | Says HIT |
| `policy` | Says REUSE for the branch that is checked out. For another branch no files on disk are read, so only the recorded rows matter |
| RECHECK and `--again` | A pass on hidden files can close the failure of the commit |
| `since` | Can start from a full pass that the commit never had |
| History | Old rows do not say whether a flag was set. That cannot be found out later |

## Policy

- A clean `git status` alone does not prove that every file matches the commit.
- When a file is found to differ from the commit, evidence of the clean tree does not count for it.
- When the input cannot be proven, the affected case does not reuse a result, and the message says why.
- Never change the Git flags or the Git configuration of the user.
- Results are not shared between runs on uncommitted files. That stays off.

## Decisions

- **All files, not only flagged ones.** Each file in the index is compared by content. It is read again only when its size, times, inode or mode moved. On 20,000 files the first look takes 1.6 seconds and a later one 0.24. Decided by: agent (Opus 5.6), within the policy above.
- **Time put back:** closed the same way, because the change time moves with every write. Decided by: agent (Opus 5.6), within the policy above.
- **Line endings and filters:** `git hash-object` applies them, and where it differs Git decides through an index of its own. Decided by: agent (Opus 5.6), within the policy above.
- **Sparse checkout:** its pass is never reused, and closes only a failure of the same set of files. Its failure counts. Decided by: agent (Opus 5.6), within the policy above.
- **Old rows:** a pass without this check is not reused. A failure counts as before. No row is changed. Decided by: agent (Opus 5.6), within the policy above.
- **Files that cannot be read:** nothing is reused, and the message names the file. Decided by: agent (Opus 5.6), within the policy above.

## Acceptance criteria

- [x] An edit under either flag gives MISS from `check` and no REUSE from `policy`, on Windows and Linux
- [x] A run on such files never records a pass that counts for the commit, and never closes a failure of the commit
- [x] An edit under a flag during a run makes the run unsteady
- [x] A flagged file whose content matches the commit does not block reuse
- [x] A sparse checkout behaves as decided, with a test for a file left out and for one that exists again
- [x] A flagged file that cannot be read, and a list of flags that cannot be read, stop reuse with a clear reason. On Linux this ran as a user who is not root
- [x] The flags, the index and the configuration are the same before and after every command
- [x] The case with the time put back is closed, or stated as a limit in the guide
- [x] Effects on `run`, `check`, `policy`, `since`, RECHECK, `--again` and old history are each covered by a test
- [x] The cost is measured on a repository of at least 20,000 files, before and after
