// When an earlier result may stand in for a run, and when a failure still stands in its way.
// Run: node --test skills/instinct/scripts/project/reuse.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { suggest } from "./policy.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "instinct reuse test "));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ORCA/.test(k))), INSTINCT_HOME: path.join(tmp, "home"), GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
const run = (script, args, cwd) => spawnSync(process.execPath, [path.join(here, script), ...args], { cwd, env, encoding: "utf8" });
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const write = (root, file, text) => { const p = path.join(root, file); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const commit = (root, message) => { git(root, "add", "-A"); git(root, "commit", "-q", "-m", message); };
const set = (root, ...args) => { const r = run("project.mjs", ["set", ...args], root); assert.equal(r.status, 0, r.stderr); };

const CMD = { focused: "test one", affected: "test part", full: "test all" };
// develop-ann holds a commit that develop lacks, so promote has something to take up.
function repo(name, tests = CMD, more = ["--trunk", "develop-ann", "--upstream", "develop"]) {
  const root = path.join(tmp, name);
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  write(root, "a.txt", "1\n");
  write(root, "sub/b.txt", "1\n");
  commit(root, "init");
  git(root, "branch", "develop");
  git(root, "switch", "-q", "-c", "develop-ann");
  write(root, "a.txt", "2\n");
  commit(root, "work");
  set(root, "--name", name, "--group", "g", ...Object.entries(tests).flatMap(([t, c]) => ["--test", `${t}=${c}`]), ...more);
  return root;
}
const log = (root) => path.join(root, ".git", "instinct", "test-runs.jsonl");
const rows = (root) => fs.readFileSync(log(root), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const T = (s) => new Date(Date.UTC(2026, 0, 5, 9, 0, s)).toISOString();
// Writes the record a run would leave: [tier, result, more]. Runs follow each other unless `more` gives a time.
function seed(root, ...list) {
  const tree = git(root, "rev-parse", "HEAD^{tree}"), head = git(root, "rev-parse", "--short=10", "HEAD");
  const text = list.map(([tier, result, more], i) => JSON.stringify({ at: T(i * 10 + 5), started: T(i * 10), tier, cmd: CMD[tier], cwd: ".", tree, head, dirty: false, input: tree, steady: true, proof: "content", result, seconds: 5, who: null, env: { os: `${process.platform}-${process.arch}` }, branch: "develop-ann", task: null, work: null, ...more }));
  write(root, ".git/instinct/test-runs.jsonl", text.join("\n") + "\n");
}
const policy = (root, event, ...args) => { const r = run("test-runs.mjs", ["policy", "--event", event, ...args, "--json"], root); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
const said = (root, event, ...args) => run("test-runs.mjs", ["policy", "--event", event, ...args], root).stdout;
const answer = (d) => `${d.decision} ${d.scopes.functional}`;
const open = (d) => (d.failures || []).filter((f) => f.state === "open").map((f) => f.cmd);
const NOTE = { steady: undefined, cwd: undefined, started: null }; // what "record" writes

test("a failure of any narrower check holds a full pass back until that check passes, and the full pass then counts again", () => {
  const root = repo("narrow");
  for (const tier of ["affected", "focused"]) {
    for (const order of [[["full", "pass"], [tier, "fail"]], [[tier, "fail"], ["full", "pass"]]]) {
      seed(root, ...order);
      const d = policy(root, "promote");
      assert.equal(answer(d), "recheck full", JSON.stringify(order));
      assert.deepEqual(open(d), [CMD[tier]]);
      assert.match(d.next[0], new RegExp(`run --tier ${tier}`), "only the check that failed runs again");
      assert.ok(!d.next.some((n) => /--tier full/.test(n)), "and not the full suite");
    }
    seed(root, ["full", "pass"], [tier, "fail"], [tier, "pass"]);
    const after = policy(root, "promote");
    assert.equal(answer(after), "reuse full");
    assert.equal(after.failures[0].state, "passed later", "a check that failed and then passed is reported as flaky");
  }
  seed(root, ["affected", "pass"], ["focused", "fail"]);
  assert.equal(answer(policy(root, "task-complete")), "recheck affected");
  assert.match(said(root, "task-complete"), /^RECHECK affected[\s\S]*open failure: .*test one[\s\S]*not ready to merge, release or deploy/);
});

test("a full failure lets a task land on its own affected pass, says so, and stops every step that ships", () => {
  const root = repo("wider", CMD, ["--trunk", "develop-ann", "--upstream", "develop", "--release", "main", "--full-on", "none"]);
  seed(root, ["affected", "pass"], ["full", "fail"]);
  for (const event of ["task-complete", "integration"]) {
    const d = policy(root, event);
    assert.equal(answer(d), "reuse affected", event);
    assert.deepEqual(open(d), ["test all"]);
  }
  assert.match(said(root, "task-complete"), /open failure: .*full.*test all[\s\S]*not ready to merge into|open failure: .*full.*test all[\s\S]*still red/);
  for (const event of ["promote", "deploy", "pr-create"]) assert.equal(answer(policy(root, event)), "recheck affected", `${event} ships everything, so everything red counts`);
  seed(root, ["focused", "pass"], ["affected", "fail"]);
  assert.equal(answer(policy(root, "task-complete")), "run affected");
  const narrow = policy(root, "explicit-request", "--scope", "focused");
  assert.equal(answer(narrow), "reuse focused", "a narrow answer is about its own check");
  assert.deepEqual(open(narrow), ["test part"]);
});

test("a pass of something else closes no failure: another command, another folder, another tier's name", () => {
  const root = repo("other");
  seed(root, ["affected", "pass"], ["affected", "fail", { cmd: "test bank" }]);
  assert.equal(answer(policy(root, "task-complete")), "recheck affected");
  seed(root, ["affected", "fail"], ["affected", "pass", { cmd: "test bank" }]);
  const d = policy(root, "task-complete", "--cmd", "test bank");
  assert.equal(answer(d), "recheck affected", "naming the check that passed does not hide the one that failed");
  assert.deepEqual(open(d), ["test part"]);
  seed(root, ["affected", "pass"], ["affected", "fail", { cwd: "sub" }]);
  const sub = policy(root, "task-complete");
  assert.equal(answer(sub), "recheck affected");
  assert.match(sub.next[0], /in sub.*run --again /, "it runs again where it failed");
  seed(root, ["affected", "fail"], ["affected", "pass", { cwd: "sub" }]);
  assert.equal(answer(policy(root, "task-complete")), "run affected");

  const same = repo("same", { affected: "test all", full: "test all" });
  seed(same, ["affected", "pass", { cmd: "test all" }], ["full", "fail"]);
  assert.equal(answer(policy(same, "task-complete")), "run affected", "one command under two names is one check");
  seed(same, ["full", "pass"], ["affected", "fail", { cmd: "test all" }]);
  assert.equal(answer(policy(same, "promote")), "run full");
  seed(same, ["full", "pass"], ["affected", "fail", { cmd: "test all" }], ["affected", "pass", { cmd: "test all" }]);
  assert.equal(answer(policy(same, "promote")), "reuse full");
});

test("a full pass stands in for other tests only when its own command shows that it ran them", () => {
  const root = repo("cover");
  seed(root, ["full", "pass"]);
  const d = policy(root, "task-complete");
  assert.equal(answer(d), "run affected", "the name of a tier proves nothing about what ran");
  assert.match(d.reuse.why, /Nothing shows that it ran test part/);
  assert.equal(answer(policy(root, "task-complete", "--cmd", "test new")), "run affected");
  assert.equal(answer(policy(root, "promote")), "reuse full");

  // A && chain that passed ran each of its steps, and each passed.
  const chain = "npm run lint && test part && test ui".replaceAll("test ", "npm run ");
  set(root, "--test", "affected=npm run part");
  set(root, "--test", `full=${chain}`);
  seed(root, ["full", "pass", { cmd: chain }]);
  const proven = policy(root, "task-complete");
  assert.equal(answer(proven), "reuse affected");
  assert.match(proven.reuse.why, /a step of/);
  assert.equal(answer(policy(root, "task-complete", "--cmd", "npm run ui")), "reuse affected");
  assert.equal(answer(policy(root, "task-complete", "--cmd", "npm run lint && npm run part")), "reuse affected", "several steps in a row are proven too");
  assert.equal(answer(policy(root, "task-complete", "--cmd", "npm run lint && npm run ui")), "run affected");
  assert.equal(answer(policy(root, "task-complete", "--cmd", "npm run u")), "run affected", "part of a step is not a step");
  assert.equal(answer(policy(path.join(root, "sub"), "task-complete", "--cmd", "npm run ui")), "run affected", "nor is a step in another folder");
  for (const loose of ["lint && test part || true", "lint; test part", "test part | tail", "cd sub && test part", "exit 0 && test part", "MODE=quick && test part", "echo 'x && test part && y'", "(lint && test part)", "lint & test part && test ui", "test part && lint ; true", "cd.\\sub && test part", "cd.. && test part", "D: && test part", "@cd sub && test part", "A=1 B=2 && test part", "command cd sub && test part", "git switch -q main && test part && git switch -q develop-ann"].map((l) => l.replace("test part", "npm run part"))) {
    set(root, "--test", `full=${loose}`);
    seed(root, ["full", "pass", { cmd: loose }]);
    assert.equal(answer(policy(root, "task-complete")), "run affected", loose);
  }
});

test("a pass that began before the failure ended is no rerun of it, whatever order the two were written in", async () => {
  const root = repo("race");
  seed(root, ["full", "fail", { started: T(20), at: T(25) }], ["full", "pass", { started: T(0), at: T(40) }]);
  assert.equal(answer(policy(root, "promote")), "run full");
  seed(root, ["full", "pass", { started: T(20), at: T(25) }], ["full", "fail", { started: T(0), at: T(40) }]);
  assert.equal(answer(policy(root, "promote")), "run full");
  seed(root, ["full", "pass", { started: T(30), at: T(40) }], ["full", "fail", { started: T(0), at: T(10) }]);
  assert.equal(answer(policy(root, "promote")), "reuse full", "the time decides, not the line");

  // The same with real processes. .state is ignored by git, so the files under test never change.
  write(root, ".gitignore", ".state\n");
  write(root, "t.mjs", 'import fs from "node:fs"; const [code, ms] = fs.readFileSync(".state", "utf8").split(" "); fs.writeFileSync(".state", "1 0"); setTimeout(() => process.exit(Number(code)), Number(ms));\n');
  commit(root, "script");
  fs.rmSync(log(root));
  set(root, "--test", "full=node t.mjs");
  write(root, ".state", "0 4000");
  const slow = spawn(process.execPath, [path.join(here, "test-runs.mjs"), "run", "--tier", "full"], { cwd: root, env, stdio: "ignore" });
  const ended = new Promise((done) => slow.on("close", done));
  while (fs.readFileSync(path.join(root, ".state"), "utf8") !== "1 0") await new Promise((r) => setTimeout(r, 50));
  // Two runs of one check overlap only when one of them comes from a version that knew no line, and so left no ticket.
  const line = path.join(root, ".git/instinct/running");
  for (const t of fs.readdirSync(line)) fs.rmSync(path.join(line, t));
  assert.equal(run("test-runs.mjs", ["run", "--tier", "full"], root).status, 1);
  assert.equal(await ended, 0);
  assert.deepEqual(rows(root).map((x) => x.result), ["fail", "pass"], "the slow pass is written last");
  assert.equal(answer(policy(root, "promote")), "run full");
  write(root, ".state", "0 0");
  assert.equal(run("test-runs.mjs", ["run", "--tier", "full"], root).status, 0);
  assert.equal(answer(policy(root, "promote")), "reuse full", "a rerun that began after it does count");
});

test("runs that end together all leave their record", async () => {
  const root = repo("together");
  // A script and not node -e: sh reads the brackets of process.exit(1) as its own and never starts node.
  write(root, "exit.mjs", 'console.log("started"); process.exit(Number(process.argv[2]));\n');
  commit(root, "exit");
  // Each has a word of its own, since the same test at the same time runs once (share.test.mjs).
  const one = (i) => new Promise((done) => {
    const p = spawn(process.execPath, [path.join(here, "test-runs.mjs"), "run", "--tier", "focused", "--", `node exit.mjs ${i % 2} ${i}`], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { out += d; });
    p.on("close", (code) => done({ i, code, out }));
  });
  for (const r of await Promise.all(Array.from({ length: 8 }, (_, i) => one(i)))) {
    assert.match(r.out, /^started$/m, `the shell never started run ${r.i}, so its result says nothing:\n${r.out}`);
    assert.equal(r.code, r.i % 2, r.out);
  }
  assert.equal(rows(root).length, 8);
  assert.equal(rows(root).filter((x) => x.result === "fail").length, 4);
});

test("a failure counts for its own files, and only a pass in the environment asked about closes it", () => {
  const root = repo("where");
  seed(root, ["full", "pass"], ["affected", "fail", { dirty: true }], ["affected", "fail", { tree: "f".repeat(40), input: "f".repeat(40) }]);
  assert.equal(answer(policy(root, "promote")), "reuse full");
  const there = { env: { os: "other-os" } };
  seed(root, ["full", "pass"], ["affected", "fail"], ["affected", "pass", there]);
  assert.equal(answer(policy(root, "promote")), "recheck full");
  const older = { env: { os: `${process.platform}-${process.arch}`, tool: "1" } };
  seed(root, ["full", "pass"], ["affected", "fail", older], ["affected", "pass"]);
  assert.equal(answer(policy(root, "promote")), "reuse full", "the tools of today decide");
  seed(root, ["full", "fail", there], ["full", "pass"]);
  const far = policy(root, "promote");
  assert.equal(answer(far), "recheck full", "a pass here says nothing about another system");
  assert.match(far.next[0], /other-os/);
  seed(root, ["full", "pass"], ["affected", "fail"], ["affected", "pass", { steady: false }]);
  assert.equal(answer(policy(root, "promote")), "recheck full", "files moved under that pass");
});

test("a typed failure counts, and a typed pass closes none but a CI's own", () => {
  const root = repo("notes");
  seed(root, ["full", "pass"], ["full", "fail", { ...NOTE, cmd: "ci job", ci: "https://ci.example/2" }]);
  const d = policy(root, "promote");
  assert.equal(answer(d), "recheck full");
  assert.match(d.next[0], /https:\/\/ci\.example\/2/);
  seed(root, ["full", "pass"], ["full", "fail", { ...NOTE, cmd: "ci job", ci: "https://ci.example/2" }], ["full", "pass", { ...NOTE, cmd: "ci job", ci: "https://ci.example/2/attempts/2" }]);
  assert.equal(answer(policy(root, "promote")), "reuse full", "the CI's later answer replaces its earlier one");
  seed(root, ["full", "pass"], ["full", "fail", { ...NOTE, cmd: "ci job", ci: "https://ci.example/2" }], ["full", "pass", { ...NOTE, cmd: "ci job", ci: "https://ci.example/3" }]);
  assert.equal(answer(policy(root, "promote")), "recheck full", "another CI run is not its answer");
  seed(root, ["full", "fail", { ...NOTE, ci: "https://ci.example/2" }], ["full", "pass"]);
  const ours = policy(root, "promote");
  assert.equal(answer(ours), "recheck full", "nor is a pass here, under the same command");
  assert.match(ours.next[0], /ci\.example\/2/);
  seed(root, ["full", "pass"], ["affected", "fail"], ["affected", "pass", NOTE]);
  assert.equal(answer(policy(root, "promote")), "recheck full");
  seed(root, ["full", "pass"], ["full", "fail", NOTE]);
  assert.equal(answer(policy(root, "promote")), "run full");
});

test("only the operator sets a failure aside, with a reason, and that is not a pass", () => {
  const root = repo("void");
  seed(root, ["full", "pass"], ["focused", "fail", { cmd: "test typo" }], ["focused", "fail", { cmd: "test real" }]);
  const [typo, real] = policy(root, "promote").failures;
  assert.ok(typo.id && typo.id !== real.id);
  const before = fs.readFileSync(log(root), "utf8");
  const ask = (...args) => run("test-runs.mjs", ["void", ...args], root);
  assert.match(ask("--run", typo.id).stderr, /--why/);
  assert.match(ask("--run", "nosuch", "--why", "x").stderr, /no failed run/);
  const refused = ask("--run", typo.id, "--why", "no such test file");
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /Only the operator[\s\S]*void --run /, "an agent gets the line to hand over");
  assert.equal(fs.readFileSync(log(root), "utf8"), before, "and nothing is written");
  assert.notEqual(run("test-runs.mjs", ["record", "--tier", "focused", "--cmd", "test typo", "--result", "void"], root).status, 0);

  const aside = (id) => JSON.stringify({ at: T(90), kind: "void", voids: id, why: "no such test file", by: "operator" }) + "\n";
  fs.appendFileSync(log(root), aside(typo.id));
  const d = policy(root, "promote");
  assert.equal(answer(d), "recheck full", "the other failure still stands");
  assert.deepEqual(open(d), ["test real"]);
  fs.appendFileSync(log(root), aside(real.id));
  assert.equal(answer(policy(root, "promote")), "reuse full");
  assert.match(said(root, "promote"), /set aside by the operator: .*test typo.*no such test file/);
  assert.ok(fs.readFileSync(log(root), "utf8").startsWith(before), "the history stays as it was");
  seed(root, ["full", "fail"]);
  fs.appendFileSync(log(root), aside(policy(root, "promote").failures[0].id));
  assert.equal(answer(policy(root, "promote")), "run full", "set aside is not passed");
  for (const cmd of [["stats"], ["since"]]) assert.equal(run("test-runs.mjs", cmd, root).status, 0);
});

test("since counts from a full pass that policy would trust, and check gives the same answer as policy", () => {
  const root = repo("since");
  const since = () => run("test-runs.mjs", ["since"], root).stdout;
  for (const [why, list] of Object.entries({
    "typed in": [["full", "pass", NOTE]],
    "another command": [["full", "pass", { cmd: "lint" }]],
    "files moved": [["full", "pass", { steady: false }]],
    "a failure stands": [["full", "pass"], ["affected", "fail"]],
  })) { seed(root, ...list); assert.match(since(), /no full pass recorded/, why); }
  seed(root, ["full", "pass"]);
  assert.match(since(), /^0 landed since the full pass/);
  const check = (tier) => run("test-runs.mjs", ["check", "--tier", tier], root);
  assert.equal(check("full").status, 0);
  assert.equal(check("affected").status, 1);
  seed(root, ["full", "pass"], ["affected", "fail"]);
  assert.equal(check("full").status, 1);
  assert.match(check("full").stdout, /test part/);
  seed(root, ["affected", "pass"], ["full", "fail"]);
  assert.match(check("affected").stdout, /^HIT[\s\S]*still red: test all/);
});

test("an integration with no trunk asks, and goes on when the caller names the branch", () => {
  const root = repo("notrunk", CMD, []);
  const d = policy(root, "integration");
  assert.equal(d.decision, "ask");
  assert.ok(d.missing.some((m) => m.setting === "trunk"));
  assert.equal(answer(policy(root, "integration", "--from", "develop-ann")), "run affected");
});

test("one full pass carries through merge, release and deploy, and a project can ask for it before main", () => {
  const root = repo("ship", CMD, ["--trunk", "develop-ann", "--upstream", "develop", "--release", "main", "--full-on", "develop-ann:develop,*:main,release,deploy"]);
  seed(root, ["full", "pass"]);
  assert.equal(answer(policy(root, "promote")), "reuse full");
  git(root, "branch", "-f", "develop", "develop-ann");
  assert.equal(answer(policy(root, "pr-create", "--from", "develop", "--to", "main")), "reuse full");
  assert.equal(answer(policy(root, "release")), "reuse full");
  assert.equal(answer(policy(root, "deploy")), "reuse full");
  git(root, "switch", "-q", "main");
  git(root, "merge", "-q", "--squash", "develop");
  commit(root, "release");
  assert.equal(answer(policy(root, "deploy")), "reuse full", "the squash holds the same files");

  // Straight to main: full before the shared branch, on a task branch or on main itself.
  set(root, "--trunk", "main", "--upstream", "none", "--full-on", "*:main,release,deploy");
  git(root, "switch", "-q", "-c", "feat", "main");
  write(root, "a.txt", "3\n");
  commit(root, "feat");
  assert.equal(answer(policy(root, "task-complete")), "run affected");
  assert.equal(answer(policy(root, "task-merge")), "run full");
  git(root, "switch", "-q", "main");
  assert.equal(answer(policy(root, "task-merge")), "reuse full", "commits made on main itself");
  assert.match(run("project.mjs", ["show"], root).stdout, /lands on main, with the full test/);
  git(root, "update-ref", "refs/remotes/origin/main", "feat");
  assert.equal(policy(root, "task-merge").decision, "run", "the server has work this main lacks");
  set(root, "--full-on", "release,deploy");
  assert.equal(policy(root, "task-merge").scopes.functional, "affected", "the relaxed way, once the operator chose it");
});

test("setup suggests the full test before main, a release and a deploy", () => {
  const found = (root) => Object.fromEntries(suggest(root).map((s) => [s.setting, s.value]));
  assert.equal(found(repo("suggest")).full_on, "develop-ann:develop,*:main,release,deploy");
  const one = path.join(tmp, "one");
  fs.mkdirSync(one);
  git(one, "init", "-q", "-b", "main");
  write(one, "a.txt", "1\n");
  commit(one, "init");
  assert.equal(found(one).full_on, "*:main,release,deploy");
});

test("each next line leads to an answer", () => {
  const root = repo("next");
  write(root, "q.mjs", "process.exit(process.argv[2] === 'a b' && process.cwd().endsWith('sub') ? 0 : 1);\n");
  commit(root, "q");
  seed(root, ["affected", "pass"], ["focused", "fail", { cmd: 'node ../q.mjs "a b"', cwd: "sub" }]);
  const id = policy(root, "task-complete").next[0].match(/run --again (\w+)/)[1];
  assert.equal(run("test-runs.mjs", ["run", "--again", id], root).status, 0, "the same command in the same folder, with its quotes");
  assert.equal(answer(policy(root, "task-complete")), "reuse affected");
  assert.notEqual(run("test-runs.mjs", ["run", "--again", "nosuch"], root).status, 0);
  assert.match(policy(path.join(root, "sub"), "task-complete", "--cmd", "npm run x").next[0], /--dir "[^"]*\/sub" -- /);
  git(root, "switch", "-q", "main");
  assert.match(policy(root, "promote", "--from", "develop-ann").next[0], /develop-ann.*worktree/, "a run on other files would settle nothing");
  set(root, "--trunk", "main", "--upstream", "none", "--full-on", "none");
  assert.match(policy(root, "promote").why, /no branch above/);
});

test("a release takes what the server holds when the local branch is behind", () => {
  const root = repo("stale", CMD, ["--trunk", "develop-ann", "--upstream", "develop", "--release", "main", "--full-on", "release"]);
  git(root, "switch", "-q", "develop");
  write(root, "b.txt", "1\n");
  commit(root, "tested");
  seed(root, ["full", "pass"]);
  assert.equal(answer(policy(root, "release")), "reuse full");
  git(root, "switch", "-q", "-c", "other");
  write(root, "b.txt", "2\n");
  commit(root, "landed by a colleague");
  git(root, "update-ref", "refs/remotes/origin/develop", "other");
  git(root, "switch", "-q", "develop");
  const d = policy(root, "release");
  assert.equal(answer(d), "run full");
  assert.match(d.next[0], /behind/);
});

test("a typed failure keeps its folder, and a CI failure belongs to the commit and not to local edits", () => {
  const root = repo("typed", { ...CMD, full: "git --version" });
  assert.equal(run("test-runs.mjs", ["run", "--tier", "full"], root).status, 0);
  write(root, "a.txt", "edited\n");
  assert.equal(run("test-runs.mjs", ["record", "--tier", "full", "--cmd", "job", "--result", "fail", "--ci", "https://ci.example/1"], root).status, 0);
  git(root, "checkout", "-q", "a.txt");
  assert.equal(answer(policy(root, "promote")), "recheck full");
  fs.rmSync(log(root));
  run("test-runs.mjs", ["record", "--tier", "full", "--cmd", "git --version", "--result", "fail"], path.join(root, "sub"));
  run("test-runs.mjs", ["run", "--tier", "full"], root);
  const d = policy(root, "promote");
  assert.equal(answer(d), "recheck full");
  assert.equal(d.failures[0].cwd, "sub");
});

test("setup asks for the full test before main whatever the workflows deploy, and never at each landing", () => {
  const root = repo("flows");
  write(root, ".github/workflows/deploy.yml", "name: deploy\non:\n  push:\n    branches: [develop, main]\n");
  const at = () => Object.fromEntries(suggest(root).map((s) => [s.setting, s.value])).full_on;
  assert.equal(at(), "develop-ann:develop,*:main,release,deploy");
  git(root, "switch", "-q", "develop");
  git(root, "branch", "-q", "-D", "develop-ann");
  assert.equal(at(), "*:main,release,deploy");
});

// The pass is on the files of the local develop-ann. Each answer says whether those are the files the step takes.
test("the branch a step takes is the one the caller named, and a pass counts only for its files", async () => {
  const root = repo("refs", CMD, ["--trunk", "develop-ann", "--upstream", "develop", "--release", "main", "--full-on", "develop-ann:develop,*:main,release,deploy"]);
  seed(root, ["full", "pass"]);
  const base = git(root, "rev-parse", "develop"), local = git(root, "rev-parse", "develop-ann");
  const make = (from, file) => { git(root, "switch", "-q", "--detach", from); if (file) write(root, file, "1\n"); git(root, "add", "-A"); git(root, "commit", "-q", "--allow-empty", "-m", "server"); const c = git(root, "rev-parse", "HEAD"); git(root, "switch", "-q", "develop-ann"); return c; };
  const server = { missing: null, equal: local, "same files": make(local), "local ahead": base, "local behind": make(local, "b.txt"), diverged: make(base, "c.txt") };
  // What each way to name the branch answers: no --from, --from develop-ann, --from refs/heads/develop-ann, --from origin/develop-ann
  const deploy = { missing: "reuse reuse reuse ask", equal: "reuse reuse reuse reuse", "same files": "reuse reuse reuse reuse", "local ahead": "ask ask reuse run", "local behind": "ask ask reuse run", diverged: "ask ask reuse run" };
  // develop-ann is the trunk, so work on it that is not pushed is asked about at every step up.
  const push = { ...deploy, "local behind": "run run reuse run" };
  const ask = (args) => new Promise((done) => { let out = ""; const p = spawn(process.execPath, [path.join(here, "test-runs.mjs"), "policy", ...args, "--json"], { cwd: root, env }); p.stdout.on("data", (x) => { out += x; }); p.on("close", () => done(JSON.parse(out))); });
  const wrong = [], misnamed = [];
  for (const [state, commitId] of Object.entries(server)) {
    git(root, "update-ref", ...(commitId ? ["refs/remotes/origin/develop-ann", commitId] : ["-d", "refs/remotes/origin/develop-ann"]));
    const cases = ["deploy", "release", "promote", "pr-create", "pr-update"].flatMap((event) => ["", "develop-ann", "refs/heads/develop-ann", "origin/develop-ann"].map((from, i) => ({ event, from, want: (event === "deploy" ? deploy : push)[state].split(" ")[i], head: String(i === 3 ? commitId : local).slice(0, 10) })))
      .filter((c) => c.event !== "release" || c.from); // a release with no --from starts from the branch above
    for (let i = 0; i < cases.length; i += 5) await Promise.all(cases.slice(i, i + 5).map(async (c) => {
      const d = await ask(["--event", c.event, ...(c.from ? ["--from", c.from] : [])]);
      const name = `${state}, ${c.event}${c.from && ` --from ${c.from}`}`;
      if (d.decision !== c.want) wrong.push(`${name}: ${d.decision}, not ${c.want}`);
      else if (d.decision === "reuse" && d.source?.head !== c.head) misnamed.push(`${name}: names ${d.source?.head}`);
    }));
  }
  assert.deepEqual(wrong.sort(), []);
  assert.deepEqual(misnamed.sort(), []);
  const d = policy(root, "deploy");
  assert.match(d.why, /--from refs\/heads\/develop-ann[\s\S]*--from origin\/develop-ann/, "the question says how to answer it");
  const far = policy(root, "promote", "--from", "origin/develop-ann");
  assert.equal(far.from, "origin/develop-ann");
  assert.match(far.next[0], /origin\/develop-ann.*worktree/);
  assert.ok(far.not_checked.some((n) => /origin\/develop-ann.*last git fetch/.test(n)), "a remote branch is only as fresh as the last fetch");
  assert.match(said(root, "promote", "--from", "refs/heads/develop-ann"), /files: refs\/heads\/develop-ann at \w+/);
});

test("the branch a step goes to is resolved on its own, and a rebased task branch is the one checked out", () => {
  const root = repo("target");
  git(root, "switch", "-q", "-c", "feat");
  write(root, "f.txt", "1\n");
  commit(root, "feat");
  seed(root, ["affected", "pass"]);
  const old = git(root, "rev-parse", "develop-ann");
  git(root, "switch", "-q", "develop-ann");
  write(root, "g.txt", "1\n");
  commit(root, "landed here and not pushed");
  const newer = git(root, "rev-parse", "develop-ann");
  git(root, "switch", "-q", "feat");
  const to = (name) => policy(root, "task-merge", "--to", name).decision;
  const at = (local, remote) => { git(root, "update-ref", "refs/heads/develop-ann", local); git(root, "update-ref", "refs/remotes/origin/develop-ann", remote); };
  assert.equal(to("origin/develop-ann"), "ask", "no such branch on the server");
  assert.equal(to("develop-ann"), "run");
  at(newer, old);
  assert.deepEqual([to("develop-ann"), to("origin/develop-ann"), to("refs/heads/develop-ann")], ["run", "reuse", "run"], "local ahead");
  at(old, newer);
  assert.deepEqual([to("develop-ann"), to("origin/develop-ann"), to("refs/heads/develop-ann")], ["run", "run", "reuse"], "local behind");
  git(root, "switch", "-q", "--detach", old);
  write(root, "h.txt", "1\n");
  commit(root, "other");
  const other = git(root, "rev-parse", "HEAD");
  git(root, "switch", "-q", "feat");
  at(newer, other);
  assert.equal(to("develop-ann"), "ask", "diverged");
  at(old, old);
  git(root, "update-ref", "refs/remotes/origin/feat", other);
  assert.equal(policy(root, "pr-update").decision, "reuse", "after a rebase the push takes the checkout");
  assert.equal(policy(root, "pr-update", "--from", "feat").decision, "ask");
  assert.equal(policy(root, "pr-update", "--from", "HEAD").decision, "reuse");
});

test("the same command in another folder is another check, and the line it gives settles the question", () => {
  const root = repo("two folders", { affected: "node t.mjs affected", full: "node t.mjs full" });
  for (const dir of ["", "sub/", "my sub/"]) write(root, `${dir}t.mjs`, "process.exit(0);\n");
  commit(root, "scripts");
  const ask = (dir) => policy(path.join(root, dir), "task-complete", "--cmd", "node t.mjs affected");
  const follow = (d, from) => { const [, args] = d.next[0].match(/test-runs\.mjs" (.*)$/); const [head, cmd] = args.split(" -- "); return run("test-runs.mjs", [...head.match(/"[^"]*"|\S+/g).map((w) => w.replace(/"/g, "")), ...(cmd ? ["--", cmd.replace(/^"|"$/g, "")] : [])], from); };
  for (const dir of ["sub", "my sub"]) {
    const d = ask(dir);
    assert.equal(answer(d), "run affected");
    assert.match(d.next[0], new RegExp(`--dir "[^"]*/${dir}" -- `));
    assert.equal(follow(d, tmp).status, 0);
    assert.equal(answer(ask(dir)), "reuse affected", dir);
    assert.equal(answer(ask(dir)), "reuse affected", "and stays so");
    assert.equal(answer(ask("")), "run affected", "the top of the repository is still to run");
  }
  assert.equal(follow(ask(""), root).status, 0);
  assert.equal(answer(ask("")), "reuse affected");
});

test("since names the run that proves it, on whatever commit that ran", () => {
  const root = repo("proof", { ...CMD, full: "git --version" });
  const since = () => run("test-runs.mjs", ["since"], root).stdout;
  assert.equal(run("test-runs.mjs", ["run", "--tier", "full"], root).status, 0);
  const [real] = rows(root), named = new RegExp(`since the full pass at ${real.at} on head ${real.head}`);
  git(root, "commit", "-q", "--allow-empty", "-m", "empty");
  run("test-runs.mjs", ["record", "--tier", "full", "--cmd", "typed", "--result", "pass"], root);
  assert.match(since(), named, "not the typed one");
  assert.match(since(), /^0 landed[\s\S]*same files/);
  const tip = git(root, "rev-parse", "HEAD");
  for (const [how, land] of Object.entries({
    squash: () => { git(root, "merge", "-q", "--squash", tip); commit(root, "squash"); },
    "cherry-pick": () => git(root, "cherry-pick", real.head),
  })) {
    git(root, "switch", "-q", "-C", "develop-ann", "develop");
    git(root, "commit", "-q", "--allow-empty", "-m", "elsewhere");
    land();
    assert.match(since(), named, how);
    assert.match(since(), /^0 landed/, how);
    write(root, `${how}.txt`, "1\n");
    commit(root, "next");
    assert.match(since(), /^1 landed/, how);
  }
});

test("a command given for full is refused or said to be unused, never answered by the recorded one", () => {
  const root = repo("fullcmd");
  seed(root, ["full", "pass"]);
  const check = (cwd, ...cmd) => run("test-runs.mjs", ["check", "--tier", "full", ...cmd], cwd);
  const no = check(root, "--cmd", "test never");
  assert.equal(no.status, 1);
  assert.doesNotMatch(no.stdout, /HIT/);
  assert.match(no.stderr, /full is always the recorded command[\s\S]*test all/);
  assert.equal(check(root, "--cmd", "test all").status, 0);
  assert.equal(check(path.join(root, "sub"), "--cmd", "test all").status, 1, "the recorded command runs at the top");
  assert.match(said(root, "promote", "--cmd", "test never"), /^REUSE full.*\nwhy: .*\nnote: .*test never.*not used/);
  assert.doesNotMatch(said(root, "promote", "--cmd", "test all"), /note:/);
});

const DECIDES = ["task-complete", "task-merge", "integration", "promote", "pr-create", "pr-update", "release", "deploy", "explicit-request"];
// Asks many questions about one state of the repository, five at a time.
async function askAll(root, questions) {
  const out = [];
  for (let i = 0; i < questions.length; i += 5) out.push(...await Promise.all(questions.slice(i, i + 5).map((args) => new Promise((done) => {
    let text = "";
    const p = spawn(process.execPath, [path.join(here, "test-runs.mjs"), "policy", ...args, "--json"], { cwd: root, env });
    p.stdout.on("data", (x) => { text += x; });
    p.on("close", () => done(JSON.parse(text)));
  }))));
  return out;
}
const HEADED = ["--trunk", "develop-ann", "--upstream", "develop", "--release", "main", "--full-on", "develop-ann:develop,*:main,release,deploy"];

test("a ref that only points at another branch is asked about, and never read as the checkout", async () => {
  const root = repo("alias", CMD, HEADED);
  seed(root, ["full", "pass"], ["affected", "pass"], ["focused", "pass"]);
  git(root, "update-ref", "refs/remotes/origin/develop-ann", "develop-ann");
  git(root, "update-ref", "refs/remotes/origin/main", "main");
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  git(root, "symbolic-ref", "refs/heads/alias", "refs/heads/develop-ann");
  const wrong = [];
  const look = async (names, says) => {
    const questions = names.flatMap((name) => [...DECIDES.map((e) => ["--event", e, "--from", name]), ...DECIDES.filter((e) => e !== "deploy").map((e) => ["--event", e, "--from", "develop-ann", "--to", name])]);
    for (const [i, d] of (await askAll(root, questions)).entries()) if (d.decision !== "ask" || d.reuse || !says.test(d.why)) wrong.push(`${questions[i].join(" ")}: ${d.decision} ${d.source?.ref || ""} ${d.why}`);
  };
  await look(["origin/HEAD", "refs/remotes/origin/HEAD"], /origin\/HEAD is another name for origin\/main/);
  await look(["refs/heads/alias"], /alias is another name for develop-ann/);
  await look(["refs/heads/HEAD"], /no branch refs\/heads\/HEAD/);
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/gone");
  await look(["origin/HEAD"], /no branch origin\/HEAD/);
  assert.deepEqual(wrong, []);
  assert.notEqual(run("project.mjs", ["set", "--trunk", "HEAD"], root).status, 0, "nor is it a branch to record");
});

test("HEAD is the branch checked out, in the target, the tier and the files", async () => {
  const root = repo("head", CMD, HEADED);
  seed(root, ["full", "pass"]);
  const base = git(root, "rev-parse", "develop"), local = git(root, "rev-parse", "develop-ann");
  const make = (from, file) => { git(root, "switch", "-q", "--detach", from); write(root, file, "1\n"); commit(root, "server"); const c = git(root, "rev-parse", "HEAD"); git(root, "switch", "-q", "develop-ann"); return c; };
  const wrong = [];
  const alike = (state, questions, answers) => { for (let i = 0; i < answers.length; i += 2) { const [a, b] = [answers[i], answers[i + 1]].map((d) => JSON.stringify([d.decision, d.why, d.from, d.to, d.scopes, d.source, d.target, d.next])); if (a !== b) wrong.push(`${state}, ${questions[i].join(" ")}\n  ${a}\n  ${b}`); } };
  for (const [state, commitId] of Object.entries({ missing: null, equal: local, "local ahead": base, "local behind": make(local, "b.txt"), diverged: make(base, "c.txt") })) {
    if (commitId) git(root, "update-ref", "refs/remotes/origin/develop-ann", commitId);
    const questions = DECIDES.flatMap((e) => ["HEAD", "refs/heads/develop-ann"].map((name) => ["--event", e, "--from", name]));
    alike(state, questions, await askAll(root, questions));
  }
  assert.deepEqual(wrong, []);
  git(root, "update-ref", "refs/remotes/origin/develop-ann", local);
  for (const event of ["pr-create", "pr-update", "promote"]) {
    const d = policy(root, event, "--from", "HEAD");
    assert.deepEqual([d.from, d.to, answer(d)], ["develop-ann", "develop", "reuse full"], event);
    assert.deepEqual([policy(root, event, "--from", "HEAD", "--to", "main").to], ["main"], "a target the caller names stays");
  }

  // A target of HEAD is the same branch by name.
  git(root, "switch", "-q", "-c", "feat", "develop");
  write(root, "f.txt", "1\n");
  commit(root, "feat");
  git(root, "switch", "-q", "develop-ann");
  const to = DECIDES.filter((e) => e !== "deploy").flatMap((e) => ["HEAD", "refs/heads/develop-ann"].map((name) => ["--event", e, "--from", "feat", "--to", name]));
  alike("target", to, await askAll(root, to));

  // On a commit and no branch, HEAD is that commit. It has no name for a rule or for a default target, and nothing can land on it.
  git(root, "switch", "-q", "--detach", "develop-ann");
  const loose = DECIDES.filter((e) => !["integration", "release", "promote"].includes(e)).flatMap((e) => [["--event", e, "--from", "HEAD"], ["--event", e]]);
  const answers = await askAll(root, loose);
  alike("detached", loose, answers);
  for (const d of answers) assert.deepEqual([d.from, d.source?.ref], ["HEAD", d.decision === "ask" ? undefined : "HEAD"], d.event);
  assert.equal(policy(root, "deploy", "--from", "HEAD").decision, "reuse");
  assert.deepEqual(answers.filter((d) => d.decision === "ask").map((d) => [d.event, d.to]), ["pr-create", "pr-create", "pr-update", "pr-update"].map((e) => [e, null]), "develop-ann would go to develop, and any other branch to develop-ann");
  const nowhere = policy(root, "task-merge", "--from", "feat", "--to", "HEAD");
  assert.equal(nowhere.decision, "ask");
  assert.match(nowhere.why, /HEAD is on no branch/);
  assert.deepEqual(wrong, []);
});

test("a tag with the name of the branch does not hide the branch checked out", () => {
  const root = repo("tagged", CMD, HEADED);
  seed(root, ["full", "pass"]);
  git(root, "tag", "develop-ann", "main");
  const d = policy(root, "promote");
  assert.deepEqual([d.from, d.to, answer(d)], ["develop-ann", "develop", "reuse full"]);
});

const NAMED = ["--trunk", "ann/work", "--upstream", "shared", "--release", "live", "--full-on", "ann/work:shared,*:live,release,deploy"];
// The same project with names of its own. Three commits: live and shared, then ann/work, which is checked out.
function custom(name) {
  const root = repo(name, CMD, []);
  git(root, "branch", "-m", "main", "live");
  git(root, "branch", "-m", "develop", "shared");
  git(root, "branch", "-m", "develop-ann", "ann/work");
  set(root, ...NAMED);
  return root;
}
const SIDES = (b) => ["", b, "HEAD", `refs/heads/${b}`, `origin/${b}`, `refs/remotes/origin/${b}`];

test("work that is not on the server yet: a shipping step asks which side, a task branch only warns", async () => {
  const root = custom("unpushed");
  const first = git(root, "rev-parse", "shared"), work = git(root, "rev-parse", "ann/work");
  seed(root, ["affected", "pass"], ["full", "pass"]);
  const look = async (branch, events) => { const q = events.flatMap((e) => SIDES(branch).map((n) => ["--event", e, ...(n ? ["--from", n] : []), ...(e.startsWith("pr-") && branch !== "ann/work" ? ["--to", "live"] : [])])); return (await askAll(root, q)).map((d, i) => ({ d, q: q[i].join(" "), n: SIDES(branch)[i % 6] })); };
  const push = ["promote", "pr-create", "pr-update"];
  const wrong = [];
  const want = (list, answers, state) => list.forEach(({ d, q }, i) => { if (d.decision !== answers[i % 6]) wrong.push(`${state}: ${q}: ${d.decision}, not ${answers[i % 6]}`); });

  // The gathering branch, and then the shared one above it, each one commit ahead of the server.
  git(root, "update-ref", "refs/remotes/origin/ann/work", first);
  const trunk = await look("ann/work", ["deploy", ...push]);
  want(trunk, ["ask", "ask", "reuse", "reuse", "run", "run"], "trunk ahead");
  const says = () => { for (const { d, n } of trunk.filter((x) => ["", "ann/work"].includes(x.n))) assert.match(d.why, /not on origin\/ann\/work as of the last git fetch[\s\S]*--from refs\/heads\/ann\/work[\s\S]*--from origin\/ann\/work/, n); };
  git(root, "update-ref", "refs/heads/shared", work);
  git(root, "update-ref", "refs/remotes/origin/shared", first);
  want([{ d: policy(root, "release"), q: "release" }], ["ask"], "release from the branch above");
  git(root, "switch", "-q", "shared");
  want(await look("shared", ["deploy", "release", "pr-create", "pr-update"]), ["ask", "ask", "reuse", "reuse", "run", "run"], "upstream ahead");

  // Naming a side picks the files and proves nothing: with no pass on them the step still runs.
  fs.rmSync(log(root));
  for (const e of ["deploy", "release"]) for (const n of ["HEAD", "refs/heads/shared"]) assert.equal(policy(root, e, "--from", n).decision, "run", `${e} ${n}`);

  // Other commits with the same files leave nothing to ask.
  seed(root, ["affected", "pass"], ["full", "pass"]);
  git(root, "update-ref", "refs/remotes/origin/shared", git(root, "commit-tree", `${work}^{tree}`, "-p", first, "-m", "squashed"));
  want(await look("shared", ["deploy", "release"]), ["reuse"].concat(Array(5).fill("reuse")), "same files");

  // A task branch goes up with its pull request, so it is judged as it is here, with a warning.
  git(root, "switch", "-q", "-c", "feat", "ann/work");
  write(root, "f.txt", "1\n");
  commit(root, "feat");
  git(root, "update-ref", "refs/remotes/origin/feat", work);
  git(root, "update-ref", "refs/remotes/origin/ann/work", work);
  for (const e of ["pr-create", "pr-update"]) {
    for (const from of [[], ["--from", "feat"]]) {
      seed(root, ["affected", "pass"]);
      const d = policy(root, e, ...from);
      assert.equal(answer(d), "reuse affected", `${e} ${from}`);
      assert.ok(d.not_checked.some((n) => /whether feat is pushed/.test(n)), "and it says so");
      seed(root, ["affected", "pass"], ["focused", "fail"]);
      assert.equal(answer(policy(root, e, ...from)), "recheck affected", "an open failure still counts");
      seed(root, ["affected", "pass", { env: { os: "other-os" } }]);
      assert.equal(answer(policy(root, e, ...from)), "run affected", "so does the environment");
      seed(root, ["affected", "pass", { cmd: "test other" }]);
      assert.equal(answer(policy(root, e, ...from)), "run affected", "and what the pass covered");
    }
    seed(root, ["affected", "pass"]);
    write(root, "f.txt", "edited\n");
    assert.equal(answer(policy(root, e)), "run affected", "and uncommitted changes");
    git(root, "checkout", "-q", "f.txt");
  }
  assert.deepEqual(wrong, []);
  says();
});

test("a step up from a commit on no branch asks for the branch, and never drops to a narrower tier", async () => {
  const root = custom("loose");
  seed(root, ["affected", "pass"], ["full", "pass"]);
  git(root, "switch", "-q", "--detach", "ann/work");
  const up = [[], ["--from", "HEAD"], ["--to", "shared"], ["--from", "HEAD", "--to", "live"]];
  for (const [i, d] of (await askAll(root, up.map((a) => ["--event", "promote", ...a]))).entries()) {
    assert.deepEqual([d.decision, d.scopes, d.reuse], ["ask", {}, null], up[i].join(" "));
    assert.match(d.why, /on no branch[\s\S]*full_on[\s\S]*--from/);
    assert.doesNotMatch(d.why, /ann\/work/, "a branch on the same commit is no reason to guess its name");
  }
  for (const name of ["ann/work", "refs/heads/ann/work"]) assert.equal(answer(policy(root, "promote", "--from", name)), "reuse full", name);
  set(root, "--full-on", "none");
  assert.equal(policy(root, "promote").decision, "ask", "whatever the rules say today");
  set(root, "--full-on", "release,deploy");
  // The steps that need no branch name keep their answer.
  for (const e of ["task-complete", "integration", "explicit-request", "deploy"]) assert.equal(policy(root, e, "--from", "HEAD").decision, "reuse", e);
});

test("a commit on no branch never lowers what its branch would need: it asks when the name could change the answer", async () => {
  const root = custom("nameless");
  git(root, "switch", "-q", "--detach", "ann/work");
  const wrong = [];
  const q = (event, ...more) => ["--event", event, ...more];
  // Every row is asked with no --from and with --from HEAD. want is the decision and the tier.
  const look = async (label, list) => {
    const all = list.flatMap(([args, want, to]) => (args[1] === "release" ? [["--from", "HEAD"]] : [[], ["--from", "HEAD"]]).map((from) => ({ args: [...args, ...from], want, to })));
    for (const [i, d] of (await askAll(root, all.map((x) => x.args))).entries()) {
      const { args, want, to } = all[i], got = d.decision === "ask" ? "ask" : answer(d), name = `${label}: ${args.join(" ")}`;
      if (got !== want) wrong.push(`${name}: ${got}, not ${want}`);
      else if (d.from !== "HEAD" || (to !== undefined && d.to !== to)) wrong.push(`${name}: ${d.from} -> ${d.to}`);
      else if (got === "ask" && !(/on no branch/.test(d.why) && /--from <branch>/.test(d.why) && !d.why.includes("ann/work here") && !d.reuse && !d.next.length)) wrong.push(`${name}: ${d.why}`);
    }
  };
  const evidence = { "both passed": [["affected", "pass"], ["full", "pass"]], "affected passed": [["affected", "pass"]], "nothing ran": [["focused", "pass"]] };

  // A rule for one branch. The default target of a pull request hangs on the name too.
  set(root, "--full-on", "ann/work:shared,ann/work:live");
  for (const [label, list] of Object.entries(evidence)) {
    seed(root, ...list);
    const affected = label === "nothing ran" ? "run affected" : "reuse affected";
    await look(label, [
      [q("pr-create"), "ask", null], [q("pr-update"), "ask", null],
      ...["pr-create", "pr-update", "task-merge", "release"].flatMap((e) => ["shared", "live"].map((to) => [q(e, "--to", to), "ask", to])),
      [q("release"), "ask", "live"],
      [q("task-merge"), affected, "ann/work"], [q("pr-create", "--to", "ann/work"), affected, "ann/work"], // no rule for this target
      [q("task-complete"), affected],
    ]);
  }

  // A rule for every source, or for the event, needs no name. A pattern that some names miss does.
  seed(root, ["affected", "pass"], ["full", "pass"]);
  set(root, "--full-on", "ann/work:live,*:live,*:shared,release");
  await look("any source", [[q("pr-create", "--to", "live"), "reuse full", "live"], [q("task-merge", "--to", "shared"), "reuse full", "shared"], [q("release"), "reuse full", "live"], [q("release", "--to", "shared"), "reuse full", "shared"], [q("pr-create"), "ask", null]]);
  set(root, "--full-on", "ann/*:*");
  await look("a pattern", [[q("task-merge"), "ask", "ann/work"], [q("pr-update", "--to", "live"), "ask", "live"], [q("release"), "ask", "live"]]);

  // No rule at all: only the default target is open.
  set(root, "--full-on", "none");
  await look("none", [[q("pr-create"), "ask", null], [q("pr-create", "--to", "shared"), "reuse affected", "shared"], [q("task-merge"), "reuse affected", "ann/work"], [q("release"), "reuse affected", "live"]]);
  set(root, "--upstream", "none");
  await look("no branch above", [[q("pr-create"), "reuse affected", "ann/work"]]);

  // Not answered yet: trunk or upstream would be asked about here, and a task would not.
  set(root, "--upstream", "shared", "--full-on", "");
  await look("not set", [[q("pr-create"), "ask", null], [q("task-merge"), "ask", "ann/work"], [q("task-merge", "--to", "shared"), "ask", "shared"]]);

  // A failure that would hold the branch holds a commit that may be that branch.
  set(root, "--full-on", "ann/work:shared");
  seed(root, ["affected", "pass"], ["full", "fail"]);
  await look("full is red", [[q("task-merge"), "recheck affected", "ann/work"], [q("pr-create", "--to", "ann/work"), "recheck affected", "ann/work"], [q("task-complete"), "reuse affected"]]);
  assert.deepEqual(wrong, []);
});

test("a named branch is judged as before from a commit on no branch, and a release from its own source too", async () => {
  const root = custom("named");
  set(root, "--full-on", "ann/work:shared,ann/work:live,shared:live");
  const work = git(root, "rev-parse", "ann/work"), first = git(root, "rev-parse", "shared");
  git(root, "update-ref", "refs/remotes/origin/ann/work", work);
  seed(root, ["affected", "pass"], ["full", "pass"]);
  const names = ["ann/work", "refs/heads/ann/work", "origin/ann/work"];
  const steps = [["pr-create"], ["pr-update"], ["task-merge", "--to", "shared"], ["release"], ["pr-create", "--to", "live"]];
  const questions = [["--event", "release"], ...steps.flatMap(([e, ...to]) => names.map((n) => ["--event", e, ...to, "--from", n]))];
  const on = await askAll(root, questions);
  git(root, "switch", "-q", "--detach", "ann/work");
  const off = await askAll(root, questions);
  const facts = (d) => [d.decision, d.why, d.from, d.to, d.scopes, d.source, d.target];
  for (const [i, d] of off.entries()) assert.deepEqual(facts(d), facts(on[i]), questions[i].join(" "));
  assert.deepEqual([off[0].from, off[0].to, off[0].scopes.functional], ["shared", "live", "full"], "a release with no --from does not use this checkout");
  for (const d of off.slice(1)) assert.equal(answer(d), "reuse full");

  for (const e of ["pr-create", "task-merge", "release"]) for (const n of ["gone", "refs/heads/gone", "origin/gone"]) {
    const d = policy(root, e, "--from", n);
    assert.deepEqual([d.decision, d.reuse], ["ask", null], `${e} ${n}`);
    assert.match(d.why, /There is no branch/);
  }
  assert.match(policy(root, "task-merge", "--to", "origin/shared").why, /There is no branch origin\/shared/);
  git(root, "update-ref", "refs/remotes/origin/shared", first);
  assert.match(policy(root, "task-merge", "--to", "origin/shared").why, /on no branch[\s\S]*ann\/work:shared[\s\S]*--from <branch>/, "the rule is named");

  // A name proves nothing: files, failures and runs decide as ever.
  const named = () => answer(policy(root, "pr-create", "--from", "refs/heads/ann/work"));
  seed(root, ["affected", "pass"]);
  assert.equal(named(), "run full");
  seed(root, ["full", "pass"], ["affected", "fail"]);
  assert.equal(named(), "recheck full");
  seed(root, ["full", "pass"]);
  git(root, "switch", "-q", "--detach", git(root, "commit-tree", `${work}^{tree}`, "-p", first, "-m", "squash"));
  assert.equal(named(), "reuse full", "another commit with the same files");
  set(root, "--full-on", "*:live");
  assert.equal(answer(policy(root, "pr-create", "--to", "live")), "reuse full");
  write(root, "a.txt", "edited\n");
  assert.equal(answer(policy(root, "pr-create", "--to", "live")), "run full", "uncommitted changes");
});
