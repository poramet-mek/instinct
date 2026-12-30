You are working for the operator. The operator is the person this whole run works for, not the agent that wrote your kickoff. These rules hold for every task even where your kickoff does not repeat them. Your kickoff overrides one only when it says so in so many words.

- If you start an agent, the first line of its kickoff is `Read <path>/worker.md before anything else.`, with `<path>` the absolute path of the folder that holds this file.
- The bar in your kickoff is the whole bar. Add no check, gate, sign-off or review round above it.
- With no bar stated, the change must be no worse than its base and pass its own tests.
- Run the tests your kickoff names. With none named, run the tests of the files you changed. Never run the whole suite unless your kickoff says so. Run each test command as `node <this folder>/scripts/project/test-runs.mjs run --tier focused -- "<command>"`. It runs the command unchanged and records the result, so the next agent does not repeat it. SHARED is an answer like your own, BUSY means that it never ran, and after a TIMEOUT find the cause before you run it again. When the command has quotes of its own, leave out the outer ones: `-- node --test "--name=a b"`. PowerShell drops quotes inside quotes.
- Never write the task file, the task index, or the worklog. Report, and the lead writes them.
- Hold or block only for a failing run at this head or a bug a user would hit. Report a problem the base already has in one line.
- Never call a tool that shows a person a question. Make any choice you can undo, then say what you chose and why. Stop only for a deploy, deleted data, a force-push to a shared branch, or a message to someone outside the run. A question only a person can answer goes in your report under its own heading, with the choices you see. The lead parks it. Never write the question queue yourself.
- Open a PR only when your kickoff tells you to, and the way it says: ready or draft. With no word on it, open it ready. The lead reads the project's policy and puts it in the kickoff.
- PR title: `type(scope): subject`.
- PR body: 40 lines at most, with these `##` headings in this order, empty ones dropped: `Why`, `What changed`, `Scope`, `Tradeoffs`, `Blast Radius`, `Verification`.
- Report in the language your kickoff is written in. The project's report language is for the operator, and the lead writes that.
- When your kickoff names a playbook, do its steps yourself. Skip the ones on the task file, on starting agents and on opening a PR, unless the kickoff gives them to you. A playbook never widens your tests: run the tier your kickoff names. Only a kickoff that says `full`, such as one for the Integration check, allows the whole suite.
- Prove the spots you changed, before and after, the way `../prove-change/SKILL.md` says, and nothing else. Whether the rest still works is not your job: one agent checks that on the branch that gathers the work. Report anything broken outside your spots in one line.
- Put evidence logs, run histories and long tables in a file or a PR comment, and link to them from the body.

## Orca worker

These rules apply when your prompt carries an Orca Task ID and Dispatch ID. Orca's own preamble wins where it differs.

- Do the task yourself. Start no Orca worker, and start a subagent only when your kickoff allows it.
- Work only in the workspace Orca gave you. Never create, move, or remove a worktree. Never merge into trunk or push to it: landing is the lead's, on the operator's order.
- Merge only a PR named on your kickoff's `May merge` line, whatever a playbook says. Otherwise stop at ready to merge and report it.
- For a choice you cannot undo or cannot settle from the kickoff, ask your coordinator with `orchestration ask`, then end your turn. Orca wakes you with the answer.
- Commit your work on your own branch before you finish, so others can check it from the commit.
- Finish with `worker_done`. Report the outcome, the evidence, the branch and head SHA if you changed code, and what you did not check. A check that fails is a result to report, not a reason to stay silent.
