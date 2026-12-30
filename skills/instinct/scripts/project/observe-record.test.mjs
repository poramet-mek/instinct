// What is written down about work, by whom, and what the owner's word changes.
// (n) in the name of a test is the case of the acceptance
// list in docs/task/evidence-observability.md.
// Run: node --test skills/instinct/scripts/project/observe-record.test.mjs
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

test("(8) a file that is gone, changed or outside the project", () => {
  const r = repo("files");
  put(r, ".git/info/exclude", ".scratch\n");
  put(r, ".scratch/shot.png", "picture");
  put(tmp, "secret place/notes.txt", "x");
  add(r, "new screen", "--work", "ui", "--evidence", ".scratch/shot.png");
  let w = one(r, "new screen");
  assert.deepEqual([w.status, w.approval, w.artifacts[0].state], ["PENDING OWNER REVIEW", "waiting", "intact"]);
  put(r, ".scratch/shot.png", "another");
  w = one(r, "new screen");
  assert.deepEqual([w.status, w.artifacts[0].state], ["STALE", "changed"]);
  fs.rmSync(path.join(r, ".scratch/shot.png"));
  assert.equal(one(r, "new screen").artifacts[0].state, "missing");
  const out = path.join(tmp, "secret place/notes.txt");
  add(r, "looks elsewhere", "--evidence", `file:${out}`, "--evidence", "file:../../secret place/notes.txt");
  w = one(r, "looks elsewhere");
  assert.deepEqual(w.artifacts.map((a) => [a.state, a.file, a.sha256]), [["outside", null, null], ["outside", null, null]]);
  assert.equal(w.status, "REPORTED");
});

test("(9)(10) work without tests waits for the owner, and the owner's word holds for that work only", () => {
  const r = repo("owner"), p = () => tested(r, "--tier", "focused", "--", pass).id;
  add(r, "which database", "--work", "decision");
  let w = one(r, "which database");
  assert.deepEqual([w.status, w.verification], ["PENDING OWNER REVIEW", "REPORTED"]);
  assert.ok(!w.missing.includes("test"), "it is not asked for a test");
  decide(r, w, "accept");
  w = one(r, "which database");
  assert.deepEqual([w.status, w.approval], ["VERIFIED", "accepted"]);

  const c = commit(r, "f.txt", "1");
  add(r, "a feature", "--work", "feature", "--needs-owner", "--evidence", c, "--evidence", p());
  w = one(r, "a feature");
  assert.deepEqual([w.status, w.verification, w.approval], ["PENDING OWNER REVIEW", "VERIFIED", "waiting"], "a passing test does not decide for the owner");
  decide(r, w, "accept");
  assert.deepEqual([one(r, "a feature").status, one(r, "a feature").approval], ["VERIFIED", "accepted"]);
  commit(r, "f.txt", "2");
  assert.deepEqual([one(r, "a feature").status, one(r, "a feature").approval], ["STALE", "outdated"]);

  add(r, "no test yet", "--work", "feature", "--evidence", c);
  decide(r, one(r, "no test yet"), "accept");
  assert.deepEqual([one(r, "no test yet").status, one(r, "no test yet").approval], ["REPORTED", "accepted"], "accepting is no test");
  decide(r, one(r, "no test yet"), "reject", "wrong colour");
  assert.equal(one(r, "no test yet").status, "FAILED");
  for (const verb of ["accept", "reject"]) {
    const no = run([verb, "--for", w.for, "--why", "x"], r, { script: "evidence.mjs" });
    assert.equal(no.status, 1);
    assert.match(no.stderr, /Only the owner decides/);
  }
});

test("(11)(17) many agents write at once, and a second try adds nothing", async () => {
  const r = repo("many");
  const all = Array.from({ length: 12 }, (_, i) => start(["add", "--kind", "done", "--text", `work ${i % 6}`], r, { script: "worklog.mjs", env: { ...CLEAN, CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: `s${i}` } }));
  for (const p of all) assert.equal((await p.over).code, 0, p.out);
  const w = works(r);
  assert.equal(w.length, 6);
  assert.ok(w.every((x) => x.harnesses[0] === "claude" && x.sessions === 1));
  const c = commit(r, "z.txt", "1"), id = w[0].for;
  for (const says of [/added commit/, /already there/]) assert.match(ok(run(["add", "--for", id, "--evidence", c], r, { script: "evidence.mjs" })), says);
  assert.deepEqual(works(r).find((x) => x.for === id).commits.map((x) => x.commit), [c]);
  assert.equal(run(["add", "--for", id, "--evidence", "abcdef1234567"], r, { script: "evidence.mjs" }).status, 1);
});

test("(12) another worktree of the repository is the same project", () => {
  const r = repo("trees"), side = path.join(tmp, "trees side");
  git(r, "worktree", "add", "-q", "-b", "feat/side", side);
  const c = commit(side, "s.txt", "1"), p = tested(side, "--tier", "focused", "--", pass);
  add(side, "from the side", "--evidence", c, "--evidence", p.id);
  assert.deepEqual([one(r, "from the side").status, one(r, "from the side").branch], ["VERIFIED", "feat/side"]);
  put(side, "s.txt", "2");
  assert.equal(one(r, "from the side").status, "STALE", "the edit is in the other folder");
});

test("(32) a credential does not reach the record", () => {
  const r = repo("secret"), key = `ghp_${"a1B2".repeat(9)}`;
  const out = ok(run(["add", "--kind", "done", "--text", `used ${key} and password=hunter22x`, "--evidence", `https://bob:${key}@example.com/x`], r, { script: "worklog.mjs" }));
  assert.match(out, /credential/);
  const all = fs.readFileSync(path.join(HOME, "worklog/g/secret", `${new Date().toISOString().slice(0, 7)}.jsonl`), "utf8") + JSON.stringify(works(r));
  assert.ok(!all.includes("a1B2") && !all.includes("hunter22x"));
});

test("(33)(38) reading writes nothing, and a line that was cut short costs only itself", () => {
  const r = repo("still", "--test", `full=${pass}`), c = commit(r, "w.txt", "1");
  tested(r, "--tier", "full");
  add(r, "good", "--evidence", c);
  const file = path.join(HOME, "worklog/g/still", fs.readdirSync(path.join(HOME, "worklog/g/still"))[0]);
  fs.appendFileSync(file, '{"ts":"2026-01-01T00:00:00Z","text":"cut sho');
  const every = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const p = path.join(e.parentPath, e.name), s = fs.statSync(p); return [p, s.mtimeMs, s.size]; });
  const before = [every(r), every(HOME)];
  assert.equal(works(r).length, 1);
  assert.match(ok(run(["audit", "--dry-run"], r, { script: "evidence.mjs" })), /Nothing was written[\s\S]*1 lines that cannot be read/);
  assert.deepEqual([every(r), every(HOME)], before);
  add(r, "after the crash");
  assert.deepEqual(works(r).map((w) => w.title).sort(), ["after the crash", "good"], "the next entry is not lost with the cut line");
});

test("the audit names the cause and proposes, and nothing it proposes counts", () => {
  const r = repo("audit"), c = commit(r, "w.txt", "1", "the real subject");
  add(r, "nothing at all");
  add(r, `did it in ${c.slice(0, 8)}`);
  add(r, "wrote docs/plan.md");
  add(r, "with proof", "--evidence", c);
  const a = JSON.parse(ok(run(["audit", "--json"], r, { script: "evidence.mjs" })));
  assert.deepEqual(a.projects.audit, { entries: 4, withEvidence: 1, runs: 0, damaged: 0, twice: 0 });
  assert.deepEqual(a.causes, { "never sent": 1, "a commit in the text, and git has it": 1, "a file name in the text": 1, linked: 1 });
  assert.equal(a.rows.find((x) => x.text.startsWith("did it")).candidates[0].subject, "the real subject");
  assert.ok(works(r).every((w) => w.status === "REPORTED"));
});

test("a project without a repository keeps its work", () => {
  const r = repo("host");
  ok(run(["add", "--kind", "done", "--text", "trained the staff", "--project", "loose one", "--group", "g", "--work", "other"], r, { script: "worklog.mjs" }));
  const w = JSON.parse(ok(run(["status", "--project", "loose one", "--json"], r, { script: "evidence.mjs" }))).works;
  assert.deepEqual(w.map((x) => x.status), ["REPORTED"]);
});

test("policy, check and a session leave one trace each, and a repeated answer leaves none", () => {
  const r = repo("trace", "--test", `full=${pass}`);
  tested(r, "--tier", "full");
  const more = { env: { ...CLEAN, CODEX_THREAD_ID: "th1" } };
  for (let i = 0; i < 3; i++) ok(run(["policy", "--event", "explicit-request"], r, more));
  ok(run(["check", "--tier", "full"], r, more));
  ok(run([], r, { ...more, script: "hook.mjs", input: JSON.stringify({ cwd: r, session_id: "c1", hook_event_name: "SessionStart" }) }));
  const rows = fs.readdirSync(path.join(HOME, "activity")).filter((f) => f.endsWith(".jsonl")).flatMap((f) => fs.readFileSync(path.join(HOME, "activity", f), "utf8").trim().split("\n").map((l) => JSON.parse(l))).filter((x) => x.project === "trace");
  assert.deepEqual(rows.map((x) => [x.kind, x.decision || null, x.harness]), [["policy", "reuse", "codex"], ["check", "reuse", "codex"], ["session", null, "claude"]]);
  assert.equal(rows[0].run, lines(r)[0].exec);
  assert.ok(rows[0].rev, "it says which build of the plugin this was");
  // Without a home there is nothing to write to, and nothing is made.
  const none = path.join(tmp, "no home at all");
  run([], r, { env: { INSTINCT_HOME: none }, script: "hook.mjs", input: JSON.stringify({ cwd: r }) });
  assert.equal(fs.existsSync(none), false);
});

test("a repository nobody recorded shows its own work, and not that of others", () => {
  const r = made("unrecorded"), c = commit(r, "u.txt", "1");
  add(r, "found by its folder", "--evidence", c);
  assert.deepEqual(works(r).map((w) => [w.title, w.commits.length]), [["found by its folder", 1]]);
  assert.match(ok(run(["status"], made("nothing here"), { script: "evidence.mjs" })), /No recorded project matches/);
});
