### Opening a PR

**Task file.** Tick this PR's boxes in `docs/task/<name>.md` once its evidence exists. When every PR of the task has merged, set the task's status to `done` in its frontmatter and run `node scripts/project/docs-check.mjs index`.

Invoked at the end of every other playbook.

Work from a git worktree off trunk, the branch the project record names on its `branches:` line, and keep unrelated work out of it. Rebase into small, landable commits. Run a *code cleanup pass* over the diff before commit. When the diff touches a doc, run `node scripts/project/docs-check.mjs`, with the path taken from the instinct skill's folder, and fix each error it prints.

Ask `node scripts/project/test-runs.mjs policy --event pr-create` on the committed head and do what it says, per `../references/test-scope.md`. The branch it names after `->` is the PR's base.

Read the project's forge and pull request policy first, per `../references/forge.md`: whether it uses pull requests, ready or draft, the template, the reviewers to request, and the issue to link.

Title: `type(scope): subject`, naming a real symbol when one carries the change. Body: a one-minute briefing under 40 lines with these `##` headings in order, dropping empty ones: `## Why`, `## What changed`, `## Scope`, `## Tradeoffs` (only rejected alternatives a reviewer would otherwise ask about), `## Blast Radius`, `## Verification`. Verification is the proof table of the **prove-change** skill, then what was not checked.

Stack follow-ups by base branch. Open PRs ready, through the run's PR tool with `draft: false`. Without one, use `gh pr create` without `--draft`, or `origin pr create --status open` when Origin's CLI resolves the repository. The project record can say otherwise, and it wins: `pull requests: draft` opens a draft, and `pull requests: none` opens nothing. A PR whose task has an open parked question opens as a draft whatever the record says, with those questions in its body under `## Open questions`, so nobody merges it before the operator has read them. When the record shows a template, fill that template in. Request the recorded reviewers, and link the task's issue with `Closes #<n>` or `Refs #<n>`. When `project.mjs show` prints `forge: none`, or a forge with no tool in this harness, open no PR: leave the branch, and name it and its last commit in the reply. Opening a PR does not start a babysit.
