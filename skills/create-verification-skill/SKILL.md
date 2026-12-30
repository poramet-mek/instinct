---
name: create-verification-skill
description: "Generate a project-local verification skill that drives your app the way a user does — any language, framework, or platform. Use for /create-verification-skill, \"make a control skill for this repo\", or when a project has no scripted way to prove UI/CLI/service behavior."
disable-model-invocation: true
---

# Create a verification skill

Every serious project needs a scripted way to drive the real app and prove behavior: launch it, exercise a feature the way a user would, and capture evidence. This skill generates that as a project-local skill (`<project skill folder>/verify-<app>/`) tailored to the repo. You write the generator's output for the next agent, not for a human: it will be read cold, mid-task, by an agent that has never seen the app.

## 1. Interview the repo, not the user

Answer these from the codebase and only ask the user what you cannot observe:

- **Surface:** what does a user actually touch? A web UI, a CLI/TUI, a desktop app, an API, a mobile app, a library? A repo can have several; pick the primary one and note the rest.
- **Run:** how does the app start locally? Prefer the repo's own documented dev command (package scripts, Makefile, README quickstart). Note ports, env vars, seed data, auth.
- **Drive:** how can an agent interact with it programmatically? Existing harnesses first — Playwright/Cypress specs, expect scripts, PTY helpers, curl-able endpoints, a debug port. Only then pick a generic recipe: browser/CDP for web and Electron, a tmux/PTY harness for CLI/TUI, plain HTTP for services. For a script that opens a browser, read [`browser-tests.md`](../instinct/references/browser-tests.md) first.
- **Observe:** what evidence can be captured? Screenshots, terminal transcripts, response bodies, logs, exit codes, DB state.
- **Isolate:** can two instances run side by side (ports, data dirs, profiles)? If not, say so in the generated skill: refusing to double-drive a shared instance beats corrupting the user's session.

If the checkout doesn't build or start as-is, fix that first (or report it precisely) before generating; a skill written against a broken base teaches wrong steps. When an irrelevant missing asset blocks startup (a static dir the API never serves, a sample config), the generated skill may create it, clearly marked as verification scaffolding, and remove it in cleanup.

## 2. Generate the skill

Write `<project skill folder>/verify-<app>/SKILL.md` with YAML frontmatter (`name: verify-<app>` and a `description` that names the app, the surface, and when to reach for it — without frontmatter the skill never registers) and these sections, each grounded in what the interview actually found (no placeholders left):

- **Launch:** the exact command that starts the app for verification, and how to tell it's ready (a log line, a prompt). Launch must reach a usable state from an empty data dir, including any migrations and seed data. Ready means usable, not just that a process answers. A database health check can pass while its init scripts are still running. Include teardown. For a short-lived CLI or TUI there is no server to keep alive: launch means build the binary (or install deps) once, then start each drive in its own isolated PTY or tmux session.
- **Doctor:** one read-only check that answers "is this instance worth driving?" — process up, right version/build, port owned by us, auth valid. An agent runs this first whenever anything looks off.
- **Drive:** the harness recipe with real selectors/commands from this repo, not examples. Prefer stable handles (ARIA labels, data attributes, prompt strings, route paths) over coordinates and tab order.
- **Evidence:** what to capture for a proof and where it goes. State the proof standards: exercise the real user path, not internal setters or test-only endpoints; capture the action and the resulting state, not just the final screen; verify side effects (files written, rows inserted, messages sent) alongside what's visible; mocks only where a production boundary already isolates the external system. When the safe path is a dry-run or test mode, verify what it actually skips by observing (files, network, git refs) rather than trusting its name: some dry-runs still touch the network or open a browser. The generated skill serves two callers. A task proves one spot with [`/prove-change`](../prove-change/SKILL.md). The [Integration check playbook](../instinct/playbooks/integration-check.md) drives the whole map. Give each its own command.
- **Cleanup:** how to tear down instances the run created. Never kill by process name; kill what you started. Cleanup removes instances and scratch state, never the evidence: proof artifacts survive the teardown, in a location the skill names.
- **Helpers:** any script the skill ships is executable and its invocation is shown in the skill body. A helper the reader has to reverse-engineer is not a helper. For a UI, ship one that proves a change. It takes the steps that open a spot, the piece to crop, and the text to read there, runs them on the base and on the change, and writes before above after. It exits nonzero in each case that `/prove-change` step 5 lists. It must operate every kind of control the app has, selects and menus included, not only buttons.

## 3. Seed the feature map

Create `<project skill folder>/verify-<app>/features/README.md` plus one file per user-facing feature you can identify (aim for the top 3-5 to start, from routes, commands, menus, or docs). Follow the shape in [`references/feature-map-example/`](references/feature-map-example/), with a README index and one file per feature. Each file answers, from the user's point of view: what the feature is, how to reach it, how to drive it with the harness, and what observable end state proves it works. The four H2s are `Sub-features`, `How to get to it (user POV)`, `Driving it with <harness>`, and `Gotchas`, plus `Parity with <reference>` before `Gotchas` when section 3b applies. If the seed data lacks a precondition that a journey needs, the journey reports a failure and the reason goes in that feature's `Gotchas`. Never weaken the journey to make it pass. The feature files are the truth and the README is an index: tell readers of the generated skill to glob `features/*.md` rather than trust the index, so a task can add its own feature file without editing a shared one. `/maintain-verification-skill` brings the index back in line. The map is the repo's maintained verification source; a proof that drives one convenient entry point is incomplete when the map lists others.

## 3b. Reference parity, when the app must match a mockup or reference

Apply this when the user says the project must match a mockup, a design file, screenshots, a prototype, or another running app. Ask for the reference if you cannot find it in the repo. Matching structure and proving every button responds is not parity. Parity holds only when every dimension below matches.

Each feature file gets a `## Parity with <reference>` H2 holding one row per interactive or branded element, in this table shape:

| Element | Look | Assets | States | Press result | Transition | Next |
| --- | --- | --- | --- | --- | --- | --- |

- **Look:** size, position, spacing, corner radius, color, typography, measured from computed styles or layout bounds at the reference's viewport. Not "looks close".
- **Assets:** the exact image, icon, or logo the reference uses. Compare file identity (path or hash) or a crop image diff of the rendered element. "An icon is present" fails. A text label standing in for a logo fails.
- **States:** default, hover, focus, pressed, disabled, loading, error. Capture each one the reference defines.
- **Press result:** the destination route or screen, the state that changed, and the side effects (request sent, row written).
- **Transition:** animation kind (fade, slide, scale), direction, duration, easing, and what moves. Capture a frame sequence or video, or read the animation definitions the runtime exposes. A final-frame screenshot does not prove a transition.
- **Next:** what the user can do from the destination, and where back or cancel returns them.

Rules for the generated skill:

- Drive the reference with the same harness and viewport when it runs. When it is static, read each dimension from the mockup. A dimension the mockup does not specify is written `unspecified by reference`, and the agent asks the user for it rather than inventing a value.
- Evidence is paired. Each row keeps a reference capture and a project capture side by side, plus an image diff with its threshold stated. Pixel-exact component migration routes to the **Visual parity** playbook.
- Report mismatches per row and per column. One failed column fails the row, and the feature fails until every row passes or the user accepts the difference in writing in that feature's `Gotchas`.
- Seed the table from the reference, not from the project, so an element the project lacks shows up as a missing row.

See [`references/feature-map-example/parity-checkout.md`](references/feature-map-example/parity-checkout.md) for a filled example.

## 4. Prove the generated skill before handing it over

Run its own instructions end to end once: launch, doctor, drive ONE mapped feature (one is enough; the map exists so later runs can cover the rest), capture evidence, clean up. After cleanup, confirm the evidence still exists at the named location — a cleanup that eats the proof fails this step. Fix what fails, and run the generated cleanup after every failed iteration too, so broken attempts don't strand processes and ports. A generated skill that was never executed is a draft, not a deliverable. If you proved it in a stand-in for the real target (a container in place of a fresh VM, a local stack in place of a remote one), list every setup step the stand-in did that the target will not. Those steps stay unverified until a run on the real target covers them.

## 5. Offer the maintenance loop

Point the user at `/maintain-verification-skill` for keeping the map honest as the app changes. Suggest a cadence only if they ask.
