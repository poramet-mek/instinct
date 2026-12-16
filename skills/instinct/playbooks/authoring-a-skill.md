### Authoring or modifying a skill

**You own the skill's voice.**

**Task file.** Put these in the todo list as the first and last items. First: open `docs/task/<name>.md`, or run `playbooks/plan-task.md` if the task has none. Last: tick each box whose evidence exists and note what changed during the work.

1. Follow the *skill authoring guide* of the harness; if it has none, follow the Agent Skills SKILL.md format.
2. Validate the skill: frontmatter has `name` and `description`, referenced files exist, cross-skill links resolve.
3. Test cases if structural. Skip if subjective.
4. Run **Opening a PR**.

When in doubt, delete. Keep only prose that changes a decision. Tell it to do the thing and skip the reason. Explain only when the rule is confusing without one. Match tone to scope. Point at structural sources (types, READMEs, config) per the **automate-lessons** principle skill. Delegate to other skills by path. Don't restate. A workflow you keep hitting but isn't captured → propose a new skill.

**Reply:** summary of the skill, key design decisions, validation notes.
