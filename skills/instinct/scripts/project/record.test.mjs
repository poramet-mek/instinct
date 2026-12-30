// The record of the tests may be cut, damaged, written twice or out of order. Whatever happens to it, no earlier pass stands
// in for a result that may be lost, and a new run settles it. Most cases need no process: they cut a line at every byte.
// Run: node --test skills/instinct/scripts/project/record.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { failuresOn, judge, mends, runId } from "./policy.mjs";
import { adopt, append, beginning, inOrder, lostAfter, publish, readLog, recover } from "./run-log.mjs";
import { git, HOME, lines, log, policy, put, repo, run, start, suite, tmp, until } from "./testkit.mjs";

const WIN = process.platform === "win32", CMD = "npm test -- ชื่อไทย", TREE = "a".repeat(40), OTHER = "b".repeat(40), env = { os: "x" };
const T = (s) => new Date(Date.UTC(2026, 0, 5, 9, 0, s)).toISOString();
const id = (n) => n.toString(16).padStart(16, "0");
// A row as the runner writes it now, and as versions before wrote it: with its times first and its name far behind.
const now = (n, result, more) => ({ exec: id(n), at: T(n * 10 + 5), started: T(n * 10), tree: TREE, tier: "full", cmd: CMD, cwd: ".", head: "abc", dirty: false, input: more?.tree ?? TREE, proof: "content", env, steady: true, result, seconds: 5, ...more });
const then = (n, result, more) => { const { exec, at, started, tier, cmd, cwd, tree, ...rest } = now(n, result, more); return { at, started, tier, cmd, cwd, tree, head: rest.head, dirty: rest.dirty, input: rest.input, proof: rest.proof, env: rest.env, exec, ...rest }; };
const dir = path.join(tmp, "record"), file = path.join(dir, "test-runs.jsonl"), done = path.join(dir, "done");
const bytes = (x) => (Buffer.isBuffer(x) ? x : Buffer.from(typeof x === "string" ? x : JSON.stringify(x)));
// Writes these lines and reads them. A run that says "log: true" began when all lines before it were there.
function record(parts, { end = "\n", eol = "\n" } = {}) {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(done, { recursive: true });
  const all = []; let size = 0;
  const more = (b) => { all.push(b); size += b.length; };
  parts.forEach((p, i) => { more(bytes(p?.log === true ? { ...p, log: size } : p)); more(Buffer.from(i < parts.length - 1 ? eol : end)); });
  fs.writeFileSync(file, Buffer.concat(all));
  return readLog(file);
}
const ask = (l, more) => { const { hit, failures, why } = judge({ log: l, tree: TREE, tier: "full", project: { tests: { full: CMD } }, env, ...more }); return { hit: hit && !failures.some((f) => f.blocks) ? hit : null, why }; };
const hit = (l, more) => ask(l, more).hit?.exec || null;

test("a failure cut at any byte takes the pass before it back, and a new run settles it", () => {
  for (const [name, shape] of [["now", now], ["then", then]]) for (const result of ["fail", "timeout"]) {
    const whole = bytes(shape(2, result));
    assert.equal(hit(record([shape(1, "pass"), whole])), null, "the failure itself");
    for (let k = 1; k < whole.length; k++) {
      const cut = whole.subarray(0, k), at = `${name}, ${result}, cut at ${k} of ${whole.length}: ${cut.toString().slice(-30)}`;
      const l = record([shape(1, "pass"), cut]);
      assert.equal(hit(l), null, at);
      assert.match(ask(l).why, /line 2 cannot be read/, at);
      assert.equal(hit(record([shape(1, "pass"), cut], { end: "" })), null, `${at}, being written`);
      assert.equal(hit(record([shape(1, "pass"), cut, now(3, "pass", { log: true })])), id(3), `${at}, tested again`);
    }
  }
});

test("a cut line is the one that was written again only when it names the run", () => {
  for (const shape of [now, then]) for (const result of ["pass", "fail"]) {
    const row = shape(2, result), whole = bytes(row), named = whole.indexOf(`"exec":"${id(2)}"`) + `"exec":"${id(2)}"`.length;
    for (let k = 1; k < whole.length; k++) {
      const l = record([shape(1, "pass"), whole.subarray(0, k), row]);
      assert.equal(l.rows.length, 2, "one run, one result");
      assert.equal(l.damage.length, k < named ? 1 : 0, `cut at ${k}, the name ends at ${named}`);
      if (result === "fail") assert.equal(hit(l), null);
      else if (k >= named) assert.equal(hit(l), id(2));
    }
  }
  // It begins like one line, like all of them, or like one of another run that started and ended in the same moment.
  for (const text of ['{"at"', '{"exec":"', `{"at":"${T(15)}","started":"${T(10)}","tier":"full"`, JSON.stringify(then(1, "pass")).slice(0, 80)]) assert.equal(hit(record([then(1, "pass"), then(0, "fail", { tree: OTHER }), text])), null, text);
  // The name alone is not enough when the two do not say the same.
  assert.equal(hit(record([now(1, "pass"), JSON.stringify(now(1, "fail")).slice(0, -1)])), null, "the cut line says that it failed");
  assert.equal(hit(record([now(1, "pass"), JSON.stringify(now(2, "fail")).slice(0, 60), now(2, "interrupted")])), null, "interrupted is no result, so the cut one is lost");
  assert.equal(hit(record([now(1, "pass"), JSON.stringify(now(2, "interrupted")).slice(0, -1), now(2, "pass")])), id(2));
});

test("what is whole in a cut line says what it cannot have been about, and a line that is no beginning says nothing", () => {
  const cut = (row, word) => { const s = JSON.stringify(row); return s.slice(0, s.indexOf(word) + word.length); };
  assert.equal(hit(record([now(1, "pass"), cut(now(2, "fail", { tree: OTHER }), '"tier"')])), id(1), "other files");
  assert.equal(hit(record([now(1, "pass"), cut(now(2, "fail", { tree: OTHER }), OTHER)])), null, "the last word may go on");
  assert.equal(hit(record([now(1, "pass"), cut(now(2, "fail", { tree: OTHER }), '"env":') + JSON.stringify(now(3, "fail"))])), null, "another row ran into it");
  assert.equal(hit(record([now(1, "pass"), JSON.stringify(now(2, "fail", { tree: OTHER })) + JSON.stringify(now(3, "fail"))])), null, "two rows on one line");
  assert.equal(hit(record([now(1, "pass"), `${JSON.stringify(now(2, "fail", { tree: OTHER }))}x`])), null, "something stands after its end");
  for (const kind of ["cleanup", "shared", "void"]) { const s = JSON.stringify({ kind, at: T(30), of: id(1) }); assert.equal(hit(record([now(1, "pass"), s.slice(0, 9)])), id(1), `a note that was cut: ${kind}`); assert.equal(hit(record([now(1, "pass"), s.slice(0, 5)])), null); }
  assert.equal(hit(record([now(1, "pass"), `{"at":"${T(30)}","kind":"cleanup","of":"${id(1)}"`])), id(1), "a note of an earlier version");
  assert.deepEqual(beginning('{"a":"x\\"y","b":{"c":[1,"}"]},"n":-1.5e3,"t":true,"z":12'), { a: 'x"y', b: { c: [1, "}"] }, n: -1500, t: true });
  for (const s of ["", "x", '"a":1', '{"a":1}{"b":2}', '{"a":"x"y","b":1', '{"a":1,,"b":2', "{\"a\":\"\ufffd\",\"b\":1"]) assert.equal(beginning(s).b, undefined, s);
});

test("a byte that no text can hold is damage at any place, also in a line that still reads as a row", () => {
  const whole = bytes(now(2, "fail"));
  for (const byte of [0x00, 0xff, 0x0a]) for (let k = 0; k < whole.length; k++) { const b = Buffer.from(whole); b[k] = byte; assert.equal(hit(record([now(1, "pass"), b])), null, `0x${byte.toString(16)} at ${k}`); }
  assert.equal(hit(record([now(1, "pass"), Buffer.alloc(200)])), null, "a block of nothing, as after a loss of power");
});

test("a row that reads as JSON and is no result counts as lost, and rows of every version count as they did", () => {
  const f = now(2, "fail"), without = (k) => { const x = { ...f }; delete x[k]; return x; };
  for (const bad of [without("result"), without("at"), without("cmd"), without("tier"), { ...f, result: "FAIL" }, { ...f, result: 1 }, { ...f, result: null }, { ...f, dirty: "false" }, { ...f, steady: "yes" }, { ...f, tree: 7 }, { ...f, cmd: [CMD] }, { ...f, exec: 5 }, { ...f, exec: "" }, { ...f, at: 1 }, { ...f, kind: 3 }, { ...f, started: {} }, [f], "7", "null", '"fail"', "[]", "{}"]) {
    const l = record([now(1, "pass"), bad, ""]);
    assert.equal(hit(l), null, JSON.stringify(bad));
    assert.equal(hit(record([now(1, "pass"), bad, now(3, "pass", { log: true })])), id(3), JSON.stringify(bad));
  }
  assert.equal(hit(record([now(1, "pass"), { ...f, tree: OTHER, input: OTHER, dirty: "x" }])), id(1), "it still names other files");
  const old = { at: T(1), tier: "full", cmd: CMD, tree: TREE, head: "abc", dirty: false, result: "pass", seconds: null };
  const l = record([old, old, { ...old, result: "fail", tree: null }, { ...old, started: null, cwd: ".", branch: null, task: null, work: null, ci: "https://ci/1" }, now(1, "pass"), { kind: "of a later version", at: T(20), what: { ever: 1 } }, { ...now(2, "interrupted"), cmd: undefined }]);
  assert.deepEqual([l.damage.length, l.rows.length, hit(l)], [0, 7, id(1)]);
  assert.deepEqual([record([]).rows, record([]).damage], [[], []], "an empty record");
});

test("ends of lines of both kinds, empty lines, a mark at the start and copies change nothing", () => {
  const rows = [now(1, "pass"), now(2, "fail"), now(3, "pass")];
  for (const [opt, more] of [[{}, []], [{ eol: "\r\n", end: "\r\n" }, []], [{ end: "" }, []], [{}, ["", "  ", "\r"]], [{}, rows]]) { const l = record([...rows, ...more], opt); assert.deepEqual([l.damage.length, l.rows.length, hit(l)], [0, 3, id(3)]); }
  assert.equal(record([Buffer.concat([Buffer.from("\ufeff"), bytes(rows[0])])]).damage.length, 0);
  const cut = JSON.stringify(rows[1]).slice(0, 40);
  assert.equal(hit(record([rows[0], cut], { eol: "\r\n", end: "\r\n" })), null);
  // One run with two results: the first one stands, and that there is another says that one of them is wrong.
  const twice = record([now(1, "pass"), now(1, "fail")]);
  assert.deepEqual([twice.rows.map((x) => x.result), hit(twice)], [["pass"], null]);
  assert.equal(hit(record([now(1, "pass"), now(1, "fail"), now(3, "pass", { log: true })])), id(3));
  assert.equal(hit(record([now(1, "fail"), now(1, "pass")])), null);
  assert.equal(hit(record([now(1, "interrupted"), now(1, "pass")])), id(1));
});

test("damage counts for what stands before it and for a run that was already going, and for nothing after", () => {
  const cut = (n) => JSON.stringify(now(n, "fail")).slice(0, 30), old = (n) => JSON.stringify(then(n, "fail")).slice(0, 60);
  assert.equal(hit(record([now(1, "pass"), now(2, "pass"), now(3, "pass"), cut(4)])), null, "none of three passes");
  assert.equal(hit(record([cut(0), "x", cut(1), now(2, "pass", { log: true })])), id(2), "many lines, all older");
  assert.equal(hit(record([cut(0), now(2, "pass", { log: true }), cut(3)])), null, "one older and one newer");
  assert.equal(hit(record([cut(0), now(2, "pass", { log: 0 })])), null, "it began before the damaged result was there");
  assert.equal(hit(record([cut(0), now(2, "pass")])), null, "a run that noted nothing, and a line without a time");
  assert.equal(hit(record([old(0), now(2, "pass")])), id(2), "the line still says when it ended, and the run began later");
  assert.equal(hit(record([old(3), now(2, "pass")])), null, "it ended while this one ran");
  assert.equal(hit(record([now(4, "pass"), old(2)])), null, "a clock that was set back makes no older line newer");
  // Many damaged lines and a long record are read in one pass.
  const many = Array.from({ length: 20000 }, (_, i) => (i % 2 ? now(i, "pass", { tree: OTHER }) : cut(i)));
  record([...many, now(20001, "pass", { log: true })]);
  const from = performance.now(), l = readLog(file);
  assert.equal(hit(l), id(20001));
  assert.ok(performance.now() - from < 5000, `${performance.now() - from} ms`);
  assert.equal(l.damage.length, 10000);
});

test("a pass takes a failure back only when it began after it, whatever the clock says", () => {
  const on = (parts) => failuresOn(record(parts).rows, TREE, env).map((f) => f.state).join();
  assert.equal(on([now(1, "fail"), now(2, "pass")]), "passed later");
  assert.equal(on([now(5, "pass", { log: 0 }), now(1, "fail")]), "open", "the clock was set back after the pass");
  assert.equal(on([now(5, "fail"), now(1, "pass", { log: true })]), "passed later", "the clock was set back after the failure, and the pass is the later one");
  assert.equal(on([now(1, "fail", { at: T(30) }), now(2, "pass", { log: 0, at: T(40) })]), "open", "it was already running");
  assert.equal(on([now(1, "fail", { at: "no time" }), now(2, "pass")]), "open", "nothing says when it failed");
  assert.equal(on([now(1, "fail", { at: "no time" }), now(2, "pass", { log: true })]), "passed later");
  assert.equal(on([now(1, "fail"), now(1, "pass", { exec: id(9), started: T(15), at: T(15) })]), "passed later", "the same moment");
  assert.equal(on([now(1, "fail"), now(2, "pass", { cmd: "other" })]), "open");
  const [p, f] = record([now(1, "pass"), now(2, "fail")]).rows;
  assert.deepEqual([mends(p, f), inOrder(p, f) < 0, JSON.stringify(p).includes("line")], [false, true, false]);
  assert.equal(hit(record([now(1, "pass"), now(2, "fail"), { kind: "void", at: T(30), voids: runId(now(2, "fail")), why: "w" }])), id(1), "set aside by the operator");
  assert.equal(hit(record([now(1, "pass"), now(2, "fail"), JSON.stringify({ kind: "void", at: T(30), voids: runId(now(2, "fail")) }).slice(0, -2)])), null, "a void that was cut sets nothing aside");
});

test("a result that waits to be added counts, also half written, and never against the record", async () => {
  const wait = (name, text) => fs.writeFileSync(path.join(done, `${name}.json`), text);
  record([now(1, "pass")]); wait(id(2), JSON.stringify(now(2, "fail")));
  assert.equal(hit(readLog(file)), null, "a failure that nobody added yet");
  const half = JSON.stringify(now(2, "fail"));
  for (let k = 0; k < half.length; k++) { wait(id(2), half.slice(0, k)); assert.equal(hit(readLog(file)), null, `half written, ${k}`); }
  record([now(1, "pass"), now(2, "pass")]); wait(id(2), half.slice(0, 30));
  assert.equal(hit(readLog(file)), id(2), "it stands in the record already");
  wait(id(2), half);
  const l = readLog(file);
  assert.deepEqual([l.rows.map((x) => x.result), hit(l)], [["pass", "pass"], null], "the two do not agree");
  // Its writer is dead. What is added says that a result was lost, and an earlier pass stays in doubt.
  record([now(1, "pass")]); wait(id(2), half.slice(0, -5));
  assert.equal(recover(file, { exec: id(2), row: now(2, undefined) }).result, "interrupted");
  assert.deepEqual([fs.readdirSync(done), hit(readLog(file))], [[], null]);
  const row = now(3, "pass", { log: fs.statSync(file).size });
  publish(file, row);
  assert.equal(hit(readLog(file)), id(3));
  assert.ok(fs.readFileSync(file, "utf8").trim().split("\n").at(-1).startsWith(`{"exec":"${id(3)}"`), "its name stands first in the line");
  // What waits and belongs to nobody any more is added by the next run, or it would stay newer than every run.
  record([now(1, "pass")]); wait(id(2), half); wait(id(3), half.slice(0, 40)); wait(id(4), JSON.stringify(now(4, "fail")));
  await adopt(file, new Set([id(4)]));
  assert.deepEqual(fs.readdirSync(done), [`${id(4)}.json`], "the writer of that one is still there");
  assert.deepEqual(readLog(file).rows.map((x) => x.result), ["pass", "fail", "interrupted", "fail"]);
  fs.rmSync(path.join(done, `${id(4)}.json`));
  assert.deepEqual([hit(readLog(file)), readLog(file).damage.length], [null, 1]);
  publish(file, now(5, "pass", { log: fs.statSync(file).size }));
  assert.equal(hit(readLog(file)), id(5));
  // A writer that was stopped in its line leaves its result, and the next one adds it whole.
  record([now(1, "pass"), half.slice(0, 40)], { end: "" }); wait(id(2), half);
  recover(file, { exec: id(2), row: now(2, undefined) });
  assert.deepEqual([readLog(file).damage.length, readLog(file).rows.map((x) => x.result)], [0, ["pass", "fail"]]);
});

test("a record that cannot be opened is no empty record", (t) => {
  record([now(1, "pass"), now(2, "fail")]);
  fs.rmSync(file); fs.mkdirSync(file);
  const l = readLog(file);
  assert.deepEqual([l.rows, l.damage.length], [[], 1]);
  assert.match(l.lost, /cannot be read/);
  assert.throws(() => publish(file, now(3, "fail")), (err) => /cannot be read/.test(err.message) && err.waits);
  assert.deepEqual(readLog(file).rows.map((x) => x.result), ["fail"], "it waits beside the record and counts");
  if (!WIN && process.getuid() === 0) return t.diagnostic("root may read everything");
  const flag = path.join(tmp, "shut flag"), cmd = `node "${path.join(tmp, "shut.mjs").replace(/\\/g, "/")}"`;
  put(tmp, "shut.mjs", `import fs from "node:fs"; process.exit(fs.existsSync(${JSON.stringify(flag)}) ? 1 : 0);`);
  const r = repo("shut", "--test", `full=${cmd}`), at = log(r);
  assert.equal(run(["run", "--tier", "full"], r).status, 0);
  if (WIN) execFileSync("icacls", [at, "/deny", "*S-1-1-0:(R)"], { stdio: "pipe" }); else fs.chmodSync(at, 0o200);
  try {
    const c = run(["check", "--tier", "full"], r), p = policy(r, "explicit-request", "--scope", "full");
    assert.deepEqual([c.status, c.stdout.slice(0, 5), p.decision], [1, "MISS:", "run"], c.stdout + c.stderr);
    assert.match(c.stdout + p.reuse.why, /cannot be read/);
    // A test that fails meanwhile is not forgotten.
    fs.writeFileSync(flag, "");
    assert.match(run(["run", "--tier", "full"], r).stdout, /FAIL full[\s\S]*NOT ADDED[\s\S]*counts as soon as the record can be read/);
  } finally { if (WIN) execFileSync("icacls", [at, "/remove:d", "*S-1-1-0"], { stdio: "pipe" }); else fs.chmodSync(at, 0o644); }
  assert.match(run(["check", "--tier", "full"], r).stdout, /^MISS: .*failed on the same files/, "the failure counts now");
  fs.rmSync(flag);
  assert.equal(run(["run", "--tier", "full"], r).status, 0);
  assert.equal(run(["check", "--tier", "full"], r).status, 0);
});

test("check, policy, since, stats, --again, the evidence and the numbers tell one story of a damaged record", () => {
  const flag = path.join(tmp, "story flag"), cmd = `node "${path.join(tmp, "story.mjs").replace(/\\/g, "/")}"`;
  put(tmp, "story.mjs", `import fs from "node:fs"; process.exit(fs.existsSync(${JSON.stringify(flag)}) ? 1 : 0);`);
  const r = repo("story", "--test", `full=${cmd}`), at = log(r);
  const full = () => run(["run", "--tier", "full", "--task", "w"], r).stdout.match(/^run id: (\w+)/m)[1];
  const said = () => { const c = run(["check", "--tier", "full"], r), p = policy(r, "explicit-request", "--scope", "full"); return [JSON.parse(run(["status", "--json"], r, { script: "evidence.mjs" }).stdout).works[0].status, c.stdout.split(":")[0], p.decision]; };
  const first = full();
  assert.equal(run(["add", "--kind", "done", "--task", "w", "--work", "feature", "--text", "w", "--evidence", git(r, "rev-parse", "HEAD"), "--evidence", first], r, { script: "worklog.mjs" }).status, 0);
  assert.deepEqual(said(), ["VERIFIED", "HIT", "reuse"]);
  fs.writeFileSync(flag, ""); full(); fs.rmSync(flag);
  assert.deepEqual(said(), ["FAILED", "MISS", "run"]);
  const all = fs.readFileSync(at, "utf8"), last = all.trim().split("\n").at(-1), head = all.slice(0, all.lastIndexOf(last)), red = runId(JSON.parse(last));
  for (const k of [last.length - 1, 200, 54, 1, 8]) { fs.writeFileSync(at, `${head}${last.slice(0, k)}\n`); assert.deepEqual(said(), ["UNVERIFIED", "MISS", "run"], `cut at ${k}`); }
  const c = run(["check", "--tier", "full"], r).stdout;
  assert.ok(c.includes(at.replace(/\\/g, "/")) && /line 2 cannot be read/.test(c) && /A new run counts again/.test(c), c);
  const p = policy(r, "explicit-request", "--scope", "full");
  assert.ok(p.next.some((n) => n.includes("run --tier full")), "it says what to do");
  assert.match(run(["since"], r).stdout, /No full pass is recorded[\s\S]*note: line 2 cannot be read/);
  assert.match(run(["stats"], r).stdout, /note: line 2 cannot be read/);
  assert.match(run(["run", "--again", red], r).stderr, /There is no failed run[\s\S]*1 places in the record cannot be read/);
  const m = JSON.parse(run(["--json"], r, { script: "metrics.mjs" }).stdout), of = (n) => m.metrics.find((x) => x.id === n);
  assert.deepEqual([m.damaged, of("runs").value, of("verified").num], [1, 1, 0]);
  const w = JSON.parse(run(["status", "--json"], r, { script: "evidence.mjs" }).stdout).works[0].why.find((x) => x.code === "runs-damaged");
  assert.match(w.text, /line 2 cannot be read in .*test-runs\.jsonl/);
  const kept = fs.readFileSync(at, "utf8");
  full();
  assert.deepEqual(said(), ["VERIFIED", "HIT", "reuse"], "a new run settles it");
  assert.ok(fs.readFileSync(at, "utf8").startsWith(kept), "and nothing of the record was changed");
  assert.match(run(["since"], r).stdout, /^0 landed since the full pass/m);
});

test("a run that waited takes no pass while a result may be lost", async () => {
  const gate = path.join(tmp, "open"), count = path.join(tmp, "counted"), r = repo("waits", "--test", `full=${suite("ok", `gate=${gate}`, `count=${count}`)}`);
  put(HOME, "projects.json", JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(HOME, "projects.json"), "utf8")), runner: { slots: 64 } }));
  const lead = start(["run", "--tier", "full"], r);
  await until("the first runs", () => fs.existsSync(count));
  const second = start(["run", "--tier", "full"], r);
  await until("the second waits", () => second.out.includes("WAITING"));
  append(log(r), "x"); fs.appendFileSync(log(r), '{"exec":"00');
  fs.writeFileSync(gate, "");
  assert.equal((await lead.over).code, 0);
  assert.equal((await second.over).code, 0);
  assert.equal(second.out.includes("SHARED"), false, second.out);
  assert.equal(fs.readFileSync(count, "utf8"), "xx", "it ran the test itself");
  assert.equal(policy(r, "explicit-request", "--scope", "full").decision, "reuse");
});

test("many readers and writers at once: no answer is a pass while a failure stands", async () => {
  const at = path.join(tmp, "busy record"), f = path.join(at, "instinct/test-runs.jsonl"), from = new URL("./run-log.mjs", import.meta.url).href;
  publish(f, now(1, "fail"));
  const code = `import { publish, readLog, lengthOf } from ${JSON.stringify(from)}; const [f, who] = process.argv.slice(1); const T = (n) => new Date(n).toISOString(); let bad = 0, seen = 0;
    for (let i = 0; i < 40; i++) { if (who < 3) publish(f, { exec: (who * 1000 + i + 16).toString(16).padStart(16, "0"), at: T(Date.now()), started: T(Date.now()), tree: "t", tier: "full", cmd: "c", result: "fail", log: lengthOf(f) });
      const l = readLog(f); if (l.rows.length < seen || l.damage.some((d) => d.why.includes("two results"))) bad++; seen = l.rows.length; } console.log(bad);`;
  const { spawn } = await import("node:child_process");
  const all = await Promise.all(Array.from({ length: 6 }, (_, i) => new Promise((ok) => { let s = ""; const p = spawn(process.execPath, ["--input-type=module", "-e", code, f, String(i)], { stdio: ["ignore", "pipe", "inherit"] }); p.stdout.on("data", (d) => { s += d; }); p.on("exit", () => ok(s.trim())); })));
  assert.deepEqual(all, Array(6).fill("0"), "no result that was seen is gone again");
  const l = readLog(f);
  assert.deepEqual([l.rows.length, l.damage.length, lines.length > 0], [121, 0, true]);
  assert.equal(lostAfter(l, l.rows[0]), null);
});

test("a result with input proof but no matching tree cannot revive an earlier pass", () => {
  for (const tree of [undefined, null, "", OTHER]) {
    const bad = now(2, "fail", { tree, input: TREE });
    assert.equal(hit(record([now(1, "pass"), bad])), null, String(tree));
    record([now(1, "pass")]);
    fs.writeFileSync(path.join(done, id(2) + ".json"), JSON.stringify(bad));
    assert.equal(hit(readLog(file)), null, "pending failure: " + String(tree));
    assert.equal(hit(record([now(1, "pass"), bad, now(3, "pass", { log: true })])), id(3));
  }
});

test("no command starts without a place for its result", () => {
  const r = repo("no-room"), dir = path.join(path.dirname(log(r)), "done");
  const mark = path.join(tmp, "ran-now");
  put(tmp, "mark.cjs", 'require("fs").writeFileSync(' + JSON.stringify(mark) + ', "ran");');
  const args = ["run", "--tier", "focused", "--", 'node "' + path.join(tmp, "mark.cjs").replace(/\\/g, "/") + '"'];
  put(path.dirname(dir), "done", "occupied");
  const x = run(args, r);
  assert.equal(fs.existsSync(mark), false, x.stdout + x.stderr);
  assert.equal(x.status, 125);
  assert.match(x.stdout + x.stderr, /not started/i);
  assert.equal(fs.readFileSync(dir, "utf8"), "occupied");
  fs.unlinkSync(dir);
  assert.equal(run(args, r).status, 0);
  assert.ok(fs.existsSync(mark));
});

test("losing write access during a failure blocks reuse until another check", (t) => {
  if (WIN || process.getuid() === 0) return t.skip("needs POSIX permissions and a regular user");
  const script = path.join(tmp, "lose.mjs"), flag = path.join(tmp, "lose-now");
  const r = repo("lose", "--test", 'full=node "' + script + '"');
  const dir = path.join(path.dirname(log(r)), "done");
  put(tmp, "lose.mjs", 'import fs from "node:fs"; if(fs.existsSync(' + JSON.stringify(flag) + ')){fs.chmodSync(' + JSON.stringify(dir) + ',0o555);process.exit(1)}');
  const testIt = () => run(["run", "--tier", "full"], r);
  const check = () => run(["check", "--tier", "full"], r).stdout;
  assert.equal(testIt().status, 0);
  assert.match(check(), /^HIT/);
  fs.writeFileSync(flag, "");
  try { assert.equal(testIt().status, 1); } finally { fs.chmodSync(dir, 0o755); }
  assert.match(check(), /^MISS/);
  assert.equal(policy(r, "explicit-request", "--scope", "full").decision, "run");
  fs.unlinkSync(flag);
  assert.equal(testIt().status, 0);
  assert.match(check(), /^HIT/);
  assert.deepEqual(fs.readdirSync(dir), []);
});
