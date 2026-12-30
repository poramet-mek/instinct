---
type: task
status: done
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
- [x] External review of 3C.1: C1 to C3 pass, on Windows and Linux
- [x] Phase 3C.2: never delete a `node_modules` folder. An uninstall, or an install that drops the skill, moves it whole to `instinct-backup/` (C4)
- [x] External review of 3C.2

**Phase 3C: ACCEPTED** by the owner on 2026-12-30, at commit `4cbe479`. The external review ran 139 of 139 tests on Windows and on Linux, 11 of 11 installer safety cases and 6 of 6 harnesses. No P0 or P1 is open in what it checked.

Limits that are known and accepted for now:

- Packages that `bootstrap.ts` fetched stay in `instinct-backup/` after an uninstall and use disk space until the operator deletes them. The mark is a hash of `package.json` and `bun.lock`, so it says nothing about the files in the folder.
- A program that holds a file open and writes to it between the last hash and the delete can lose that write. A save by name cannot.
- A run killed right after it deleted its very last file can leave an empty `.claude/`.
- Not tested: a real power loss, macOS, and a real installation in every harness.

Not part of this task:

- [ ] `--rollback` to the version before, and a read-only `doctor`
- [ ] Make the native plugin the main way for each harness, after a real trial of each one
- [ ] Follow a linked `~/.claude` (dotfiles) when the operator says so. Today the script stops there
