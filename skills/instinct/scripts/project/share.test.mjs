// Several agents ask for the same test at the same time: it runs once, and each gets an answer that holds.
// Run: node --test skills/instinct/scripts/project/share.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test, { beforeEach } from "node:test";
import { append } from "./run-log.mjs";
import { alive, env, git, here, HOME, lines, log, pids, policy, put, reap, repo, results, run, running, start, suite, tmp, until } from "./testkit.mjs";

// Room for all of them: how many run at once is another matter (slots.test.mjs).
fs.mkdirSync(HOME, { recursive: true });
fs.writeFileSync(path.join(HOME, "projects.json"), JSON.stringify({ version: 1, projects: {}, runner: { slots: 64 } }));
let n = 0, gate, count;
beforeEach(() => { reap(); n++; gate = path.join(tmp, `gate${n}`).replace(/\\/g, "/"); count = path.join(tmp, `count${n}`).replace(/\\/g, "/"); });
const open = () => fs.writeFileSync(gate, "");
const ran = () => (fs.existsSync(count) ? fs.readFileSync(count, "utf8").length : 0);
const cmd = (...more) => suite("t", `count=${count}`, `gate=${gate}`, ...more);
const go = (root, c, { args = [], tier = "affected", ...more } = {}) => start(["run", "--tier", tier, ...args, "--", c], root, more);
const shared = (root) => lines(root).filter((x) => x.kind === "shared");
const waits = (p) => until("a run that waits", () => /WAITING/.test(p.out));
// One run that holds the gate, and others that wait for it.
async function party(root, c, size, more) {
  const first = go(root, c, more);
  await until("the first one", () => ran() === 1);
  const rest = Array.from({ length: size - 1 }, () => go(root, c, more));
  for (const p of rest) await waits(p);
  return [first, ...rest];
}
const codes = async (list) => (await Promise.all(list.map((p) => p.over))).map((x) => x.code);

test("two and ten that ask for the same test get one run and one answer", async () => {
  for (const [size, how, code, word] of [[2, "exit=0", 0, "PASS"], [10, "exit=0", 0, "PASS"], [3, "exit=7", 7, "FAIL"]]) {
    const root = repo(`party ${size} ${word}`);
    for (const f of [gate, count]) fs.rmSync(f, { force: true });
    const all = await party(root, cmd(how), size);
    open();
    assert.deepEqual(await codes(all), Array(size).fill(code));
    assert.equal(ran(), 1, "it ran once");
    assert.equal(results(root).length, 1);
    assert.deepEqual(shared(root).map((x) => [x.of, x.gave]), Array(size - 1).fill([results(root)[0].exec, word.toLowerCase()]));
    for (const p of all.slice(1)) {
      assert.match(p.out, new RegExp(`SHARED ${word} affected: run ${results(root)[0].exec} `));
      assert.equal(/--fresh/.test(p.out.split("SHARED")[1]), word === "FAIL");
    }
    assert.deepEqual(running(root), []);
    // A shared answer adds no evidence: one pass or one failure, whoever asks.
    const d = policy(root, "task-complete", "--cmd", cmd(how));
    assert.deepEqual([d.decision, d.failures.length], word === "PASS" ? ["reuse", 0] : ["run", 1]);
    assert.match(run(["stats"], root).stdout, new RegExp(`shared: ${size - 1} asked`));
  }
});

test("a run that did not finish is no answer, and exactly one of those who wait runs it", async () => {
  const root = repo("no answer");
  // The first one is ended together with its worker, or by its caller.
  for (const how of ["worker", "caller"]) {
    for (const f of [gate, count]) fs.rmSync(f, { force: true });
    fs.rmSync(log(root), { force: true });
    reap();
    const all = await party(root, cmd(), 4);
    const worker = JSON.parse(fs.readFileSync(path.join(root, ".git/instinct/running", running(root).sort()[0]), "utf8"));
    if (how === "worker") process.kill(worker.pid, "SIGKILL"); else all[0].kill("SIGKILL");
    await until("the next one", () => ran() === 2);
    open();
    assert.deepEqual((await codes(all)).slice(1), [0, 0, 0], how);
    assert.equal(ran(), 2, how);
    assert.deepEqual(results(root).map((x) => x.result).sort(), ["interrupted", "pass"]);
    assert.equal(shared(root).length, 2);
    assert.equal(policy(root, "task-complete", "--cmd", cmd()).decision, "reuse");
  }
});

test("a timeout is shared with who would have stopped it as well", async () => {
  const root = repo("timeout");
  const first = go(root, cmd(), { args: ["--timeout", "0.05"] });
  await until("the first one", () => ran() === 1);
  const same = go(root, cmd(), { args: ["--timeout", "0.05"] }), longer = go(root, cmd(), { args: ["--timeout", "5"] });
  assert.equal((await first.over).code, 124);
  await until("the longer one runs it", () => ran() === 2);
  assert.equal((await same.over).code, 124, same.out);
  open();
  assert.equal((await longer.over).code, 0, longer.out);
  assert.equal(policy(root, "task-complete", "--cmd", cmd()).failures[0].state, "passed later");
  // Behind one that may go on for much longer, it gives up after its own limit and says so.
  for (const f of [gate, count]) fs.rmSync(f, { force: true });
  const slow = go(root, cmd(), { args: ["--timeout", "none"] });
  await until("the slow one", () => ran() === 1);
  const before = fs.readFileSync(log(root), "utf8"), busy = go(root, cmd(), { args: ["--timeout", "0.03"] });
  assert.equal((await busy.over).code, 75, busy.out);
  assert.match(busy.out, /BUSY: it did not start, because[\s\S]*nothing was recorded/);
  assert.equal(fs.readFileSync(log(root), "utf8"), before);
  open();
  assert.equal((await slow.over).code, 0);
});

test("one that stops waiting leaves the run alone", async () => {
  const root = repo("leaves"), all = await party(root, cmd(), 3);
  all[1].kill("SIGKILL");
  await until("its ticket", () => running(root).length === 2);
  assert.ok(pids("t").every(alive));
  open();
  assert.deepEqual([(await all[0].over).code, (await all[2].over).code], [0, 0]);
  assert.equal(ran(), 1);
  assert.deepEqual(results(root).map((x) => x.result), ["pass"], "nothing is recorded for the one that left");
});

test("only the same test is shared: another command, folder, tier, tool, variable or repository runs by itself", async () => {
  const tool = path.join(tmp, "tool"), probe = `node -p "require('fs').readFileSync('${tool.replace(/\\/g, "/")}','utf8')"`;
  fs.writeFileSync(tool, "1");
  const root = repo("different", "--test-env", probe), twin = path.join(tmp, "twin repository");
  fs.cpSync(root, twin, { recursive: true });
  const first = go(root, cmd());
  await until("the first one", () => ran() === 1);
  const others = [go(root, cmd("exit=0")), go(path.join(root, "sub"), cmd()), go(root, cmd(), { tier: "focused" }), go(root, cmd(), { env: { CI: "1" } }), go(root, cmd(), { env: { E2E_TARGET: "other" } }), go(twin, cmd())];
  await until("all of them", () => ran() === 7);
  fs.writeFileSync(tool, "2");
  others.push(go(root, cmd()));
  await until("the one with another tool", () => ran() === 8);
  assert.ok(others.every((p) => !/WAITING/.test(p.out)));
  // A probe that says nothing is unknown, and two unknowns are not the same.
  fs.rmSync(tool);
  others.push(go(root, cmd()), go(root, cmd()));
  await until("both", () => ran() === 10);
  open();
  assert.deepEqual(await codes([first, ...others]), Array(10).fill(0));
  assert.equal(shared(root).length + shared(twin).length, 0);
  // No value of a variable is written down.
  assert.ok(!fs.readFileSync(log(root), "utf8").includes("E2E_TARGET"));
});

test("another worktree with the same files shares, and uncommitted files never do", async () => {
  const root = repo("trees"), other = path.join(tmp, "tree two");
  git(root, "worktree", "add", "-q", "--detach", other);
  const first = go(root, cmd());
  await until("the first one", () => ran() === 1);
  const there = go(other, cmd());
  await waits(there);
  put(root, "a.txt", "2\n");
  // The leader's own files changed while it ran, so its pass is no answer for the other one.
  open();
  assert.deepEqual(await codes([first, there]), [0, 0]);
  assert.deepEqual([ran(), shared(root).length], [2, 0]);
  // The same change in both, by content. Still two runs.
  fs.rmSync(gate);
  put(other, "a.txt", "2\n");
  const dirty = [go(root, cmd()), go(other, cmd())];
  await until("both", () => ran() === 4);
  open();
  assert.deepEqual(await codes(dirty), [0, 0]);
  assert.ok(dirty.every((p) => !/WAITING/.test(p.out)));
});

test("files or tools that change while it waits send it back to look again", async () => {
  const tool = path.join(tmp, "tool two"), root = repo("moves", "--test-env", `node -p "require('fs').readFileSync('${tool.replace(/\\/g, "/")}','utf8')"`), other = path.join(tmp, "tree three");
  fs.writeFileSync(tool, "1");
  git(root, "worktree", "add", "-q", "--detach", other);
  for (const [i, change] of [() => { put(other, "a.txt", "3\n"); git(other, "commit", "-qam", "new"); }, () => fs.writeFileSync(tool, "2")].entries()) {
    git(other, "checkout", "-q", "--detach", "main");
    fs.writeFileSync(tool, "1");
    for (const f of [gate, count]) fs.rmSync(f, { force: true });
    const first = go(root, cmd(`ms=${i}`));
    await until("the first one", () => ran() === 1);
    const waiting = go(other, cmd(`ms=${i}`));
    await waits(waiting);
    change();
    open();
    assert.deepEqual(await codes([first, waiting]), [0, 0]);
    assert.equal(ran(), 2);
    assert.match(waiting.out, /Something changed/);
    assert.ok(!/SHARED/.test(waiting.out));
    assert.equal(results(root).at(-1).tree, git(other, "rev-parse", "HEAD^{tree}"), "it ran on the files it has now");
  }
});

test("--fresh runs after the other one, and --again takes only a run that began after the failure", async () => {
  const root = repo("fresh"), first = go(root, cmd());
  await until("the first one", () => ran() === 1);
  const fresh = go(root, cmd(), { args: ["--fresh"] });
  await waits(fresh);
  assert.equal(ran(), 1);
  // It shares with whoever comes after it.
  open();
  assert.deepEqual(await codes([first, fresh]), [0, 0]);
  assert.deepEqual([ran(), shared(root).length], [2, 0]);

  // The run that is on its way began before this failure ended, so its pass does not answer it.
  for (const f of [gate, count]) fs.rmSync(f, { force: true });
  fs.rmSync(log(root), { force: true });
  const old = go(root, cmd());
  await until("the old one", () => ran() === 1);
  const tree = git(root, "rev-parse", "HEAD^{tree}"), now = new Date().toISOString();
  append(log(root), { at: now, started: now, tier: "affected", cmd: cmd(), cwd: ".", tree, head: "x", dirty: false, input: tree, proof: "content", steady: true, result: "fail", seconds: 1, env: { os: `${process.platform}-${process.arch}` }, exec: "feed" });
  const [f] = policy(root, "task-complete", "--cmd", cmd()).failures;
  const again = start(["run", "--again", f.id], root), plain = go(root, cmd());
  await waits(again);
  await waits(plain);
  open();
  assert.deepEqual(await codes([old, again, plain]), [0, 0, 0]);
  assert.equal(ran(), 2, "one more, for the two that could not use the old pass");
  assert.equal(policy(root, "task-complete", "--cmd", cmd()).failures[0].state, "passed later");
});

test("a test that asks for itself runs inside itself, and waits neither for its own ticket nor for its own place", async () => {
  repo("nest", "--weight", "full=heavy", "--timeout", "full=1");
  run(["machine", "--slots", "1"], tmp, { script: "project.mjs" });
  try {
    // The command asks for exactly the test that it is part of. It stops at the second level, whose exit code it hands on.
    const root = path.join(tmp, "nest"), book = path.join(tmp, "levels"), script = path.join(tmp, "nest.mjs").replace(/\\/g, "/"), nest = `node "${script}"`;
    fs.writeFileSync(script, `import { spawnSync } from "node:child_process"; import fs from "node:fs";
const level = process.env.INSTINCT_RUNS.split(" ").length; fs.appendFileSync(${JSON.stringify(book)}, level + "\\n");
if (level >= 2) process.exit(Number(process.env.ENDS));
process.exit(spawnSync(process.execPath, [${JSON.stringify(path.join(here, "test-runs.mjs"))}, "run", "--tier", "full", "--", ${JSON.stringify(nest)}], { stdio: "inherit" }).status);`);
    for (const [ends, result] of [["0", "pass"], ["7", "fail"]]) {
      for (const f of [book, log(root)]) fs.rmSync(f, { force: true });
      const r = run(["run", "--tier", "full", "--", nest], root, { env: { ENDS: ends } });
      assert.equal(r.status, Number(ends), r.stdout + r.stderr);
      assert.equal(fs.readFileSync(book, "utf8"), "1\n2\n", "it ran twice, one inside the other");
      const [inner, outer] = results(root);
      assert.equal(results(root).length, 2);
      assert.deepEqual([inner.result, inner.exit, inner.queue, outer.result, outer.exit, outer.queue], [result, Number(ends), "inside", result, Number(ends), "controlled"]);
      assert.deepEqual([inner.cmd, inner.tier, inner.input, inner.cwd], [outer.cmd, outer.tier, outer.input, outer.cwd], "the very same test");
      assert.notEqual(inner.exec, outer.exec);
      assert.ok(inner.started >= outer.started, "and the inner one is the first line, because it ended first");
      assert.ok(!/WAITING|QUEUED|BUSY|SHARED/.test(r.stdout), r.stdout);
      assert.equal(shared(root).length, 0);
      assert.deepEqual([running(root), fs.readdirSync(path.join(HOME, "slots"))], [[], []]);
    }
  } finally { run(["machine", "--slots", "64"], tmp, { script: "project.mjs" }); }
});

test("tickets of the dead hold nobody up", async () => {
  const root = repo("inside");
  // Tickets that a crash left, a half written one, and names that are no ticket.
  const dir = path.join(root, ".git/instinct/running"), first = go(root, cmd());
  await until("the first one", () => ran() === 1);
  const [mine] = running(root), key = mine.split("~")[0], t = JSON.parse(fs.readFileSync(path.join(dir, mine), "utf8"));
  open();
  await first.over;
  fs.writeFileSync(path.join(dir, `${key}~000000000001~1~aaaa.json`), JSON.stringify({ ...t, exec: "aaaa", pid: 2 ** 22 - 3, row: undefined, shell: undefined }));
  fs.writeFileSync(path.join(dir, `${key}~choosing~bbbb.json`), JSON.stringify({ ...t, exec: "bbbb", pid: 2 ** 22 - 3, row: undefined, shell: undefined }));
  fs.writeFileSync(path.join(dir, `${key}~000000000002~1~cccc.json`), '{"exec":');
  fs.writeFileSync(path.join(dir, "notes.txt"), "x");
  assert.equal(await go(root, cmd()).over.then((x) => x.code), 0);
  assert.deepEqual(fs.readdirSync(dir), ["notes.txt"]);
  assert.ok(env.INSTINCT_HOME.startsWith(tmp));
});
