// Which files a result speaks for, also when Git says that nothing changed.
// Run: node --test skills/instinct/scripts/project/evidence.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test, { beforeEach } from "node:test";
import { inputOf } from "./input.mjs";
import { append } from "./run-log.mjs";
import { git, log, policy, put, reap, repo, results, run, start, suite, tmp, until } from "./testkit.mjs";

beforeEach(reap);
const OLD = new Date("2026-01-01T00:00:00Z"), WIN = process.platform === "win32";
// The test of these repositories: it passes when a.txt says 1.
const CHECK = `node "${path.join(tmp, "check.mjs").replace(/\\/g, "/")}"`;
fs.writeFileSync(path.join(tmp, "check.mjs"), `import fs from "node:fs"; process.exit(fs.readFileSync("a.txt", "utf8").trim() === "1" ? 0 : 1);`);
const project = (name) => {
  const root = repo(name, "--test", `full=${CHECK}`, "--test", `affected=${CHECK}`);
  fs.utimesSync(path.join(root, "a.txt"), OLD, OLD);
  git(root, "update-index", "--refresh");
  return root;
};
const go = (root, tier = "full") => run(["run", "--tier", tier], root).status;
const check = (root, tier = "full") => run(["check", "--tier", tier], root).stdout;
// Everything of the user's that a command must leave alone.
const own = (root) => crypto.createHash("sha256").update(fs.readFileSync(path.join(root, ".git/index"))).update(fs.readFileSync(path.join(root, ".git/config"))).update(git(root, "ls-files", "-v")).digest("hex");
// Git keeps the change time of a file as whole seconds. So whether it sees an edit that kept the size and got the old time
// back depends on the second in which that edit was made. This writes the wanted second into the index, so that no test
// has to be lucky. a.txt is the first file in it, and its change time the first field.
function changeTime(root, second) {
  const file = path.join(root, ".git/index"), b = fs.readFileSync(file).subarray(0, -20);
  assert.equal(b.toString("latin1", 12 + 62, 12 + 67), "a.txt");
  if (second === undefined) return b.readUInt32BE(12);
  b.writeUInt32BE(second, 12);
  fs.writeFileSync(file, Buffer.concat([b, crypto.createHash("sha1").update(b).digest()]));
}
// The configuration of the user tells Git not to compare change times. The runner compares them for its own calls.
function sameSize(root, text, seen) {
  git(root, "config", "core.trustctime", "false");
  put(root, "a.txt", text);
  fs.utimesSync(path.join(root, "a.txt"), OLD, OLD);
  // On Windows Git keeps the time of creation there, which an edit does not move.
  const now = WIN ? changeTime(root) : Math.floor(fs.statSync(path.join(root, "a.txt")).ctimeMs / 1000);
  changeTime(root, seen ? now - 10 : now);
}
const HIDE = {
  "skip-worktree": (root, text) => { git(root, "update-index", "--skip-worktree", "a.txt"); put(root, "a.txt", text); },
  "assume-unchanged": (root, text) => { git(root, "update-index", "--assume-unchanged", "a.txt"); put(root, "a.txt", text); },
  "the same size and the old time": (root, text) => sameSize(root, text, false),
};

test("a change that Git does not list is found, and nothing recorded describes those files", () => {
  for (const [name, hide] of Object.entries(HIDE)) {
    const root = project(`hidden ${name}`);
    assert.equal(go(root), 0);
    assert.match(check(root), /^HIT/);
    hide(root, "2\n");
    assert.equal(git(root, "status", "--porcelain"), "", `${name}: Git sees nothing`);
    const before = own(root);
    assert.match(check(root), /^MISS: Git calls the tree clean, but a file differs from the commit: a\.txt/, name);
    const d = policy(root, "task-complete");
    assert.deepEqual([d.decision, d.reuse.valid], ["run", false], name);
    assert.match(d.reuse.why, /a\.txt/);
    assert.equal(go(root), 1);
    const last = results(root).at(-1);
    assert.deepEqual([last.result, last.dirty, last.hidden], ["fail", true, 1]);
    assert.ok(last.input.startsWith("dirty2:") && !JSON.stringify(last).includes("a.txt"), "no name of a file is recorded");
    assert.equal(own(root), before, `${name}: the flags, the index and the configuration are as they were`);
    // The commit itself still has its pass. The failure was of other files.
    put(root, "a.txt", "1\n");
    assert.match(check(root), /^HIT/, name);
  }
});

test("an edit that only the change time shows is found by the Git of the runner, whatever the user told Git", () => {
  const root = project("change time");
  assert.equal(go(root), 0);
  assert.match(check(root), /^HIT/);
  sameSize(root, "2\n", true);
  assert.equal(git(root, "status", "--porcelain"), "", "the Git of the user sees nothing");
  const before = own(root);
  assert.match(check(root), /^MISS: the tree has uncommitted changes/);
  const d = policy(root, "task-complete");
  assert.deepEqual([d.decision, d.reuse.valid], ["run", false]);
  assert.match(d.reuse.why, /uncommitted changes/);
  assert.equal(go(root), 1);
  const last = results(root).at(-1);
  assert.deepEqual([last.result, last.dirty, last.hidden], ["fail", true, undefined], "Git found it, so it was not hidden");
  assert.ok(last.input.startsWith("dirty2:") && !JSON.stringify(last).includes("a.txt"));
  assert.equal(own(root), before, "the index and the configuration are as they were");
  put(root, "a.txt", "1\n");
  assert.match(check(root), /^HIT/);
});

test("a pass on hidden changes proves nothing about the commit, and closes none of its failures", () => {
  for (const [name, hide] of Object.entries(HIDE)) {
    const root = project(`closes ${name}`);
    put(root, "a.txt", "2\n");
    git(root, "commit", "-qam", "red");
    fs.utimesSync(path.join(root, "a.txt"), OLD, OLD);
    git(root, "update-index", "--refresh");
    assert.equal(go(root), 1);
    const [f] = policy(root, "promote", "--from", "main", "--to", "main").failures;
    hide(root, "1\n");
    assert.equal(go(root), 0, "it passes with the hidden fix");
    assert.equal(run(["run", "--again", f.id], root).status, 0);
    assert.ok(results(root).slice(1).every((x) => x.dirty));
    assert.match(run(["since"], root).stdout, /No full pass is recorded/);
    // Another worktree of the same commit holds what was really committed.
    const other = path.join(tmp, `other ${name}`);
    git(root, "worktree", "add", "-q", "--detach", other);
    assert.match(check(other), /^MISS/);
    assert.equal(policy(other, "explicit-request", "--from", "main").failures[0].state, "open", name);
  }
});

test("a hidden edit while the test runs makes its result useless for others", async () => {
  const root = project("during"), gate = path.join(tmp, "gate");
  git(root, "update-index", "--skip-worktree", "a.txt");
  const p = start(["run", "--tier", "full", "--", suite("t", `gate=${gate}`)], root);
  await until("the test", () => fs.existsSync(path.join(tmp, "pids")));
  put(root, "a.txt", "2\n");
  fs.writeFileSync(gate, "");
  await p.over;
  assert.deepEqual(results(root).map((x) => [x.result, x.dirty, x.steady]), [["pass", false, false]]);
  assert.match(p.out, /files changed during the run[\s\S]*a\.txt/);
});

test("a flag, a new time or a different line ending is no change", async () => {
  const root = project("same");
  assert.equal(go(root), 0);
  git(root, "update-index", "--skip-worktree", "a.txt");
  git(root, "update-index", "--assume-unchanged", "sub/b.txt");
  assert.match(check(root), /^HIT/);
  put(root, "a.txt", "1\n");
  assert.match(check(root), /^HIT/, "written again with the same content");

  const ends = repo("ends");
  put(ends, ".gitattributes", "*.crlf text eol=crlf\n*.up filter=up\n*.bin binary\n");
  git(ends, "config", "filter.up.clean", "tr a-z A-Z");
  for (const [f, text] of [["x.crlf", "a\r\nb\r\n"], ["y.up", "abc\n"], ["z.bin", "a\r\n\0"], ["ไทย และ ช่องว่าง.txt", "1\n"], ...(WIN ? [] : [['a "quoted"\nname', "1\n"]])]) put(ends, f, text);
  git(ends, "add", "-A");
  git(ends, "commit", "-qm", "ends");
  // Committed with CRLF although a rule would convert it: Git leaves such a file as it is.
  put(ends, "old.txt", "a\r\nb\r\n");
  git(ends, "add", "-A");
  git(ends, "commit", "-qm", "old");
  git(ends, "config", "core.autocrlf", "true");
  for (let i = 0; i < 2; i++) {
    const s = await inputOf(ends);
    assert.deepEqual([s.dirty, s.why, s.input], [false, undefined, s.tree]);
  }
  put(ends, "y.up", "abd\n");
  assert.equal((await inputOf(ends)).dirty, true);
});

test("a file that was compared once is read again when it changes, however fast", async () => {
  const root = project("fast"), file = path.join(root, "a.txt"), base = await inputOf(root), seen = [];
  git(root, "update-index", "--assume-unchanged", "a.txt");
  for (let i = 0; i < 12; i++) {
    fs.writeFileSync(file, i % 2 ? "1\n" : "3\n");
    fs.utimesSync(file, OLD, OLD);
    seen.push((await inputOf(root)).dirty === !(i % 2));
  }
  assert.ok(seen.every(Boolean), seen.join(" "));
  assert.equal((await inputOf(root)).input, base.input);
  // What it remembers is a help and never needed.
  const store = path.join(root, ".git/instinct/files.json");
  await new Promise((r) => setTimeout(r, 200));
  await inputOf(root);
  assert.ok(Object.keys(JSON.parse(fs.readFileSync(store, "utf8")).files).length >= 2);
  for (const bad of ["", "{", "[]", '{"version":1,"files":null}', '{"version":9,"files":{}}']) {
    fs.writeFileSync(store, bad);
    assert.equal((await inputOf(root)).input, base.input, bad);
  }
});

test("uncommitted files are named by their content", async () => {
  const root = project("dirty"), at = path.join(root, "new.txt"), names = [];
  const is = async (text) => { fs.writeFileSync(at, text); fs.utimesSync(at, OLD, OLD); const s = await inputOf(root); assert.ok(s.dirty && s.input, s.why); names.push(s.input); };
  await is("aaaa");
  await is("bbbb");
  await is("aaaa");
  assert.equal(names[0], names[2]);
  assert.notEqual(names[0], names[1], "the same name, size and time, and other content");
  // Staged or not is a difference as well, since a test may read the index.
  git(root, "add", "new.txt");
  assert.notEqual((await inputOf(root)).input, names[2]);
  // Large changes, which a diff in a buffer would cut off.
  const big = Buffer.alloc(48 << 20, "x");
  const both = [];
  for (const last of ["1", "2"]) { big[big.length - 1] = last.charCodeAt(0); put(root, "a.txt", big); both.push((await inputOf(root)).input); }
  assert.ok(both[0] && both[1] && both[0] !== both[1]);
  put(root, "a.txt", "1\n");
  // Too many to read: no name, and never the same name for two states.
  for (let i = 0; i < 5001; i++) fs.writeFileSync(path.join(root, `n${i}`), "");
  const many = await inputOf(root);
  assert.deepEqual([many.dirty, many.input], [true, null]);
  assert.match(many.why, /too many/);
});

test("a sparse checkout is told apart from an edit, and its pass is never one of the whole", async () => {
  const root = project("sparse"), other = path.join(tmp, "whole");
  git(root, "worktree", "add", "-q", "--detach", other);
  git(root, "sparse-checkout", "set", "--no-cone", "/*", "!/sub/");
  assert.ok(!fs.existsSync(path.join(root, "sub/b.txt")));
  const before = own(root);
  assert.equal(go(root), 0);
  const [x] = results(root);
  assert.deepEqual([x.dirty, x.left, x.steady], [false, 1, true]);
  assert.match(check(root), /^MISS: .*sparse checkout that leaves out 1 files/);
  assert.match(check(other), /^MISS: .*sparse checkout/);
  assert.equal(policy(other, "explicit-request", "--from", "main").decision, "run");
  assert.equal(own(root), before);
  // A pass of the whole is one of the commit, wherever it is asked for.
  assert.equal(go(other), 0);
  assert.match(check(other), /^HIT/);
  assert.match(check(root), /^HIT/);
  // A file that is back although the checkout leaves it out counts by its content.
  put(root, "sub/b.txt", "1\n");
  assert.equal((await inputOf(root)).sparse, undefined);
  put(root, "sub/b.txt", "2\n");
  assert.equal((await inputOf(root)).dirty, true);
  git(root, "config", "sparse.expectFilesOutsideOfPatterns", "true"); // then Git goes on hiding it
  assert.equal(git(root, "status", "--porcelain"), "");
  assert.equal((await inputOf(root)).dirty, true);
});

test("a sparse pass closes only what failed without the same files", () => {
  const root = project("sparse close"), tree = git(root, "rev-parse", "HEAD^{tree}");
  const row = (s, result, more) => ({ at: `2026-01-05T09:00:${s}5.000Z`, started: `2026-01-05T09:00:${s}0.000Z`, tier: "full", cmd: CHECK, cwd: ".", tree, head: "x", dirty: false, input: tree, proof: "content", steady: true, result, seconds: 5, env: { os: `${process.platform}-${process.arch}` }, ...more });
  const state = (...list) => { fs.rmSync(log(root), { force: true }); for (const x of list) append(log(root), x); return policy(root, "explicit-request").failures[0].state; };
  const A = { sparse: "aaaa", left: 1 }, B = { sparse: "bbbb", left: 2 };
  assert.equal(state(row(1, "fail"), row(2, "pass", A)), "open", "a whole failure and a sparse pass");
  assert.equal(state(row(1, "fail", A), row(2, "pass", A)), "passed later");
  assert.equal(state(row(1, "fail", A), row(2, "pass", B)), "open");
  assert.equal(state(row(1, "fail", A), row(2, "pass")), "passed later", "the whole is what ships");
  // Rows from before the files were compared: a failure still counts, and a pass is history that proves nothing now.
  assert.equal(state(row(1, "fail", { proof: undefined }), row(2, "pass")), "passed later");
  assert.equal(state(row(1, "fail"), row(2, "pass", { proof: undefined })), "open");
  const text = fs.readFileSync(log(root), "utf8");
  state(row(1, "pass", { proof: undefined }), row(2, "fail", { cmd: "x" }));
  assert.match(check(root), /^MISS: .*older runner, which believed git status/);
  assert.match(run(["since"], root).stdout, /No full pass/);
  assert.ok(text.length > 0 && !run(["stats"], root).stdout.includes("undefined"));
});

test("a submodule counts with everything in it", async () => {
  const inner = repo("inner"), root = project("outer");
  git(root, "-c", "protocol.file.allow=always", "submodule", "--quiet", "add", inner.replace(/\\/g, "/"), "mod");
  git(root, "commit", "-qm", "mod");
  assert.deepEqual([(await inputOf(root)).dirty, (await inputOf(root)).sparse], [false, undefined]);
  git(path.join(root, "mod"), "update-index", "--skip-worktree", "a.txt");
  put(root, "mod/a.txt", "9\n");
  assert.equal(git(root, "status", "--porcelain"), "");
  const s = await inputOf(root);
  assert.ok(s.dirty, "hidden inside it");
  assert.match(s.why, /mod/);
  // Cloned without it: the run does not have those files.
  const clone = path.join(tmp, "clone");
  git(tmp, "clone", "-q", root.replace(/\\/g, "/"), clone);
  assert.equal((await inputOf(clone)).left, 1);
});

test("files that cannot be read stop every use of an earlier result, and say so", { skip: !WIN && process.getuid?.() === 0 && "root can read everything" }, async () => {
  const root = project("locked"), file = path.join(root, "a.txt");
  assert.equal(go(root), 0);
  git(root, "update-index", "--assume-unchanged", "a.txt");
  put(root, "a.txt", "1\n");
  const who = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
  if (WIN) execFileSync("icacls", [file, "/deny", `${who}:(RD)`], { stdio: "ignore" }); else fs.chmodSync(file, 0);
  try {
    const s = await inputOf(root);
    assert.deepEqual([s.dirty, s.input], [true, null]);
    assert.match(check(root), /^MISS: nothing proves which files these are: .*could not be read/);
    assert.equal(policy(root, "task-complete").decision, "run");
  } finally { if (WIN) execFileSync("icacls", [file, "/remove:d", who], { stdio: "ignore" }); else fs.chmodSync(file, 0o644); }
  assert.match(check(root), /^HIT/);
  // An index that Git cannot read is no clean tree.
  fs.writeFileSync(path.join(root, ".git/index"), "broken");
  assert.match(check(root), /^MISS: nothing proves/);
});
