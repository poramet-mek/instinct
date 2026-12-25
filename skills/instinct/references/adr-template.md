# ADR template

An ADR records one choice that is hard to undo, so a later reader does not reverse it without knowing why it was made.

## When to write one

Write an ADR when any of these holds. Skip it for every other choice.

- The choice is hard to undo or acts on real data. This is the `L` test in the Plan task playbook.
- The choice fixes the shape of an interface that crosses a module boundary.
- The choice came out of **compare-solutions** or **stress-test**.

## Where

The `adr` place in `docs-map.md`, named `<yyyy-mm-dd>-<slug>.md`. The date keeps parallel agents from racing for the next number.

## Shape

Keep it under one page.

```
---
type: adr
status: proposed
ticket: <id or NO-TICKET>
task: <task name>
---

# <the choice, as a statement>

## Context

What forced the choice, in three or four sentences.

## Decision

What was chosen.

Decided by: <operator, a named person with their role, or agent (<model>)>, <date>. Confirmed by: <a person's name, or none yet>.

## Alternatives

Each option that lost, and the reason it lost.

## Consequences

What gets easier, what gets harder, and what must now stay true.

## Evidence

Links: the prototype, the benchmark, the arena note, the PR.
```

The lead writes it as `proposed`. The operator accepts it, per the Status rules in `docs-map.md`.
