// What becomes of a run: how it ends, what is recorded, and which processes are stopped with it.
// Run: node --test skills/instinct/scripts/project/lifecycle.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test, { beforeEach } from "node:test";
import { clock, meter, ownedBy, processes, rootOf, ticksPerSecond } from "./proc.mjs";
import { append, publish, readRuns, recover, runsFile } from "./run-log.mjs";
import { alive, env, forget, git, here, lines, log, pids, policy, put, reap, repo, results, run, running, set, start, suite, tmp, until } from "./testkit.mjs";

const WIN = process.platform === "win32", LINUX = process.platform === "linux";
beforeEach(reap);
const bystander = async (name = "bystander") => { const p = spawn(process.execPath, [path.join(tmp, "suite.mjs"), name, "hold"], { env, stdio: "ignore" }); await until("the bystander", () => pids(name).length); return p.pid; };
// Speaks to the worker as the front end does. Windows gives a test no other way to say "cancel".
async function worker(root, cmd, more = {}) {
  const p = spawn(process.execPath, [path.join(here, "run-worker.mjs")], { cwd: root, env, detached: true, windowsHide: true, stdio: ["ignore", "pipe", "pipe", "ipc"] });
  p.out = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { p.out += d; });
  p.over = new Promise((done) => p.on("exit", (code) => done(code)));
  p.send({ job: { exec: "abc0123456789def", common: path.join(root, ".git"), where: root, cwd: root, at: root, cmd, tier: "affected", limit: 60, weight: "light", slots: 2, queue: 30, inside: [], who: null, task: null, ...more } });
  return p;
}

test("what the command says is what the run says, whatever number it ends with", () => {
  const root = repo("ends");
  for (const code of [0, 1, 3, 75, 124, 125, 130, 137]) {
    const r = run(["run", "--tier", "focused", "--", suite("t", `exit=${code}`)], root), last = results(root).at(-1);
    assert.equal(r.status, code);
    assert.deepEqual([last.result, last.exit, last.steady, last.limit], [code ? "fail" : "pass", code, true, 3600], "124 is a timeout only when the runner stopped it");
    assert.match(r.stdout, code ? /\nFAIL focused/ : /\nPASS focused/);
  }
  assert.equal(new Set(results(root).map((x) => x.exec)).size, 8);
  assert.deepEqual(running(root), [], "no ticket is left");
  assert.equal(run(["run", "--tier", "focused", "--", suite("t", "stdin")], root, { input: "ไทย\n" }).stdout.match(/got .*/)[0], "got ไทย");
  const flood = run(["run", "--tier", "focused", "--", suite("t", "flood")], root).stdout;
  assert.ok(flood.length > 10 * 1024 * 1024 && /PASS focused[^\n]*\n$/.test(flood), "all of a long output arrives, and the result comes last");
  // "&&" and a shell that wraps the command.
  assert.equal(run(["run", "--tier", "focused", "--", `${suite("t")} && ${suite("t", "exit=4")}`], root).status, 4);
});

test("a run over its limit is stopped with its children, and nothing else is", async () => {
  const root = repo("limit"), other = await bystander();
  const p = start(["run", "--tier", "affected", "--timeout", "0.03", "--", suite("t", "grandchild", "hold")], root);
  await until("the tree", () => pids("grandchild").length);
  const during = await bystander("during");
  assert.equal((await p.over).code, 124, p.out);
  await until("the end of the tree", () => ![...pids("t"), ...pids("child"), ...pids("grandchild")].some(alive));
  assert.ok(alive(other) && alive(during), "the same program, started by someone else before and during the run");
  const [x, swept] = lines(root);
  assert.deepEqual([x.result, x.exit, x.limit], ["timeout", null, 1.8]);
  assert.ok(x.seconds >= 1.8 && x.seconds < 30, String(x.seconds));
  assert.deepEqual([swept.kind, swept.of, swept.left], ["cleanup", x.exec, 0]);
  assert.ok(swept.stopped >= 3, JSON.stringify(swept));
  assert.match(p.out, /TIMEOUT affected[\s\S]*no failed assertion[\s\S]*processes: stopped \d/);
  assert.deepEqual(running(root), []);
});

test("a timeout takes an earlier pass back until the check passes, and is no failed assertion and no pass", () => {
  const root = repo("red", "--test", `affected=${suite("t", "ms=0")}`, "--test", `full=${suite("t", "ms=1")}`), cmd = suite("t", "ms=0");
  const T = (s) => new Date(Date.UTC(2026, 0, 5, 9, 0, s)).toISOString(), tree = git(root, "rev-parse", "HEAD^{tree}");
  const row = (s, result, more = {}) => ({ at: T(s + 5), started: T(s), tier: "affected", cmd, cwd: ".", tree, head: "x", dirty: false, input: tree, proof: "content", steady: true, result, seconds: 5, env: { os: `${process.platform}-${process.arch}` }, exec: `e${s}`, ...more });
  const seed = (...rows) => { fs.rmSync(log(root), { force: true }); for (const x of rows) append(log(root), x); };
  seed(row(0, "pass"));
  assert.equal(policy(root, "task-complete").decision, "reuse");
  seed(row(0, "pass"), row(10, "timeout"));
  assert.equal(policy(root, "task-complete").decision, "run");
  assert.match(run(["policy", "--event", "task-complete"], root).stdout, /open failure: .* ran into its time limit at/);
  assert.equal(run(["check", "--tier", "affected"], root).status, 1);
  // The same coverage as a failure: another check of the tier holds the pass back, and only that check runs again.
  seed(row(0, "pass"), row(10, "timeout", { cmd: "npm other", tier: "focused" }));
  const d = policy(root, "task-complete");
  assert.equal(d.decision, "recheck");
  assert.ok(d.next.some((n) => n.includes(`--again ${d.failures[0].id}`)));
  seed(row(0, "timeout"), row(10, "pass"));
  assert.equal(policy(root, "task-complete").decision, "reuse", "a later pass of the same check answers it");
  assert.equal(policy(root, "task-complete").failures[0].state, "passed later");
  // What did not finish closes nothing, proves nothing and takes nothing back.
  for (const result of ["cancelled", "interrupted", "error"]) {
    seed(row(0, result));
    assert.equal(policy(root, "task-complete").decision, "run", result);
    seed(row(0, "pass"), row(10, result));
    const kept = policy(root, "task-complete");
    assert.deepEqual([kept.decision, kept.failures.length, kept.unfinished.map((u) => u.result)], ["reuse", 0, [result]]);
    assert.match(run(["policy", "--event", "task-complete"], root).stdout, /^unfinished: affected /m);
    for (const red of ["fail", "timeout"]) {
      seed(row(0, "pass"), row(10, red), row(20, result));
      assert.equal(policy(root, "task-complete").decision, "run", `${result} after ${red}`);
    }
  }
  // --again and void take a timeout by its id.
  seed(row(0, "timeout"));
  const id = policy(root, "task-complete").failures[0].id;
  assert.match(run(["run", "--again", id, "--dry-run"], root).stdout, /DRY RUN/);
  assert.match(run(["void", "--run", id, "--why", "x"], root).stderr, /Only the operator/);
  assert.equal(run(["run", "--again", id], root).status, 0);
  assert.equal(policy(root, "task-complete").decision, "reuse");
  // The median is of runs that ended by themselves.
  seed(row(0, "pass", { seconds: 5 }), row(10, "timeout", { seconds: 900 }), row(20, "cancelled", { seconds: 800 }));
  assert.match(run(["stats"], root).stdout, /affected +median 5s over 1 run:/);
  const page = JSON.parse(run(["--project", "red", "--days", "99999", "--json"], root, { script: "dashboard.mjs" }).stdout).projects[0].tests.find((t) => t.tier === "affected");
  assert.deepEqual([page.runs, page.failed], [3, 1], "a cancelled run is no failed one");
});

test("the limit comes from the command, the project or the default, and a bad one stops everything before it starts", () => {
  const root = repo("limits", "--test", `full=${suite("t")}`, "--timeout", "full=90", "--timeout", "affected=none");
  const says = (...args) => run(["run", "--dry-run", ...args], root).stdout.match(/limit: +(.*)/)?.[1];
  assert.deepEqual([says("--tier", "full"), says("--tier", "affected", "--", "x"), says("--tier", "focused", "--", "x"), says("--tier", "full", "--timeout", "0.5"), says("--tier", "full", "--timeout", "none")], ["90 minutes", "none", "60 minutes", "0.5 minutes", "none"]);
  for (const bad of ["0", "-1", "=-1", "soon", "1e9", "", "99999999", "NaN"]) {
    const r = run(["run", "--tier", "full", ...(bad.startsWith("=") ? [`--timeout${bad}`] : ["--timeout", bad])], root);
    assert.equal(r.status, 2, `--timeout ${bad}\n${r.stdout}`);
    assert.equal(run(["set", "--timeout", `full=${bad.replace("=", "")}`], root, { script: "project.mjs" }).status, 2);
  }
  const file = path.join(tmp, "home/projects.json"), reg = JSON.parse(fs.readFileSync(file, "utf8"));
  reg.projects.limits.runner.minutes.full = "often";
  fs.writeFileSync(file, JSON.stringify(reg));
  const r = run(["run", "--tier", "full"], root);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /"often"[\s\S]*Nothing was done/);
  assert.equal(run(["run", "--tier", "full", "--timeout", "1"], root).status, 0, "one that is given does not need the recorded one");
  assert.equal(pids("t").length, 1, "only that one ran");
  set(root, "--timeout", "full=default");
  assert.equal(says("--tier", "full"), "60 minutes");
});

test("a cancelled run is stopped with its children, recorded as cancelled, and never as a pass", async () => {
  const root = repo("cancel"), other = await bystander();
  for (const [name, end] of [["cancel", (p) => p.send({ cancel: "SIGINT" })], ["the caller is gone", (p) => p.disconnect()]]) {
    fs.rmSync(log(root), { force: true });
    const p = await worker(root, suite("t", "grandchild", "hold"));
    await until("the tree", () => pids("grandchild").length);
    end(p);
    assert.equal(await p.over, name === "cancel" ? 130 : 137, p.out);
    assert.ok(![...pids("t"), ...pids("child"), ...pids("grandchild")].some(alive), name);
    assert.ok(alive(other));
    assert.deepEqual(results(root).map((x) => [x.result, x.steady]), [[name === "cancel" ? "cancelled" : "interrupted", false]]);
    assert.deepEqual(running(root), []);
    for (const n of ["t", "child", "grandchild"]) assert.ok(pids(n).length);
    fs.writeFileSync(path.join(tmp, "pids"), `bystander ${other}\n`);
  }
  // A command that ends well when it is told to stop has not passed.
  const p = await worker(root, suite("t", "hold"));
  await until("the test", () => pids("t").length);
  p.send({ cancel: "x" });
  p.send({ cancel: "x" });
  await p.over;
  assert.ok(!results(root).some((x) => x.result === "pass"));
});

test("Ctrl+C and a polite stop reach the run through the caller", { skip: WIN && "Windows gives one process no way to send another a Ctrl+C here" }, async () => {
  const root = repo("signal");
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    const p = start(["run", "--tier", "affected", "--", suite("t", "child", "hold")], root);
    await until("the tree", () => pids("child").length);
    p.kill(signal);
    assert.equal((await p.over).code, 130, p.out);
    assert.ok(![...pids("t"), ...pids("child")].some(alive), signal);
    assert.equal(results(root).at(-1).result, "cancelled");
    forget();
  }
  // A process that ignores a polite stop is ended after the wait, and at once when the caller asks twice.
  const p = start(["run", "--tier", "affected", "--", suite("t", "child", "stubborn", "hold")], root);
  await until("the tree", () => pids("child").length);
  const t = performance.now();
  p.kill("SIGINT");
  await until("the record", () => results(root).length === 4);
  p.kill("SIGINT");
  assert.equal((await p.over).code, 130);
  assert.ok(performance.now() - t < 4500, "the second one skips the wait");
  assert.ok(![...pids("t"), ...pids("child")].some(alive));
});

test("when the caller is killed, the worker ends the test and records it", async () => {
  const root = repo("front");
  const p = start(["run", "--tier", "affected", "--", suite("t", "grandchild", "hold")], root);
  await until("the tree", () => pids("grandchild").length);
  p.kill("SIGKILL");
  await until("the record", () => results(root).length === 1 && lines(root).some((x) => x.kind === "cleanup") && !running(root).length);
  assert.equal(results(root)[0].result, "interrupted");
  assert.ok(![...pids("t"), ...pids("child"), ...pids("grandchild")].some(alive));
});

const workerOf = (root) => JSON.parse(fs.readFileSync(path.join(root, ".git/instinct/running", running(root)[0]), "utf8")).pid;
test("when the worker is killed, the caller ends what it can prove and records it", async () => {
  const root = repo("worker"), other = await bystander();
  const p = start(["run", "--tier", "affected", "--", suite("t", "grandchild", "hold")], root);
  await until("the tree", () => pids("grandchild").length);
  await until("a later sign of life", async () => { await new Promise((r) => setTimeout(r, 1500)); return true; });
  process.kill(workerOf(root), "SIGKILL");
  assert.equal((await p.over).code, 137, p.out);
  assert.match(p.out, /INTERRUPTED: the test runner itself was ended/);
  assert.ok(![...pids("t"), ...pids("child"), ...pids("grandchild")].some(alive), p.out);
  assert.ok(alive(other));
  assert.deepEqual(results(root).map((x) => x.result), ["interrupted"]);
  assert.deepEqual(running(root), []);
});

test("a run that nobody could end is recorded by the next one, once, and kills nothing by its old number", async () => {
  const root = repo("stale"), other = await bystander();
  const p = start(["run", "--tier", "affected", "--", suite("t", "hold")], root);
  await until("the test", () => pids("t").length);
  const w = workerOf(root);
  // Right after each other, so that the caller has no time to clear up after the worker.
  process.kill(w, "SIGKILL");
  p.kill("SIGKILL");
  await p.over;
  await until("the end of the worker", () => !alive(w));
  assert.equal(running(root).length, 1);
  const [orphan] = pids("t");
  assert.ok(alive(orphan), "nobody was left to end the test itself");
  // The number of the dead worker now belongs to someone else.
  const dir = path.join(root, ".git/instinct/running"), name = running(root)[0], ticket = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
  if (process.platform === "linux") fs.writeFileSync(path.join(dir, name), JSON.stringify({ ...ticket, pid: other }));
  const all = await Promise.all(Array.from({ length: 4 }, (_, i) => start(["run", "--tier", "focused", "--", suite("next", `ms=${i}`)], root).over));
  assert.deepEqual(all.map((x) => x.code), [0, 0, 0, 0]);
  assert.ok(alive(other));
  assert.ok(!alive(orphan), "the next run ended what the broken one left");
  // Two that find it at the same moment may both add its line. Whoever reads the record sees one run.
  assert.deepEqual(readRuns(log(root)).filter((x) => x.result).map((x) => x.result).sort(), ["interrupted", "pass", "pass", "pass", "pass"]);
  assert.deepEqual(running(root), []);
});

test("a process whose parent left first is named and never counted as gone", async () => {
  const root = repo("orphan");
  const p = start(["run", "--tier", "affected", "--timeout", "0.05", "--", suite("t", "orphan", "hold")], root);
  await until("the orphan", () => pids("orphan").length);
  assert.equal((await p.over).code, 124);
  const [orphan] = pids("orphan"), swept = lines(root).find((x) => x.kind === "cleanup");
  if (process.platform === "linux") assert.ok(!alive(orphan) && swept.state === "done", "Linux still shows which run it came from");
  else if (alive(orphan)) {
    assert.equal(swept.state, "unknown");
    assert.ok(p.out.includes(`(${orphan})`) && /left alone/.test(p.out), p.out);
  }
  assert.ok(!/no process(es)? (is|are)? ?left/.test(p.out));
});

// The start of the computer is only told in whole seconds. A process that was compared by the time of day therefore looked up to
// a second older than its own run, and was taken for someone else's.
test("Linux: what a run started is found however short after the run it began, and no clock decides it", { skip: !LINUX }, async () => {
  const begin = (runs, name) => spawn(process.execPath, [path.join(tmp, "suite.mjs"), name, "hold"], { detached: true, stdio: "ignore", env: { ...env, ...runs } });
  const early = clock(), ours = begin({ INSTINCT_RUN: "00000000000000aa" }, "ours"), root = rootOf(ours.pid, early);
  const nested = begin({ INSTINCT_RUN: "00000000000000bb", INSTINCT_RUNS: "00000000000000aa 00000000000000bb" }, "nested"), other = begin({ INSTINCT_RUN: "00000000000000cc", INSTINCT_RUNS: "00000000000000cc" }, "other");
  for (const n of ["ours", "nested", "other"]) await until(n, () => pids(n).length);
  const list = await processes(), of = (p) => list.find((x) => x.pid === p.pid), found = (run) => ownedBy(list, { worker: { pid: 1, until: 0 }, exec: "00000000000000aa", ...run }).mine.map((p) => p.pid).sort();
  const both = [ours.pid, nested.pid].sort();
  // The run seems to have begun this many ticks after its own processes. The name of the run is proof all the same.
  const second = ticksPerSecond();
  for (const late of [0, 1, 3, second * 0.7, second, second * 3600]) assert.deepEqual(found({ root: { pid: 2 ** 22 + 5, id: "1", from: of(ours).born + late, until: of(ours).born + late } }), both, `${late} ticks`);
  assert.deepEqual(found({}), both, "nothing is known but the name of the run");
  // The number of our shell with another start is another process, and the exact start is ours.
  assert.deepEqual(found({ exec: "00000000000000dd", root: { ...root, until: Infinity } }), [ours.pid]);
  assert.deepEqual(found({ exec: "00000000000000dd", root: { ...root, id: String(Number(root.id) - 1), until: Infinity } }), []);
  // All times are counted on one clock: the exact start of the child, and a "now" that is never ahead of the real one.
  assert.equal(second, Number(execFileSync("getconf", ["CLK_TCK"], { encoding: "utf8" })));
  assert.deepEqual([root.id, root.from], [of(ours).id, of(ours).born]);
  for (let i = 0; i < 20; i++) {
    const now = clock(), p = spawn("sleep", ["0"], { stdio: "ignore" }), { from } = rootOf(p.pid, now);
    assert.ok(now <= from && from - now < second, `${now} is not after ${from}`);
    await new Promise((done) => p.on("exit", done));
  }
  assert.equal(ticksPerSecond("/nowhere"), 0, "not known, and never guessed");
});

test("Linux: a process that ended and that nobody has asked about is no process any more", { skip: !LINUX }, async () => {
  // This parent starts one, becomes another program and never asks. A container without an init does the same to every orphan.
  const parent = spawn("sh", ["-c", "sleep 0 & echo $!; exec sleep 30"], { stdio: ["ignore", "pipe", "ignore"], env: { ...env, INSTINCT_RUN: "00000000000000ee" } });
  const pid = Number(await new Promise((done) => parent.stdout.once("data", done)));
  try {
    await until("its end", () => fs.readFileSync(`/proc/${pid}/stat`, "utf8").includes(") Z "));
    const list = await processes();
    assert.deepEqual([list.some((p) => p.pid === parent.pid), list.some((p) => p.pid === pid)], [true, false]);
  } finally { parent.kill("SIGKILL"); }
});

// What such a process goes through: its parent leaves at once, and it has a session of its own.
const ENDS = {
  "its limit": { how: [], code: 124, args: ["--timeout", "0.1"] },
  "Ctrl+C": { how: ["SIGINT"], code: 130 },
  "SIGTERM": { how: ["SIGTERM"], code: 130 },
  "the end of the caller": { how: ["SIGKILL"], code: null },
  "the end of the worker": { how: [], worker: true, code: 137 },
  "the end of both": { how: ["SIGKILL"], worker: true, code: null, next: true },
  "the end of both before the shell was written down": { how: ["SIGKILL"], worker: true, code: null, next: true, blank: true },
};
for (const [born, wait] of [["at once", ""], ["a second later", "sleep 1.1; "]]) {
  test(`Linux: a process that left its session ${born} is stopped with its run, however that ends`, { skip: !LINUX }, async () => {
    const other = await bystander(), strange = spawn(process.execPath, [path.join(tmp, "suite.mjs"), "strange", "hold"], { detached: true, stdio: "ignore", env: { ...env, INSTINCT_RUN: "00000000000000cc" } });
    await until("the process of another run", () => pids("strange").length);
    await Promise.all(Object.entries(ENDS).map(async ([name, { how, code, args = [], worker: kill, next, blank }], i) => {
      const root = repo(`${name} ${born}`), left = `left${i}`;
      const p = start(["run", "--tier", "focused", ...args, "--", `${wait}${suite(`t${i}`, "orphan", `as=${left}`, "hold")}`], root);
      const [pid] = await until(`${left} (${name})`, () => { const x = pids(left); return x.length && x; });
      const w = running(root).length ? workerOf(root) : null;
      if (kill) process.kill(w, "SIGKILL");
      for (const s of how) p.kill(s);
      assert.equal((await p.over).code, code, `${name}: ${p.out}`);
      if (next) {
        await until("the end of the worker", () => !alive(w));
        assert.ok(alive(pid), "nobody was left to stop it");
        const [ticket] = running(root), file = path.join(root, ".git/instinct/running", ticket);
        if (blank) { const { shell, id, from, ...rest } = JSON.parse(fs.readFileSync(file, "utf8")); assert.ok(shell && id && from); fs.writeFileSync(file, JSON.stringify(rest)); }
        const r = await start(["run", "--tier", "focused", "--", suite(`n${i}`)], root).over;
        assert.equal(r.code, 0);
      }
      // After the caller was killed, the worker still stops everything. Its ticket goes when that is done.
      await until(`the ticket of ${name}`, () => !running(root).length);
      assert.ok(!alive(pid), `${name}: it is still there. ${p.out}`);
      assert.ok(!alive(pids(`t${i}`)[0]), name);
      const swept = lines(root).find((x) => x.kind === "cleanup");
      if (!kill) assert.deepEqual([swept.state, swept.left, swept.unsure], ["done", 0, 0], `${name}: ${p.out}`);
      if (code !== null) assert.match(p.out, /processes: stopped [3-9], and found no other of this run/, name);
    }));
    assert.ok(alive(other) && alive(strange.pid), "the same program, of nobody and of another run");
  });
}

test("Linux: what a run inside a run left on purpose is stopped with the outer one", { skip: !LINUX }, async () => {
  const root = repo("outer"), inner = `node "${path.join(here, "test-runs.mjs")}" run --tier focused -- '${suite("in", "orphan", "as=deep", "ms=300")}'`;
  const p = start(["run", "--tier", "affected", "--", `${inner}; ${suite("t", "hold")}`], root);
  const [deep] = await until("the inner one", () => { const x = pids("deep"); return x.length && x; });
  await until("the end of the inner run", () => pids("t").length);
  assert.ok(alive(deep), "a run that ends by itself stops nothing");
  p.kill("SIGINT");
  assert.equal((await p.over).code, 130);
  assert.ok(!alive(deep), p.out);
  assert.match(p.out, /still running from this command[\s\S]*found no other of this run/);
});

test("Linux: a process that hid every trace is named, left alone, and never called gone", { skip: !LINUX }, async () => {
  const root = repo("bare"), p = start(["run", "--tier", "affected", "--", suite("t", "bare", "as=hidden", "hold")], root);
  const [hidden] = await until("it", () => { const x = pids("hidden"); return x.length && x; });
  // Whoever takes in processes that lost their parent. Only the first process of the system and systemd are known as such.
  const ppid = Number(fs.readFileSync(`/proc/${hidden}/stat`, "utf8").split(") ")[1].split(" ")[1]);
  p.kill("SIGINT");
  assert.equal((await p.over).code, 130);
  assert.ok(alive(hidden));
  const swept = lines(root).find((x) => x.kind === "cleanup");
  assert.ok(ppid === 1 || fs.readFileSync(`/proc/${ppid}/comm`, "utf8").trim() === "systemd", "this computer hands them to a program that is not known here");
  assert.equal(swept.state, "unknown");
  assert.ok(p.out.includes(`(${hidden})`) && /left alone/.test(p.out) && !/found no other/.test(p.out), p.out);
});

test("a command that ends by itself keeps what it started, and says so", async () => {
  const root = repo("server");
  const r = run(["run", "--tier", "affected", "--", suite("t", "server", "ms=5300")], root), [served] = pids("served");
  assert.equal(r.status, 0);
  assert.ok(alive(served), "a test may leave a server on purpose");
  // Windows cannot tell whose it is once the test that started it has left.
  assert.match(r.stdout, new RegExp(`${WIN ? "may be from this command" : "still running from this command"}[^\n]*\\(${served}\\)`));
});

test("a command that cannot start is an error of its own", async () => {
  const root = repo("nowhere"), p = await worker(root, suite("t"), { at: path.join(root, "gone") });
  assert.equal(await p.over, 125, p.out);
  assert.equal(results(root)[0].result, "error");
  assert.equal(pids("t").length, 0);
  // A program that is missing is the shell's answer, and a failure of the check.
  assert.notEqual(run(["run", "--tier", "focused", "--", "no-such-program-here"], root).status, 125);
  assert.equal(results(root).at(-1).result, "fail");
});

test("time that the computer slept does not count, and neither does a new time of day", () => {
  let now = 0;
  const spent = meter(() => now);
  now += 1000;
  assert.equal(spent(), 1000);
  now += 8 * 3600 * 1000;
  assert.equal(spent(), 6000);
  now += 500;
  assert.equal(spent(), 6500);
});

test("a number alone never makes a process ours", () => {
  const at = (pid, ppid, born, more = {}) => ({ pid, ppid, born, id: String(born), session: 1, group: 1, name: `p${pid}`, ...more });
  const root = { pid: 100, from: 1000, until: 2000 }, worker = { pid: 90, until: Infinity };
  const names = (list, run) => ownedBy(list, { root, worker, exec: "x", ...run }).mine.map((p) => p.pid).sort((a, b) => a - b);
  assert.deepEqual(names([at(90, 1, 900), at(100, 90, 1001), at(101, 100, 1100), at(102, 101, 1200)], { root: { ...root, held: true } }), [100, 101, 102]);
  assert.deepEqual(names([at(100, 7, 5000), at(101, 100, 5100)]), [], "100 is another program now");
  assert.deepEqual(names([at(101, 100, 1100), at(102, 101, 1200)]), [101, 102], "the shell is gone, and these came from it while it had the number");
  assert.deepEqual(names([at(103, 100, 500), at(104, 100, 2500)]), [], "older than the shell, or born when the number may have been someone else's");
  assert.deepEqual(names([at(100, 90, 1001), at(105, 100, 999)], { root: { ...root, held: true } }), [100], "a child is never older than its parent");
  const past = new Map([[101, { from: 1100, until: 1500, id: "1100" }]]);
  assert.deepEqual(names([at(101, 5, 1700), at(106, 101, 1300), at(107, 101, 1800)], { past }), [106], "101 was ours and was stopped at 1500. Its number then went on");
  if (WIN) assert.deepEqual(ownedBy([at(90, 1, 900), at(200, 199, 1500), at(201, 90, 1500), at(202, 198, 1500, { session: 0 })], { root, worker }).suspects.map((p) => p.pid), [200]);
});

test("one run has one main result, whoever writes it, however often, and wherever a writer stops", async () => {
  const dir = path.join(tmp, "one"), file = runsFile(dir), done = path.join(dir, "instinct/done");
  const row = (exec, result, more) => ({ at: "2026-01-05T09:00:05.000Z", exec, tier: "full", cmd: "c", result, ...more });
  const clean = () => fs.rmSync(dir, { recursive: true, force: true });
  const of = (exec) => readRuns(file).filter((x) => x.exec === exec).map((x) => x.result);
  for (const link of [true, false]) {
    clean();
    assert.equal(publish(file, row("a1", "pass"), { link }).result, "pass");
    assert.equal(publish(file, row("a1", "interrupted"), { link }).result, "pass", "the first one stands");
    assert.equal(recover(file, { exec: "a1", row: row("a1") }).result, "pass", "it recorded its pass and died before it left the line");
    assert.equal(fs.readFileSync(file, "utf8").trim().split("\n").length, 1);
    assert.deepEqual(fs.readdirSync(done), []);
    // It died after it won and before it wrote the line: the answer is the same before and after somebody recovers it.
    fs.writeFileSync(path.join(done, "a2.json"), JSON.stringify(row("a2", "fail")));
    assert.deepEqual(of("a2"), ["fail"]);
    recover(file, { exec: "a2", row: row("a2") });
    recover(file, { exec: "a2", row: row("a2") });
    assert.deepEqual(of("a2"), ["fail"]);
  }
  // Without links a writer can stop half way through its result.
  fs.writeFileSync(path.join(done, "a3.json"), '{"exec":"a3","resu');
  assert.deepEqual(of("a3"), []);
  assert.equal(recover(file, { exec: "a3", row: row("a3") }).result, "interrupted");
  assert.deepEqual(of("a3"), ["interrupted"]);
  // A line cut in half hides no other line.
  fs.appendFileSync(file, '{"exec":"a4","result":"pa');
  publish(file, row("a5", "pass"));
  assert.deepEqual([of("a4"), of("a5"), of("a1")], [[], ["pass"], ["pass"]]);
  // Two rows for one run, in either order: the real one counts, and reading twice gives the same.
  for (const pair of [["interrupted", "fail"], ["fail", "interrupted"]]) {
    clean();
    for (const r of pair) append(file, row("b1", r));
    assert.deepEqual(of("b1"), ["fail"]);
    assert.deepEqual(readRuns(file), readRuns(file));
  }
  assert.equal(recover(file, { exec: "b2" }), null, "a run that only waited leaves no trace");
  // Rows from before runs had a name of their own are all kept.
  clean();
  for (let i = 0; i < 3; i++) append(file, { at: "x", tier: "full", cmd: "c", result: "pass" });
  assert.equal(readRuns(file).length, 3);

  // Many processes at once: some saw it pass, some found it dead. Whatever wins is the only one.
  clean();
  const code = `import { publish, recover, runsFile } from ${JSON.stringify(new URL("./run-log.mjs", import.meta.url).href)}; import fs from "node:fs";
    const [dir, who] = process.argv.slice(1), file = runsFile(dir); while (!fs.existsSync(dir + "/go")); const seen = [];
    for (let i = 0; i < 30; i++) { const exec = "c" + i.toString(16); const row = { at: "t", exec, tier: "full", cmd: "c" };
      seen.push((who % 3 ? recover(file, { exec, row }) : publish(file, { ...row, result: who % 2 ? "pass" : "fail", who }, { link: who !== "6" })).result); }
    console.log(JSON.stringify(seen));`;
  fs.mkdirSync(dir, { recursive: true });
  const all = Array.from({ length: 8 }, (_, i) => new Promise((ok) => { const p = spawn(process.execPath, ["--input-type=module", "-e", code, dir, String(i)], { stdio: ["ignore", "pipe", "inherit"] }); let s = ""; p.stdout.on("data", (d) => { s += d; }); p.on("exit", () => ok(JSON.parse(s))); }));
  await new Promise((r) => setTimeout(r, 300));
  fs.writeFileSync(path.join(dir, "go"), "");
  await Promise.all(all);
  for (let i = 0; i < 30; i++) {
    const exec = `c${i.toString(16)}`, raw = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.exec === exec);
    assert.equal(of(exec).length, 1);
    assert.ok(new Set(raw.filter((x) => x.result !== "interrupted").map((x) => `${x.result} ${x.who}`)).size <= 1, JSON.stringify(raw));
  }
  assert.deepEqual(fs.readdirSync(done), []);
});
