---
name: principle-copy-existing-code-first
description: "Apply when building something that already exists in working code (another project, an older app, a sibling module), or when a task gives both working code and a picture of the result (mockup, HTML, screenshot). Copy the working code, refactor it to the project's standards, then review. Write from scratch only when no working code exists or the user asks for a rewrite."
disable-model-invocation: true
---

# Copy Existing Code First

Working code holds decisions a picture of the result does not: edge cases, widget structure, state handling, platform fixes. Rebuilding from a mockup throws them away and produces something that only looks right.

- **Name the source of truth before writing.** Write in the brief which code is the source to copy (paths) and which material is reference only (mockups, HTML, screenshots, docs). A mockup shows the target look. It is not the code to copy.
- **Find it yourself first.** Search the repos and folders the task names, and older or sibling projects, for code that already does the job.
- **Copy, refactor, review, in that order.** Copy the working code in. Refactor it to the project's coding standard and architecture without changing behavior. Review the result against the source, then against the reference for anything the source lacks.
- **Write new code only for the gap.** Build from scratch only what no source covers, or when the user asked for a rewrite. Say which parts were written new and why.
- **Ask when the source is unclear.** Two sources that disagree, or code that should exist but cannot be found, is a decision for the human. Guessing wrong means redoing every widget built on the guess, so this is an exception to **principle-act-without-asking**.
