// What the owner is told about each piece of work, and about each install. (n) after a name is the case of the acceptance
// list in docs/task/evidence-observability.md.
// Run: node --test skills/instinct/scripts/project/observe.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { git, HOME, lines, log, put, repo as made, run, start, suite, tmp } from "./testkit.mjs";

const repo = (name, ...settings) => made(name, "--mode", "ask", ...settings);

const CLEAN = { CLAUDECODE: "", CLAUDE_CODE_SESSION_ID: "", CODEX_THREAD_ID: "", CODEX_SANDBOX: "" };
const ok = (r) => { assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout; };
const add = (root, text, ...more) => ok(run(["add", "--kind", "done", "--text", text, ...more], root, { script: "worklog.mjs", env: CLEAN })).match(/^id: (\w+)/m)?.[1];
const works = (root, ...more) => JSON.parse(ok(run(["status", "--json", ...more], root, { script: "evidence.mjs" }))).works;
const one = (root, title) => { const w = works(root).filter((x) => x.title === title || x.task === title); assert.equal(w.length, 1, `${title}: ${w.length}`); return w[0]; };
const codes = (w) => w.why.map((x) => x.code);
const commit = (root, file, text, message = file) => { put(root, file, text); git(root, "add", "-A"); git(root, "commit", "-q", "-m", message); return git(root, "rev-parse", "HEAD"); };
const tested = (root, ...args) => { const r = run(["run", ...args], root); return { status: r.status, id: r.stdout.match(/^run id: (\w+)/m)?.[1], out: r.stdout + r.stderr }; };
const decide = (root, w, verdict, why = "looked at it") => {
  const file = path.join(HOME, "evidence", w.group, `${w.project}.jsonl`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify({ id: `a${Math.random()}`, at: new Date().toISOString(), for: w.for, type: "approval", source: "operator", verdict, why, basis: w.basis })}\n`);
};
const pass = suite("ok"), fail = suite("bad", "exit=1");

test("(1)(2)(14)(15) words alone and a commit alone are reported, and never proven", () => {
  const r = repo("words", "--test", `full=${pass}`);
  add(r, "only words", "--work", "bug");
  const w = one(r, "only words");
  assert.deepEqual([w.status, w.stage, w.approval], ["REPORTED", "done", "none"]);
  assert.ok(codes(w).includes("reported-only") && w.missing.includes("test"));
  const c = commit(r, "c.txt", "1");
  add(r, "with a commit", "--evidence", c.slice(0, 9));
  const v = one(r, "with a commit");
  assert.equal(v.status, "REPORTED");
  assert.deepEqual(v.commits.map((x) => x.commit), [c]);
  assert.ok(codes(v).includes("commit-only"));
  add(r, "with a wrong commit", "--evidence", "deadbeef1234");
  assert.ok(codes(one(r, "with a wrong commit")).includes("commit-missing"));
  // An entry from before entries had ids, evidence types or agents.
  const file = path.join(HOME, "worklog/g/words/2025-01.jsonl");
  put(path.dirname(file), "2025-01.jsonl", `${JSON.stringify({ ts: "2025-01-02T03:04:05.000Z", project: "words", group: "g", kind: "done", task: null, ticket: "NO-TICKET", text: `old entry, see ${c.slice(0, 10)}`, evidence: [], branch: "main", session: null })}\n`);
  const old = works(r).find((x) => x.title.startsWith("old entry"));
  assert.equal(old.status, "REPORTED");
  assert.equal(old.commits.length, 0, "a commit in the text is a guess");
  assert.deepEqual(old.guesses.map((g) => [g.commit, g.from]), [[c, "text"]]);
});

test("(3)(4)(5)(6)(37) a pass holds for the files it saw, and ends when they change", () => {
  const r = repo("pass", "--test", `full=${pass}`), c = commit(r, "work.txt", "1");
  const p = tested(r, "--tier", "focused", "--", pass);
  add(r, "fix it", "--work", "bug", "--evidence", c, "--evidence", p.id);
  let w = one(r, "fix it");
  assert.deepEqual([w.status, w.scope, w.approval], ["VERIFIED", "focused", "none"], "a pass is no approval");
  assert.ok(w.missing.includes("before") && w.missing.includes("wider"));
  commit(r, "other.txt", "1");
  assert.equal(one(r, "fix it").status, "VERIFIED", "files of others do not matter");
  // An edit that git was told not to see.
  git(r, "update-index", "--assume-unchanged", "work.txt");
  put(r, "work.txt", "2");
  assert.equal(git(r, "status", "--porcelain"), "");
  w = one(r, "fix it");
  assert.equal(w.status, "STALE");
  assert.ok(codes(w).includes("files-edited"));
  put(r, "work.txt", "1");
  git(r, "update-index", "--no-assume-unchanged", "work.txt");
  assert.equal(one(r, "fix it").status, "VERIFIED");
  commit(r, "work.txt", "3", "later");
  w = one(r, "fix it");
  assert.deepEqual([w.status, codes(w).includes("files-changed")], ["STALE", true]);
  assert.equal(tested(r, "--tier", "full").status, 0);
  assert.equal(one(r, "fix it").status, "VERIFIED", "the full test covers the files as they are now");
});

test("(6)(7) a failure or a timeout after a pass is a failure, and a run that was cut off is neither", async () => {
  const r = repo("red"), c = commit(r, "w.txt", "1"), flag = path.join(tmp, "red-flag");
  put(tmp, "maybe.mjs", `import fs from "node:fs"; process.exit(fs.existsSync(${JSON.stringify(flag)}) ? 1 : 0);`);
  const maybe = `node "${path.join(tmp, "maybe.mjs").replace(/\\/g, "/")}"`;
  const first = tested(r, "--tier", "focused", "--task", "t1", "--", maybe);
  assert.equal(first.status, 0);
  add(r, "x", "--task", "t1", "--evidence", c);
  assert.equal(one(r, "t1").status, "VERIFIED");
  fs.writeFileSync(flag, "");
  assert.equal(tested(r, "--tier", "focused", "--task", "t1", "--", maybe).status, 1);
  assert.deepEqual([one(r, "t1").status, codes(one(r, "t1")).includes("red")], ["FAILED", true]);
  fs.rmSync(flag);
  tested(r, "--tier", "focused", "--task", "t1", "--", maybe);
  assert.equal(one(r, "t1").status, "VERIFIED", "the same check passed in a later run");
  tested(r, "--tier", "focused", "--task", "t1", "--timeout", "0.02", "--", suite("slow", "hold"));
  assert.equal(one(r, "t1").status, "FAILED", "a timeout is no pass");

  add(r, "y", "--task", "t2", "--evidence", c);
  put(path.dirname(log(r)), "test-runs.jsonl", `${fs.readFileSync(log(r), "utf8")}${JSON.stringify({ ...lines(r).at(-1), kind: undefined, exec: "00000000000000aa", task: "t2", result: "interrupted", at: new Date().toISOString() })}\n`);
  const t2 = one(r, "t2");
  assert.equal(t2.status, "REPORTED");
  assert.ok(codes(t2).includes("unfinished"));
});

test("before and after: the same check that failed before the work and passes with it", () => {
  const r = repo("before");
  put(r, "check.mjs", 'import fs from "node:fs"; process.exit(fs.readFileSync("a.txt", "utf8") === "2" ? 0 : 1);');
  git(r, "add", "-A"); git(r, "commit", "-q", "-m", "a check");
  const red = tested(r, "--tier", "focused", "--", "node check.mjs"), c = commit(r, "a.txt", "2"), green = tested(r, "--tier", "focused", "--", "node check.mjs");
  assert.deepEqual([red.status, green.status], [1, 0]);
  add(r, "fixed", "--work", "bug", "--evidence", c, "--evidence", green.id, "--evidence", `before:${red.id}`);
  const w = one(r, "fixed");
  assert.equal(w.status, "VERIFIED");
  assert.ok(codes(w).includes("red-before") && !w.missing.includes("before"));
  assert.deepEqual(w.runs.map((x) => [x.result, Boolean(x.before)]), [["fail", true], ["pass", false]]);
});

test("a rebase, a squash or a cherry-pick keeps the proof, and a run on other files gives none", () => {
  const r = repo("squash", "--test", `full=${pass}`), before = tested(r, "--tier", "focused", "--", pass);
  git(r, "switch", "-q", "-c", "feat/a");
  const a = commit(r, "one.txt", "1"), b = commit(r, "two.txt", "2"), p = tested(r, "--tier", "focused", "--", pass);
  add(r, "on a branch", "--evidence", a, "--evidence", b, "--evidence", p.id);
  assert.ok(one(r, "on a branch").missing.includes("landing"));
  git(r, "switch", "-q", "main");
  git(r, "merge", "-q", "--squash", "feat/a"); git(r, "commit", "-q", "-m", "squashed"); git(r, "branch", "-q", "-D", "feat/a");
  const w = one(r, "on a branch");
  assert.deepEqual([w.status, w.landed], ["VERIFIED", true]);
  add(r, "claims an old run", "--evidence", b, "--evidence", before.id);
  const v = one(r, "claims an old run");
  assert.equal(v.status, "REPORTED");
  assert.ok(codes(v).includes("run-other-files"));
});

test("a run typed in, on uncommitted files or of a changed tree proves nothing", () => {
  const r = repo("weak"), c = commit(r, "w.txt", "1");
  ok(run(["record", "--tier", "full", "--cmd", pass, "--result", "pass", "--task", "typed"], r));
  add(r, "a", "--task", "typed", "--evidence", c);
  assert.equal(one(r, "typed").status, "REPORTED");
  put(r, "w.txt", "2");
  const p = tested(r, "--tier", "focused", "--", pass);
  put(r, "w.txt", "1");
  add(r, "on edits", "--evidence", c, "--evidence", p.id);
  const w = one(r, "on edits");
  assert.equal(w.status, "REPORTED");
  assert.ok(codes(w).includes("run-weak"));
});

test("the full test of everybody does not fail one piece of work for another", () => {
  const r = repo("others", "--test", "full=node full.mjs");
  const full = (bad) => commit(r, "full.mjs", `process.exit(${bad});`);
  full(0);
  const c = commit(r, "mine.txt", "1");
  tested(r, "--tier", "full");
  add(r, "mine", "--evidence", c);
  assert.equal(one(r, "mine").status, "VERIFIED");
  full(1);
  tested(r, "--tier", "full");
  const w = one(r, "mine");
  assert.equal(w.status, "VERIFIED");
  assert.ok(codes(w).includes("full-red-later"));
});

test("(13)(16) the same task name in two projects, and a commit of another repository", () => {
  const a = repo("left"), b = repo("right"), ca = commit(a, "l.txt", "left"), cb = commit(b, "r.txt", "right");
  for (const [r, c] of [[a, ca], [b, cb]]) add(r, "same name", "--task", "login", "--evidence", c);
  tested(a, "--tier", "focused", "--task", "login", "--", pass);
  assert.equal(one(a, "login").status, "VERIFIED");
  assert.equal(one(b, "login").status, "REPORTED");
  add(b, "not mine", "--evidence", ca);
  const w = one(b, "not mine");
  assert.equal(w.status, "REPORTED");
  assert.equal(w.why.find((x) => x.code === "commit-elsewhere")?.project, "left");
});

test("work that names a run and no commit holds only while nothing at all changed", () => {
  const r = repo("nocommit"), p = tested(r, "--tier", "focused", "--", pass);
  add(r, "just a run", "--evidence", p.id);
  assert.equal(one(r, "just a run").status, "VERIFIED");
  git(r, "update-index", "--skip-worktree", "a.txt");
  put(r, "a.txt", "hidden");
  assert.equal(one(r, "just a run").status, "STALE");
  put(r, "a.txt", "1\n");
  git(r, "update-index", "--no-skip-worktree", "a.txt");
  commit(r, "more.txt", "1");
  assert.ok(codes(one(r, "just a run")).includes("tree-moved"));
});

test("a commit that changes no file is held against the whole project, and not proven by any run at all", () => {
  const r = repo("hollow", "--test", `full=${pass}`);
  commit(r, "a.txt", "1");
  tested(r, "--tier", "full");
  commit(r, "a.txt", "2");
  git(r, "commit", "-q", "--allow-empty", "-m", "nothing");
  const c = git(r, "rev-parse", "HEAD");
  add(r, "hollow work", "--work", "bug", "--evidence", c);
  assert.equal(one(r, "hollow work").status, "REPORTED", "the only pass is on other files");
  tested(r, "--tier", "full");
  assert.equal(one(r, "hollow work").status, "VERIFIED");
  commit(r, "a.txt", "3");
  assert.equal(one(r, "hollow work").status, "STALE");
});
