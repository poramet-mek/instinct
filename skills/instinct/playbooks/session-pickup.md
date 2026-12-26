### Session pickup

**You own the resume point. Read the prior trail, don't redo it.**

**Task file.** Before anything else, read the files in `docs/task/` whose status in `docs/task/README.md` is `in progress`. Its `## Resume` section, written by `playbooks/pause-safely.md`, gives the state and the first next action. The unticked boxes are the resume point. Steps 1 to 3 below only fill gaps the task file leaves.

1. Locate the prior trail. A local transcript in the active workspace's *transcript folder* (the system prompt or the adapter names the path. Do not glob across other workspaces' transcript folders, that crosses workspace boundaries and reads private chats from unrelated projects), a remote agent URL, or a pushed branch. Read the metadata overview and last messages first, then scan back for the decision points. Parse a long transcript in a subagent and keep the reduced timeline in the main thread (the **principle-protect-context** skill). Pick each subagent's reasoning level for the job, per the Subagents section.
2. Reconstruct operational state. The branch and worktree, what already landed (`git log`, `git diff` against the base), the open todos, the decisions made. The prior trail is authoritative input. Resist the bias to re-derive it.
3. Diff done vs pending. Compare what shipped against what was planned, name the resume point, do not re-run the prior repro or redo completed work. A "let me verify from scratch" pass means you're treating the trail as untrustworthy when it's authoritative.
4. Route the remaining work to the matching playbook and pick the verdict: continue the execution, ship a finished recommendation, ratify or override a prior conclusion, or postmortem a failed run. Remove the `## Resume` section from the task file once its state is reconstructed, so a stale note never outlives the pause. The pickup playbook ends here. The routed playbook owns the rest.
5. Verify the inherited claims against the original goal on the real artifact (the **principle-verify-for-real** skill). A passing prior self-report is not the proof. Take them from the prior proof table, spot by spot, and use the **prove-change** skill for each spot that has no row. Do not check the rest of the app.

**Reply:** where the prior agent stopped, what you inherited vs redid (ideally nothing redone), the resume point, and the outcome.
