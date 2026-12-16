# Prompts worth copying

Swap in the real paths, skills, and done checks. Informal wording works.

## Understand

- `/instinct read <thread>. restate the underlying issue in your own words, in plain english.`
- `/restate-goal <long or messy ask>`
- `/sharpen-prompt <the prompt you're about to send>`
- `/instinct investigate why <symptom>. give me what we know, what data you used, and your best hypotheses. don't change any code yet.`
- `use /explain-code to understand <subsystem>. then use /explain-history to find out why it broke recently.`
- `/recall-history my work on <topic> from last week, then read <issue>.`
- `/teach-concept me why you implemented it this way and not <other way>. what did you trade off?`
- `/instinct take over this branch. read the decision log, find what's done, and continue. don't redo finished work.`

## Build

- Bug: `/instinct <symptom>. repro first, then fix and verify.`
- Bug in an app: `/instinct repro this with /verify-<app>. if it repros on main, fix it and show me a video as proof.`
- Bug with a cheap test: `/instinct repro <bug> first. if there's a cheap test path, /write-test-first it. then fix and rerun.`
- Feature: `/instinct add <behavior>. <current output> stays byte-identical. verify both.`
- Refactor: `/instinct move <code> into one module, zero behavior change. record the current output first and prove it's unchanged after.`
- Perf: `/instinct <operation> takes <time> on <fixture>. trace it, fix the measured cause, show me before and after.`

## Design and plan

- `/instinct prototype a few options for <feature>. take screenshots or videos for me to compare.`
- `/instinct we need <feature>. /design-code it first, and answer open questions with prototypes. let me review before proceeding.`
- `/instinct write a tutorial for how i would use <new package> first. then /teach-concept me why it beats the current one.`
- `ask /compare-solutions for a second opinion on this thread and our approach.`
- `/instinct turn this design into a plan. small verifiable PRs, each with its own verification steps.`
- `/instinct plan the migration of <library> to <target>. small verifiable PRs. the result must match the original exactly, bugs included.`

## Review and ship

- `/stress-test the whole branch, but skeptically. don't change anything yet. no nitpicks unless it's a real bug or regression.` Read the Dropped list too.
- `/create-formal-verification-skill prove <property> holds in <module>, even when <steps> interleave or retry.` After merges or refactors in that code: `/maintain-formal-verification-skill`.
- `/fan-out-work check every package under <dir> against its check script. one worker per package. one report.`
- `/instinct open the pr. small ordered commits, evidence in the description.`
- `/instinct babysit this pr. get it green.` For status only: `/instinct check on pr <number>. anything outstanding?`
- `/instinct land the stack.`

## Away and back

- `/instinct im going to bed. <goal> in a fresh worktree off <base>. done means <checks>. keep a decision log. don't ask me before committing. /loop until done. if you're truly stuck after a few hours, stop and write up why.`
- `/log-decisions catch me up on what you did last night.` Read its Attention section first.
- `/catch-up` catches you up on this chat since your last message and lists every call that waits on you.
- `/instinct full autopilot on this queue. each item is independent.`
- `/instinct autopilot these changes, but don't merge. i'll land them.`
- `/learn-lessons capture what we learned so the next run doesn't repeat it.` Approve only edits that change a future decision.
- `/say-plainly` restates the last reply in plain words.
