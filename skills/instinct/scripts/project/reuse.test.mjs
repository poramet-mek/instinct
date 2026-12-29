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
  const text = list.map(([tier, result, more], i) => JSON.stringify({ at: T(i * 10 + 5), started: T(i * 10), tier, cmd: CMD[tier], cwd: ".", tree, head, dirty: false, input: tree, steady: true, result, seconds: 5, who: null, env: { os: `${process.platform}-${process.arch}` }, branch: "develop-ann", task: null, work: null, ...more }));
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
  assert.match(sub.next[0], /--dir "[^"]*\/sub"/, "it runs again where it failed");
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
  const chain = "lint && test part && test ui";
  set(root, "--test", `full=${chain}`);
  seed(root, ["full", "pass", { cmd: chain }]);
  const proven = policy(root, "task-complete");
  assert.equal(answer(proven), "reuse affected");
  assert.match(proven.reuse.why, /a step of/);
  assert.equal(answer(policy(root, "task-complete", "--cmd", "test ui")), "reuse affected");
  assert.equal(answer(policy(root, "task-complete", "--cmd", "test u")), "run affected", "part of a step is not a step");
  assert.equal(answer(policy(path.join(root, "sub"), "task-complete", "--cmd", "test ui")), "run affected", "nor is a step in another folder");
  for (const loose of ["lint && test part || true", "lint; test part", "test part | tail", "cd sub && test part", "exit 0 && test part", "MODE=quick && test part", "echo 'x && test part && y'", "(lint && test part)", "lint & test part && test ui", "test part && lint ; true"]) {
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
  const one = (i) => new Promise((done) => spawn(process.execPath, [path.join(here, "test-runs.mjs"), "run", "--tier", "focused", "--", `node -e process.exit(${i % 2})`], { cwd: root, env, stdio: "ignore" }).on("close", done));
  await Promise.all(Array.from({ length: 8 }, (_, i) => one(i)));
  assert.equal(rows(root).length, 8);
  assert.equal(rows(root).filter((x) => x.result === "fail").length, 4);
});

test("a failure counts for its own files, and only a pass in the environment asked about closes it", () => {
  const root = repo("where");
  seed(root, ["full", "pass"], ["affected", "fail", { dirty: true }], ["affected", "fail", { tree: "f".repeat(40) }]);
  assert.equal(answer(policy(root, "promote")), "reuse full");
  const there = { env: { os: "other-os" } };
  seed(root, ["full", "pass"], ["affected", "fail"], ["affected", "pass", there]);
  assert.equal(answer(policy(root, "promote")), "recheck full");
  seed(root, ["full", "pass"], ["affected", "fail", there], ["affected", "pass"]);
  assert.equal(answer(policy(root, "promote")), "reuse full");
  seed(root, ["full", "pass"], ["affected", "fail"], ["affected", "pass", { steady: false }]);
  assert.equal(answer(policy(root, "promote")), "recheck full", "files moved under that pass");
});

test("a typed failure counts, and a typed pass closes none but a CI's own", () => {
  const root = repo("notes");
  seed(root, ["full", "pass"], ["full", "fail", { ...NOTE, cmd: "ci job", ci: "https://ci.example/2" }]);
  const d = policy(root, "promote");
  assert.equal(answer(d), "recheck full");
  assert.match(d.next[0], /https:\/\/ci\.example\/2/);
  seed(root, ["full", "pass"], ["full", "fail", { ...NOTE, cmd: "ci job", ci: "https://ci.example/2" }], ["full", "pass", { ...NOTE, cmd: "ci job", ci: "https://ci.example/3" }]);
  assert.equal(answer(policy(root, "promote")), "reuse full", "the CI's later answer replaces its earlier one");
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
});

test("an integration with no trunk asks, and goes on when the caller names the branch", () => {
  const root = repo("notrunk", CMD, []);
  const d = policy(root, "integration");
  assert.equal(d.decision, "ask");
  assert.ok(d.missing.some((m) => m.setting === "trunk"));
  assert.equal(answer(policy(root, "integration", "--from", "develop-ann")), "run affected");
});

test("one full pass carries through merge, release and deploy, and a project can ask for it before main", () => {
  const root = repo("ship", CMD, ["--trunk", "develop-ann", "--upstream", "develop", "--release", "main", "--full-on", "develop-ann:develop,develop:main,release,deploy"]);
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
  assert.equal(found(repo("suggest")).full_on, "develop-ann:develop,develop:main,release,deploy");
  const one = path.join(tmp, "one");
  fs.mkdirSync(one);
  git(one, "init", "-q", "-b", "main");
  write(one, "a.txt", "1\n");
  commit(one, "init");
  assert.equal(found(one).full_on, "*:main,release,deploy");
});
