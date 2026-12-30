// How many heavy runs this computer takes at once, over every project.
// Run: node --test skills/instinct/scripts/project/slots.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test, { beforeEach } from "node:test";
import { self } from "./proc.mjs";
import { alive, git, here, HOME, log, pids, policy, put, reap, repo, results, run, running, set, start, suite, tmp, until } from "./testkit.mjs";

const SLOTS = path.join(HOME, "slots"), WIN = process.platform === "win32";
let n = 0, gate;
beforeEach(() => { reap(); fs.rmSync(SLOTS, { recursive: true, force: true }); n++; gate = path.join(tmp, `gate${n}`).replace(/\\/g, "/"); });
const open = (g = gate) => fs.writeFileSync(g, "");
const held = () => { try { return fs.readdirSync(SLOTS).filter((f) => f.endsWith(".json")); } catch { return []; } };
const machine = (...args) => { const r = run(["machine", ...args], tmp, { script: "project.mjs" }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
const go = (root, name, { tier = "affected", args = [], how = [`gate=${gate}`], ...more } = {}) => start(["run", "--tier", tier, ...args, "--", suite(name, ...how)], root, more);
const up = (name) => until(`${name} to start`, () => pids(name).length);
const queued = (p) => until("a run in the line", () => /QUEUED/.test(p.out));
const code = async (p) => (await p.over).code;
// Writes down when it is there and when it leaves.
fs.writeFileSync(path.join(tmp, "stay.mjs"), `import fs from "node:fs"; const [w, log] = process.argv.slice(2); fs.appendFileSync(log, "+" + w + "\\n"); setTimeout(() => fs.appendFileSync(log, "-" + w + "\\n"), 250);`);

test("heavy runs of all projects together never take more than there is, and whole runs alone", async () => {
  const roots = [repo("one", "--weight", "full=whole"), repo("two", "--weight", "full=whole")], book = path.join(tmp, "book").replace(/\\/g, "/");
  const all = Array.from({ length: 14 }, (_, i) => start(["run", "--tier", i % 5 === 2 ? "full" : "affected", "--", `node "${path.join(tmp, "stay.mjs").replace(/\\/g, "/")}" ${i % 5 === 2 ? 2 : 1} "${book}" ${i}`], roots[i % 2]));
  assert.deepEqual([...new Set(await Promise.all(all.map(code)))], [0], all.map((p) => p.out).join("\n"));
  let now = 0, most = 0;
  for (const l of fs.readFileSync(book, "utf8").trim().split("\n")) { now += Number(l); most = Math.max(most, now); assert.ok(now <= 2, "too many at once"); }
  assert.deepEqual([now, most], [0, 2]);
  assert.deepEqual(held(), []);
  const rows = roots.flatMap(results);
  assert.equal(rows.length, 14);
  assert.ok(rows.every((x) => x.queue === "controlled") && rows.some((x) => x.queued > 0));
  assert.deepEqual([...new Set(rows.map((x) => x.weight))].sort(), ["heavy", "whole"]);
});

test("nobody overtakes a run that needs everything, and a light run waits for nobody", async () => {
  const root = repo("order", "--weight", "full=whole"), other = repo("order two");
  const first = go(root, "first");
  await up("first");
  const whole = go(root, "whole", { tier: "full" });
  await queued(whole);
  const late = go(other, "late");
  await queued(late);
  assert.deepEqual([pids("whole").length, pids("late").length], [0, 0], "there is room for the late one, and it does not take it");
  assert.equal(run(["run", "--tier", "focused", "--", suite("light")], root).status, 0);
  open();
  assert.deepEqual([await code(first), await code(whole), await code(late)], [0, 0, 0]);
  const at = (r, name) => results(r).find((x) => x.cmd.includes(` ${name} `));
  assert.ok(at(root, "whole").started >= at(root, "first").at);
  assert.ok(at(other, "late").started >= at(root, "whole").at);
  assert.equal(at(root, "whole").seconds < at(root, "whole").queued + 1, true, "waiting is counted apart");
  // What stands in the line says nothing about the project.
  const p = go(root, "secret-name", { how: [`gate=${gate}x`] });
  await up("secret-name");
  const text = fs.readFileSync(path.join(SLOTS, held()[0]), "utf8");
  assert.deepEqual(Object.keys(JSON.parse(text)).filter((k) => !["pid", "born", "host", "boot"].includes(k)), []);
  open(`${gate}x`);
  await p.over;
});

test("a place comes back when its run is cancelled, killed or times out, and a run that gives up leaves the others alone", async () => {
  machine("--slots", "1");
  const root = repo("back");
  const holds = go(root, "holds");
  await up("holds");
  const quits = go(root, "quits"), next = go(root, "next");
  await queued(quits);
  await queued(next);
  if (WIN) quits.kill(); else { quits.kill("SIGINT"); assert.equal(await code(quits), 130); assert.match(quits.out, /CANCELLED before it started/); }
  await until("its ticket to go", () => held().length === 2);
  assert.ok(alive(pids("holds")[0]));
  // The worker that holds the place dies.
  const mine = held().sort()[0];
  process.kill(JSON.parse(fs.readFileSync(path.join(SLOTS, mine), "utf8")).pid, "SIGKILL");
  await up("next");
  open();
  assert.equal(await code(next), 0);
  assert.equal(await code(holds), 137);
  assert.equal(pids("quits").length, 0);
  const slow = go(root, "slow", { args: ["--timeout", "0.03"], how: ["hold"] });
  await up("slow");
  const after = go(root, "after", { how: [] });
  assert.equal(await code(slow), 124);
  assert.equal(await code(after), 0);
  assert.ok(!alive(pids("slow")[0]));
  assert.deepEqual([held(), running(root)], [[], []]);
  machine("--slots", "2");
});

test("tickets of the dead hold nobody up, also when their number went to another process", async () => {
  const root = repo("dead"), me = await self();
  fs.mkdirSync(SLOTS, { recursive: true });
  const ticket = (i, body) => fs.writeFileSync(path.join(SLOTS, `all~00000000000${i}~99~${"a".repeat(i)}.json`), typeof body === "string" ? body : JSON.stringify(body));
  ticket(1, { ...me, pid: 2 ** 22 - 3 });
  ticket(2, "{");
  // This very process, which is alive and began at another time than the ticket says.
  ticket(3, { ...me, born: WIN ? "1000" : process.platform === "linux" ? "1" : "Thu Jan  1 00:00:00 1970" });
  if (me.boot) ticket(4, { ...me, boot: "another start of the computer" });
  assert.equal(run(["run", "--tier", "affected", "--", suite("t")], root).status, 0);
  assert.deepEqual(held(), []);
});

test("a run whose turn does not come is BUSY, which is no result and changes none", async () => {
  machine("--slots", "1", "--queue-minutes", "0.04");
  const root = repo("busy"), holds = go(root, "holds");
  await up("holds");
  const cmd = suite("t");
  const before = fs.existsSync(log(root));
  const r = run(["run", "--tier", "affected", "--", cmd], root);
  assert.equal(r.status, 75, r.stdout);
  assert.match(r.stdout, /BUSY: it did not start, because its turn did not come within 0\.04 minutes\. 1 heavy runs? w/);
  assert.deepEqual([pids("t").length, fs.existsSync(log(root)), held().length], [0, before, 1]);
  assert.equal(policy(root, "task-complete", "--cmd", cmd).decision, "run");
  // Those who wait for one that waits give up in the same time, and not one after another.
  const t = performance.now(), all = Array.from({ length: 4 }, () => start(["run", "--tier", "affected", "--", cmd], root));
  assert.deepEqual(await Promise.all(all.map(code)), [75, 75, 75, 75]);
  assert.ok(performance.now() - t < 8000, `${performance.now() - t} ms`);
  open();
  assert.equal(await code(holds), 0);
  machine("--slots", "2", "--queue-minutes", "30");
});

test("when nothing can hold the line, the run goes on and says that nothing limits it", () => {
  const root = repo("no line");
  fs.writeFileSync(SLOTS, "a file where the folder should be");
  let r = run(["run", "--tier", "affected", "--", suite("t")], root);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /UNCONTROLLED/);
  fs.rmSync(SLOTS);
  assert.match(machine("--slots", "0"), /nothing limits/);
  r = run(["run", "--tier", "affected", "--", suite("t")], root);
  assert.equal(r.status, 0);
  assert.deepEqual(results(root).map((x) => [x.result, x.queue]), [["pass", "uncontrolled"], ["pass", "uncontrolled"]]);
  machine("--slots", "2");
});

test("a run inside a test takes no second place, and cannot take the whole computer from inside one", async () => {
  machine("--slots", "1");
  const root = repo("nested", "--weight", "full=whole");
  fs.writeFileSync(path.join(tmp, "outer.mjs"), `import { spawnSync } from "node:child_process"; const [tier, ...cmd] = process.argv.slice(2); process.exit(spawnSync(process.execPath, [${JSON.stringify(path.join(here, "test-runs.mjs"))}, "run", "--tier", tier, "--", ...cmd], { stdio: "inherit" }).status);`);
  const outer = (tier, inner, word) => run(["run", "--tier", tier, "--", "node", path.join(tmp, "outer.mjs"), inner, "node", path.join(tmp, "suite.mjs"), word], root);
  assert.equal(outer("affected", "affected", "in1").status, 0);
  assert.equal(results(root)[0].queue, "inside");
  assert.equal(results(root)[1].queue, "controlled");
  machine("--slots", "2");
  const r = outer("affected", "full", "in2");
  assert.equal(r.status, 75, r.stdout);
  assert.match(r.stdout, /BUSY[\s\S]*needs the whole computer/);
  assert.equal(outer("full", "full", "in3").status, 0);
  assert.equal(outer("focused", "affected", "in4").status, 0);
  assert.equal(results(root).at(-2).queue, "controlled", "inside a light run it needs a place of its own");
  // A name that is left over from a run that ended opens no way past the line.
  machine("--slots", "1");
  const holds = go(root, "holds");
  await up("holds");
  const p = go(root, "sneaks", { env: { INSTINCT_RUNS: results(root)[0].exec } });
  await queued(p);
  assert.equal(pids("sneaks").length, 0);
  open();
  assert.deepEqual([await code(holds), await code(p)], [0, 0]);
  machine("--slots", "2");
});

test("ten that ask for one test take one place, and a run tests the files it has when its turn comes", async () => {
  machine("--slots", "1");
  const root = repo("both"), holds = go(root, "holds");
  await up("holds");
  const ten = Array.from({ length: 10 }, () => go(root, "same", { how: ["ms=50"] }));
  await until("all of them to wait", () => ten.every((p) => /WAITING|QUEUED/.test(p.out)));
  assert.equal(held().length, 2);
  put(root, "a.txt", "2\n");
  git(root, "commit", "-qam", "new");
  open();
  assert.deepEqual(await Promise.all(ten.map(code)), Array(10).fill(0));
  assert.equal(pids("same").length, 1);
  assert.equal(results(root).at(-1).tree, git(root, "rev-parse", "HEAD^{tree}"));
  await holds.over;
  machine("--slots", "2");
});

test("the settings are read before anything starts", () => {
  const root = repo("settings", "--weight", "focused=heavy", "--weight", "full=whole", "--test", `full=${suite("t")}`);
  const weight = (tier) => run(["run", "--tier", tier, "--dry-run", "--", "x"], root).stdout.match(/weight: +(\w+)/)?.[1];
  assert.deepEqual(["focused", "affected", "full"].map(weight), ["heavy", "heavy", "whole"]);
  assert.match(run(["show"], root, { script: "project.mjs" }).stdout, /full .*\(whole\)/);
  set(root, "--weight", "focused=default");
  assert.equal(weight("focused"), "light");
  const bad = (script, ...args) => assert.equal(run(args, root, { script }).status, 2, args.join(" "));
  for (const x of ["full=2", "full=", "fast=heavy", "full=constructor"]) bad("project.mjs", "set", "--weight", x);
  for (const x of ["-1", "1.5", "65", "many", ""]) bad("project.mjs", "machine", `--slots=${x}`);
  for (const x of ["0", "none", "soon"]) bad("project.mjs", "machine", "--queue-minutes", x);
  const file = path.join(HOME, "projects.json"), good = fs.readFileSync(file, "utf8");
  for (const change of [(r) => { r.runner = { slots: "two" }; }, (r) => { r.runner = { queueMinutes: 0 }; }, (r) => { r.projects.settings.runner.weights.full = "huge"; }]) {
    const reg = JSON.parse(good);
    change(reg);
    fs.writeFileSync(file, JSON.stringify(reg));
    bad("test-runs.mjs", "run", "--tier", "full");
  }
  fs.writeFileSync(file, good);
  assert.equal(pids("t").length, 0);
});
