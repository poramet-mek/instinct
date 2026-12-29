// Run: node --test skills/instinct/scripts/project/policy.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { EVENTS, suggest } from "./policy.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "instinct policy test "));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ORCA/.test(k))), INSTINCT_HOME: path.join(tmp, "home"), GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
const registry = path.join(tmp, "home", "projects.json");
const run = (script, args, cwd) => spawnSync(process.execPath, [path.join(here, script), ...args], { cwd, env, encoding: "utf8" });
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const write = (root, file, text) => { const p = path.join(root, file); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const commit = (root, message) => { git(root, "add", "-A"); git(root, "commit", "-q", "-m", message); };
const TESTS = ["--test", "affected=git --version", "--test", "full=git status"];

function repo(name, branches = [], set = []) {
  const root = path.join(tmp, name);
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  write(root, "a.txt", "1\n");
  write(root, "b.txt", "1\n");
  commit(root, "init");
  for (const b of branches) git(root, "branch", b);
  const r = run("project.mjs", ["set", "--name", name, "--group", "g", ...TESTS, ...set], root);
  assert.equal(r.status, 0, r.stderr);
  return root;
}
const task = (root, name, base, files = { [`${name}.txt`]: "1\n" }) => {
  git(root, "switch", "-q", "-c", name, base);
  for (const [f, text] of Object.entries(files)) write(root, f, text);
  commit(root, name);
};
const policy = (root, event, ...args) => {
  const r = run("test-runs.mjs", ["policy", "--event", event, ...args, "--json"], root);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const set = (root, ...args) => { const r = run("project.mjs", ["set", ...args], root); assert.equal(r.status, 0, r.stderr); };
const pass = (root, tier, command) => assert.equal(run("test-runs.mjs", ["run", "--tier", tier, "--", ...command.split(" ")], root).status, 0);
const GATHER = ["--trunk", "develop-ann", "--upstream", "develop"];

test("a task lands with affected, and only the gathering branch going up runs full", () => {
  const root = repo("gather", ["develop", "develop-ann"], GATHER);
  const start = policy(root, "task-start");
  assert.deepEqual([start.decision, start.from], ["nothing", "develop-ann"]);
  task(root, "feat", "develop-ann");
  for (const event of ["task-complete", "task-merge", "pr-create", "pr-update"]) {
    const d = policy(root, event);
    assert.deepEqual([event, d.decision, d.scopes.functional], [event, "run", "affected"]);
    if (event !== "task-complete") assert.equal(d.to, "develop-ann");
  }
  git(root, "switch", "-q", "develop-ann");
  git(root, "merge", "-q", "--squash", "feat");
  commit(root, "land feat");
  for (const event of ["promote", "pr-create", "pr-update"]) {
    const d = policy(root, event);
    assert.deepEqual([d.from, d.to, d.scopes.functional], ["develop-ann", "develop", "full"], event);
    assert.match(d.why, /develop-ann:develop.*default/);
  }
});

test("many landed tasks start no full test", () => {
  const root = repo("many", ["develop", "develop-ann"], GATHER);
  for (let i = 0; i < 12; i++) { git(root, "switch", "-q", "develop-ann"); write(root, `t${i}.txt`, "1\n"); commit(root, `task ${i}`); }
  assert.equal(policy(root, "integration").scopes.functional, "affected");
  assert.doesNotMatch(run("test-runs.mjs", ["since"], root).stdout, /DUE/);
});

test("a repository with one branch uses affected, and a missing answer never means full", () => {
  const root = repo("single", [], ["--trunk", "main"]);
  task(root, "feat", "main");
  const d = policy(root, "task-merge");
  assert.deepEqual([d.decision, d.scopes.functional, d.to], ["run", "affected", "main"]);
  git(root, "switch", "-q", "main");
  for (const event of ["promote", "release", "deploy"]) assert.equal(policy(root, event).decision, "ask", `${event} asks while nobody has said`);
  set(root, "--upstream", "none", "--release", "none", "--full-on", "none");
  assert.equal(policy(root, "release").scopes.functional, "affected", "a project with no release branch still releases");
});

test("missing, none and invalid are three answers", () => {
  const root = repo("states", ["develop-ann", "develop"]);
  assert.equal(policy(root, "task-start").decision, "ask", "a base branch is never guessed");
  assert.equal(policy(root, "task-merge").decision, "ask", "a merge into nobody knows what is not checked against anything");
  set(root, "--trunk", "develop-ann");
  assert.ok(policy(root, "task-start").missing.some((m) => m.setting === "upstream" && m.state === "missing"));
  set(root, "--upstream", "none", "--release", "none", "--full-on", "none");
  const none = policy(root, "task-start");
  assert.ok(!none.missing.some((m) => m.setting === "upstream"), "none is not asked again");
  assert.equal(JSON.parse(fs.readFileSync(registry, "utf8")).projects.states.upstream, null);
  assert.equal(policy(root, "deploy").scopes.functional, "affected", "the operator said no step needs full");
  set(root, "--upstream", "develop", "--full-on", "develop-ann:develop");
  git(root, "branch", "-D", "develop");
  const bad = policy(root, "task-start");
  assert.ok(bad.missing.some((m) => m.setting === "upstream" && m.state === "invalid"));
  assert.match(run("project.mjs", ["show"], root).stdout, /gap: upstream is invalid/);
  assert.match(run("project.mjs", ["set", "--full-on", "nope:main"], root).stderr, /nope, which is no branch here/);
  assert.match(run("project.mjs", ["set", "--full-on", "main"], root).stderr, /not <from>:<to>/);
});

test("release and deploy follow what the operator recorded", () => {
  const root = repo("release", ["develop", "develop-ann"], [...GATHER, "--release", "main"]);
  const open = policy(root, "release");
  assert.deepEqual([open.decision, open.from, open.to], ["ask", "develop", "main"]);
  set(root, "--full-on", "develop-*:develop,release");
  assert.equal(policy(root, "release").scopes.functional, "full");
  assert.equal(policy(root, "deploy").scopes.functional, "affected");
  assert.equal(policy(root, "promote", "--from", "develop-ann").scopes.functional, "full", "a * covers each person's branch");
  assert.equal(policy(root, "task-complete").scopes.functional, "affected");
});

test("the operator's word decides on its own", () => {
  const root = repo("asked", [], ["--trunk", "main"]);
  assert.equal(policy(root, "explicit-request").scopes.functional, "full");
  assert.equal(policy(root, "explicit-request", "--scope", "focused").scopes.functional, "focused");
});

test("a pass is reused after a squash, and not after a change of files, command or environment, or a later fail", () => {
  const root = repo("reuse", ["develop", "develop-ann"], GATHER);
  task(root, "feat", "develop-ann");
  pass(root, "affected", "git --version");
  const again = policy(root, "task-merge");
  assert.equal(again.decision, "reuse");
  assert.equal(again.reuse.run.tier, "affected");
  git(root, "switch", "-q", "develop-ann");
  git(root, "merge", "-q", "--squash", "feat");
  commit(root, "squashed");
  assert.equal(policy(root, "integration").decision, "reuse", "the squash made another commit of the same files");
  assert.equal(policy(root, "promote").decision, "run", "affected does not stand in for full");
  pass(root, "full", "git status");
  assert.equal(policy(root, "promote").decision, "reuse");

  set(root, "--test", "full=git status --short");
  assert.match(policy(root, "promote").reuse.why, /ran another command/);
  set(root, "--test", "full=git status", "--test-env", "git rev-parse --abbrev-ref HEAD");
  assert.match(policy(root, "promote").reuse.why, /environment changed/);
  set(root, "--test-env", "");
  assert.equal(policy(root, "promote").decision, "reuse");
  assert.equal(run("test-runs.mjs", ["record", "--tier", "full", "--cmd", "git status", "--result", "fail"], root).status, 0);
  assert.equal(policy(root, "promote").decision, "run", "a later fail takes the pass back");
  pass(root, "full", "git status");
  write(root, "a.txt", "dirty\n");
  assert.match(policy(root, "promote").reuse.why, /uncommitted/);
  commit(root, "more");
  assert.equal(policy(root, "promote").decision, "run");
});

test("a branch name that is no branch never borrows another branch's result", () => {
  const root = repo("unreal", ["develop", "develop-ann"], GATHER);
  git(root, "switch", "-q", "develop-ann");
  write(root, "a.txt", "2\n");
  commit(root, "x");
  pass(root, "full", "git status");
  assert.equal(policy(root, "promote").decision, "reuse");
  for (const args of [["--to", "develpo"], ["--from", "missing", "--to", "develop"], ["--from", "missing", "--to", "develpo"]]) {
    for (const event of ["promote", "pr-create", "pr-update", "task-merge", "release"]) {
      const d = policy(root, event, ...args);
      assert.deepEqual([d.decision, d.reuse, d.scopes], ["ask", null, {}], `${event} ${args}`);
      assert.match(d.why, /There is no branch (missing|develpo)/);
    }
  }
  for (const event of ["task-complete", "integration", "deploy", "explicit-request"]) assert.equal(policy(root, event, "--from", "missing").decision, "ask", event);
  git(root, "switch", "-q", "--detach", "develop-ann");
  assert.equal(policy(root, "promote", "--from", "develop-ann").decision, "reuse", "a worktree on the pinned commit still finds the pass");
  assert.equal(policy(root, "task-complete").from, "HEAD");
});

test("with no recorded command nothing says which tests a pass ran", () => {
  const root = repo("nocmd", ["develop", "develop-ann"], GATHER);
  task(root, "feat", "develop-ann");
  set(root, "--test", "affected=", "--test", "full=");
  pass(root, "affected", "git --version");
  const d = policy(root, "task-complete");
  assert.equal(d.decision, "run");
  assert.match(d.reuse.why, /no affected command is recorded/);
  assert.equal(policy(root, "task-complete", "--cmd", "git --version").decision, "reuse", "the caller names the tests it needs");
  pass(root, "full", "git status");
  assert.equal(policy(root, "explicit-request", "--cmd", "git status").decision, "run", "a caller cannot say what full is");
});

test("a pass of other targets or in another folder is another check", () => {
  const root = repo("targets", ["develop", "develop-ann"], GATHER);
  task(root, "feat", "develop-ann", { "shop/a.txt": "1\n", "bank/a.txt": "1\n" });
  pass(root, "affected", "git log shop");
  assert.match(policy(root, "task-complete").reuse.why, /ran another command: git log shop/);
  assert.match(policy(root, "task-complete", "--cmd", "git log bank").reuse.why, /ran another command/);
  assert.equal(policy(root, "task-complete", "--cmd", "git log shop").decision, "reuse");
  pass(path.join(root, "shop"), "affected", "git --version");
  assert.match(policy(root, "task-complete").reuse.why, /ran in another folder: shop/);
  assert.match(policy(path.join(root, "bank"), "task-complete", "--cmd", "git --version").reuse.why, /another folder: shop/);
  assert.equal(policy(path.join(root, "shop"), "task-complete", "--cmd", "git --version").decision, "reuse");
  assert.equal(run("test-runs.mjs", ["run", "--tier", "affected"], path.join(root, "shop")).status, 0);
  assert.equal(policy(root, "task-complete").decision, "reuse", "the recorded command runs at the top, wherever it is started");
});

test("a probe that fails twice has not shown the same environment", () => {
  const root = repo("probe", ["develop", "develop-ann"], [...GATHER, "--test-env", "no-such-tool-here --version"]);
  task(root, "feat", "develop-ann");
  pass(root, "affected", "git --version");
  const d = policy(root, "task-complete");
  assert.equal(d.decision, "run");
  assert.match(d.reuse.why, /could not be read.*no-such-tool-here/);
  set(root, "--test-env", "git --version");
  pass(root, "affected", "git --version");
  assert.equal(policy(root, "task-complete").decision, "reuse");
});

test("a pass someone typed in, a CI address included, is a note and not a proof", () => {
  const root = repo("typed", ["develop", "develop-ann"], GATHER);
  git(root, "switch", "-q", "develop-ann");
  write(root, "a.txt", "2\n");
  commit(root, "x");
  const typed = (...args) => assert.equal(run("test-runs.mjs", ["record", "--tier", "full", "--cmd", "git status", "--result", "pass", ...args], root).status, 0);
  typed();
  assert.match(policy(root, "promote").reuse.why, /was typed in/);
  typed("--ci", "https://ci.example/1");
  const d = policy(root, "promote");
  assert.deepEqual([d.decision, d.scopes.functional], ["run", "full"]);
  assert.match(d.reuse.why, /note about CI \(https:\/\/ci\.example\/1\)/);
  const file = path.join(root, ".git", "instinct", "test-runs.jsonl");
  fs.writeFileSync(file, JSON.stringify({ at: "2026-01-01T00:00:00Z", tier: "full", cmd: "git status", tree: git(root, "rev-parse", "HEAD^{tree}"), head: "x", dirty: false, result: "pass" }) + "\n");
  assert.equal(policy(root, "promote").decision, "run", "a row from before these fields existed is not reused");
});

test("a run whose files changed under it proves nothing about either version", () => {
  const root = repo("moving", ["develop", "develop-ann"], GATHER);
  task(root, "feat", "develop-ann", { "edit.mjs": 'import fs from "node:fs"; fs.writeFileSync("a.txt", "9\\n");\n', "commit.mjs": 'import { execSync } from "node:child_process"; execSync("git commit -q --allow-empty -m during");\n', "calm.mjs": "\n" });
  const during = (script) => { set(root, "--test", `affected=node ${script}`); const r = run("test-runs.mjs", ["run", "--tier", "affected"], root); assert.equal(r.status, 0, r.stderr); git(root, "checkout", "-q", "--", "."); return [r.stdout, policy(root, "task-complete")]; };
  const [said, d] = during("edit.mjs");
  assert.match(said, /files changed during the run, not reusable[\s\S]*Changed since it started: M a\.txt/);
  assert.equal(d.decision, "run");
  assert.match(d.reuse.why, /files changed while/);
  assert.equal(during("commit.mjs")[1].decision, "run", "a commit during the run counts too");
  assert.equal(during("calm.mjs")[1].decision, "reuse");
});

test("the runner keeps the caller's words and refuses a command with a blank", () => {
  const root = repo("words", [], ["--trunk", "main"]);
  const r = run("test-runs.mjs", ["run", "--tier", "focused", "--", "node", "-e", "console.log(process.argv.slice(1).join('|'))", "a b", "c"], root);
  assert.match(r.stdout, /a b\|c/);
  set(root, "--test", "focused=git log <name>");
  const blank = run("test-runs.mjs", ["run", "--tier", "focused"], root);
  assert.equal(blank.status, 1);
  assert.match(blank.stderr, /has a blank to fill in/);
});

test("stats says why a command ran again, and calls none of it waste", () => {
  const root = repo("why", ["develop", "develop-ann"], GATHER);
  task(root, "feat", "develop-ann");
  pass(root, "affected", "git --version");
  pass(root, "affected", "git --version");
  write(root, "a.txt", "dirty\n");
  pass(root, "affected", "git --version");
  pass(root, "affected", "git --version");
  const out = run("test-runs.mjs", ["stats"], root).stdout;
  assert.match(out, /1 +\d+s +first run of its command/);
  assert.match(out, /1 +\d+s +again, on other files/);
  assert.match(out, /2 +\d+s +again on the same files, after a pass/, "an uncommitted tree is told apart too");
});

test("a pass on the branch alone does not cover a target that moved or conflicts", () => {
  const root = repo("moved", ["develop", "develop-ann"], GATHER);
  task(root, "feat", "develop-ann", { "a.txt": "feat\n" });
  pass(root, "affected", "git --version");
  git(root, "switch", "-q", "develop-ann");
  write(root, "b.txt", "2\n");
  commit(root, "other task");
  git(root, "switch", "-q", "feat");
  const moved = policy(root, "task-merge");
  assert.equal(moved.decision, "run");
  assert.match(moved.next[0], /Bring develop-ann into feat first/);
  git(root, "switch", "-q", "develop-ann");
  write(root, "a.txt", "clash\n");
  commit(root, "clash");
  git(root, "switch", "-q", "feat");
  const clash = policy(root, "task-merge");
  assert.match(clash.reuse.why, /conflicts/);
  assert.match(clash.next[0], /settle the conflict/);
});

test("an old record keeps working and is not rewritten by reading it", () => {
  const root = repo("migrate", ["develop", "develop-ann"], GATHER);
  const before = fs.readFileSync(registry, "utf8");
  assert.ok(!/fullOn|release/.test(JSON.stringify(JSON.parse(before).projects.migrate)));
  for (const event of EVENTS) policy(root, event);
  assert.match(run("project.mjs", ["audit"], root).stdout, /migrate[\s\S]*full_on\s+default\s+develop-ann:develop[\s\S]*Nothing was changed/);
  run("project.mjs", ["show"], root);
  assert.equal(fs.readFileSync(registry, "utf8"), before);
  set(root, "--release", "main");
  assert.equal(fs.readFileSync(`${registry}.bak`, "utf8"), before, "the write keeps the state before it");
});

test("the answer explains itself, and names what it did not check", () => {
  const root = repo("explain", ["develop", "develop-ann"], GATHER);
  task(root, "feat", "develop-ann");
  const d = policy(root, "task-merge");
  for (const key of ["event", "from", "to", "decision", "scopes", "why", "next", "reuse", "config", "missing", "not_checked"]) assert.ok(key in d, key);
  const text = run("test-runs.mjs", ["policy", "--event", "task-merge"], root).stdout;
  assert.match(text, /^RUN affected   task-merge   feat -> develop-ann\nwhy: /);
  assert.match(text, /not checked: everything outside the change.*develop-ann -> develop covers it/);
  assert.equal(run("test-runs.mjs", ["policy", "--event", "bogus"], root).status, 1);
});

test("setup suggests from the repository and records nothing", () => {
  const root = repo("suggest", ["develop", "develop-ann"]);
  write(root, ".github/workflows/deploy.yml", "name: deploy\non:\n  push:\n    branches: [main]\njobs: {}\n");
  const found = Object.fromEntries(suggest(root).map((s) => [s.setting, s]));
  assert.deepEqual([found.trunk.value, found.upstream.value, found.release.value, found.full_on.value], ["develop-ann", "develop", "main", "develop-ann:develop,develop:main,release,deploy"]);
  assert.ok(Object.values(found).every((s) => s.why));
  assert.ok(!("trunk" in JSON.parse(fs.readFileSync(registry, "utf8")).projects.suggest));
  git(root, "branch", "develop-bob");
  assert.equal(suggest(root)[0].value, null, "two people's branches: ask whose");
});
