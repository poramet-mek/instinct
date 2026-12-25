# Steer with principle names

instinct ships 25 principles as individual skills. `/instinct` reads their index at the start of every multi-step task, applies the ones the task triggers, and names each applied principle in its reply along with the decision it changed.

You don't invoke principles. You use their names to steer. Each name points at a complete rule the agent has already read, so one phrase redirects the work more precisely than a paragraph of instructions.

## Steering in practice

Say the agent is about to bolt a new adapter onto three existing ones:

```text
use subtract before you add. delete the obsolete adapters first, then design what's left.
```

Say it claims success because the build passed:

```text
apply prove it works. run the real import flow and show me the written records.
```

Say two parallel attempts are about to write to the same branch:

```text
separate before serializing shared state. give each attempt its own worktree, no locks.
```

Each phrase lands because the rule behind it is specific. The agent still has to say, in its reply, which decision the rule changed. A principle citation with no decision behind it means the agent named the rule without applying it.

## The 25, briefly

The core principles decide how much to build and when to rethink the design:

- [Copy Existing Code First](../../skills/principle-copy-existing-code-first/SKILL.md) copies working code and refactors it to the standard instead of rebuilding it from a mockup.
- [Smallest Change](../../skills/principle-smallest-change/SKILL.md) prefers deletion and the smallest change that solves the problem.
- [Data Shape First](../../skills/principle-data-shape-first/SKILL.md) chooses the core data structures before writing logic.
- [Redesign for New Requirements](../../skills/principle-redesign-for-new-requirements/SKILL.md) integrates a new requirement as if it had been there from day one.
- [Question the Assumption](../../skills/principle-question-the-assumption/SKILL.md) writes down the premise that two or more failed fixes shared and tests it directly before the next fix.
- [Delete Before Adding](../../skills/principle-delete-before-adding/SKILL.md) removes dead weight before building on top of it.
- [Keep Code Easy to Read](../../skills/principle-keep-code-easy-to-read/SKILL.md) collapses layers and hidden state a reader must hold in their head.
- [Go Straight to Target](../../skills/principle-go-straight-to-target/SKILL.md) converges rewrites on the target design instead of preserving throwaway compatibility states.
- [User Experience First](../../skills/principle-user-experience-first/SKILL.md) chooses the user's result over implementation convenience.
- [Compare Designs First](../../skills/principle-compare-designs-first/SKILL.md) builds two or three competing prototypes when there's no precedent.
- [Automate Repetitive Work](../../skills/principle-automate-repetitive-work/SKILL.md) builds the script that does or proves the work, so a reviewer can rerun it. When an agent keeps doing the same thing by hand, have it write the tool or skill it wishes it had. If a script can do a step the same way every time, use the script, and save agents for the judgment calls.

The architecture principles decide where state, validation, and compatibility live:

- [Encode Rules in Types](../../skills/principle-encode-rules-in-types/SKILL.md) encodes repeated rules in one structure, not scattered conditionals.
- [Validate at Boundaries](../../skills/principle-validate-at-boundaries/SKILL.md) validates at the boundary and trusts internal types.
- [Make Invalid States Impossible](../../skills/principle-make-invalid-states-impossible/SKILL.md) makes illegal states unrepresentable.
- [Safe to Retry](../../skills/principle-safe-to-retry/SKILL.md) converges retries on the same end state.
- [Replace Old API in One Go](../../skills/principle-replace-old-api-in-one-go/SKILL.md) migrates and deletes in one wave.
- [Avoid Shared Writes](../../skills/principle-avoid-shared-writes/SKILL.md) removes the sharing before adding coordination.

The verification principles define what counts as proof:

- [Verify for Real](../../skills/principle-verify-for-real/SKILL.md) verifies the real artifact, not a proxy.
- [Fix Root Causes](../../skills/principle-fix-root-causes/SKILL.md) reproduces and traces to the cause before changing code.
- [Small Verified Steps](../../skills/principle-small-verified-steps/SKILL.md) ends each small unit in a check before starting the next.
- [Test What Users See](../../skills/principle-test-what-users-see/SKILL.md) asserts what the code's users can observe, so a test fails when that behavior breaks and survives a change to the internals.
- [Explain Measurements](../../skills/principle-explain-measurements/SKILL.md) names what limits a measured number and rules out that it measured something else, before anyone trusts or reports it. [`/check-benchmark`](../../skills/check-benchmark/SKILL.md) turns it into seven questions you answer from real runs.

The delegation principles keep parallel work sane:

- [Protect Context](../../skills/principle-protect-context/SKILL.md) routes bulk reading to subagents and keeps findings in the main chat.
- [Act Without Asking](../../skills/principle-act-without-asking/SKILL.md) proceeds on reversible work and presents the result.

And one meta principle:

- [Automate Lessons](../../skills/principle-automate-lessons/SKILL.md) turns advice you've repeated twice into a lint, check, or script. [`/prevent-mistakes`](../../skills/prevent-mistakes/SKILL.md) applies it to a whole repo, as shown in [Make it yours](./09-make-it-yours.md#fix-the-environment-with-prevent-mistakes).

Don't memorize the list. Skim it now, then come back when you catch the agent doing something a name here would have prevented. That's how the vocabulary sticks.

Next: [Make it yours](./09-make-it-yours.md).
