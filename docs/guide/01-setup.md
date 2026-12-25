# Set up instinct

In this page you install the plugin, pick which models instinct uses, and run your first task. Setup is one command plus a short conversation.

## Install the plugin

Install the plugin with your agent's plugin or skill install flow. The adapter for your harness in [`docs/harness/`](../harness/) gives the exact install steps, the prefix each *command* in this guide takes, and where the *model config file* lives.

## Pick your models

Run:

```text
/setup-models
```

[`/setup-models`](../../skills/setup-models/SKILL.md) detects the models you have access to, asks for a reasoning budget, shows you each role (code delegates, judgment, the review panels), and asks what you want. Answer the questions. It writes the *model config file* (`instinct-models.md`), a small rule every instinct skill reads.

The defaults are the same as the `large` budget. Code, prose, and judgment run on the `strong` tier at `xhigh` effort, and the review panels and swarm workers run at `high`. No role runs above `xhigh`. Outside a review panel, the `top` tier runs only when you name it for a task or after two `strong` runs of the same brief fail their check. `medium` lowers each role one level and `small` lowers it two, and both spend fewer tokens.

You only override what you care about. A role with no line in the rule keeps the skill's default. To restore a default, delete that role's line. A rerun of `/setup-models` keeps any role whose model differs from the default. When a default changes, a rule written before the change still pins the old default until you run `/setup-models` again. That run replaces the old defaults it recognizes, tells you which, and keeps your other choices. To drop a pin it does not recognize, delete that role's line or the file first.

You might be wondering what happens if you use Auto. Set a role to `inherit-parent` or `auto` and instinct passes no model, so the *subagent* inherits your parent chat model. Both values mean the same thing, and neither is a model name. For a panel role the value is a list, and one subagent runs per entry, so the list length sets the panel size. Setup also configures `swarm workers`, the default model for every `/fan-out-work` worker unless a race names a model for each arm.

## Accept the verification offers, or don't

At the end of setup, `/setup-models` looks for a way to prove app behavior in your project, either a `verify-*` skill or an existing harness. If it finds neither, it offers once to generate one with [`/create-verification-skill`](../../skills/create-verification-skill/SKILL.md).

Say yes and it writes `<project skill folder>/verify-<app>/`, a project-local skill that teaches agents to drive your app the way a user does. It proves the skill works once before handing it over. Say no and setup moves on. You can run `/create-verification-skill` yourself any time. [Verify and ship](./06-verify-and-ship.md#create-a-project-verification-skill) covers it in depth.

If you're new to instinct, say yes. An agent that can check its own work keeps going until the check passes. An agent that can't hands every result back to you to check by hand. Of everything in this guide, the verification skill pays off the most.

Then setup offers once to generate a formal verification skill with [`/create-formal-verification-skill`](../../skills/create-formal-verification-skill/SKILL.md), unless the project already has one. Tests check the cases someone thought to write. A formal verification skill checks one key property of your code, such as "a job never runs twice at once", in every case within a stated scope. Say yes when your code has concurrency, retries, a state machine, or a parser, where a bug is costly and tests rarely reach the case that breaks. Otherwise say no, and run it later if that changes. [Verify and ship](./06-verify-and-ship.md#prove-a-property-with-a-formal-verification-skill) covers it.

Last, setup offers to record the project with [`/setup-project`](../../skills/setup-project/SKILL.md). It looks at the folders, asks you to confirm, and records the project's name, group, ticket system, where each kind of doc lives, and its test commands in `~/.instinct/projects.json`. Every later session reads that record first, so no agent searches for the docs or asks twice. [`docs-map.md`](../../skills/instinct/references/docs-map.md) lists the doc types and their default places.

After setup, start a new chat. The model rule applies to new sessions.

## Keep the cost in check

instinct spends extra tokens on subagents and review panels. That's the price of the rigor. To spend fewer:

- Rerun `/setup-models` and pick a smaller reasoning budget or cheaper models. A strong model in the main chat with cheaper, faster models in the code roles is a good split.
- Set a role to `auto` or `inherit-parent` so it runs on the chat's own model.
- Shorten a panel list. Each entry runs one subagent.
- Save `/instinct` for work that needs rigor. A small, obvious edit doesn't.

## Run your first task

Pick something real but small, and describe it the way you'd describe it to a colleague:

```text
/instinct add a --json flag to this command. text output stays byte-identical. verify both.
```

Watch the todo list. Its first items are the matched playbook's steps copied in, the Feature playbook for this prompt.

From here you can type normal follow-ups. A skill attached to one message fades as the chat moves on. If your harness can keep a skill on for the whole chat, its adapter says how.

Next: [Route work through `/instinct`](./02-instinct.md).
