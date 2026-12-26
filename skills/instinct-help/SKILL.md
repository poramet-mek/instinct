---
name: instinct-help
description: Guides users through pstack setup, /instinct, and picking the skill, playbook, or principle for a task. Type /instinct-help with a question.
disable-model-invocation: true
---

# Poteto help

Answer the user's question about pstack, hand them a prompt they can send, and link the file the answer came from. For a help question, don't start the work. The user asked how, and a pstack run spends real tokens, so let them send the prompt.

A message that asks for work, such as "use pstack to fix this bug", is not a help question. Read [`instinct`](../instinct/SKILL.md), do the work under it, and mention once that a mode keeps it on where the harness has one.

This file maps questions to the skills and guide pages that hold the answers. Those files own the details. Read the file you route to before you quote it, and trust it when it disagrees with this map. The links here point into the installed plugin, which the user may not be able to open, so give the user the file's path under the *bundle root* `<bundle>`.

## Find out what they need

Infer the need from the message and the conversation. A named situation, such as "which skill reviews a PR?", goes straight to its section. If the need is still unclear, ask one multiple-choice question with these options, then answer only the section they pick:

- Get set up
- Start a task with `/instinct`
- Pick a skill for a situation
- Fix a run that went wrong
- Make pstack my own

Check the state that changes the answer, and mention it only when it does:

- No *model config file* (`instinct-models.md`) means `/setup-models` hasn't run for this user, so every role uses its default model.
- No `verify-*` skill or other app harness in the project means agents have no scripted way to drive the app. Mention `/create-verification-skill` when the question is about proving a change works.
- No formal verification skill in the project means no property is checked past what tests reach. Mention `/create-formal-verification-skill` when the question is about a race, an invariant, or another case tests rarely hit. When one exists and the code it covers changed after the commit it records as last in sync, mention `/maintain-formal-verification-skill` if the question touches that code.

When the *model config file* is missing and it matters, ask whether the user wants to pick a model for each role and a reasoning budget now. It matters when the user is new, the question is about setup or cost, or the answer depends on which models run. Ask at most once per chat. If the need is also unclear, ask both questions together. Offer two choices:

- Now: give them `/setup-models` to type, and answer their question too.
- Later: answer their question, and add one line saying every role keeps its default model until they run `/setup-models`.

## Get set up

1. Install as the harness adapter in `docs/harness/` describes.
2. Run [`/setup-models`](../setup-models/SKILL.md). It asks for a reasoning budget, maps a model to each role, and writes the *model config file*. It applies to new chats. Then it offers once each to generate a verification skill and a formal verification skill for the project, unless the project already has one.
3. Start a real task with `/instinct`, a goal, and a check that can pass or fail.

Installing changes nothing until the user invokes a skill. Only `/setup-models` and `/setup-project` load from the user's words. [Guide page 1](../../docs/guide/01-setup.md) has the details. Offer to word their first prompt with them, per [`references/prompting.md`](references/prompting.md).

If cost is the worry, say where the tokens go and how to spend fewer. instinct spends extra tokens on subagents and review panels. Rerun `/setup-models` and pick a smaller budget or cheaper models. A role set to `auto` or `inherit-parent` runs on the chat's model, which saves tokens when the chat runs on a cheaper model. A shorter panel list runs fewer subagents, one for each entry. Save `/instinct` for work that needs rigor.

The skills use the Agent Skills format and name capabilities, not one harness's tools. Each harness has an adapter in `docs/harness/` that maps those names, gives the command prefix, and says where to install. A step that needs a feature the harness lacks, such as a *PR review bot* or *hosted automation*, is skipped with a one-line note.

## Start a task with `/instinct`

`/instinct` matches the task to a playbook, copies the playbook's steps into the todo list, and runs the other skills as the steps need them. A good prompt states the goal and how to tell it's done. It doesn't list skills, because a hand-written sequence tends to drop or reorder steps the playbook would keep. Read [`references/prompting.md`](references/prompting.md) before you help word one. [Guide page 2](../../docs/guide/02-instinct.md) has examples.

Whether `/instinct` stays on depends on how the user starts it:

- Invoking `/instinct` once attaches the skill to one message. It fades as the chat moves on.
- Where the harness can keep a skill on as a mode (the adapter says how), it stays in context every turn until the user exits the mode, and it stays out of casual turns.
- Elsewhere, start each new task with `/instinct`.

Link the harness adapter when this comes up. Mid-chat, "new task" makes the mode match a fresh playbook. `/instinct` already uses `poteto-agent` for the subagents its playbook steps spawn. To get the same style from a subagent of your own, spawn the *named agent* `poteto-agent`.

## Pick a skill

The default answer is `/instinct`, which runs most of the others when its steps need them. Name a skill directly when the user wants more or less of something than the playbook gives. Read the skill before you recommend it, and give one example prompt.

| The user wants to | Skill |
|---|---|
| Do any non-trivial task with rigor | [`/instinct`](../instinct/SKILL.md) |
| Check that the agent understood their goal and the problem before it starts | [`/restate-goal`](../restate-goal/SKILL.md) |
| Get a prompt rewritten deeper, not bigger, before sending it: what a top professional would add, their raw material and methods, and an outside check. It returns the prompt and doesn't do the task | [`/sharpen-prompt`](../sharpen-prompt/SKILL.md) |
| Learn the expert words for what they're building, including words borrowed from neighboring fields, with every cited source checked, and get their description rewritten with them | [`/learn-vocabulary`](../learn-vocabulary/SKILL.md) |
| Know how code works now, or where new code should live | [`/explain-code`](../explain-code/SKILL.md) |
| Know why code is shaped this way, or where a number came from | [`/explain-history`](../explain-history/SKILL.md) |
| Understand a change or subsystem, explained plainly | [`/teach-concept`](../teach-concept/SKILL.md) |
| Catch up on their own recent work on a topic | [`/recall-history`](../recall-history/SKILL.md) |
| Record a project once: its name, group, ticket system, where its docs live, and its test commands | [`/setup-project`](../setup-project/SKILL.md) |
| See what was done, why, and what came of it, by project, group, task, ticket, or date | [`/log-work`](../log-work/SKILL.md) |
| Get a daily, weekly, monthly, or release report written from the worklog, in Thai or English | [`/write-report`](../write-report/SKILL.md) |
| Get a skill of their own that writes the report they already send, as a Word file in the same layout | [`/create-report-skill`](../create-report-skill/SKILL.md) |
| Catch up on what changed in this chat since their last message, in plain words and small visuals, with every item waiting on them listed and decidable from the reply alone | [`/catch-up`](../catch-up/SKILL.md) |
| Know what a small diff could break outside itself | [`/check-impact`](../check-impact/SKILL.md) |
| Settle types and module shape before code that crosses a function boundary | [`/design-code`](../design-code/SKILL.md) |
| Get several attempts at one brief, merged into the best one | [`/compare-solutions`](../compare-solutions/SKILL.md) |
| Run parallel checks over slices, or race workers, in *isolated workspaces* | [`/fan-out-work`](../fan-out-work/SKILL.md) |
| Have different models review a diff and try to break it | [`/stress-test`](../stress-test/SKILL.md) |
| Fix a bug test-first when a cheap local test exists | [`/write-test-first`](../write-test-first/SKILL.md) |
| Strip comments before review, using a reviewer that didn't write them | [`/remove-comments`](../remove-comments/SKILL.md) |
| Clean AI tells out of prose | [`/clean-prose`](../clean-prose/SKILL.md) |
| Write docs, an RFC, a README, a PR description, or a commit message to a standard | [`/write-docs`](../write-docs/SKILL.md) |
| Hear the last reply again in plain words | [`/say-plainly`](../say-plainly/SKILL.md) |
| Know what to check for the exact thing they changed, and show it before and after | [`/prove-change`](../prove-change/SKILL.md) |
| Give agents a scripted way to drive the app and prove behavior | [`/create-verification-skill`](../create-verification-skill/SKILL.md) |
| Bring a verification skill and its feature map back in line with the app | [`/maintain-verification-skill`](../maintain-verification-skill/SKILL.md) |
| Formally verify a race, invariant, or other property that tests rarely reach | [`/create-formal-verification-skill`](../create-formal-verification-skill/SKILL.md) |
| Bring a formal verification back in line after the code it covers changed, and learn whether a failure is drift or a bug | [`/maintain-formal-verification-skill`](../maintain-formal-verification-skill/SKILL.md) |
| Show a TLA+ model or a Lean 4 proof as Mermaid charts, with the shortest path to each rule break or unproven gap | [`/draw-statechart`](../draw-statechart/SKILL.md) |
| Vet a performance number before reporting or acting on it | [`/check-benchmark`](../check-benchmark/SKILL.md) |
| Run a large or cross-cutting change, or one to review after stepping away | [`/plan-large-task`](../plan-large-task/SKILL.md) |
| Keep a decision log during a run, and review it afterward | [`/log-decisions`](../log-decisions/SKILL.md) |
| Pick a model for each role and a reasoning budget | [`/setup-models`](../setup-models/SKILL.md) |
| Turn their own working habits into a personal mode skill | [`/create-personal-mode`](../create-personal-mode/SKILL.md) |
| Turn what a finished task taught into skill edits | [`/learn-lessons`](../learn-lessons/SKILL.md) |
| Find where the architecture makes change hard, rank by history, and plan the refactor | [`/find-better-architecture`](../find-better-architecture/SKILL.md) |
| Stop agents from repeating the same mistakes in this repo | [`/prevent-mistakes`](../prevent-mistakes/SKILL.md) |
| Find their way around pstack | `/instinct-help` |

If a skill directory next to this one is missing from the table, read its frontmatter and route by its description. The `principle-*` directories are covered under principles below.

Close calls:

- `/explain-code` explains what the code does. `/explain-history` explains the reasons. `/teach-concept` runs one or both and explains the result plainly.
- `/compare-solutions` gives every worker the same brief and merges the best parts. `/fan-out-work` splits work into slices or a race and returns one report.
- `/stress-test` reviews the diff. `/check-impact` looks for breakage outside the diff and proves the one fact that makes the change safe. `/prove-change` shows that the changed spot itself works.
- `/prove-change` is for each task, on its own spots. The Integration check playbook is for one agent, on the branch that gathers the work, to see that everything works together. `/maintain-verification-skill` keeps the map of the app true.
- `/log-work` logs each piece of work as it ends and shows what happened, across projects. `/write-report` turns that into prose for a reader. `/create-report-skill` makes a skill for a report with a fixed layout that is sent again and again. `/recall-history` mines the chats instead, and answers where one topic stands now.
- `/recall-history` rebuilds context across recent chats. `/catch-up` covers only this chat since the user's last message. Resuming one specific chat or branch is the Session pickup playbook.
- `/plan-large-task` designs one rigorous run. The Autonomous run playbook drives one task to a finish condition.

Not in pstack:

- The *code cleanup pass*, *UI driving*, and *CLI driving* come from the harness where it has them; the adapter names them.
- A *loop* and the *skill authoring guide* are harness built-ins where they exist.
- pstack has no `/orchestrate` skill. If the slash menu shows `/orchestrate`, another plugin provides it.

## Playbooks and principles

Playbooks are step lists inside `/instinct`, not skills, so they have no slash command. Inside `/instinct`, describing the task picks one, and these phrases name one directly:

- "babysit this pr" or "check on pr 123" runs Watch PR. It drives the PR to merge-ready and stops there. It doesn't merge unless the user asks to merge, land, or ship.
- "land the stack" runs Shipping.
- "take over this branch" runs Session pickup.
- "pause safely" runs Pause safely.
- "full autopilot on this queue" runs Autopilot. "autopilot, don't merge" runs Autopilot-stack.
- "run the eval playbook" runs Eval.

Without `/instinct`, a phrase such as "babysit this pr" can start a *built-in PR watcher* for the same job instead. The Playbooks section of [`instinct`](../instinct/SKILL.md) lists every playbook. [Guide page 6](../../docs/guide/06-verify-and-ship.md) covers opening, babysitting, and landing a PR.

Before code, [`/write-spec`](../write-spec/SKILL.md) interviews the user in rounds and writes `docs/specs/<name>.md` when the requirement is unclear, code is ported from another project, or the work spans several PRs. Every task that changes files then gets a task file from the [Plan task playbook](../instinct/playbooks/plan-task.md): `docs/task/<name>.md` holds the goal and the one checklist every agent ticks. For a design question, the Prototype playbook or `/design-code` settles it in code first.

Principles are one-rule skills that `/instinct` reads and cites in its replies. The user rarely invokes one. They steer with the names instead, as in "apply prove it works. show me the real output." Typing `/principle-<name>` still loads one on demand. [Guide page 8](../../docs/guide/08-principles.md) lists them.

## Fix a run that went wrong

| Symptom | Fix |
|---|---|
| The mode stopped applying after a few turns | It was attached to one message. Start it as a mode where the harness has one, or start each task with `/instinct`. |
| A question got treated as the next step of the last task | Say "new task", or say the turn doesn't need the mode. |
| A new model choice had no effect | The *model config file* from `/setup-models` applies to new chats. Start one. |
| Runs cost more than expected | See the cost paragraph under Get set up. |
| A skill didn't load on its own | Only `/setup-models` and `/setup-project` load from the user's words. The others load when the user types them or when `/instinct` runs them, and it doesn't run every skill. |
| Parallel agents overwrote each other | Give each agent its own worktree, or give each an *isolated workspace*. |
| An overnight run moved but finished nothing | A *loop* needs a check that can pass or fail, not a duration. See [guide page 7](../../docs/guide/07-overnight.md). |
| The proof shows many screens and not the change, or every task checks the whole app | Ask for `/prove-change` on the spot. Leave the whole app to one Integration check on the gathering branch. |
| The reply claims success from a green build | Ask for the real command, flow, stored value, or profile. That's the verify-for-real principle. |

For a run that drifts, [`references/prompting.md`](references/prompting.md) has one-line steers. [Guide page 10](../../docs/guide/10-recipes-and-pitfalls.md) has more pitfalls and the recipes worth copying.

## Make pstack my own

- [`/create-personal-mode`](../create-personal-mode/SKILL.md) drafts a personal mode skill from the user's own history, to use alongside `/instinct`.
- [`/create-report-skill`](../create-report-skill/SKILL.md) learns the layout of the user's own reports and writes a skill that fills it from the worklog.
- [`/learn-lessons`](../learn-lessons/SKILL.md) after a session turns its lessons into skill edits the user approves.
- `/instinct write a skill for <workflow>` runs the authoring playbook. The eval playbook tests a skill change blind.
- Fix a misbehaving skill in its own PR, not inside the feature work where it went wrong.

[Guide page 9](../../docs/guide/09-make-it-yours.md) covers each of these.

## Reply

Lead with the answer. Give at most one example prompt in a code block, adapted from [`references/recipes.md`](references/recipes.md) when one fits, then the link to that file. Keep it short unless the user asked for the whole map.
