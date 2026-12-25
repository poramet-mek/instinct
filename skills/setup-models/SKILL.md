---
name: setup-models
description: Configure which models pstack uses per role and at what reasoning budget. Detects your available models and writes a model config file that overrides the skill defaults. Use for setup-models, "configure pstack models", "pstack budget", or changing pstack's model choices.
---

# Setup pstack

Write the *model config file* (`instinct-models.md`; the harness adapter names its location and how it loads), a file that sets pstack's model per role and applies to every session.

## Steps

### 1. Detect available models

Enumerate the models you can pass when you spawn a *subagent* in this session. That is the dependable source. If the harness also exposes a models API or CLI that lists the user's entitled models, prefer it for completeness. If you cannot detect any, ask the user to paste the model names they have access to. Never write a real model you have not confirmed is available. Map each detected model to a tier (`top`, `strong`, `fast`, or `other-vendor` for a model from a different vendor than the parent) and note which efforts it accepts. The aliases `inherit-parent` and `auto` (*inherit*) are always valid even though they are not detected models.

Inside Orca (`ORCA_CLI_COMMAND` or `ORCA_TERMINAL_HANDLE` is set), also run `agent installed` and `agent models` with the Orca CLI, as `../../docs/harness/orca.md` describes. Each result is a detected model written `<agent>:<model>`, and `<agent>:default` is valid for every installed agent. When agents from two or more vendors are installed, offer a mixed team in step 3: keep planning and `feature, refactoring` on the parent's vendor, give `bug-fix` to a second vendor, `swarm workers` to a vendor that writes neither, and one `interrogate reviewers` seat to each. Use these for `other-vendor`, judging the vendor by the model's maker, not by the agent's name.

### 2. Load current state

The default role-to-model mapping is the file shape shown in step 5 below. If the *model config file* already exists, read it and treat its `# budget` line and its role values as the current choices. Otherwise start from those defaults. A line named `<role> S`, `<role> M`, or `<role> L` for a role in step 5 is a level line (step 3d): keep it. Any other line whose role is not in step 5, such as `hardest tasks`, `architect runners`, `reflect tooling`, or `why investigators`, is from a retired role. Drop it.

A file without the `# defaults: 3` line comes from an older setup. That setup wrote a line for every role, so some of its values are old defaults, not choices. Before step 3, replace these values:

- A `# budget: unlimited` line becomes `large`, because no role runs above `xhigh`.
- A value naming a model the current session cannot detect takes the role's step 5 default.

Every other value is the user's choice and stays, including every `inherit-parent` or `auto` value. Tell the user which values you replaced.

### 3. Budget, map, and confirm

**(a) Ask for a budget.** *Ask the user* with choices. Offer these three options with these exact labels, and name the current budget when the file records one. With no file, say that `large` matches the skill defaults.

- `large — xhigh reasoning`
- `medium — high reasoning`
- `small — medium reasoning`

**(b) Apply it.** Build the working table from the skill defaults, and on a re-run keep any role you changed by model, list, or alias (`inherit-parent`, `auto`). Each role has a target *effort*, which is its default's effort moved by the budget. `large` keeps it, `medium` lowers it one step, and `small` lowers it two steps, on the ladder `xhigh` > `high` > `medium` > `low`. No role runs above `xhigh`, and a target at the bottom of the ladder stays there. Most defaults are at `xhigh`, and each budget label names where those land. Set the effort of every real model in the role, panel entries included, to the role's target. If the model does not accept that effort, use its highest accepted effort at or below the target, else mark the role as needing a choice. `inherit-parent` and `auto` do not change. Resolve each tier to a detected model of that tier; when no detected model fits a tier, mark the role as needing a choice.

**(c) Show the roles and confirm.** Show every role with its model and effort, marking any real model not in the detected set as needing a choice. Also list each line step 2 dropped. Ask whether to accept as-is or change specific roles, offering the detected models at `xhigh` or below plus `inherit-parent` and `auto` (both mean: this role runs on the parent chat model) as the options. *Ask the user* with choices. For panel roles (arena runners, interrogate reviewers) the value is a list, and one subagent runs per entry (*panel seat*), alias entries included, so the list length sets the count. `arena cross-judge pool` is also a list, but Arena runs one judge. It tries only values from a vendor other than the parent's, in list order, so order it by preference. If the harness offers models from one vendor only, a single-vendor panel is fine; tell the user in one line. An `inherit-parent` or `auto` value never judges. `swarm workers` is the default model for every worker unless a race or comparison assigns another model per arm.

**(d) Offer level lines.** The Plan task playbook rates each step `S`, `M`, or `L`. With no level line, a role keeps its model and runs one effort step lower for `S` and one higher for `L`. Ask once whether any code role (`feature, refactoring`, `bug-fix`, `perf-issue`) should change model by level, for example a cheaper model for `S` or the strongest for `L`. Each yes adds a line such as `bug-fix S: <model> <effort>` after that role's line. On no, write none.

### 4. Validate

Every real model written must be in the detected set and at `xhigh` or below. `inherit-parent` and `auto` always pass. `<agent>:default` passes when that agent is installed, and takes no effort. If a chosen real model is not available, stop and ask again.

### 5. Write the file

Write the *model config file* in the form the harness adapter names (so it loads in every session), with the `# defaults: 3` line, a `# budget` line with the chosen label and the effort that label names, and one line per role, using the same labels instinct uses. Each value is a detected model plus effort; the defaults below are written as `<tier> <effort>`. When any value names an Orca agent, add the comment line `# <agent>:<model> values run as Orca workers, see docs/harness/orca.md`. Overwrite the whole file so re-runs stay idempotent. Shape:

```
# pstack model configuration. One line per role. Delete a line to fall back to the skill default.
# `inherit-parent` or `auto` as a value: the role runs on the parent chat model (spawn a general subagent with no model). Alias entries in a panel list still count toward its fan-out.
# defaults: 3
# budget: large (xhigh)
feature, refactoring: strong xhigh
bug-fix: strong xhigh
perf-issue: strong xhigh
hillclimb: strong xhigh
judgment and prose: strong xhigh
arena runners: top high, strong high, other-vendor xhigh
arena cross-judge pool: strong high, other-vendor xhigh
swarm workers: strong high
interrogate reviewers: top high, strong high, other-vendor xhigh
```

### 6. Confirm

Tell the user the file was written and that it applies to new sessions. Re-running this skill updates it. When a value names an Orca agent, run `node ../instinct/scripts/orca/team.mjs doctor --config <the file you wrote>` (path from this skill's folder) and report every `FAIL` line.

### 7. Offer a verification skill (optional)

Check whether the project has a way to drive the real app for proof (a `verify-*` skill, or an existing harness). If not, offer once: "want a project-local verification skill, so agents can drive the app the way a user does and prove changes work? I can generate one with the create-verification-skill skill." On yes, *run skill* `create-verification-skill` (resolves wherever pstack is installed: workspace, user, or plugin). On no, move on without pushing.

### 8. Offer a formal verification skill (optional)

Check whether the project already has a formal verification skill (a project skill that runs a model checker, a proof, or another verifier against the code). If not, offer once: "want a formal verification skill, so agents can prove a key property of your code holds in every case in scope, not only the cases tests reach? I can generate one with the create-formal-verification-skill skill." On yes, *run skill* `create-formal-verification-skill` (resolves wherever pstack is installed: workspace, user, or plugin). On no, move on without pushing.

### 9. Record the project (optional)

Run `node ../instinct/scripts/project/project.mjs show`, with the path taken from this skill's folder. When it prints `not registered`, offer once to *run skill* `setup-project`. That skill records the project's name, group, ticket system, doc places, and test commands, so later sessions know where to read. On no, move on without pushing.
