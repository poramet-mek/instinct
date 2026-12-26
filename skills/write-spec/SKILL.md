---
name: write-spec
description: "Interview the user in rounds until the work is understood, then write a spec to docs/specs/<name>.md. Use before code when a requirement is unclear, when code is ported or merged from another project, or when the work spans several PRs. Use for /write-spec, 'write a spec', 'grill me on this', or 'spec this out'."
disable-model-invocation: true
---

# Write Spec

A spec records what to build and what to build it from, agreed with the user before code. It is not a plan: the steps and checkboxes live in the task file that the **plan-task** playbook writes next.

## When

Write one before code when any of these holds. Skip it for small changes and bug fixes.

- The requirement is unclear or has open product decisions.
- Code is ported or merged from another project or an older app.
- The work will take several PRs.

## Interview in rounds

Map the work as a tree of decisions. Each decision opens the decisions that depend on it. When the spec file already exists, read it first and start the frontier from its Assumptions and Open questions.

1. **Find the facts yourself.** Before asking anything, send *subagents* to find what the environment can answer: where the source code lives, which widgets, modules, and data already exist, what the project's coding standard says, and what any mockup shows. Never ask the user for a fact you could look up. A question that waits on a running search goes in a later round.
2. **Show what you know before the first round.** Give three lists: what you found, each with the path that shows it, what you assume, and what you do not know. The user corrects a wrong belief here, before any question builds on it.
3. **Ask the whole frontier each round.** The frontier is every decision whose prerequisites are settled. Number each question, give the choices, and give your recommended answer, worded so "yes" accepts it:

   ```
   ❓ **Q1** - **<title>**: <question, with the choices>

   ➡️ <recommended answer>
   ```

4. **Always ask about the source of truth** in the first round, per **principle-copy-existing-code-first**: which existing code is copied, and which material (mockup, HTML, screenshot, doc) is reference only. Never assume a mockup is the source.
5. Wait for the answers, unless the project runs unattended: then the Unattended section below replaces this step. Write them into the spec file as a `draft` after every round, so a lost session loses no answer. Then recompute the frontier and ask the next round. Stop when the frontier is empty: every branch visited, nothing silently assumed.
6. If one design question stays contested after the user answers, run **stress-test** on that question once. Do not run review rounds on the whole spec.

## Write the spec

Write the spec to the `spec` place in `../instinct/references/docs-map.md`, by default `docs/specs/<name>.md`. Start it with that file's frontmatter block: `type: spec`, the status, and the ticket. When several specs share one goal, background, and scope, put those in the `brief` doc once and link to it from each spec. Write it in the language the project or user set for documents. With none set, use the language the user writes in.

1. **Goal.** What changes for whom, in two or three sentences.
2. **Users and main flows.**
3. **Source of truth.** Code to copy, with paths. Reference-only material, with paths. What has no source and must be written new.
4. **Scope.** In and out.
5. **Data shapes.** The core types and states, named before any logic.
6. **How we verify.** Checks on the real surface: which app, device, account, or data, and what must be seen. Write one line per spot that will change, in the form step 1 of the **prove-change** skill gives, so each task can prove its own.
7. **Decisions.** Each answer, with the question it settled, `Decided by:` who and the date, per the Claim labels in the docs map. A choice you made for the user is `agent (<model>)` with `Confirmed by: none yet`.
8. **Assumptions.** What you inferred and nobody confirmed, each with why you believe it and the check that would confirm it.
9. **Open questions.** What nobody has settled yet, each with its owner.

Write the prose per the **write-docs** skill: it sets how the spec reads, this skill sets what goes in it.

Never put the user's name on a decision the user did not make. An inference goes under Assumptions. It moves to Decisions only when the user answers it or a run shows it, and the line records which.

## Unattended

In a project recorded as `mode: auto`, or when the operator said to run without stopping, nobody is there to answer. Do steps 1 and 2 of the interview, then:

- Ask nothing in the chat and never end the turn to wait.
- For each question on the frontier, take the answer you would recommend. Write it under Decisions as `Decided by: agent (<model>)` with `Confirmed by: none yet`, and park the question as `../instinct/references/park-questions.md` says: as a default with its undo when it is easy to take back, as blocking when it is not. A blocking question stops only the part of the work that needs it.
- The source-of-truth question is never guessed. When the code does not settle it, park it as blocking.
- Leave the status `proposed`. Hand off to the **plan-task** playbook with the spec path. The confirmation in Finish happens when the operator answers the queue.

## Finish

In an unattended project the Unattended section above already ended this skill. Otherwise: set the status to `proposed`. Show the user the spec path, its assumptions, and its open questions, and ask them to confirm the shared understanding. Once they confirm, set the status to `accepted` with their name and the date, and hand off to the **plan-task** playbook of the **instinct** skill with the spec path.
