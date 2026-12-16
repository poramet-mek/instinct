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

Map the work as a tree of decisions. Each decision opens the decisions that depend on it.

1. **Find the facts yourself.** Before asking anything, send *subagents* to find what the environment can answer: where the source code lives, which widgets, modules, and data already exist, what the project's coding standard says, and what any mockup shows. Never ask the user for a fact you could look up. A question that waits on a running search goes in a later round.
2. **Ask the whole frontier each round.** The frontier is every decision whose prerequisites are settled. Number each question, give the choices, and give your recommended answer, worded so "yes" accepts it:

   ```
   ❓ **Q1** - **<title>**: <question, with the choices>

   ➡️ <recommended answer>
   ```

3. **Always ask about the source of truth** in the first round, per **principle-copy-existing-code-first**: which existing code is copied, and which material (mockup, HTML, screenshot, doc) is reference only. Never assume a mockup is the source.
4. Wait for the answers, recompute the frontier, and ask the next round. Stop when the frontier is empty: every branch visited, nothing silently assumed.
5. If one design question stays contested after the user answers, run **stress-test** on that question once. Do not run review rounds on the whole spec.

## Write the spec

Write `docs/specs/<name>.md`, unless a project rules file names another folder. Write it in the language the project or user set for documents. With none set, use the language the user writes in.

1. **Goal.** What changes for whom, in two or three sentences.
2. **Users and main flows.**
3. **Source of truth.** Code to copy, with paths. Reference-only material, with paths. What has no source and must be written new.
4. **Scope.** In and out.
5. **Data shapes.** The core types and states, named before any logic.
6. **How we verify.** Checks on the real surface: which app, device, account, or data, and what must be seen.
7. **Open decisions.** What the user has not settled yet, each with its owner.

Write the prose per the **write-docs** skill: it sets how the spec reads, this skill sets what goes in it.

Record each answer the user gave as a decision, with the question it settled. Do not add a decision the user did not make. Mark your own inferences as such.

## Finish

Show the user the spec path and its open decisions, and ask them to confirm the shared understanding. Once they confirm, hand off to the **plan-task** playbook of the **instinct** skill with the spec path.
