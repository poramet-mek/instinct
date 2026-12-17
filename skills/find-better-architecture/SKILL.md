---
name: find-better-architecture
description: "Survey an existing codebase for architecture that makes change hard (shallow modules, tangled dependencies, hidden state, duplicated sources of truth), rank the candidates by evidence from history, and turn the chosen one into a spec and a refactoring task. Use for /find-better-architecture, \"make this architecture better\", or \"what should we refactor first\"."
disable-model-invocation: true
---

# Find better architecture

Find where this codebase's structure costs the most, prove the cost from evidence, and hand the operator a ranked list to pick from. Do not refactor in this skill. The chosen candidate leaves as a spec and a task file.

## 1. Scope

Take the area the operator named, or the whole repo. Split it into areas by top-level module or package. One read-only subagent per area, run concurrently, per **principle-protect-context**. Each reports in the shape below and edits nothing.

## 2. Find candidates

Each subagent looks for these smells and cites a file and line for every one:

- **Shallow module.** The interface is about as large as what it hides. Callers must know its internals to use it.
- **One-caller layer.** A wrapper, adapter, or service with one caller that adds no rule of its own.
- **Tangled dependency.** A cycle, an import that reaches into another module's internals, or a change that always touches the same set of files together.
- **Hidden state.** Mutable state read far from where it is written, or global state a caller must remember to set.
- **Two sources of truth.** The same list, schema, or rule kept in sync by hand in more than one place.
- **Scattered rule.** One domain rule repeated as conditionals across files, where a type, table, or state machine would hold it once (**principle-encode-rules-in-types**).
- **Dead weight.** Code, flags, and compatibility paths nothing reaches (**principle-delete-before-adding**).

Return shape per candidate: smell, location, what a caller must know today, the proposed shape after the change, files touched.

## 3. Rank by evidence

Merge duplicates across areas. Score each candidate from history, not taste:

- **Churn.** Commits touching it in the last 6 months (`git log --since`).
- **Co-change.** How often its files change together with files outside it.
- **Pain.** Bug fixes, reverts, and review comments that touch it.
- **Cost.** Files and callers the change would touch.

Rank by pain and churn over cost. A candidate with no churn and no pain drops off however ugly it looks. Label each number measured or inferred.

## 4. Propose

For the top 3 to 5, show the current shape and the proposed shape side by side as interfaces or type signatures, not prose. When two shapes compete for one candidate, sketch both per **design-code** and say which you recommend. Give each the first deletion it enables.

Ask the operator which to take. This is the one question the skill asks.

## 5. Hand off

For the chosen candidate, run **write-spec**, then `../instinct/playbooks/plan-task.md` to open its task file, then the Refactoring playbook. Use **principle-go-straight-to-target** for the phases and **principle-replace-old-api-in-one-go** for callers. Candidates not chosen go into the task file's notes with their scores, so the next run starts from them.

**Reply:** the ranked list with scores and their labels, the before and after shape for each, the one the operator picked, and the task file path.
