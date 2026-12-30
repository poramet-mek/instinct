---
name: setup-project
description: "Record a project for instinct: its name, group, the branch agents work from and the one above it, ticket system, forge and pull request policy, report language, whether a run stops to ask, where each kind of doc lives, what else to read, and its test commands. Use for setup-project, 'set up this project for instinct', 'record where the docs are', or when `project.mjs show` prints `not registered`."
---

# Set up a project

Record what every later session needs to know about this project, so no agent searches for it again and no agent asks twice. The record lives outside the repository, in `~/.instinct/projects.json`. Every worktree of the repository shares it, and so does every harness.

The scripts are in `../instinct/scripts/project/`, from this skill's folder. Run them with `node`.

## 1. Look before you ask

1. Run `project.mjs show`. When the project is already recorded, show the record, ask what to change, and go to step 3.
2. Run `project.mjs detect`. It lists the doc folders it matched to a type, the doc folders with no type, the rules files, the test commands, the CI files, where the repository is hosted (`forge`), the long-lived branches (`branches`), and what it suggests for the branch settings, each with its reason (`suggest`). A suggestion is a finding, not an answer: record none of them before the operator confirms.
3. For each doc folder, read the file names and the first heading of a few files. Learn what the folder holds. Do not read whole files.
4. For each folder with no type, pick the type in `../instinct/references/docs-map.md` that it is closest to, or note that it is the project's own kind.
5. Read each rules file for a line that names a doc folder or a test command. Such a line wins over what the folders suggest.
6. Run `project.mjs list` to see the groups that exist.

## 2. Confirm with the operator

Ask in one round. Number each question, give the choices, and give your recommended answer, worded so "yes" accepts it. Recommend what step 1 found. Never ask for a fact step 1 found without showing it.

- **Name.** Default: the folder name.
- **Group.** An existing group, or a new one. A group holds the projects that one report covers.
- **Ticket system.** `jira`, `lark`, `github`, or `none`. One task can still use `NO-TICKET` under any of them. Recommend `github` when `detect` shows `forge: github` and recent commit subjects name issues as `#123`. Recommend `jira` or `lark` when they carry keys such as `PAY-12`.
- **Forge.** Show what `detect` read from the remote. Ask only when the host is the company's own and `detect` printed `other`: then ask whether GitHub, GitLab or Bitbucket runs there.
- **Pull requests.** `ready`, `draft`, or `none` when the project does not use them. Then the merge method (`squash`, `merge`, `rebase`) and who to request review from. Show the template and the CODEOWNERS file `detect` found. Leave the reviewers unrecorded when CODEOWNERS covers it.
- **Report language.** `th` or `en`. A report can still ask for the other one.
- **Mode.** `ask`: a run stops and asks in the chat. `auto`: a run never stops to ask. It takes the choices that are easy to take back, parks the rest in the question queue, and goes on, per `../instinct/references/park-questions.md`. Recommend `ask` for a project the operator sits with, and `auto` for one they leave running.
- **Land.** Only when the mode is `auto`. `never`: no run merges into trunk, and the merge waits for the operator. `verified`: a run may merge what the Shipping playbook verified. Recommend `never`.
- **The branch agents work from (`trunk`).** Always ask, also when there is one candidate. Show the long-lived branches `detect` found, and say what the answer decides: an agent starts every task branch from it and lands the task back on it. Recommend `develop-<user>` when the operator has one.
- **The branch above it (`upstream`).** Always ask together with the one before, and show both answers as one line: `develop` ← `develop-<user>` ← `feat/<task>`. Tasks then prove only their own change, and one agent checks the whole on trunk before it goes up. Record `none` when trunk is itself the shared branch, such as `main`. A trunk that belongs to one person or team always has a branch above it: ask which.
- **The release branch (`release`).** The branch a release or a deploy goes out from, or `none`. When `detect` found one in the CI files, show the file as the reason and ask. Do not record it unasked.
- **Where the full test runs (`full_on`).** List the steps the project has: trunk to `upstream`, `upstream` to `release`, a release, a deploy. Say that every other step runs `affected`, and that one full pass serves several steps while the files stay the same. Offer the ways that fit how the project ships, and take any other list of steps the operator names:
  - **A. Work gathers on a development branch.** Full before it goes up to `upstream` and to `main`, and before a release and a deploy: `<trunk>:<upstream>,*:main,release,deploy`. Recommend this when such a branch exists.
  - **B. Commits go straight to `main`.** Full before each push to the shared `main`: `*:main,release,deploy`. Recommend this when trunk is `main`.
  - **C. Relaxed.** `affected` before a push to `main`, full before a release and a deploy: `release,deploy`. Never record it from a default or from silence. First tell the operator the risk: a defect outside the change can sit on `main`, where others take it up, until the next release. Record it when they choose it after that.
  - `detect` prints the list it suggests. When the operator knows how long the full suite takes, show it beside the question.
- **What a result depends on (`test_env`).** Ask only when a tool outside the repository decides whether tests pass, such as a compiler or a database. Record the command that prints its version.
- **Period report.** Ask only when the *user skill folder* holds a skill that writes this operator's report, or the operator names one. Record that skill and the folder the reports are in. Without it, **write-report** is suggested for a report that exists elsewhere.
- **Doc places.** For each type, the folder found, or the default that gets created on first need.
- **Other folders.** For each folder with no type, what it holds and when an agent should read it.
- **Test commands.** The command for `focused`, `affected`, and `full`, per `../instinct/references/test-scope.md`. Leave a tier unrecorded when nobody knows its command. Never guess one. A tier that opens many browsers or fills the computer gets `--weight <tier>=whole`, so that it runs alone, and one that is known to need more than 60 minutes gets `--timeout <tier>=<minutes>`. Record either only with a reason the operator confirmed.

When the session cannot ask, record what step 1 found except the branch settings, leave the rest unrecorded, and say which answers are missing.

## 3. Record

Run one command with every answer.

```
node project.mjs set --name <name> --group <group> --tracker <jira|lark|github|none> --lang <th|en> \
  --mode <ask|auto> --land <never|verified> --trunk <branch> --upstream <branch|none> \
  --release <branch|none> --full-on <from:to,release,deploy|none> [--test-env "<command>"] \
  [--forge <github|gitlab|bitbucket|other|none>] --pr <ready|draft|none> --merge-method <squash|merge|rebase> [--reviewers <a,b>] \
  [--report-skill <skill|none>] [--report-dir <folder|none>] \
  --docs <type>=<place> --read "<place>=<what it holds and when to read it>" --test <tier>=<command>
```

- A folder that holds one of the types takes `--docs`.
- A folder outside the types that agents should read takes `--read`, with one line on what it holds.
- `none` records that the operator said there is none, and nobody asks again. Leaving a flag out keeps the setting missing, and an agent asks about it when it matters.
- Repeat `--docs`, `--read`, and `--test` once per entry. An empty value removes an entry.

## 4. Check

1. Run `project.mjs show` and give the operator its output.
2. Read the `branches:` line back to the operator. A line that starts with `gap:` means the branches are not settled: ask again.
3. When it says `.scratch/` is missing from `.gitignore`, add the line and say that you did.
4. When the record says `mode: auto` and `land: never`, run `guard.mjs install`, from the same scripts folder, and say that you did. It puts two hooks inside the repository's git folder, so git itself refuses to land on trunk for every agent and every harness. Nothing is committed. `guard.mjs remove` takes them out. When the repository already has its own hooks of those names, the command says so and changes nothing: tell the operator.
5. Run `docs-check.mjs`. Report the counts. Warnings on older docs are expected. Fix each one when its doc is next edited, never in one sweep.
6. When nobody knows how long the full suite takes, offer to time it once with `test-runs.mjs run --tier full -- <command>`. That time tells the operator what each `full_on` step costs. This is an offer: do not start it without their go.

**Reply:** the record as `project.mjs show` prints it, what stayed unrecorded and why, and the counts from the docs check.
