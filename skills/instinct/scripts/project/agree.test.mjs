// The evidence of the work and the policy of the runner read the same record. They answer different questions, and they may
// never tell two stories: what one of them calls a failure on these files, the other one never calls proven.
// Each case is a list of runs in the order in which they happened, for work with a commit and for work without one.
// Run: node --test skills/instinct/scripts/project/agree.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { inspect } from "./evidence.mjs";
import { findProject } from "./lib.mjs";
import { measure } from "./metrics.mjs";
import { environment, judge, runId } from "./policy.mjs";
import { readLog } from "./run-log.mjs";
import { env, git, HOME, log, put, repo } from "./testkit.mjs";

const at = (s) => new Date(Date.UTC(2026, 0, 5, 9, 0, s)).toISOString(), hex = (n) => (n + 256).toString(16).padStart(16, "0");
const CMD = { one: "node one.mjs", two: "node two.mjs", full: "node all.mjs" }, OS = environment(HOME, null);

// A repository with work in its newest commit. old: the files before it. now: the files with it.
function place(name) {
  const r = repo(name, "--mode", "ask", "--test", `full=${CMD.full}`), old = git(r, "rev-parse", "HEAD^{tree}");
  put(r, "f.txt", "1\n"); git(r, "add", "-A"); git(r, "commit", "-q", "-m", "work");
  fs.mkdirSync(path.dirname(log(r)), { recursive: true });
  return { r, name, old, now: git(r, "rev-parse", "HEAD^{tree}"), commit: git(r, "rev-parse", "HEAD"), project: findProject(r, env) };
}
// An event is "[who:]result[@old][#two][!more]". who: own, given as evidence (the default), before, given as the state before,
// task, a run for the task that nobody named, other, a run of somebody else. cut: its line is cut. void: the owner set it aside.
function play(p, events, { gap = 10, work = "feature" } = {}) {
  const parts = [], given = [];
  let size = 0;
  const line = (s) => { parts.push(s); size += Buffer.byteLength(s) + 1; };
  const all = events.map((event, i) => {
    const marks = event.split(":"), spec = marks.pop(), [, result, tree, cmd, more] = spec.match(/^(\w+?)(@old)?(#two)?(!\w+)?$/);
    const x = { exec: hex(i), at: at(i * gap + (gap ? 5 : 0)), started: at(i * gap), tree: tree ? p.old : p.now, tier: more === "!full" ? "full" : "focused", cmd: more === "!full" ? CMD.full : cmd ? CMD.two : CMD.one, cwd: more === "!folder" ? "sub" : ".", dirty: more === "!dirty", input: tree ? p.old : p.now, proof: "content", env: more === "!system" ? { ...OS, os: "another" } : OS, steady: more !== "!unsteady", result, seconds: 5, branch: "main", task: marks.includes("task") ? "named" : null, log: size };
    const s = JSON.stringify(x);
    line(marks.includes("cut") ? s.slice(0, 12 + ((i * 37) % (s.length - 14))) : s);
    if (marks.includes("void")) line(JSON.stringify({ kind: "void", at: x.at, voids: runId(x), why: "w" }));
    if (!marks.includes("other") && !marks.includes("task")) given.push({ type: "run", run: x.exec, ...(marks.includes("before") && { before: true }) });
    return { ...x, marks };
  });
  fs.writeFileSync(log(p.r), `${parts.join("\n")}\n`);
  const entry = (task, proof) => JSON.stringify({ id: `e${task}`, ts: at(3000), project: p.name, group: "g", kind: "done", task, text: task, work, proof });
  put(HOME, `worklog/g/${p.name}/2026-01.jsonl`, `${entry("named", [{ type: "commit", commit: p.commit }, ...given])}\n${entry("bare", all.some((x) => x.marks.includes("task")) ? [...given, ...all.filter((x) => x.marks.includes("task")).map((x) => ({ type: "run", run: x.exec }))] : given)}\n`);
  const got = inspect(p.project, env), w = Object.fromEntries(got.works.map((x) => [x.task, x]));
  const { hit, failures } = judge({ log: readLog(log(p.r)), tree: p.now, tier: "focused", project: p.project, cmd: CMD.one, env: OS });
  return { all, named: w.named.status, bare: w.bare.status, why: { named: w.named.why, bare: w.bare.why }, works: got, policy: hit && !failures.some((f) => f.blocks) ? "reuse" : "run" };
}

const V = "VERIFIED", F = "FAILED", R = "REPORTED", U = "UNVERIFIED";
test("before and after, with a commit and without one: a failure on these files counts whatever it is called", () => {
  const p = place("matrix"), cases = [
    // events, with a commit, without one, what policy says about the first check
    [["pass"], V, V, "reuse"], [["fail"], F, F, "run"], [["timeout"], F, F, "run"], [["interrupted"], R, R, "run"],
    [["pass", "before:fail"], F, F, "run"], [["pass", "before:timeout"], F, F, "run"], [["pass", "before:interrupted"], V, V, "reuse"],
    [["before:fail@old", "pass"], V, V, "reuse"], [["before:timeout@old", "pass"], V, V, "reuse"], [["before:fail", "pass"], V, V, "reuse"],
    [["pass", "before:fail", "pass"], V, V, "reuse"], [["pass", "before:fail", "other:pass"], F, F, "reuse"],
    [["before:pass"], R, R, "reuse"], [["before:pass", "fail"], F, F, "run"], [["before:pass", "timeout"], F, F, "run"], [["before:fail", "before:pass"], F, F, "reuse"],
    [["before:fail"], F, F, "run"], [["before:fail@old"], R, R, "run"], [["before:fail@old", "interrupted"], R, R, "run"], [["before:fail", "before:fail@old"], F, F, "run"],
    [["pass", "before:fail@old"], V, V, "reuse"], [["pass", "other:fail@old"], V, V, "reuse"],
    [["pass", "before:fail#two"], F, F, "reuse"], [["pass", "other:fail#two"], V, V, "reuse"], [["pass", "other:fail!folder"], V, V, "reuse"],
    [["pass", "other:fail"], F, F, "run"], [["pass", "other:timeout"], F, F, "run"], [["pass", "other:fail", "other:pass"], V, V, "reuse"], [["pass", "task:fail"], F, F, "run"],
    [["pass", "other:fail!full"], F, F, "reuse"], [["pass", "other:fail!full", "other:pass!full"], V, V, "reuse"],
    [["pass", "before:fail!unsteady"], F, F, "run"], [["pass", "before:fail!dirty"], V, V, "reuse"],
    [["before:fail!system", "pass"], F, F, null], [["pass", "void:before:fail"], V, V, "reuse"], [["pass", "void:other:fail"], V, V, "reuse"], [["void:pass"], R, R, "run"], [["fail", "void:pass"], F, F, "run"],
    [["pass", "cut:fail"], U, U, "run"], [["pass", "cut:before:fail"], U, U, "run"], [["pass", "cut:other:timeout"], U, U, "run"], [["pass", "cut:fail", "pass"], V, V, "reuse"], [["cut:fail", "pass"], V, V, "reuse"], [["cut:pass"], R, R, "run"],
    [["pass", "cut:fail", "before:pass"], U, U, "reuse"], [["pass", "cut:fail", "other:fail"], F, F, "run"],
  ];
  for (const [events, named, bare, policy] of cases) {
    const g = play(p, events), what = `${events.join(", ")}: ${JSON.stringify(g.why)}`;
    assert.deepEqual([g.named, g.bare], [named, bare], what);
    if (policy) assert.equal(g.policy, policy, what);
  }
  // Everything in one and the same moment: the order of the record decides.
  assert.deepEqual(((g) => [g.named, g.bare, g.policy])(play(p, ["pass", "before:fail"], { gap: 0 })), [F, F, "run"]);
  assert.deepEqual(((g) => [g.named, g.bare, g.policy])(play(p, ["before:fail", "pass"], { gap: 0 })), [V, V, "reuse"]);
  // The numbers go by the same judgement.
  const m = (events) => { const { works } = play(p, events); return measure({ projects: [{ name: p.name, ...works }] }, { rows: [] }, { days: 36500, now: new Date() }).metrics.find((x) => x.id === "verified").num; };
  assert.deepEqual([m(["pass"]), m(["before:pass"]), m(["pass", "before:fail"]), m(["pass", "cut:fail"])], [2, 0, 0, 0]);
});

test("the word of the owner takes no failure back, and none that may be lost", () => {
  const p = place("owner"), file = path.join(HOME, "evidence/g/owner.jsonl");
  const decide = (w, verdict, n) => `${JSON.stringify({ id: `a${n}`, at: at(4000 + n), for: w.for, type: "approval", source: "operator", verdict, basis: w.basis, why: "w" })}\n`;
  const look = (events, lines) => { fs.rmSync(file, { force: true }); play(p, events, { work: "ui" }); const first = inspect(p.project, env).works.find((x) => x.task === "named"); put(path.dirname(file), "owner.jsonl", lines(first)); const w = inspect(p.project, env).works.find((x) => x.task === "named"); return [w.status, w.approval, w.why.map((x) => x.code)]; };
  const yes = (w) => decide(w, "accept", 1);
  const is = (got, status, approval, code) => { assert.deepEqual(got.slice(0, 2), [status, approval], JSON.stringify(got)); if (code) assert.ok(got[2].includes(code), JSON.stringify(got)); };
  is(look([], yes), V, "accepted", "accepted");
  is(look(["fail"], yes), F, "accepted", "red");
  is(look(["pass", "other:timeout"], yes), F, "accepted", "red");
  is(look(["cut:fail"], yes), R, "accepted", "run-missing");
  is(look(["pass", "cut:fail"], yes), U, "accepted", "runs-damaged");
  is(look(["pass"], (w) => decide(w, "reject", 1)), F, "rejected");
  is(look([], (w) => yes(w).replace(w.basis, "of-another-state")), R, "outdated", "decision-old");
  // The line after it is damaged, and may be the owner who took it back.
  for (const cut of [2, 40, 90]) is(look([], (w) => `${yes(w)}${decide(w, "reject", 2).slice(0, cut)}\n`), R, "outdated", "decision-damaged");
  is(look([], (w) => `${yes(w)}${decide(w, "reject", 2).replace('"reject"', "7")}`), R, "outdated", "decision-damaged");
  is(look([], (w) => `${yes(w)}{"id":\n${decide(w, "accept", 3)}`), V, "accepted");
  is(look([], (w) => `${decide(w, "reject", 1)}{"id":\n`), F, "rejected");
  fs.rmSync(file);
});

test("more than one commit, another worktree and another branch", () => {
  const p = place("trees"), wt = path.join(path.dirname(p.r), "trees side");
  git(p.r, "worktree", "add", "-q", "-b", "side", wt);
  put(wt, "g.txt", "1\n"); git(wt, "add", "-A"); git(wt, "commit", "-q", "-m", "side");
  const side = { ...p, old: p.now, now: git(wt, "rev-parse", "HEAD^{tree}"), commit: git(wt, "rev-parse", "HEAD") };
  // The files of the first commit are in both trees. A failure on the branch is about the branch, and not about main.
  assert.deepEqual(((g) => [g.named, g.policy])(play(side, ["pass", "before:fail"])), [F, "run"]);
  assert.deepEqual(((g) => [g.named, g.policy])(play(side, ["pass", "other:fail@old"])), [V, "reuse"]);
  git(p.r, "merge", "-q", "--ff-only", "side");
  put(p.r, "f.txt", "2\n"); git(p.r, "commit", "-qam", "again");
  const next = { ...p, now: git(p.r, "rev-parse", "HEAD^{tree}") };
  assert.equal(play(next, ["pass@old", "before:fail"]).bare, "STALE", "the pass saw the files of before");
  const both = { ...next, commit: git(p.r, "rev-parse", "HEAD") };
  assert.deepEqual(((g) => [g.named, g.bare])(play(both, ["before:fail@old", "pass"])), [V, V]);
  assert.deepEqual(((g) => [g.named, g.bare])(play(both, ["pass", "before:fail"])), [F, F]);
  // The files of the work are as they were, and the same check fails now that something else changed: said, and not judged.
  put(p.r, "h.txt", "1\n"); git(p.r, "add", "-A"); git(p.r, "commit", "-q", "-m", "else");
  const later = { ...both, old: both.now, now: git(p.r, "rev-parse", "HEAD^{tree}") }, told = (events) => { const g = play(later, events); return [g.named, g.why.named.some((x) => x.code === "full-red-later"), g.policy]; };
  assert.deepEqual([told(["pass@old"]), told(["pass@old", "other:fail"]), told(["pass@old", "other:fail", "other:pass"]), told(["pass@old", "other:fail#two"])], [[V, false, "run"], [V, true, "run"], [V, false, "reuse"], [V, false, "run"]]);
});

test("whatever happens in whatever order: nothing is proven that a later failure took back", () => {
  const p = place("any");
  let seed = 20260105;
  const pick = (xs) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return xs[(seed >>> 8) % xs.length]; };
  const count = { [V]: 0, [F]: 0, [R]: 0, [U]: 0 };
  for (let n = 0; n < 45; n++) {
    const events = Array.from({ length: 2 + (n % 5) }, () => `${pick(["", "", "", "cut:", "void:"])}${pick(["", "", "before:", "other:", "task:"])}${pick(["pass", "pass", "pass", "fail", "timeout", "interrupted"])}${pick(["", "", "@old"])}${pick(["", "", "#two"])}`);
    const g = play(p, events), what = `${events.join(", ")}: ${g.named} ${g.bare} ${g.policy} ${JSON.stringify(g.why)}`;
    // What truly happened, which no part of the program knows: a check stands when its last real result here is a pass that the work may use.
    const stands = (cmd) => { const real = g.all.filter((x) => x.tree === p.now && x.cmd === cmd && x.result !== "interrupted" && !x.marks.includes("void")), i = real.findLastIndex((x) => x.result === "pass" && !x.marks.includes("before") && !x.marks.includes("other") && !x.marks.includes("cut")); return i >= 0 && real.slice(i + 1).every((x) => x.result === "pass"); };
    for (const k of ["named", "bare"]) { count[g[k]]++; if (g[k] === V) assert.ok(stands(CMD.one) || stands(CMD.two), `${k}, ${what}`); }
    assert.ok(!([g.named, g.bare].includes(V) && [g.named, g.bare].includes(F)) || events.some((e) => e.includes("@old")), `one story, ${what}`);
    const one = g.all.filter((x) => x.tree === p.now && x.cmd === CMD.one && x.result !== "interrupted" && !x.marks.includes("void"));
    if (g.policy === "reuse") assert.equal(one.at(-1)?.result ?? "pass", "pass", `reuse, ${what}`);
    // A new pass of each check settles whatever was there.
    const after = play(p, [...events, "pass", "pass#two"]);
    assert.deepEqual([after.named, after.bare, after.policy], [V, V, "reuse"], `tested again, ${what}`);
  }
  for (const s of [V, F, R, U]) assert.ok(count[s] > 3, `the cases reach every answer: ${JSON.stringify(count)}`);
});
