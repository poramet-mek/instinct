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
- [ ] External review

Not part of this task:

- [ ] `--rollback` to the version before, and a read-only `doctor`
- [ ] Make the native plugin the main way for each harness, after a real trial of each one
- [ ] Follow a linked `~/.claude` (dotfiles) when the operator says so. Today the script stops there
