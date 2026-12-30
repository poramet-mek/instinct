---
type: task
status: in progress
ticket: NO-TICKET
---

# Instinct workflow effectiveness

Goal: make the five workflow decisions inspectable in one task record before handoff.

- [x] Select relevant available skills and explain skips.
- [x] Require a separate review for high risk.
- [x] Plan acceptance cases before editing.
- [x] Route tests by impact without weakening runner policy.
- [x] Consolidate findings, blockers and follow-ups.

| Scenario | Expected |
| --- | --- |
| Local change, missing skill | Focused checks, explicit skip, no forced reviewer |
| Shared decision, same reviewer, stale test | Block handoff until evidence matches |
| Core failure and later rerun | Preserve both attempts and distinguish infrastructure from product |
| Unrelated findings | Keep scope fixed and retain follow-ups |

No application-specific verification skill or formal model exists for this CLI. Use executable contract tests and a separate review.
