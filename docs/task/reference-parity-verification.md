---
type: task
status: in progress
ticket: NO-TICKET
---

# Reference parity in create-verification-skill

**Goal:** when the user wants the project to match a mockup or reference, the generated verification skill compares deeply: each control's look, assets (images, icons, logos), states, where a press leads, the transition animation, and what comes next. Structure plus "every button clicks" is no longer a pass.

**Source of truth:** `skills/create-verification-skill/SKILL.md` (extend in place).

- [x] Add a reference parity section to `skills/create-verification-skill/SKILL.md`
- [x] Add a parity example feature file under `references/feature-map-example/`
- [x] Verify: reread the generated-skill instructions cold and confirm each dimension the user named has a rule and an evidence type
- [x] Teach `maintain-verification-skill`, `plan-task`, and `visual-parity` about the parity table
