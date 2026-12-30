#!/usr/bin/env node
// Record test runs against the tree they ran on, so another agent or worktree can reuse a pass.
// Each run also notes its branch, its task and when the branch's code was written, which is what the dashboard
// reads to say when a task was coded and when it was tested.
// Usage: test-runs.mjs policy|run|record|void|check|since|stats [flags]. See references/test-scope.md.
import { rawHelper, studioEngine } from "./studio.mjs";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { note, who } from "./activity.mjs";
import { inputOf, kept } from "./input.mjs";
import * as lib from "./lib.mjs";
import { readTicket, ticketsIn } from "./line.mjs";
import { decide, environment, EVENTS, explain, folderOf, isRed, hasBlank, judge, lostWords, rerun, runId, TEST_RUNS } from "./policy.mjs";
import { cleanup, clock } from "./proc.mjs";
import { append, context, readLog, recover, runningDir, runsFile } from "./run-log.mjs";
import { limitOf, machine, weightOf } from "./runner.mjs";

const { command, o } = lib.readArgs(process.argv.slice(2), {
  usage: `Usage: test-runs.mjs <command> [--dir <folder>]
  policy --event <event> [--from <branch>] [--to <branch>] [--scope <tier>] [--cmd <command>] [--json]
  run --tier <tier> [--task <name>] [--who <name>] [--timeout <minutes>|none] [--fresh] [--dry-run] [-- <command>]
                       without a command, the recorded one
  run --again <id> [--timeout <minutes>|none] [--fresh] [--dry-run]
                       one failed run, exactly as it was
  record --tier <tier> --cmd <command> --result pass|fail [--ci <run address>] [--seconds <n>] [--task <name>] [--who <name>]
  void --run <id> --why <reason>
  check --tier <tier> [--cmd <command>]
  since [--every <number>]
  stats
A tier is ${lib.TIERS.join(", ")}. An event is ${EVENTS.join(", ")}.
Use studio:web, studio:unity or studio:unreal as the command for a counted Game Studios run at the project root.
A heavy run waits for its turn, over every project on this computer (project.mjs machine). BUSY means that it never started.
A run is stopped after its limit: --timeout, else the one recorded for the project, else 60 minutes.
When the same test already runs on the same committed files, run waits and takes its result. --fresh runs it anyway, after it.
--dry-run says what would run, and runs nothing. Everything after -- belongs to the command.`,
  options: { event: EVENTS, from: "value", to: "value", scope: lib.TIERS, cmd: "value", json: "flag", tier: lib.TIERS, task: "value", who: "value", again: "value", "dry-run": "flag", fresh: "flag", timeout: "value", ci: "value", result: ["pass", "fail"], seconds: "number", run: "value", why: "value", every: "number" },
  commands: { policy: "event from to scope cmd json", run: "tier task who again timeout fresh dry-run --", record: "tier cmd result ci seconds task who", void: "run why", check: "tier cmd", since: "every", stats: "" },
  oneOf: [["again", "tier"]],
});
const needs = { policy: ["event"], run: o.again === undefined ? ["tier"] : [], record: ["tier", "cmd", "result"], void: ["run", "why"], check: ["tier"] }[command] || [];
for (const key of needs) if (typeof o[key] !== "string" || !o[key].trim()) lib.misuse(`${command} needs --${key}${key === "tier" ? ` (${lib.TIERS.join(", ")})` : key === "event" ? ` (${EVENTS.join(", ")})` : key === "why" ? ": what made it fail, if not the code" : ""}. Nothing was done.`);
if (o.again !== undefined && o.rest.length) lib.misuse("--again takes its command from the record, so nothing goes after --. Nothing was done.");
const every = o.every === undefined ? null : Number(o.every);
if (every !== null && (!Number.isInteger(every) || every < 1)) lib.misuse("--every is a whole number from 1. Nothing was done.");

const cwd = path.resolve(o.dir || process.cwd());
const { common } = lib.roots(cwd);
if (!common) lib.fail("test-runs.mjs needs a git repository: the tree hash is the key of a run.");
// Inside .git, so it is never committed and every worktree of the repository shares it.
const file = runsFile(common);
const where = lib.roots(cwd).workRoot;
// Read once: what one command says all comes from one moment.
let once = null;
const log = () => (once ??= readLog(file)), rows = () => log().rows;
const damaged = () => { const d = log().damage.at(-1); if (d) console.log(`note: ${lostWords(file, d)}${log().damage.length > 1 ? `. ${log().damage.length} places are damaged` : ""}. What was there is not counted. Nothing repairs it, and a new run counts again.`); };
// One argument is a whole shell command and runs as it is. Several are words the caller's shell already split,
// so a word with a space or a sign in it needs its quotes back.
const word = (w) => (/^[\w@%+=:,./\\-]+$/.test(w) ? w : process.platform === "win32" ? `"${w.replace(/"/g, '\\"')}"` : `'${w.replace(/'/g, "'\\''")}'`);
function record(entry) {
  const at = new Date();
  const started = typeof entry.seconds === "number" ? new Date(at.getTime() - entry.seconds * 1000).toISOString() : null;
  append(file, { at: at.toISOString(), started, ...entry, ...context(cwd, o.task) });
}

// Starts the worker, passes a stop on to it, and gives back its exit code. The input and output of the test are the caller's
// own. When the worker dies, this end does what is left: it stops what it can prove and records that the run broke off.
function throughWorker(job) {
  // Windows shows nothing that a detached process writes to a console. So in a terminal the worker shares it, gets Ctrl+C and
  // the closing of the window by itself, and dies with this end when that is killed: the next run then clears up.
  const shares = process.platform === "win32" && [process.stdin, process.stdout, process.stderr].some((s) => s.isTTY);
  const worker = spawn(process.execPath, [fileURLToPath(new URL("./run-worker.mjs", import.meta.url))], { cwd, detached: !shares, windowsHide: !shares, stdio: ["inherit", "inherit", "inherit", "ipc"] });
  const wall = () => Date.now() - performance.now(), then = wall();
  let done = null, root = null, alive = clock();
  worker.on("message", (m) => { alive = clock(); if (m.root) root = m.root; if ("done" in m) done = m.done; });
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) process.on(s, () => { try { worker.send({ cancel: s }, () => {}); } catch { /* it is ending */ } });
  worker.on("error", (err) => { console.error(`The test runner could not start: ${err.message}`); process.exit(125); });
  worker.send({ job: { ...job, shares } }, () => {});
  return new Promise(() => worker.on("exit", async () => {
    if (done !== null) process.exit(done);
    // The times below prove whose a process is, so they are worth nothing when the clock of the computer was changed. Linux
    // counts from its own start, which nobody can set.
    const sure = process.platform === "linux" || Math.abs(wall() - then) < 500;
    const swept = await cleanup({ exec: job.exec, root: root && sure && { ...root, until: alive }, worker: { pid: worker.pid, until: sure ? alive : 0 } });
    const dir = runningDir(common), mine = ticketsIn(dir).filter((x) => x.exec === job.exec);
    let row = null;
    for (const x of mine) { row = recover(file, readTicket(dir, x.name)) || row; fs.rmSync(path.join(dir, x.name), { force: true }); }
    const names = (list) => list.slice(0, 5).map((p) => `${p.name} (${p.pid})`).join(", ");
    console.log(`\n${row && row.result !== "interrupted" ? `The test runner ended after it recorded ${row.result}, and that stands` : "INTERRUPTED: the test runner itself was ended, so nothing shows how the test would have come out"}: ${job.cmd}`);
    console.log(`processes: stopped ${swept.stopped}${swept.left.length ? `. These would not stop: ${names(swept.left)}` : ""}${swept.unsure.length ? `. These may belong to it and were left alone: ${names(swept.unsure)}` : swept.state === "done" ? ", and found no other of this run" : ", and could not check what is left"}.`);
    process.exit(row?.result === "pass" ? 0 : row?.result === "fail" ? row.exit || 1 : 137);
  }));
}

if (command === "policy") {
  const d = await decide({ cwd, event: o.event, from: o.from, to: o.to, scope: o.scope, cmd: o.cmd });
  const own = lib.findProject(cwd);
  if (own) note({ kind: "policy", project: own.name, group: own.group, event: d.event, decision: d.decision, tier: Object.values(d.scopes)[0] || null, ...(d.decision === "reuse" && { run: d.reuse.run.exec, spared: d.reuse.run.seconds }), ...who() });
  console.log(o.json ? JSON.stringify(d, null, 2) : explain(d));
} else if (command === "run") {
  // --again takes a failed run by its id, so its words, quotes and folder come from the record and not from a shell.
  const again = o.again === undefined ? null : rows().find((x) => isRed(x) && !x.ci && runId(x) === o.again) || lib.fail(`There is no failed run ${o.again} here to run again. Its id is on the "open failure" line of policy.${log().damage.length ? ` ${log().damage.length} places in the record cannot be read, and it may stand there. Then run its tier with its command.` : ""}`);
  const t = again ? again.tier : o.tier;
  const project = lib.findProject(cwd);
  const own = project?.tests?.[t];
  if (!again && !o.rest.length && (!own || hasBlank(own))) lib.fail(own ? `The recorded ${t} command has a blank to fill in: ${own}\nPut the whole command after --.` : `No ${t} command is recorded. Put it after --, such as: test-runs.mjs run --tier ${t} -- "npm test"`);
  // The recorded command runs at the top of the repository, and one you give runs where you are.
  const at = again ? path.join(where, again.cwd || ".") : o.rest.length ? cwd : where;
  const cmd = again ? again.cmd : !o.rest.length ? own : o.rest.length === 1 ? o.rest[0] : o.rest.map(word).join(" ");
  if (rawHelper(cmd)) lib.misuse("A Studio test-run.sh exit is not a verdict. Use studio:web, studio:unity or studio:unreal.");
  const studio = studioEngine(cmd);
  if (/^studio:/i.test(cmd.trim()) && !studio) lib.misuse("Expected studio:web, studio:unity or studio:unreal without extra arguments.");
  const limit = limitOf(project, t, o.timeout), weight = studio ? "whole" : weightOf(project, t), { slots, queue } = machine();
  if (studio && (!limit || !slots || lib.norm(at) !== lib.norm(where)))
    lib.misuse("Studio needs a finite deadline, enabled machine queue and project root.");
  if (o["dry-run"]) {
    console.log(`DRY RUN: nothing ran and nothing was recorded.\ncommand: ${cmd}\ntier:    ${t}\nfolder:  ${at}\nlimit:   ${limit === null ? "none" : `${limit / 60} minutes`}\nweight:  ${weight}`);
    console.log(`not checked: the files, the environment${project?.testEnv?.length ? ` (not run: ${project.testEnv.join(", ")})` : ""}, and whether an earlier or a running test already answers this. policy says what is needed.`);
    process.exit(0);
  }
  await throughWorker({ exec: crypto.randomBytes(8).toString("hex"), common, where, cwd, at, cmd, tier: t, limit, weight, slots, queue, fresh: Boolean(o.fresh), after: again?.at || null, inside: (process.env.INSTINCT_RUNS || "").split(" ").filter((x) => /^[0-9a-f]{16}$/.test(x)), who: typeof o.who === "string" ? o.who : null, task: o.task ?? null });
} else if (command === "record") {
  if (rawHelper(o.cmd) || studioEngine(o.cmd)) lib.misuse("Use run to collect Studio evidence.");
  const t = o.tier;
  // A CI job ran the commit, in a place of its own, whatever this checkout and this machine hold.
  const ci = typeof o.ci === "string", { proof, ...s } = kept(await inputOf(where));
  // Whoever types a result in shows nothing about the files it ran on.
  record({ tier: t, cmd: o.cmd, ...s, ...(ci ? { dirty: false, input: s.tree } : { cwd: folderOf(cwd), env: environment(where, lib.findProject(cwd)) }), result: o.result, seconds: Number(o.seconds) || null, who: typeof o.who === "string" ? o.who : null, ...(ci && { ci: o.ci }) });
  if (!ci && s.dirty) console.log("The tree has uncommitted changes, so this says nothing about the commit.");
  console.log(`recorded ${o.result} ${t}${o.result === "pass" ? ". It is a note: only a pass from test-runs.mjs run is reused" : ""}`);
} else if (command === "void") {
  // Sets one failure aside, for a run that failed for a reason outside the code. It adds a line and changes none.
  const failed = rows().find((x) => isRed(x) && runId(x) === o.run);
  if (!failed) lib.fail(`There is no failed run ${o.run} here. --run takes the id that policy prints on an "open failure" line.`);
  if (rows().some((x) => x.kind === "void" && x.voids === o.run)) lib.fail(`${o.run} is already set aside.`);
  // An agent's shell has no terminal, and says whose shell it is. This keeps an honest agent from deciding for the operator.
  const agent = ["CLAUDECODE", "CODEX_SANDBOX", "CURSOR_AGENT", "GEMINI_CLI"].some((k) => process.env[k]);
  if (agent || !process.stdin.isTTY || !process.stdout.isTTY) lib.fail(`Only the operator sets a failure aside. Nothing was recorded. Give them the reason and this line, to run in a terminal of their own:\n  ${TEST_RUNS} void --run ${o.run} --dir "${where}" --why "${o.why.replace(/["`$]/g, "'").replace(/\s+/g, " ")}"`);
  console.log(`${failed.tier}  ${failed.cmd}\nfailed at ${failed.at} on ${failed.head}. Reason to set it aside: ${o.why}\nIt will not count as a pass. Type ${o.run} to go on:`);
  const typed = Buffer.alloc(100);
  if (typed.toString("utf8", 0, fs.readSync(0, typed)).trim() !== o.run) lib.fail("Not confirmed. Nothing was recorded.");
  append(file, { kind: "void", at: new Date().toISOString(), voids: o.run, why: o.why.trim(), by: "operator" });
  console.log(`set aside ${o.run}`);
} else if (command === "check") {
  const t = o.tier;
  const now = await inputOf(where);
  if (now.dirty) { console.log(`MISS: ${now.why}, so no recorded run describes it.`); process.exit(1); }
  const project = lib.findProject(cwd);
  const own = project?.tests?.full;
  if (t === "full" && typeof o.cmd === "string" && (o.cmd !== own || folderOf(cwd) !== ".")) lib.fail(`full is always the recorded command at the top of the repository, ${own || "and none is recorded"}. Nothing here says whether this passed: ${o.cmd}${folderOf(cwd) === "." ? "" : ` in ${folderOf(cwd)}`}. Leave out --cmd, or check it as focused or affected.`);
  const { hit, why, failures } = judge({ log: log(), tree: now.tree, tier: t, project, cmd: typeof o.cmd === "string" ? o.cmd : null, cwd: folderOf(cwd), env: environment(where, project) });
  if (!hit) { console.log(`MISS: ${why}.`); process.exit(1); }
  const red = failures.filter((f) => f.blocks);
  if (red.length) { console.log(`MISS: ${hit.tier} passed at ${hit.at}, but ${red.map((f) => f.cmd).join(" and ")} failed on the same files. Run only what failed, then check again:\n${red.map((f) => `  ${rerun(where, project, f)}`).join("\n")}`); process.exit(1); }
  if (project) note({ kind: "check", project: project.name, group: project.group, decision: "reuse", tier: t, run: hit.exec, spared: hit.seconds, ...who() });
  console.log(`HIT: ${hit.tier} passed at ${hit.at} on head ${hit.head} in ${hit.seconds ?? "?"}s: ${hit.cmd}`);
  for (const f of failures) if (f.state === "open") console.log(`still red: ${f.cmd} (${f.tier}, failed at ${f.at}). This answer does not cover it.`);
} else if (command === "since") {
  // What landed on this branch since the nearest full pass, which is what an integration check has to cover.
  const project = lib.findProject(cwd);
  const ref = (name) => [`refs/remotes/origin/${name}`, `refs/heads/${name}`].find((r) => lib.git(["rev-parse", "--verify", "-q", r], cwd) !== null);
  const landedSince = (from) => (lib.git(["log", "--first-parent", "--format=%h%x09%s", `${from}..HEAD`], cwd) || "").split("\n").filter(Boolean).map((l) => l.split("\t"));
  // Only a pass that policy would trust, whatever the tools were then: the question here is what landed after it.
  const all = rows();
  const trusted = (x) => { const { hit, failures } = judge({ log: log(), tree: x.tree, tier: "full", project, env: null }); return hit && !failures.some((f) => f.blocks) ? hit : null; };
  // The proof is the run itself, also when it ran on another commit that holds the same files, as after a squash.
  const history = (lib.git(["log", "--no-show-signature", "--first-parent", "--format=%H%x09%T%x09%h%x09%s", "HEAD"], cwd) || "").split("\n").map((l) => l.split("\t"));
  const byTree = new Map();
  for (const x of all) if (x.tier === "full" && x.result === "pass" && x.head && !x.dirty) byTree.set(x.tree, [...(byTree.get(x.tree) || []), x]);
  const passes = [...byTree].slice(-50).flatMap(([tree, list]) => {
    const run = trusted(list[0]);
    if (!run) return [];
    const i = history.findIndex(([, t]) => t === tree);
    if (i >= 0) return [{ run, on: history[i][0].slice(0, 10), landed: history.slice(0, i).map(([, , sha, ...subject]) => [sha, subject.join("\t")]) }];
    const head = list.map((x) => x.head).findLast((h) => lib.git(["merge-base", "--is-ancestor", h, "HEAD"], cwd) !== null);
    return head ? [{ run, on: head, landed: landedSince(head) }] : [];
  }).sort((a, b) => a.landed.length - b.landed.length);
  const above = project?.upstream && ref(project.upstream);
  const base = !passes.length && above ? lib.git(["merge-base", "HEAD", above], cwd) : null;
  const landed = passes[0]?.landed || (base ? landedSince(base) : []);
  const from = passes.length ? `since the full pass at ${passes[0].run.at} on head ${passes[0].run.head}${passes[0].on.startsWith(passes[0].run.head) ? "" : ` (${passes[0].on} holds the same files)`}` : base ? `since it left ${project.upstream}, with no full pass recorded` : null;
  console.log(`${every && landed.length >= every ? "DUE: " : ""}${from ? `${landed.length} landed ${from}.` : "No full pass is recorded on this branch."} A full run belongs before this branch goes up${project?.upstream ? ` to ${project.upstream}` : ""}${every ? `, or at ${every} landed` : ""}.`);
  damaged();
  const taskDir = lib.docsMap(project).task.replace(/\\/g, "/").replace(/\/+$/, "") + "/";
  const by = new Map();
  for (const [sha, subject] of landed) {
    console.log(`  ${sha} ${subject}`);
    for (const f of (lib.git(["diff", "--name-only", "-z", `${sha}^1`, sha], cwd) || "").split("\0")) if (f && !f.startsWith(taskDir)) by.set(f, [...(by.get(f) || []), sha]);
  }
  const shared = [...by].filter(([, shas]) => shas.length > 1);
  if (shared.length) console.log("changed by two or more of them:");
  for (const [f, shas] of shared) console.log(`  ${f}: ${shas.join(", ")}`);
} else {
  const groups = new Map();
  for (const x of rows().filter((x) => typeof x.seconds === "number" && ["pass", "fail"].includes(x.result))) (groups.get(`${x.tier}\t${x.cmd}`) || groups.set(`${x.tier}\t${x.cmd}`, []).get(`${x.tier}\t${x.cmd}`)).push(x.seconds);
  if (!groups.size) console.log("no timed runs recorded yet");
  for (const [key, list] of [...groups].sort()) {
    const s = list.sort((a, b) => a - b);
    const [t, cmd] = key.split("\t");
    console.log(`${t.padEnd(9)} median ${s[Math.floor(s.length / 2)]}s over ${s.length} run${s.length > 1 ? "s" : ""}: ${cmd}`);
  }
  // Why the same command ran again. A count is a fact about the runs, and does not say that any was wasted.
  const why = new Map(), before = new Map();
  for (const x of rows().filter((x) => x.input)) {
    const key = JSON.stringify([x.tier, x.cmd, x.cwd]);
    const past = before.get(key) || [];
    const same = past.filter((y) => y.input === x.input).at(-1);
    const reason = !past.length ? "first run of its command" : !same ? "again, on other files" : isRed(same) ? `again on the same files, after a ${same.result}`: same.result !== "pass" ? "again on the same files, after a run that did not finish" : JSON.stringify(same.env) !== JSON.stringify(x.env) ? "again on the same files, in another environment" : "again on the same files, after a pass";
    before.set(key, [...past, x]);
    const sum = why.get(reason) || { runs: 0, seconds: 0 };
    why.set(reason, { runs: sum.runs + 1, seconds: sum.seconds + (x.seconds || 0) });
  }
  // What did not end by itself stays out of the median, and is counted here.
  const cut = new Map();
  for (const x of rows()) if (!x.kind && ["timeout", "cancelled", "interrupted", "error"].includes(x.result)) cut.set(x.result, (cut.get(x.result) || 0) + 1);
  if (cut.size) console.log(`did not end by themselves: ${[...cut].map(([result, n]) => `${n} ${result}`).join(", ")}`);
  const at = (list, p) => list.sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))];
  const waits = rows().filter((x) => !x.kind && x.queued > 0).map((x) => x.queued), swept = rows().filter((x) => x.kind === "cleanup");
  if (waits.length) console.log(`waited before they started: ${waits.length} run${waits.length > 1 ? "s" : ""}, median ${at(waits, 0.5)}s, 9 of 10 within ${at(waits, 0.9)}s`);
  if (swept.length) console.log(`stopped by the runner: ${swept.length}, and cleaning up took ${at(swept.map((x) => x.took), 0.5)}s in the middle. ${["done", "partial", "unknown"].map((s) => `${swept.filter((x) => x.state === s).length} ${s}`).join(", ")}`);
  const shared = rows().filter((x) => x.kind === "shared"), sum = (key) => Math.round(shared.reduce((n, x) => n + (x[key] || 0), 0));
  if (shared.length) console.log(`shared: ${shared.length} asked for a test that was already running and took its result. They waited ${sum("waited")}s in all, and running it themselves would have taken about ${sum("spared")}s`);
  if (why.size) console.log("why they ran:");
  for (const [reason, { runs, seconds }] of [...why].sort((a, b) => b[1].runs - a[1].runs)) console.log(`  ${String(runs).padStart(4)}  ${Math.round(seconds)}s  ${reason}`);
  damaged();
}
