#!/usr/bin/env node
// Record test runs against the tree they ran on, so another agent or worktree can reuse a pass.
// Each run also notes its branch, its task and when the branch's code was written, which is what the dashboard
// reads to say when a task was coded and when it was tested.
// Usage: test-runs.mjs policy|run|record|void|check|since|stats [flags]. See references/test-scope.md.
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as lib from "./lib.mjs";
import { decide, environment, EVENTS, explain, folderOf, hasBlank, judge, readRuns, rerun, runId, runsFile, TEST_RUNS } from "./policy.mjs";

const { command, o } = lib.readArgs(process.argv.slice(2), {
  usage: `Usage: test-runs.mjs <command> [--dir <folder>]
  policy --event <event> [--from <branch>] [--to <branch>] [--scope <tier>] [--cmd <command>] [--json]
  run --tier <tier> [--task <name>] [--who <name>] [--dry-run] [-- <command>]    without a command, the recorded one
  run --again <id> [--dry-run]                                                   one failed run, exactly as it was
  record --tier <tier> --cmd <command> --result pass|fail [--ci <run address>] [--seconds <n>] [--task <name>] [--who <name>]
  void --run <id> --why <reason>
  check --tier <tier> [--cmd <command>]
  since [--every <number>]
  stats
A tier is ${lib.TIERS.join(", ")}. An event is ${EVENTS.join(", ")}.
--dry-run says what would run, and runs nothing. Everything after -- belongs to the command.`,
  options: { event: EVENTS, from: "value", to: "value", scope: lib.TIERS, cmd: "value", json: "flag", tier: lib.TIERS, task: "value", who: "value", again: "value", "dry-run": "flag", ci: "value", result: ["pass", "fail"], seconds: "number", run: "value", why: "value", every: "number" },
  commands: { policy: "event from to scope cmd json", run: "tier task who again dry-run --", record: "tier cmd result ci seconds task who", void: "run why", check: "tier cmd", since: "every", stats: "" },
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
const rows = () => readRuns(file);
// input names the exact files: the tree when it is clean, else a hash of the tree and what differs from it.
// Two runs with the same input tested the same files, which is how stats tells a repeat from a run after a change.
function state() {
  const tree = lib.git(["rev-parse", "HEAD^{tree}"], where);
  const status = lib.git(["status", "--porcelain", "--untracked-files=all"], where);
  let input = tree;
  if (status !== "") {
    const added = (lib.git(["ls-files", "-z", "--others", "--exclude-standard"], where) || "").split("\0").filter(Boolean)
      .map((f) => { try { const s = fs.statSync(path.join(where, f)); return `${f} ${s.size} ${s.mtimeMs}`; } catch { return f; } });
    input = `dirty:${crypto.createHash("sha256").update([tree, lib.git(["diff", "HEAD", "--binary"], where), ...added].join("\n")).digest("hex").slice(0, 16)}`;
  }
  return { tree, head: lib.git(["rev-parse", "--short=10", "HEAD"], where), dirty: status !== "", input };
}
// One argument is a whole shell command and runs as it is. Several are words the caller's shell already split,
// so a word with a space or a sign in it needs its quotes back.
const word = (w) => (/^[\w@%+=:,./\\-]+$/.test(w) ? w : process.platform === "win32" ? `"${w.replace(/"/g, '\\"')}"` : `'${w.replace(/'/g, "'\\''")}'`);
// The branch, the task, and the first and last commit that changed code on this branch. A squash merge later
// replaces those commits with one, so this row is then the only record of when the coding happened.
// The task is --task, else the one task file this branch adds or changes.
function context() {
  const head = lib.git(["rev-parse", "--abbrev-ref", "HEAD"], cwd);
  const out = { branch: head && head !== "HEAD" ? head : null, task: typeof o.task === "string" ? o.task : null, work: null };
  const project = lib.findProject(cwd);
  const trunk = project ? lib.trunkOf(cwd, project) : null;
  const base = trunk && out.branch !== trunk ? lib.git(["merge-base", "HEAD", trunk], cwd) : null;
  if (!base) return out;
  const taskDir = lib.docsMap(project).task.replace(/\\/g, "/").replace(/\/+$/, "");
  if (!out.task) {
    const z = (args) => (lib.git(args, cwd) || "").split("\0").filter(Boolean);
    const touched = [...z(["diff", "--name-only", "-z", base, "--", `:(top)${taskDir}`]), ...z(["ls-files", "-z", "--full-name", "--others", "--exclude-standard", "--", `:(top)${taskDir}`])];
    const tasks = [...new Set(touched.filter((f) => /\.md$/i.test(f) && !/readme\.md$/i.test(f) && path.posix.dirname(f) === taskDir).map((f) => path.posix.basename(f).replace(/\.md$/i, "")))];
    if (tasks.length === 1) out.task = tasks[0];
  }
  const dates = (paths) => (lib.git(["log", "--no-merges", "--format=%aI", `${base}..HEAD`, "--", ...paths], cwd) || "").split("\n").filter(Boolean).map((d) => new Date(d).toISOString()).sort();
  const all = dates([":(top)"]), code = dates([":(top)", `:(top,exclude)${taskDir}`]);
  if (all.length) out.work = { opened: all[0], first: code[0] || null, last: code.at(-1) || null, commits: code.length };
  return out;
}
function record(entry) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const at = new Date();
  const started = typeof entry.seconds === "number" ? new Date(at.getTime() - entry.seconds * 1000).toISOString() : null;
  fs.appendFileSync(file, JSON.stringify({ at: at.toISOString(), started, ...entry, ...context() }) + "\n");
}

if (command === "policy") {
  const d = decide({ cwd, event: o.event, from: o.from, to: o.to, scope: o.scope, cmd: o.cmd });
  console.log(o.json ? JSON.stringify(d, null, 2) : explain(d));
} else if (command === "run") {
  // --again takes a failed run by its id, so its words, quotes and folder come from the record and not from a shell.
  const again = o.again === undefined ? null : rows().find((x) => x.result === "fail" && !x.ci && runId(x) === o.again) || lib.fail(`There is no failed run ${o.again} here to run again. Its id is on the "open failure" line of policy.`);
  const t = again ? again.tier : o.tier;
  const project = lib.findProject(cwd);
  const own = project?.tests?.[t];
  if (!again && !o.rest.length && (!own || hasBlank(own))) lib.fail(own ? `The recorded ${t} command has a blank to fill in: ${own}\nPut the whole command after --.` : `No ${t} command is recorded. Put it after --, such as: test-runs.mjs run --tier ${t} -- "npm test"`);
  // The recorded command runs at the top of the repository, and one you give runs where you are.
  const at = again ? path.join(where, again.cwd || ".") : o.rest.length ? cwd : where;
  const cmd = again ? again.cmd : !o.rest.length ? own : o.rest.length === 1 ? o.rest[0] : o.rest.map(word).join(" ");
  if (o["dry-run"]) {
    console.log(`DRY RUN: nothing ran and nothing was recorded.\ncommand: ${cmd}\ntier:    ${t}\nfolder:  ${at}`);
    console.log(`not checked: the files, the environment${project?.testEnv?.length ? ` (not run: ${project.testEnv.join(", ")})` : ""}, and whether an earlier or a running test already answers this. policy says what is needed.`);
    process.exit(0);
  }
  const before = state();
  const env = environment(where, project);
  const start = Date.now(), started = new Date(start).toISOString();
  const r = spawnSync(cmd, { cwd: at, shell: true, stdio: "inherit" });
  const seconds = Math.round((Date.now() - start) / 100) / 10;
  const result = r.status === 0 ? "pass" : "fail";
  const after = state();
  const steady = after.input === before.input && after.head === before.head;
  record({ started, tier: t, cmd, cwd: folderOf(at), ...before, steady, result, seconds, who: typeof o.who === "string" ? o.who : null, env });
  console.log(`\n${result.toUpperCase()} ${t} in ${seconds}s at ${before.head}${before.dirty ? " (dirty tree, not reusable)" : steady ? "" : " (files changed during the run, not reusable)"}: ${cmd}`);
  if (!steady && !before.dirty) console.log(`Changed since it started: ${(lib.git(["status", "--porcelain"], where) || `HEAD moved to ${after.head}`).split("\n").slice(0, 5).map((l) => l.trim()).join(", ")}`);
  process.exit(r.status ?? 1);
} else if (command === "record") {
  const t = o.tier;
  // A CI job ran the commit, in a place of its own, whatever this checkout and this machine hold.
  const ci = typeof o.ci === "string", s = state();
  record({ tier: t, cmd: o.cmd, ...s, ...(ci ? { dirty: false, input: s.tree } : { cwd: folderOf(cwd), env: environment(where, lib.findProject(cwd)) }), result: o.result, seconds: Number(o.seconds) || null, who: typeof o.who === "string" ? o.who : null, ...(ci && { ci: o.ci }) });
  if (!ci && s.dirty) console.log("The tree has uncommitted changes, so this says nothing about the commit.");
  console.log(`recorded ${o.result} ${t}${o.result === "pass" ? ". It is a note: only a pass from test-runs.mjs run is reused" : ""}`);
} else if (command === "void") {
  // Sets one failure aside, for a run that failed for a reason outside the code. It adds a line and changes none.
  const failed = rows().find((x) => x.result === "fail" && runId(x) === o.run);
  if (!failed) lib.fail(`There is no failed run ${o.run} here. --run takes the id that policy prints on an "open failure" line.`);
  if (rows().some((x) => x.kind === "void" && x.voids === o.run)) lib.fail(`${o.run} is already set aside.`);
  // An agent's shell has no terminal, and says whose shell it is. This keeps an honest agent from deciding for the operator.
  const agent = ["CLAUDECODE", "CODEX_SANDBOX", "CURSOR_AGENT", "GEMINI_CLI"].some((k) => process.env[k]);
  if (agent || !process.stdin.isTTY || !process.stdout.isTTY) lib.fail(`Only the operator sets a failure aside. Nothing was recorded. Give them the reason and this line, to run in a terminal of their own:\n  ${TEST_RUNS} void --run ${o.run} --dir "${where}" --why "${o.why.replace(/["`$]/g, "'").replace(/\s+/g, " ")}"`);
  console.log(`${failed.tier}  ${failed.cmd}\nfailed at ${failed.at} on ${failed.head}. Reason to set it aside: ${o.why}\nIt will not count as a pass. Type ${o.run} to go on:`);
  const typed = Buffer.alloc(100);
  if (typed.toString("utf8", 0, fs.readSync(0, typed)).trim() !== o.run) lib.fail("Not confirmed. Nothing was recorded.");
  fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), kind: "void", voids: o.run, why: o.why.trim(), by: "operator" }) + "\n");
  console.log(`set aside ${o.run}`);
} else if (command === "check") {
  const t = o.tier;
  const now = state();
  if (now.dirty) { console.log("MISS: the tree has uncommitted changes, so no recorded run describes it."); process.exit(1); }
  const project = lib.findProject(cwd);
  const own = project?.tests?.full;
  if (t === "full" && typeof o.cmd === "string" && (o.cmd !== own || folderOf(cwd) !== ".")) lib.fail(`full is always the recorded command at the top of the repository, ${own || "and none is recorded"}. Nothing here says whether this passed: ${o.cmd}${folderOf(cwd) === "." ? "" : ` in ${folderOf(cwd)}`}. Leave out --cmd, or check it as focused or affected.`);
  const { hit, why, failures } = judge({ rows: rows(), tree: now.tree, tier: t, project, cmd: typeof o.cmd === "string" ? o.cmd : null, cwd: folderOf(cwd), env: environment(where, project) });
  if (!hit) { console.log(`MISS: ${why}.`); process.exit(1); }
  const red = failures.filter((f) => f.blocks);
  if (red.length) { console.log(`MISS: ${hit.tier} passed at ${hit.at}, but ${red.map((f) => f.cmd).join(" and ")} failed on the same files. Run only what failed, then check again:\n${red.map((f) => `  ${rerun(where, project, f)}`).join("\n")}`); process.exit(1); }
  console.log(`HIT: ${hit.tier} passed at ${hit.at} on head ${hit.head} in ${hit.seconds ?? "?"}s: ${hit.cmd}`);
  for (const f of failures) if (f.state === "open") console.log(`still red: ${f.cmd} (${f.tier}, failed at ${f.at}). This answer does not cover it.`);
} else if (command === "since") {
  // What landed on this branch since the nearest full pass, which is what an integration check has to cover.
  const project = lib.findProject(cwd);
  const ref = (name) => [`refs/remotes/origin/${name}`, `refs/heads/${name}`].find((r) => lib.git(["rev-parse", "--verify", "-q", r], cwd) !== null);
  const landedSince = (from) => (lib.git(["log", "--first-parent", "--format=%h%x09%s", `${from}..HEAD`], cwd) || "").split("\n").filter(Boolean).map((l) => l.split("\t"));
  // Only a pass that policy would trust, whatever the tools were then: the question here is what landed after it.
  const all = rows();
  const trusted = (x) => { const { hit, failures } = judge({ rows: all, tree: x.tree, tier: "full", project, env: null }); return hit && !failures.some((f) => f.blocks) ? hit : null; };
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
  for (const x of rows().filter((x) => typeof x.seconds === "number")) (groups.get(`${x.tier}\t${x.cmd}`) || groups.set(`${x.tier}\t${x.cmd}`, []).get(`${x.tier}\t${x.cmd}`)).push(x.seconds);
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
    const reason = !past.length ? "first run of its command" : !same ? "again, on other files" : same.result === "fail" ? "again on the same files, after a fail" : JSON.stringify(same.env) !== JSON.stringify(x.env) ? "again on the same files, in another environment" : "again on the same files, after a pass";
    before.set(key, [...past, x]);
    const sum = why.get(reason) || { runs: 0, seconds: 0 };
    why.set(reason, { runs: sum.runs + 1, seconds: sum.seconds + (x.seconds || 0) });
  }
  if (why.size) console.log("why they ran:");
  for (const [reason, { runs, seconds }] of [...why].sort((a, b) => b[1].runs - a[1].runs)) console.log(`  ${String(runs).padStart(4)}  ${Math.round(seconds)}s  ${reason}`);
}
