### Opening a PR

**Task file.** Tick this PR's boxes in `docs/task/<name>.md` once its evidence exists. When every PR of the task has merged, set the task's status to `done` in its frontmatter and run `node scripts/project/docs-check.mjs index`.

Invoked at the end of every other playbook.

Work from a git worktree off trunk, and keep unrelated work out of it. Rebase into small, landable commits. Run a *code cleanup pass* over the diff before commit. When the diff touches a doc, run `node scripts/project/docs-check.mjs`, with the path taken from the instinct skill's folder, and fix each error it prints.

Title: `type(scope): subject`, naming a real symbol when one carries the change. Body: a one-minute briefing under 40 lines with these `##` headings in order, dropping empty ones: `## Why`, `## What changed`, `## Scope`, `## Tradeoffs` (only rejected alternatives a reviewer would otherwise ask about), `## Blast Radius`, `## Verification`.

Stack follow-ups by base branch. Open PRs ready, through the run's PR tool with `draft: false`. Without one, use `gh pr create` without `--draft`, or `origin pr create --status open` when Origin's CLI resolves the repository. Two cases differ. In `mode: auto` open the PR as a draft, and list the task's open parked questions in its body under `## Open questions`, so nobody merges it before the operator has read them. When `project.mjs show` prints `forge: none`, or a forge with no tool in this harness, open no PR: leave the branch, and name it and its last commit in the reply. Opening a PR does not start a babysit.
