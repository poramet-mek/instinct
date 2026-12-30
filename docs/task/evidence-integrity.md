---
type: task
status: open
ticket: NO-TICKET
---

# Evidence integrity: Git flags and input identity

**Goal:** a recorded pass counts for a set of files only when those files are the ones it tested, also when `git status` says that nothing changed.

**P1, confirmed. Required before part C1 of [test-run-safety](test-run-safety.md).** The owner approved the policy below in principle. Nothing is implemented yet, and it changes what counts as evidence, so the design needs approval first.

## The problem

`state()` in `test-runs.mjs` calls a tree clean when `git status --porcelain` prints nothing, and then names the files by the tree of the commit. Git can print nothing while a file differs:

| Case | `git status` | The test now | `check --tier full` | Where it was seen |
|---|---|---|---|---|
| `skip-worktree`, then an edit | clean | fails | HIT | Windows, and Linux by the reviewer |
| `assume-unchanged`, then an edit | clean | fails | HIT | Windows, and Linux by the reviewer |
| An edit of the same size with the old modification time put back | clean | fails | HIT | Windows. Not tried on Linux, where Git also compares the change time |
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

## To decide in the design

- **Flagged files:** `git ls-files -v` marks `skip-worktree` with `S` and `assume-unchanged` with a lower case letter. It took 0.06 seconds on 20,000 files, so asking each time looks affordable. Only the flagged files that exist need their content compared.
- **Sparse checkout:** it sets `skip-worktree` on the files that it leaves out. A file that is missing on purpose is no edit, but the run did not have it. Decide whether a pass from a sparse checkout counts for a full one.
- **Content compare:** line endings and filters make the bytes on disk differ from the blob. `git hash-object --path` applies them.
- **Time put back:** the full proof is to hash every file, which costs more in a large repository. Decide between that, a check only when a pass is recorded, or a stated limit.
- **Old rows:** decide whether a row that does not record this check still counts.

## Acceptance criteria

- [ ] An edit under either flag gives MISS from `check` and no REUSE from `policy`, on Windows and Linux
- [ ] A run on such files never records a pass that counts for the commit, and never closes a failure of the commit
- [ ] An edit under a flag during a run makes the run unsteady
- [ ] A flagged file whose content matches the commit does not block reuse
- [ ] A sparse checkout behaves as decided, with a test for a file left out and for one that exists again
- [ ] A flagged file that cannot be read, and a list of flags that cannot be read, stop reuse with a clear reason
- [ ] The flags, the index and the configuration are the same before and after every command
- [ ] The case with the time put back is closed, or stated as a limit in the guide
- [ ] Effects on `run`, `check`, `policy`, `since`, RECHECK, `--again` and old history are each covered by a test
- [ ] The cost is measured on a repository of at least 20,000 files, before and after
