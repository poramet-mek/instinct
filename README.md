# instinct

[คู่มือครบตั้งแต่ติดตั้งจนตรวจรับงาน](./docs/guide/manual.md) · [คำสั่งและตัวเลือกทั้งหมด](./docs/guide/cli-reference.md)

skills and playbooks that make a coding agent do rigorous engineering work and show its evidence. a fork of pstack, reshaped for one team's way of working: a task file for every change, steps rated S, M or L, agents from several vendors on one team, and a worklog you can report from.

เอกสารภาษาไทย: [คู่มือแบบหน้าเว็บ](./docs/guide/portal.html) (ดาวน์โหลดหรือเปิดจากเครื่อง) · [สารบัญ](./docs/README.md) · [เริ่มต้นแบบเร็ว](./docs/guide/quick-start.md) · [ติดตั้งและตั้งค่า](./docs/guide/setup.md) · [วิธีใช้งาน](./docs/guide/usage.md) · [skill ทั้งหมด](./docs/guide/skills/README.md) · [playbook ทั้งหมด](./docs/guide/playbooks/README.md)

there's a growing sense that ai writes too much slop code. throughput without quality is not a goal worth having. if you want to go fast, go deep first.

**these skills help you write less, but higher quality code.** the goal is not to maximize loc, in fact it's the opposite.

**fearless parallelism.** when you can go deep on one agent and trust it to write good, verifiable code, you can truly parallelize with confidence. start multiple agents up with `instinct` and trust that they'll apply rigorous engineering principles to their work.

**any harness, any model.** the skills work in any coding agent that loads Agent Skills: Claude Code, Cursor, Antigravity, Codex, Gemini CLI, or Copilot. every frontier model has its strengths and weaknesses, and many skills use multi-model panels to take advantage of each one where the harness allows.

fork it. improve it. make it yours. PRs are welcome!

credits for the original work are in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).

## install

the plugin is `instinct`. commands are `/instinct:<skill>` and agents are `instinct:poteto-agent` and `instinct:comment-sicko` in every harness; this readme writes them without the prefix.

each skill names the harness it runs in and reads its adapter under [`docs/harness/`](./docs/harness/README.md), which maps the skills' neutral words (subagent, read-only, model config file, ...) to that harness and lists where to install. a harness without an adapter falls back to the shared rules in [`docs/harness/README.md`](./docs/harness/README.md). a step that needs a feature your harness lacks is skipped with a one-line note.

inside [Orca](./docs/harness/orca.md), an extra overlay lets one session hand roles to agents from other vendors (Claude, Grok, Antigravity, ...) as Orca workers. set who plays which role with `<agent>:<model>` values in the model config file.

in Claude Code, add this repo as a marketplace and install the plugin:

```
/plugin marketplace add poramet-mek/instinct
/plugin install instinct@instinct
```

for any other harness, copy the skills, agents and docs with node 18+:

```
node scripts/install.mjs <claude|cursor|antigravity|gemini|copilot|codex> [--scope project|user] [--dir <project>] [--skills a,b] [--dry-run]
node scripts/install.mjs <harness> --uninstall
```

the script checks the whole run before it changes anything, and puts everything back when a step fails. it writes `instinct-install.json` beside the skills folder, replaces only what it installed before, and refuses to overwrite a skill it did not install. a file you edited stays, or goes to `instinct-backup/` when the new version changed it too. it stops at a link below the project or home folder, and at a record that names any other place.

## get started

three steps:

1. run [`/setup-models`](./skills/setup-models/SKILL.md), pick a reasoning budget, and choose which models you want. once per machine.
2. run [`/setup-project`](./skills/setup-project/SKILL.md) in each project. it records the project's name, group, ticket system, where each kind of doc lives, and its test commands, so no session searches or asks again.
3. use [`/instinct`](./skills/instinct/SKILL.md) whenever you're doing anything that requires rigor.

the [quick start](./docs/guide/quick-start.md) walks through all three with a first task (in Thai).

new here? the [guide](./docs/guide/README.md) walks you through a first real task, from setup and prompting through verification and overnight runs. stuck, or unsure which skill fits? ask [`/instinct-help`](./skills/instinct-help/SKILL.md).

that's it. the other skills are situational, and the mode skill uses them for you as needed. out of the box, code delegates (feature, refactoring, bug fix, perf, hillclimb), prose, and judgment go to a strong model at xhigh, and no role runs above xhigh. outside a review panel, the top tier runs only when you name it or after two strong runs of the same brief fail. the default panel seats a top, a strong, and an other-vendor model. [`/setup-models`](./skills/setup-models/SKILL.md) changes any of it.

## how work runs

every task that changes files follows the same frame. the details are in [วิธีใช้งาน](./docs/guide/usage.md).

a project recorded as `mode: auto` never stops to ask. it takes the choices that are easy to take back, parks the rest in a question queue, and stops short of merging into trunk unless you order the merge in the chat. one command writes a dashboard page with the questions that wait, the tasks in hand, and what waits for a merge. see [ทำงานโดยไม่ต้องเฝ้า คิวคำถาม และ dashboard](./docs/guide/unattended.md).

the project record also says where the repository is hosted, whether tickets are jira, lark or github issues, and how the project opens and merges pull requests, so one project can use issues and draft prs while another uses neither. see [GitHub, issue และ pull request](./docs/guide/github-and-pull-requests.md).

- **a task file first.** `docs/task/<name>.md` holds the goal, the checklist, and who does and checks each step. only the lead agent edits it.
- **steps rated S, M or L.** what the step changes sets the level: hard to undo or acting on real data is L, a change to how a value is worked out (an amount, a tax, a payment, a game resource) is M with a test that fails on a wrong result, and the rest is S. the level sets the model's effort, the checker, and how much of the test suite runs. an L step waits for your go. an M or L task carries a `**Stop:**` line: the measure that says done, and the budget after which the agent stops and reports.
- **every decision names who made it.** a line under `Decisions` says `Decided by:` the operator, a named person, a run, or the agent. "decide for me" lets the agent choose what is easy to undo, marks the choice as unconfirmed, and never counts as an approval.
- **tests in three scopes.** `focused` after each unit, `affected` once at the head that is ready, `full` only at the steps you named at setup, such as `develop-<user>` to `develop`, or when you ask. `test-runs.mjs policy` decides, and gives its reason. a pass is reused while the files, the command and the environment stay the same. a failure stays open until the same check passes again, and only that check is run again. the runner stops a run at its time limit with the processes it started, gives several agents that ask for the same test one run, and lets heavy runs of all projects take turns.
- **docs have a map.** nine kinds of doc each have a place under `docs/`, and working files go in `.scratch/<task>/`. `docs-check.mjs` checks links, status and sign-off.
- **a team across vendors.** inside [Orca](./docs/harness/orca.md), a role set to `<agent>:<model>` goes to that agent as a worker in its own worktree. `team.mjs doctor` checks the team, `team.mjs cleanup` removes the worker worktrees that hold nothing more, and `team.mjs report` says who did what.
- **a record to report from.** the lead logs each piece of work as it ends, code or not, with [`/log-work`](./skills/log-work/SKILL.md). [`/write-report`](./skills/write-report/SKILL.md) writes a daily, weekly, monthly or release report from those entries in Thai or English, and [`/create-report-skill`](./skills/create-report-skill/SKILL.md) makes a skill that writes your own fixed report as a Word file.
- **a closing check.** when a task ends, the lead gives at most three suggestions the work revealed, such as a file fixed three times in 90 days. advice, never a gate.

## usage

use [`/instinct`](./skills/instinct/SKILL.md) at the start of a task. it reads your request, picks from a set of playbooks, and runs the other skills as the steps need them.

pick `/instinct` from the `/` menu before you type your task, so the harness attaches the skill to the message.

### just use [`/instinct`](./skills/instinct/SKILL.md)

this skill is the main shortcut. i use it whenever i need the agent to do rigorous engineering work. it comes with twenty-eight playbooks:

```
/instinct this pr has a subtle bug where the scroll drifts every 750ms even when idle. repro
first, then fix and verify.
```

```
/instinct i'm going to bed. land the stack even if ci flakes. i want everything merged by
morning.
```

<details>
<summary>the twenty-eight playbooks</summary>

| playbook | for |
|---|---|
| [investigation](./skills/instinct/playbooks/investigation.md) | a read-only question. how does x work, why was y built this way, are we sure. |
| [bug fix](./skills/instinct/playbooks/bug-fix.md) | reproduce a defect, root-cause it, and fix with runtime evidence. |
| [perf](./skills/instinct/playbooks/perf-issue.md) | trace a measured slowness and improve it against a baseline. |
| [hillclimb](./skills/instinct/playbooks/optimize-metric.md) | sustained, scientific improvement of one metric against a target, looping hypotheses with before/after measurement and one commit per accepted win. |
| [runtime forensics](./skills/instinct/playbooks/runtime-forensics.md) | diagnose a live symptom (leak, idle-cpu spin, glitch) from instrumentation. |
| [trace forensics](./skills/instinct/playbooks/trace-forensics.md) | diagnose a captured profiling artifact (cpuprofile, trace, spindump, heap snapshot). |
| [feature](./skills/instinct/playbooks/feature.md) | new or changed behavior, built from a named data shape. |
| [refactoring](./skills/instinct/playbooks/refactoring.md) | a behavior-preserving change to structure or shape. |
| [prototype](./skills/instinct/playbooks/prototype.md) | a throwaway sketch to make a design or behavioral decision cheaply, or to settle an empirical fork by observing it. |
| [interface design](./skills/instinct/playbooks/interface-design.md) | the flow, look and motion of a screen, when they are still to be decided. two or three directions, you pick, then it gets built and checked in every state. |
| [game design](./skills/instinct/playbooks/game-design.md) | a mechanic, balance, economy, progression or level. rules in a spec, numbers simulated, feel prototyped, and you play it before it ships. |
| [art asset](./skills/instinct/playbooks/art-asset.md) | a 3d model, sprite, icon, texture or character animation, matched to the assets you ship and proven in the running app or game. |
| [visual parity](./skills/instinct/playbooks/visual-parity.md) | pixel-exact ui equivalence between two implementations. |
| [authoring a skill](./skills/instinct/playbooks/authoring-a-skill.md) | writing or editing a SKILL.md. |
| [eval](./skills/instinct/playbooks/eval.md) | test how a skill or prompt change affects agent behavior, blinded. |
| [babysit](./skills/instinct/playbooks/watch-pr.md) | drive a pr or a stack to merge-ready: conflicts, review threads, ci. |
| [shipping](./skills/instinct/playbooks/shipping.md) | independently verify a green stack, then land the contiguous verified run bottom-up through github by default or origin when available. |
| [integration check](./skills/instinct/playbooks/integration-check.md) | one agent checks that everything still works together, on the branch that gathers the work, after each task proved its own change. |
| [autonomous run](./skills/instinct/playbooks/autonomous-run.md) | drive a long task to completion without stopping. |
| [autopilot](./skills/instinct/playbooks/autopilot.md) | run independent prs to merged with one owner per pr. a swarm verifies each code-ready head, and every later change to the patch gets a fresh check. |
| [autopilot-stack](./skills/instinct/playbooks/autopilot-stack.md) | autopilot without the merge. build and verify prs for the operator to review and land, stacking a pr only on a pr it builds on. |
| [session pickup](./skills/instinct/playbooks/session-pickup.md) | resume or take over a prior agent's in-flight work. |
| [pause safely](./skills/instinct/playbooks/pause-safely.md) | suspend in-flight work cleanly so it can be resumed later. |
| [plan task](./skills/instinct/playbooks/plan-task.md) | any task that changes files: writes `docs/task/<name>.md` with the goal and the one checklist. |
| [worktree cleanup](./skills/instinct/playbooks/worktree-cleanup.md) | reclaim disk by pruning merged or abandoned worktrees and stale ios simulators, safety-gated. |
| [opening a pr](./skills/instinct/playbooks/opening-a-pr.md) | open a ready pr from small ordered commits with a conventional commits title and a briefing-style body. invoked at the end of every other playbook. |
| [bug factory](./skills/instinct/playbooks/bug-factory.md) | work a queue of bug reports with nobody watching. each report gets a failing test first, then a draft pr or a parked question, under limits on how many run at once and per day. |
| [review pr](./skills/instinct/playbooks/review-pr.md) | review a pull request someone else opened. every finding is proven at the head commit, and nothing is posted before you say so. |

</details>



when invoked it:

1. matches your task to a [playbook](./skills/instinct/playbooks/) and opens a todo list whose first items are its steps, copied in verbatim.
2. routes to the other skills as the steps fire.
3. writes unslopped replies framed for the consumer and the maintainer.

the full rules and playbooks live in [`skills/instinct/SKILL.md`](./skills/instinct/SKILL.md).

[`/instinct`](./skills/instinct/SKILL.md) works extremely well with a harness loop or schedule command, if yours has one. you can make the agent work for many hours without sacrificing rigor.

## skills

[`/instinct`](./skills/instinct/SKILL.md) runs most of these for you when a step needs them (`explain-history`, `design-code`, `compare-solutions`, `fan-out-work`, `stress-test`, `clean-prose`, `remove-comments`, `write-docs`, `write-test-first`, and the principles). the table below is for when you want one directly:

```
/explain-code do we cancel runs? do we have an n+1 when we look up every run to cancel?
```

```
/stress-test review this pr.
```

<details>
<summary>all skills</summary>

| skill | use it when |
|---|---|
| [`/instinct`](./skills/instinct/SKILL.md) | default entry point for any non-trivial task. |
| [`/instinct-help`](./skills/instinct-help/SKILL.md) | you're new to instinct, or unsure which skill, playbook, or principle fits. finds out what you're trying to do, answers that part, and hands you a prompt to type. runs only when you type `/instinct-help`. |
| [`/write-spec`](./skills/write-spec/SKILL.md) | the requirement is unclear, code is ported from another project, or the work spans several PRs: interviews you in rounds and writes `docs/specs/<name>.md`. |
| [`/restate-goal`](./skills/restate-goal/SKILL.md) | you want the agent to play back your goal and the problem before it starts. runs only when you type `/restate-goal`. |
| [`/sharpen-prompt`](./skills/sharpen-prompt/SKILL.md) | you want a prompt made deeper, not bigger, before you send it: what a top professional would do that you didn't ask for, the raw material they'd start from, their methods and tools, and an outside check that the result is right. hands back the rewritten prompt, which asks the agent to prototype any choice an experiment can settle and leaves product and preference choices to you. doesn't do the task. runs only when you type `/sharpen-prompt`. |
| [`/learn-vocabulary`](./skills/learn-vocabulary/SKILL.md) | you can't name what you're building, so you can't ask an agent for it clearly. starts from your files and your own words. if they could describe more than one problem, it lists the two or three it could be, with the sign that tells each apart, and picks the likeliest. then it gives 8 to 12 expert terms ranked by how much they'd change what you build, each tied to the part of your description it names and to a real project whose link it checked. borrows terms from 2 or 3 neighboring fields that solved the same problem under other names, says where each analogy breaks, then rewrites your description with the new words. runs only when you type `/learn-vocabulary`. |
| [`/explain-code`](./skills/explain-code/SKILL.md) | you want a walkthrough of how a subsystem works. |
| [`/explain-history`](./skills/explain-history/SKILL.md) | you want to know why something was built this way. answers from the record, not the code: the commits and pr discussions that introduced it and each later change, and other sources when that trail is thin. cites what the authors wrote, marks its own inferences, and says what the record does not answer. |
| [`/recall-history`](./skills/recall-history/SKILL.md) | you're starting or resuming work and want your recent context on a topic rebuilt from your own chat history and the shared record, handed back as a tight current-state brief. |
| [`/catch-up`](./skills/catch-up/SKILL.md) | you want what changed in this chat since your last message, in plain words and small visuals, with every item waiting on you listed and decidable from the reply alone, even when that makes the reply long. |
| [`/find-better-architecture`](./skills/find-better-architecture/SKILL.md) | you want to know what to refactor first. surveys the codebase for architecture that makes change hard, ranks the candidates by evidence from history, and turns the chosen one into a spec and a refactoring task. |
| [`/check-impact`](./skills/check-impact/SKILL.md) | you have a small-looking change and want to know what else it could break, with the one fact it's safe because of proven by running code, not asserted. |
| [`/prove-change`](./skills/prove-change/SKILL.md) | you changed something and want it checked at the exact spot, the right way for that kind of change, before and after, without sweeping the whole app. |
| [`/design-code`](./skills/design-code/SKILL.md) | you're about to write code that crosses a function boundary and want the caller's usage, types, and module shape settled first. |
| [`/compare-solutions`](./skills/compare-solutions/SKILL.md) | you want N parallel attempts at the same thing, then to grab the best parts of each. |
| [`/fan-out-work`](./skills/fan-out-work/SKILL.md) | you want N parallel workers across different slices or races, then one aggregated report. |
| [`/stress-test`](./skills/stress-test/SKILL.md) | you have a diff and want different models to try to break it, keeping only findings a run proves. |
| [`/create-personal-mode`](./skills/create-personal-mode/SKILL.md) | you want your own `-mode` skill, drafted from how you've actually worked. |
| [`/setup-models`](./skills/setup-models/SKILL.md) | you want to pick which models instinct uses per role. detects your models and writes a config rule. |
| [`/setup-project`](./skills/setup-project/SKILL.md) | a project is new to instinct. records its name, group, ticket system, where each kind of doc lives, and its test commands, so no session searches or asks again. |
| [`/learn-lessons`](./skills/learn-lessons/SKILL.md) | a long task landed and you want the recipe captured as a skill edit. |
| [`/prevent-mistakes`](./skills/prevent-mistakes/SKILL.md) | you keep correcting agents for the same mistakes. mines history for mistake classes, fixes each at the highest level that works (architecture, then types, lint, and ci, then tests, with docs last), and keeps a table pairing each rule with what enforces it. |
| [`/teach-concept`](./skills/teach-concept/SKILL.md) | you want to actually understand a change or subsystem, not just have it summarized. runs how + why and weaves one plain explanation, built up diagram by diagram. |
| [`/write-test-first`](./skills/write-test-first/SKILL.md) | you're fixing a bug and there's a cheap local test path. write the failing test first, then the fix. |
| [`/check-benchmark`](./skills/check-benchmark/SKILL.md) | you ran a benchmark or measured a speedup or regression. vets the number (limiter, tuning, errors, repeat runs, end-to-end relevance) before you report or act on it. |
| [`/remove-comments`](./skills/remove-comments/SKILL.md) | strip comments before review; spawns Comment Sicko, fixes accepted findings, offers encodings for claimed constraints. |
| [`/plan-large-task`](./skills/plan-large-task/SKILL.md) | no bundled playbook fits. designs a rigorous, auditable playbook for the task. |
| [`/log-decisions`](./skills/log-decisions/SKILL.md) | you want a reviewable decision trail. logs decisions to a tsv you can commit. |
| [`/log-work`](./skills/log-work/SKILL.md) | you want what was done, why, and what came of it, by project, group, task, ticket, or date. one entry for each piece of work that ended, checked against commits, task files, and the Orca ledger. |
| [`/write-report`](./skills/write-report/SKILL.md) | you need a daily, weekly, monthly, or release report. written from the worklog in Thai or English, every sentence traced to a record, humanized with a bundled copy of [humanizer](https://github.com/blader/humanizer), saved after you edit it. |
| [`/create-report-skill`](./skills/create-report-skill/SKILL.md) | you send the same report every week. learns its layout from the reports you have, or starts from a five-section weekly layout, and generates your own skill that fills it from the worklog as a Word file. |
| [`/create-verification-skill`](./skills/create-verification-skill/SKILL.md) | your project has no scripted way to prove app behavior. generates a project-local verify skill with a feature map, for any language or platform. |
| [`/maintain-verification-skill`](./skills/maintain-verification-skill/SKILL.md) | your verify skill's feature map has drifted from the app. source wave + one live pass, at most one PR of proven corrections. |
| [`/create-formal-verification-skill`](./skills/create-formal-verification-skill/SKILL.md) | tests can't reach the case that breaks a race, retry, state machine, parser, or unsafe code. verifies one property with the tool that fits and generates a project-local skill to recheck it on every change. |
| [`/maintain-formal-verification-skill`](./skills/maintain-formal-verification-skill/SKILL.md) | code your formal verification covers has changed since it was last checked. updates the model, harness, or properties to match the code, reruns, and says whether each failure is drift in the verification or a bug in the code. |
| [`/draw-statechart`](./skills/draw-statechart/SKILL.md) | someone who owns the behavior or proof needs to see it, not read a spec. checks a tla+ model or a lean 4 proof, draws it as mermaid, marks each rule break or unproven gap, and gives the shortest path to each one. |
| [`/clean-prose`](./skills/clean-prose/SKILL.md) | you're cleaning up writing. removes AI tells. |
| [`/say-plainly`](./skills/say-plainly/SKILL.md) | you want the last message restated in plain human language, no jargon. |
| [`/write-docs`](./skills/write-docs/SKILL.md) | layered doc standard (Diátaxis + Google developer style + STE + Global English) for docs, RFCs, readmes, PR descriptions, commit messages. |

</details>



### examples

mostly i type [`/instinct`](./skills/instinct/SKILL.md) at the start of a task and let it route to a playbook. the other skills fire as the steps need them. a few i reach for directly.


<details>
<summary>all the examples</summary>

```
bug fix:           /instinct this pr has a subtle bug where the scroll drifts every 750ms even
                   when idle. repro first, then fix and verify.
perf:              /instinct a big list takes a second or two to load even though we virtualize.
                   run a cpu trace and tell me why.
feature:           /instinct build a small feature behind a feature flag. verify it really works.
prototype:         /instinct build two prototypes of the markdown renderer so we can compare.
                   spawn an agent for each.
plan task:         /instinct open source these skills as a plugin. nothing internal leaks, work
                   in a temp dir, show me the dependency graph first.
overnight run:     /instinct i'm going to bed. land the stack even if ci flakes. i want
                   everything merged by morning.
babysit:           /instinct check on pr 123. anything outstanding?
visual parity:     /instinct the row spacing is too tall when this flag is on. the second image
                   is correct. repro and fix until it matches.
figure it out:     /instinct i'm stepping away. migrate every caller from the synchronous store
                   to the new async one, keeping behavior identical. i want to trust it was done
                   right when i'm back.
how:               /explain-code do we cancel runs? do we have an n+1 when we look up every run to cancel?
why:               /explain-history is this feature flag not on yet?
architect:         design this instrumentation to be high signal with no false positives. /design-code
                   this first.
arena:             /compare-solutions take my prompt to the arena verbatim. i want to compare their proposals
                   with yours.
swarm:             /fan-out-work check every package under packages/ against its check.sh. one worker per
                   package. one report.
interrogate:       /stress-test review this pr.
tdd:               /write-test-first implement
unslop:            can we unslop and tighten the new changes?
reflect:           /learn-lessons that took too long. capture what we learned so the next run doesn't
                   repeat it.
correct:           /prevent-mistakes
log-decisions: /log-decisions keep a decision trail i can review when i'm back.
create-personal-mode:       /create-personal-mode
create-report-skill:        /create-report-skill my weekly reports are in <folder>
help:              /instinct-help which skill should i use to review this branch?
```

</details>

## the `poteto-agent` and Comment Sicko subagents

[`/instinct`](./skills/instinct/SKILL.md) runs in the chat that receives it. that chat owns the playbook, the todo list, and every subagent spawn.

instinct also ships the [`poteto-agent`](./agents/poteto-agent.md) named agent as the wrapper for delegates spawned during a run. it reads `instinct` in full, including its inline principles index, before doing any work. substituting a general subagent skips that read and drifts. do not spawn `poteto-agent` to run the playbook itself.

[`/instinct`](./skills/instinct/SKILL.md) and the [`poteto-agent`](./agents/poteto-agent.md) named agent route through the same wrapper.

instinct also ships [Comment Sicko](./agents/comment-sicko.md), a read-only comment reviewer available as the named agent `comment-sicko`. usually invoke it through [`/remove-comments`](./skills/remove-comments/SKILL.md), not directly.

## principles

twenty-five short skills, one principle each. `instinct` indexes them inline and reads that index at task start. the standalone files are there so other skills can reference a principle by name, and so the index can point at the full rule for each.

<details>
<summary>all twenty-five principles</summary>

| principle | group | rule |
|---|---|---|
| [copy-existing-code-first](./skills/principle-copy-existing-code-first/SKILL.md) | core | Copy working code, refactor it to the project standard, then review. A mockup is reference, not source. Write from scratch only for the gap. |
| [smallest-change](./skills/principle-smallest-change/SKILL.md) | core | Bias toward deletion and the smallest change that solves the problem. |
| [data-shape-first](./skills/principle-data-shape-first/SKILL.md) | core | Apply before writing logic: choosing core types and data structures, sequencing scaffold-vs-feature work, asking what concurrent actors share. Get the data structures right so downstream code becomes obvious. |
| [redesign-for-new-requirements](./skills/principle-redesign-for-new-requirements/SKILL.md) | core | Redesign as if the requirement had been a foundational assumption from day one, instead of bolting it on. |
| [question-the-assumption](./skills/principle-question-the-assumption/SKILL.md) | core | Apply when two or more fixes that share one premise have failed the same gate. Write the premise down and test it directly before you write another fix that assumes it. |
| [delete-before-adding](./skills/principle-delete-before-adding/SKILL.md) | core | Remove dead weight, redundant validators, and stub references first, then build on the simpler base. |
| [keep-code-easy-to-read](./skills/principle-keep-code-easy-to-read/SKILL.md) | core | Count layers between question and answer, and hidden state in the reader's head; collapse one-caller wrappers and shrink mutable scope. |
| [go-straight-to-target](./skills/principle-go-straight-to-target/SKILL.md) | core | Apply during planned rewrites and migrations with explicit phase boundaries. Converge on the target architecture; don't preserve smooth intermediate states with throwaway compatibility code. |
| [user-experience-first](./skills/principle-user-experience-first/SKILL.md) | core | Choose user delight over implementation convenience; ship fewer polished features over more rough ones. |
| [compare-designs-first](./skills/principle-compare-designs-first/SKILL.md) | core | Build 2-3 competing prototypes and compare side by side before committing. |
| [automate-repetitive-work](./skills/principle-automate-repetitive-work/SKILL.md) | core | Apply to any non-trivial work, not just bulk work: edits, migrations, analyses, checks. Build the tool that does it or proves it (codemod, script, generator, or a skill your subagents follow) instead of working by hand. The tool is the artifact a reviewer can rerun. |
| [encode-rules-in-types](./skills/principle-encode-rules-in-types/SKILL.md) | architecture | Encode the domain in a structure instead of scattered conditionals. |
| [validate-at-boundaries](./skills/principle-validate-at-boundaries/SKILL.md) | architecture | Concentrate guards at system boundaries (CLI, config, network, external APIs); trust internal types and keep business logic in pure functions. |
| [make-invalid-states-impossible](./skills/principle-make-invalid-states-impossible/SKILL.md) | architecture | Make illegal states unrepresentable, brand semantic primitives, parse external data at boundaries, exhaust variants, derive from authoritative schemas. |
| [safe-to-retry](./skills/principle-safe-to-retry/SKILL.md) | architecture | Converge to the same end state regardless of partial prior runs. |
| [replace-old-api-in-one-go](./skills/principle-replace-old-api-in-one-go/SKILL.md) | architecture | Migrate callers and delete the old API in the same wave instead of preserving compatibility layers. |
| [avoid-shared-writes](./skills/principle-avoid-shared-writes/SKILL.md) | architecture | Eliminate the sharing first; serialize structurally only when one shared writer is a real invariant. |
| [verify-for-real](./skills/principle-verify-for-real/SKILL.md) | verification | Apply after completing a task, before declaring done. Verify against the real artifact (run the feature, read the actual value, inspect the diff), not a proxy, self-report, or 'it compiles.'. |
| [fix-root-causes](./skills/principle-fix-root-causes/SKILL.md) | verification | Trace each symptom back to the first place the system went wrong and fix it there. A guard is a fix only when the state it handles is legitimate. |
| [small-verified-steps](./skills/principle-small-verified-steps/SKILL.md) | verification | Apply to multi-step work (sweeps, migrations, runs of similar edits) and to how you stack commits and PRs. Break work into small units that each end in a verifiable state, check each before the next, and order delivery so the sequence proves itself to a reviewer. |
| [test-what-users-see](./skills/principle-test-what-users-see/SKILL.md) | verification | Apply when you write, change, or keep a test. Assert what the code's users can observe, so the test fails when that behavior breaks and keeps passing when only the internals change. |
| [explain-measurements](./skills/principle-explain-measurements/SKILL.md) | verification | Apply before you trust, report, or act on a number you measured: a speedup, a regression, a throughput, a latency, or an eval result. Find what limits it, and rule out that it measured something other than the work you think. |
| [protect-context](./skills/principle-protect-context/SKILL.md) | delegation | Route bulk to subagents; keep summaries in the main thread, not raw payloads. |
| [act-without-asking](./skills/principle-act-without-asking/SKILL.md) | delegation | Proceed, present the result, let the human course-correct after the fact; reserve confirmation for irreversible actions. |
| [automate-lessons](./skills/principle-automate-lessons/SKILL.md) | meta | Encode the rule as a lint, metadata flag, runtime check, or script instead of more text. |

</details>

## not shipped here

a few things `instinct` references but doesn't bundle:

- a code cleanup pass before commit.
- UI driving (browser, Electron, web) and CLI driving (CLIs and TUIs).
- a skill authoring guide. pr-status requests go to the [babysit playbook](./skills/instinct/playbooks/watch-pr.md), not a built-in pr watcher.

each adapter names your harness's equivalent. where there is none, the agent does the step by hand as the skill describes.

## why are there no planning skills?

if your harness has a plan mode, it works with instinct. but planning is not the default here. the best spec is code. if you do want to make a plan, [`/instinct`](./skills/instinct/SKILL.md) covers it, but it's not a default. 

## make it yours

`instinct` is my style. you may not want exactly that.

type [`/create-personal-mode`](./skills/create-personal-mode/SKILL.md). it mines your recent transcripts, drafts a `<your-name>-mode` skill from how you've actually worked, and routes through instinct underneath. you keep instinct as the base and end up with your own routing skill alongside `instinct`.

models are configurable too. type [`/setup-models`](./skills/setup-models/SKILL.md). it detects the models you have access to and writes a small always-applied rule mapping each role (code, judgment, the review panels) to a model. every skill reads it and falls back to sensible defaults when the rule is absent, so you override only what you want.

when a default changes, a rule written before the change still pins the old default until you run `/setup-models` again. that run replaces the old defaults it recognizes and keeps any other role whose model differs from the default. to drop a pin it does not recognize, delete that role's line or the file first.

## license

MIT
