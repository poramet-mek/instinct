// The numbers of metrics.mjs from records made by hand, so that each expected value can be worked out by reading.
// (n) in the name of a test is the case of the acceptance list in docs/task/evidence-observability.md.
// Run: node --test skills/instinct/scripts/project/metrics.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { measure, median, METRICS, p90, shown, text, union } from "./metrics.mjs";

const now = new Date("2026-06-15T12:00:00Z"), at = (min) => new Date(now - min * 60000).toISOString();
const work = (o = {}) => ({ project: "p", task: null, stage: "done", ended: at(60), updated: at(60), minutes: null, reopened: false, entries: [{}], commits: [], runs: [], artifacts: [], approval: "none", verification: "REPORTED", status: "REPORTED", ...o });
let n = 0;
const ran = (min, o = {}) => ({ exec: `e${++n}`, tier: "full", cmd: "t", cwd: ".", input: `i${n}`, env: "E", at: at(min), started: at(min + 1), seconds: 60, result: "pass", ...o });
const of = ({ works = [], runs = [], shared = [], cleanups = [], notes = [] } = {}) => {
  const d = measure({ projects: [{ name: "p", works, repos: [{ runs, shared, cleanups }] }] }, { rows: notes }, { now });
  return Object.assign((id) => d.metrics.find((m) => m.id === id), { d });
};

test("the middle, nine of ten, and time on the clock", () => {
  assert.equal(median([]), null);
  assert.equal(median([5, 1, 3]), 3);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(p90([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]), 9);
  assert.equal(union([[0, 10], [5, 12], [20, 25], [21, 22], [30, 30]]), 17);
});

test("(31) without enough records a number is unknown and never 0", () => {
  const none = of();
  for (const m of none.d.metrics) { assert.equal(m.value, null, m.id); assert.match(shown(m), /N\/A|insufficient data/); }
  assert.doesNotMatch(text(none.d), /\bNaN\b|undefined/);
  const two = of({ works: [work({ minutes: 10 }), work({ minutes: 20 })] });
  assert.equal(two("duration").value, null);
  assert.deepEqual([two("duration").num, two("duration").den, two("duration").need], [2, 2, 3]);
  const nine = of({ works: Array.from({ length: 9 }, (_, i) => work({ minutes: i + 1 })) });
  assert.equal(nine("duration").value, 5);
  assert.equal(nine("duration90").value, null);
  // What nothing records stays unknown, however much there is.
  for (const id of ["agent", "rework", "waiting", "person"]) assert.deepEqual([nine(id).value, nine(id).never], [null, true], id);
  // Runs without any answer of policy on record: a build that keeps none may have been at work.
  const old = of({ runs: [ran(10)] });
  assert.deepEqual([old("reused").value, old("prevented").value, old("shared").value], [null, null, 0]);
  const asked = of({ runs: [ran(10)], notes: [{ kind: "policy", decision: "run", project: "p", at: at(5) }] });
  assert.deepEqual([asked("reused").value, asked("prevented").value], [0, 0]);
  assert.equal(nine.d.target.proven, null);
  assert.equal(nine.d.target.ready, false);
});

test("(30) a shared result and a reused one are never counted twice, and what the runner costs is taken off", () => {
  const run = ran(100, { over: 2 }), other = ran(90, { over: 1, seconds: 30 });
  const d = of({
    runs: [run, other],
    shared: [{ of: run.exec, at: at(99), spared: 60, session: "a" }, { of: run.exec, at: at(99), spared: 60, session: "b" }],
    notes: [
      { decision: "reuse", run: run.exec, project: "p", at: at(98), session: "a", spared: 60 }, // the same session was already given it
      { decision: "reuse", run: other.exec, project: "p", at: at(80), session: "a", spared: 30 },
      { decision: "reuse", run: other.exec, project: "p", at: at(70), session: "a", spared: 30 }, // asked twice
      { decision: "run", run: null, project: "p", at: at(60) },
      { decision: "reuse", run: "x", project: "another", at: at(60), spared: 999 },
    ],
  });
  assert.equal(d("runs").value, 2);
  assert.equal(d("shared").value, 2);
  assert.equal(d("reused").value, 2);
  assert.equal(d("prevented").value, 3, "two shared, and one reused that no shared result counts");
  assert.equal(d("saved").value, 60 + 60 + 30 - 3);
  for (const id of ["prevented", "saved", "person"]) assert.equal(METRICS[id][2], "estimated", id);
  assert.equal(of({ runs: [run] })("saved").value, null, "nothing was spared, so nothing can be said");
});

test("two runs at once count twice for the machine and once on the clock", () => {
  const d = of({ runs: [ran(10), ran(10)] });
  assert.equal(d("machine").value, 120);
  assert.equal(d("clock").value, 60);
});

test("runs that were stopped are neither a pass nor a failure, and older ones are left out", () => {
  const d = of({ runs: [ran(60 * 24 * 40), ran(50, { result: "timeout" }), ran(40, { result: "cancelled" }), ran(30, { result: "interrupted" }), ran(20, { input: "same" }), ran(15, { input: "same" }), ran(5, { result: "fail" })], cleanups: [{ at: at(50), state: "done" }, { at: at(40), state: "unknown" }] });
  assert.deepEqual(["runs", "timeouts", "cancelled", "interrupted", "retries", "regressions", "cleaned"].map((id) => d(id).value), [6, 1, 1, 1, 1, 2, 50]);
  assert.deepEqual(d("cleaned").parts, { done: 1, partial: 0, unknown: 1 });
});

test("a percentage names both of its parts", () => {
  const c = [{}], pass = { seen: true, result: "pass", link: "declared", cmd: "t", at: at(70) };
  const d = of({ works: [
    work(), work({ commits: c }), work({ commits: c, runs: [pass], verification: "VERIFIED", status: "VERIFIED", task: "a" }),
    work({ runs: [{ ...pass, result: "fail", at: at(90) }, pass], verification: "VERIFIED", status: "PENDING OWNER REVIEW", approval: "waiting" }),
    work({ stage: "active", verification: "UNVERIFIED" }), work({ verification: "STALE", artifacts: [{ state: "missing" }], reopened: true, task: "b" }),
  ] });
  const part = (id) => [d(id).num, d(id).den, d(id).value];
  assert.deepEqual(part("coverage"), [3, 5, 60]);
  assert.deepEqual(part("verified"), [2, 5, 40]);
  assert.deepEqual(part("bare"), [2, 5, 2]);
  assert.deepEqual(part("first"), [1, 2, 50]);
  assert.deepEqual(part("caught"), [1, 2, 1]);
  assert.deepEqual(part("stale"), [1, 3, 33.3]);
  assert.deepEqual(part("redo"), [1, 2, 50]);
  assert.deepEqual(part("owner"), [1, 6, 1]);
});

test("what shows the state before the work counts for no number about the work", () => {
  const before = { seen: true, before: true, result: "pass", link: "before", cmd: "t", at: at(80) }, pass = { seen: true, result: "pass", link: "declared", cmd: "t", at: at(70) };
  const d = of({ works: [work({ runs: [before] }), work({ artifacts: [{ state: "intact", before: true }] }), work({ runs: [{ ...before, result: "fail" }, pass], verification: "VERIFIED" })] });
  const part = (id) => [d(id).num, d(id).den];
  assert.deepEqual([part("coverage"), part("bare"), part("first"), part("failed"), part("caught")], [[1, 3], [2, 3], [1, 1], [0, 1], [0, 1]]);
});

test("files that cannot be read, a word of the owner and a check of many works each count as what they are", () => {
  const pass = { seen: true, result: "pass", link: "declared", cmd: "t", at: at(70), id: "one" }, c = [{}];
  const d = of({ works: [
    work({ commits: c, runs: [pass], verification: "VERIFIED" }), work({ commits: c, runs: [pass], verification: "VERIFIED" }), work({ commits: c, runs: [pass], verification: "UNVERIFIED" }), work({ commits: c, runs: [pass], verification: "STALE" }),
    work({ commits: c, runs: [pass], verification: "FAILED", approval: "rejected", why: [{ code: "rejected" }] }), work({ commits: c, runs: [{ ...pass, result: "fail" }], verification: "FAILED", approval: "rejected", why: [{ code: "red" }, { code: "rejected" }] }),
  ] });
  const part = (id) => [d(id).num, d(id).den];
  assert.deepEqual([part("verified"), part("stale"), part("failed"), part("first")], [[2, 6], [1, 3], [1, 6], [5, 6]]);
});

test("two projects, a copied record and several sessions keep their results apart", () => {
  const run = ran(100), twin = { ...run, result: "fail" }, day = (h, o) => ({ of: run.exec, at: at(h * 60), spared: 60, ...o });
  const many = (projects, rows = []) => { const m = measure({ projects }, { rows }, { now }).metrics; return (id) => m.find((x) => x.id === id).value; };
  const p = (name, runs, shared = []) => ({ name, works: [], repos: [{ runs, shared, cleanups: [] }] });
  assert.equal(many([p("a", [run]), p("b", [structuredClone(run)])])("runs"), 1, "the same line in a copied folder");
  assert.equal(many([p("a", [run]), p("b", [twin])])("runs"), 2, "only the number is the same");
  const reuse = (project, o = {}) => ({ kind: "policy", decision: "reuse", project, run: run.exec, at: at(60), spared: 60, ...o });
  // One session was given the result by sharing in a, and asked again there. In b the same number is another run.
  const both = many([p("a", [run], [day(1, { session: "s" })]), p("b", [twin])], [reuse("a", { session: "s" }), reuse("b", { session: "s" })]);
  assert.deepEqual([both("shared"), both("reused"), both("prevented")], [1, 2, 2]);
  const none = many([p("a", [run])], [reuse("a"), reuse("a", { at: at(61) }), reuse("a", { at: at(60 * 24) }), reuse("a", { session: "x" }), reuse("a", { session: "y" })]);
  assert.equal(none("reused"), 4, "no session: once for each day. Two sessions of one day: twice");
});

test("every number says what it is, where it is from and what it cannot say, in both languages", () => {
  for (const [id, [group, , how, name, means, limit, source]] of Object.entries(METRICS)) {
    assert.ok(["task", "runner", "quality"].includes(group) && ["measured", "estimated"].includes(how), id);
    for (const pair of [name, means, source]) assert.ok(pair.length === 2 && pair.every(Boolean), id);
    assert.equal(Boolean(limit[0]), Boolean(limit[1]), id);
  }
});
