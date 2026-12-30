# Workflow effectiveness

Use this inside Instinct for implementation work. For a prose-only correction, use the docs check directly. Keep the two JSON files in the task's private scratch folder. The commands read files relative to the working directory or `--dir`. No command in this workflow runs project code, records a PASS or approves delivery.

## Project profiles

Read the project profiles from project.mjs show. Select only the involved profiles in the plan (game, general, backoffice), including backoffice for all approval or administrative work. For a game, choose activities from map-systems, design-system, balance-check, playtest-report, scope-check, vertical-slice and test-evidence-review. Default to test-evidence-review. Follow the returned briefs with the existing playbooks. These are roles, not automatic worker launches. Use a separate reviewer for independent checks. Record each activity's performedBy, details, evidence, revision and pass, fail or unassessed result. Do not invent missing playtests.

For a trusted Game-Studios project use the runner's studio:web, studio:unity or studio:unreal command from the root with a finite deadline. Never count the helper's process exit alone as a test pass.

## Before editing

Choose the primary kind by the user's goal. A repeated bug is recurring. A rule choosing a verdict is decision. Other kinds are bug, feature, refactor, performance, large and docs. Pick the widest affected impact. Add every relevant risk from integrity, installer, deletion, verdict and multi-system. Include concrete inputs and observable outcomes for each requirement. Every plan needs normal. Decisions, core, release and any listed risk also need invalid and recovery.

```json
{
  "task": "T17",
  "scope": "Reuse of a saved check",
  "kind": "decision",
  "impact": "shared",
  "risks": ["integrity"],
  "cases": [
    {"id":"normal","input":"unchanged tree with PASS","expected":"REUSE"},
    {"id":"invalid","input":"unreadable record","expected":"RECHECK"},
    {"id":"recovery","input":"fresh valid PASS after repair","expected":"REUSE"}
  ]
}
```

Run `node scripts/project/project.mjs workflow --plan plan.json`. Save its template as report.json, with the original planId. Link the plan in the task file before editing. Preserve prior plans when the owner changes scope. Record a failing reproduction for a bug before fixing it. The digest detects changes to the supplied plan and skill availability. It cannot attest to timing or authorship.

## During work

Load each suggested skill that applies via the harness or its SKILL.md. Availability only means a sibling skill file exists. Record used with an invocation or read reference and the resulting action, skipped with a specific reason and fallback, or failed with the error reference. Never infer invocation from availability. Keep secrets and raw logs out. Resolve a failed skill or report the blocker.

| Impact | Evidence to collect |
| --- | --- |
| docs | docs-check |
| local | focused test of the changed behavior |
| shared | affected tests and one integration check |
| core or release | full suite on the combined revision |

Keep the existing [runner policy](test-scope.md) in force. These are coverage goals. Never override ASK, lower a required tier or force full without authorization. Cite an eligible reused run if policy permits. If coverage is unavailable, leave the check missing. On suspected environmental failure preserve the original, verify the cause and retry only the affected check on the same revision. A focused retry alone cannot certify an incomplete full suite.

## One review

Fill implementer and revision with the actual session identity and immutable revision. For each case record revision, actual, pass or fail and an evidence reference. Record runs in order with check, revision, result (pass, fail or infra) and evidence. A product failure blocks that revision even after a pass. A later pass of the same check may clear infra. Keep earlier attempts.

When independent is true, give a fresh read-only reviewer the plan, diff, revision and evidence. Ask them to challenge the failure paths and report all findings together. Record their identity, revision, exact scope, result (pass or fail) and evidence. Without a separate reviewer leave review absent and disclose the gap. Group related failures by cause. Each open finding needs severity, likelihood, source (product, fixture or environment), detail and a followUp ticket for P2 or P3. P0 and P1 block. Track unrelated requests separately. Recheck changed paths and blockers after a fix.

Run `node scripts/project/project.mjs workflow --plan plan.json --report report.json`. Exit 2 means invalid input, 1 means BLOCKED and 0 means READY_FOR_OWNER. Link the output in the worklog as a self-report. Inspect evidence separately. The checker trusts supplied identities, results and references. It grants no VERIFIED status and cannot replace owner acceptance.
