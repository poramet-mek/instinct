### Pause safely

**You own a clean stop. Leave a checkpoint a cold-start agent can resume from.** This is explicit only. On "keep going", "going to bed, keep going", or "don't stop", do not pause.

**Task file.** The task file `docs/task/<name>.md` is the one checkpoint, per `playbooks/plan-task.md`. Write progress into it during long work and before any stop. Never keep a second resume note elsewhere. Work with no task file gets one now, per plan-task.

1. Stop at a safe boundary. Finish the current atomic step or back out of it. Start nothing new, and cancel any nested subagents.
2. Take no irreversible action to pause. No PR and no push unless you already had one out.
3. Update the task file. Tick each box whose evidence exists, and no other. Add or replace one `## Resume` section with: what you were doing, current state (branch, worktree, running processes you started), what is verified versus only written, the first next action, key files, and gotchas. Point at a log-decisions trail instead of duplicating it. Set the task's status in its frontmatter to `in progress`, or to `blocked` with the blocker named in the `## Resume` section, and run `node scripts/project/docs-check.mjs index`. A blocked task also gets a `blocked` worklog entry per the **log-work** skill.
4. Make the work durable. Commit the edits and the task file together as one clear `wip:` commit on the current branch. If the tree is broken, say so in the commit body in one line. On the compaction trigger, when a commit is not possible, the task file update alone still counts.

**Reply:** where you are in the loop, what's on disk versus still in your head (paths, no diff dumps), the commits you made and whether the tree is clean, and the first action on resume. This is a pause, not a final report.
