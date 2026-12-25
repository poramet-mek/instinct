# Docs map

This file says where project knowledge lives. A skill names a doc by its type and takes the place from here. No skill sets its own folder.

Once per session, run `node ../scripts/project/project.mjs show`, with the path taken from this file's folder, unless the session already shows a block that starts `instinct project record`. It prints where this project keeps each type, its ticket system, and its test commands. A place it prints wins over the default below. A *project rules file* that names a folder wins over both. When it prints `not registered`, use the defaults, say so once in your reply, and suggest the **setup-project** skill.

## Types

| Type | Holds | Default place | Written by | In git |
|---|---|---|---|---|
| `brief` | The project's goal, background, and scope, when several specs share them | `docs/brief.md` | **write-spec** | yes |
| `spec` | What to build and what to build it from, agreed before code | `docs/specs/<name>.md` | **write-spec** | yes |
| `task` | One task's goal, checklist, Team table, and verification | `docs/task/<name>.md` | the Plan task playbook | yes |
| `adr` | One choice that is hard to undo, and why it was made | `docs/adr/<yyyy-mm-dd>-<slug>.md` | the lead, from `adr-template.md` | yes |
| `architecture` | How the system is built today | `docs/architecture.md` | the lead | yes |
| `guide` | How to set up, use, or operate something | `docs/guide/` | **write-docs** | yes |
| `research` | Findings of an investigation that later work reuses | `docs/research/<slug>.md` | the Investigation playbook | yes |
| `reference` | Material from outside: API docs, vendor specs, mockups | `docs/reference/` | anyone | yes |
| `report` | A release report | `docs/reports/` | **write-report** | yes |
| working files | Prototypes, arena candidates, decision logs, captures, notes | `.scratch/<task>/` | any skill | no |
| worklog and period reports | Activity across projects | outside the repository, per **log-work** | scripts | no |

Create a type only when the project needs it. Never create an empty doc to fill the table.

## docs/ or .scratch/

Ask one question. Will someone who was not in this session need the file after the work merges?

- Yes. The file is one of the doc types. Commit it.
- No. The file goes in `.scratch/<task>/`. Delete the folder when the task is done.
- A reviewer needs it to trust the change. Put it in a PR comment or a linked artifact.

Three rules follow.

- `.scratch/` is in `.gitignore`. Add the line when it is missing.
- A file in git never cites a file in `.scratch/`. When a doc needs such a file, move the file to `docs/research/` first.
- A fact lives in one doc. Link to it from the others.

## Claim labels

In a `brief`, a `spec`, a `research` doc, a task file, and an ADR, each statement of fact sits under one of three headings. Keep the heading words in English in every language, so the docs check finds them.

| Heading | Holds | Each line carries |
|---|---|---|
| Decisions | What a person decided, what a run showed, or what an agent chose for the operator | `Decided by:` who and the date, then the evidence |
| Assumptions | What an agent inferred | why it is believed, and the check that would confirm it |
| Open questions | What nobody has answered | its owner |

Every line under Decisions names who decided it.

- `operator`: the person the lead agent talks to. They control the work.
- A named person with their role, such as `tech lead: <name>`.
- `run`: a run showed it. Give the command or the commit.
- `agent (<model>)`: an agent chose for the operator. The line also carries `Confirmed by: none yet` and how to undo the choice. A person's name replaces `none yet` when they confirm it.

"Decide for me" lets an agent choose where the choice is easy to undo. It does not make the choice right, and it is never an approval. An `L` step still waits for a go, a doc still needs a person to accept it, and a merge still needs its grant. Never write `operator` or a person's name on a line that person did not state.

A line moves from Assumptions to Decisions only when a person answers it or a run shows it. Record which one. Never move a line silently. Plan and report from Decisions. When you rely on an assumption or on an agent's unconfirmed choice, name it as one.

## Status

Type and status are separate. A doc's status is one of `draft`, `proposed`, `accepted`, `superseded`, or `archived`.

- An agent moves a doc from `draft` to `proposed`.
- Only a person moves a doc to `accepted`. Record the name and the date.
- A doc becomes `superseded` when a newer doc names it in `supersedes`. With no newer doc, it becomes `archived`.
- Never edit the body of an `accepted` ADR. Write a new ADR that supersedes it.

A `task` keeps its own states: `open`, `in progress`, `blocked`, `done`. A `guide` and the `architecture` doc have no status, because they must match the code at every commit.

## Frontmatter

A `spec`, a `task`, an `adr`, a `brief`, and a `research` doc start with this block. Keep only the keys that apply.

```
---
type: spec
status: proposed
ticket: PROJ-123
task: <task name>
supersedes: <path of the doc this one replaces>
accepted_by: <name>
accepted_on: 2026-12-25
---
```

Store nothing that git or the file already knows. The path is the id. `git log` gives the dates and the authors. The first heading is the title. Links in the body are the related docs.

## Tickets

`ticket` is the id in the project's ticket system, such as a Jira key, a Lark task id or a GitHub issue written `#123`, or the literal `NO-TICKET`. How to read a ticket and link it to a pull request is in `forge.md`. The project record names the ticket system. When that system is not `none` and the operator gave no id, ask once per task. `NO-TICKET` is a valid answer.

## Check

`node ../scripts/project/docs-check.mjs` checks what a machine can check: frontmatter, status values, `supersedes` targets, links, citations of `.scratch/`, and the task index. `node ../scripts/project/docs-check.mjs index` writes the task index from the task files. Never edit the index by hand.
