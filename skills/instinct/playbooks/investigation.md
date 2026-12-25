### Investigation

**You own the answer. Plan, route, write.**

Investigation requests are read-only. They produce a cited explanation or a recommendation, not a code change.

1. Trace the code the question is about. For motivation questions, also route through the **explain-history** skill.
2. Throughput checkpoint stays one line: `throughput checkpoint: n/a, read-only investigation`.
3. Produce the output (Overview / Key Concepts / How It Works / Where Things Live / Gotchas), or a recommendation with a tradeoffs table if the request is a decision between alternatives.
4. Apply the **clean-prose** skill to the reply.
5. When later work will reuse the findings, or a doc will cite them, save them as a `research` doc per `references/docs-map.md`, with Decisions, Assumptions, and Open questions kept apart. Then add one worklog entry with the finding, per the **log-work** skill, because this work leaves no commit.

No PR, no babysit, no `design-code` unless the investigation precedes a code change. If it does, hand back to the user and re-route to Bug fix or Feature.

**Reply:** the investigation output. For "are we sure?" answers, include your real judgment with reasons. Push back if the premise is wrong (see Autonomy).
