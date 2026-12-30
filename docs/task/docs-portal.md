---
type: task
status: in progress
ticket: NO-TICKET
---

# Documentation portal

**Goal:** the owner opens one page, finds the skill for what they want to do in plain Thai, and copies a prompt, without keeping a second set of documents by hand.

**Team:** S, a generated page that is easy to undo, Claude Code, checked by `node --test scripts/portal/portal.test.mjs` and a run in Chrome, done by Claude Code

- [x] Agree on the look. Two rounds were turned down, the third was accepted.
- [x] Build `docs/guide/portal.html` from the guide with `scripts/portal/build.mjs`.
- [x] Fail a test when the page is older than the guide, or a skill has no text.
- [x] Prove the page from an installed copy, on a wide and a narrow screen.
- [ ] Round two: a picture of the workflow, and which skills go together.

## Decisions

- The look of a plain documentation site, with no game art. Decided by: operator.
- The page is kept in the repository and not written at install time. The installer and the plugin both copy `docs/`, so both have it, and the installer needs no change. Decided by: agent (claude-opus-5-6).
- Titles, summaries and Thai prompts are in `scripts/portal/skills.json`. Steps, setup and examples come from the guide. Decided by: agent (claude-opus-5-6).

## After a change to the guide or to a skill

```text
node scripts/portal/build.mjs
```

A new skill also needs its text in `scripts/portal/skills.json`. The build names what is missing.
