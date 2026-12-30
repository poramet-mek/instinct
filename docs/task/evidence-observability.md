---
type: task
status: in progress
ticket: NO-TICKET
---

# Evidence and observability

**Goal:** the owner opens one page and sees which finished work is proven, which is only reported, which agents run which build, and what the plugin saves, without reading a chat.

The design, with the audit that started it, is in [evidence-observability](../proposals/evidence-observability.md). The guide for the owner is [evidence](../guide/evidence.md).

## Parts

- [x] Health of each install, each program and each hook, read without a change to any of them
- [x] Evidence with each entry, an audit of old entries, and the owner's own decision
- [x] The worklog, git, the record of the tests and the agent linked by names and content, never by time
- [x] One page for the owner, in Thai and English, on a desktop and a phone
- [x] Numbers with a definition, both parts of each ratio, a source and a limit
- [x] Round 1.1 after the first external review: kinds of files, evidence from before, equal commits, the age of a page
- [x] Round 1.2 after the second: a damaged record, the name of a run, and evidence from before without a commit
- [ ] The external review

## The cases of the owner

Each number stands in the name of the test that covers it. O is `observe.test.mjs`, R is `observe-record.test.mjs`, H is `health.test.mjs`, P is `evidence-page.test.mjs`, M is `metrics.test.mjs`, all in `skills/instinct/scripts/project/`.

| Case | Where | Case | Where |
|---|---|---|---|
| 1 done, no evidence | O | 20 one version, two commits | H |
| 2 a commit, no test | O | 21 files, no program | H |
| 3 a pass on these files | O | 22 program, plugin not loaded | H |
| 4 an edit after the test | O | 23 plugin, no runner | H |
| 5 git flags hide an edit | O | 24 own skill settings | H |
| 6 fail after pass | O | 25 a chosen set of skills | H |
| 7 timeout, interrupted | O | 26 a shared folder | H |
| 8 a file gone or changed | R | 27 hook not wired | H |
| 9 work without a test | R | 28 hook wired, never seen | H |
| 10 waits for the owner | R | 29 runtime not proven | H |
| 11 many agents | R | 30 sharing, no double count | M |
| 12 many worktrees | R | 31 too little data | M |
| 13 one task name, two projects | R | 32 secrets | R |
| 14 old entries | O | 33 read only | R, H, P |
| 15 a commit that is not there | O | 34 writes during the page | P |
| 16 another repository | R | 35 CLI, JSON and page agree | P |
| 17 a second try | R | 36 many records | P |
| 18 no data | H, P | 37 another revision | O |
| 19 damaged data | P | 38 an interrupted write | R, P |

`trust.test.mjs` holds the cases of round 1.1: 15 ways for a file to stop being the tested one, 22 mixes of evidence from before and after, and 8 ways for projects to look alike.

Sample data comes from `node scripts/evidence-demo.mjs <new folder>`. It runs the real scripts in projects made for it, so each status on its page is a judged one.

## Round 1.2: one meaning of a result

The runner and the evidence read the record of the tests through one function, `readLog` in `run-log.mjs`. It gives the results and every place where a result may be lost. Two rules stand once each and serve all: `beganAfter` says whether a run began when another had ended, and `mends` in `policy.mjs` says whether a pass takes a failure back.

What has to hold, each with a test that fails on the build before:

1. An earlier pass never counts while a newer result on these files may be lost. This is so for `check`, `policy`, `since`, a shared result and the evidence.
2. A damaged line is harmless only when it proves so itself: it names a run whose result stands whole and does not differ, it names other files, or it is a note and no result. That it begins like another line proves nothing.
3. A row that reads as JSON and has a wrong type or no result is damage as well. So is a record that cannot be opened.
4. A run that began after the damage was there settles it. Each run notes how long the record was when it began, so no clock decides this.
5. A failure counts on the files as they are now, whether it is named, called `before`, found by its task, or left by somebody else with the same check, and with or without a commit.
6. The owner's word mends no failed test. It is open again when a line after it is damaged.
7. Nothing repairs or removes a line. A result that could not be added waits beside the record and counts.

`record.test.mjs` cuts a line at every byte and covers 1 to 4 and 7. `agree.test.mjs` plays runs in many orders and compares the evidence, the policy and what truly happened, for 5 and 6.

## What a run through the runner costs

Six agents that ask twice for the same full test start it 3 times in 3 rounds, where 36 were asked for: 15 share a result and 18 use an earlier one. With a test of 0.7 seconds this took 3.2 seconds for each round, and 1.5 seconds without the runner. So the runner saves work of the machine, and it saves waiting only when a test takes longer than a few seconds. Both were measured on one Windows computer in a repository made for it.

## Limits that stay

- A link to a place outside the project counts as unchanged while the link itself does. Nothing recorded what was behind it.
- A folder that was copied whole, with its `.git`, brings its record of runs. They count there as long as the files are the ones they saw.
- A damaged line in the worklog is counted and shown, and its content is lost. One after a decision of the owner opens that decision again.
- A change that leaves a line whole and readable, such as another letter in the name of its files, is not seen. The lines carry no checksum.
- Before starting a command the runner reserves space for its result in `.git/instinct/done`. If that fails, it exits 125 with `NOT STARTED`. If publication fails later, the reservation blocks earlier passes for that tree. Restore write access and rerun the check. A clean content proof with a missing tree or conflicting input cannot establish a pass.
- A run of an older build notes no place in the record. After damage that no longer says when it happened, only a run of this build settles it.
- Nothing records which skill an agent opened, how long an agent worked, or how long a person waited. The page says so.
- An agent that starts a test straight from a shell leaves no record. The skills and the session hook ask for the runner, and nothing forces it.
- `accept` and `reject` refuse to run under a known agent or without a terminal. A program that hides what it is can pass. This stops an accident and not an attack.
- The agent says which check belongs to its work. A check that tests nothing passes too, so the page names the command and says that the agent chose it.
- The hiding of credentials knows common forms and not every one.
- Entries from before this change keep their state. `audit` proposes, and nobody fills in evidence afterwards by guess.
- The target of 30% less time is not proven. The guide holds the plan of the experiment.
