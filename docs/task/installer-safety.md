---
type: task
status: in progress
ticket: NO-TICKET
---

# Installer safety

**Goal:** `scripts/install.mjs` never deletes or overwrites a file it cannot prove to be its own, and a run that fails leaves everything as it was (Phase 3C).

- [x] Check the whole run before the first change: arguments, record, links, files in the way
- [x] Keep paths inside the project or home folder, also for a copied or moved project and an old record
- [x] Record a hash for each file and the places of each harness, so that Codex and Antigravity can share `.agents/`
- [x] Keep or back up what the user changed or added
- [x] Stage first, put back on failure, and undo a killed run at the next one
- [x] Phase 3C.1, from the external review of 3C:
  - [x] Judge a file by what was taken away, not by the plan, so that a save while the script runs is never lost (C1)
  - [x] Delete from the work folder only what the journal proves by place and hash (C2)
- [ ] External review of 3C.1

Limits that are known and accepted for now:

- A `node_modules` folder with the mark of `bootstrap.ts` is deleted whole on uninstall. Its files have no record.
- A program that holds a file open and writes to it between the last hash and the delete can lose that write. A save by name cannot.

Not part of this task:

- [ ] `--rollback` to the version before, and a read-only `doctor`
- [ ] Make the native plugin the main way for each harness, after a real trial of each one
- [ ] Follow a linked `~/.claude` (dotfiles) when the operator says so. Today the script stops there
