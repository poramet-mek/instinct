// Run: node --test skills/instinct/scripts/orca/orca.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import * as lib from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "instinct orca test ")); // the space is deliberate
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const write = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return p; };

const TEAM = write("team.md", `# comment: ignored
feature, refactoring: opus xhigh
bug-fix: grok:grok-4.7 high
swarm workers: antigravity:default
interrogate reviewers: opus high, grok:grok-4.7 xhigh, antigravity:gem high
perf-issue: grok:nope high
bug-fix L: opus xhigh
feature, refactoring S: grok:grok-4.7 low
hillclimb: ghost:default
judgment and prose: inherit-parent
arena runners: grok: low
`);
const CLAUDE_ONLY = write("claude.md", "bug-fix: opus xhigh\ninterrogate reviewers: fable high, opus high, inherit-parent\n");
const BRIEF = write("brief.md", "Goal: g\nTask: t\nMay edit: math.mjs\nMay merge: no\nDone when: tests pass\nReport: in Thai\n");
const READ_ONLY = write("ro.md", "Goal: g\nTask: t\nMay edit: nothing, read-only\nMay merge: no\nDone when: x\nReport: y\n");

const LOG = path.join(tmp, "calls.jsonl");
const STUB = write("stub.mjs", `import fs from "node:fs";
const a = process.argv.slice(2), out = (result) => console.log(JSON.stringify({ ok: true, result }));
const ef = (...v) => v.map((value) => ({ value }));
if (a[1] === "installed") out({ agents: [{ id: "claude" }, { id: "grok" }, { id: "antigravity" }] });
else if (a[1] === "models") out({ models: a[3] === "grok" ? [{ id: "grok-4.7", efforts: ef("low", "medium", "high") }] : [{ id: "gem", efforts: [] }] });
else if (a[1] === "worker-start") {
  fs.appendFileSync(${JSON.stringify(LOG)}, JSON.stringify(a) + "\\n");
  if (process.env.STUB_REFUSE_EFFORT === a[a.indexOf("--effort") + 1]) { console.log(JSON.stringify({ ok: false, error: { code: "invalid_argument", message: "Agent grok model grok-4.7 does not support effort " + process.env.STUB_REFUSE_EFFORT + "." } })); process.exit(1); }
  if (process.env.STUB_FAIL) { console.log(JSON.stringify({ ok: false, error: { message: "agent_readiness" } })); process.exit(1); }
  out({ dispatchId: "ctx_" + a[a.indexOf("--agent") + 1] });
} else if (a[1] === "worker-list") out({ workers: process.env.STUB_WORKERS ? JSON.parse(process.env.STUB_WORKERS) : [{ dispatchId: "ctx_grok", state: "succeeded" }] });
else if (a[0] === "worktree" && a[1] === "rm") {
  const dir = a[a.indexOf("--worktree") + 1].split("::")[1];
  const { execFileSync } = await import("node:child_process");
  execFileSync("git", ["worktree", "remove", dir], { cwd: process.cwd(), stdio: "ignore" });
  out({ removed: true });
}
else out({});
`);

const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ORCA|CLAUDE|INSTINCT)/.test(k)));
// INSTINCT_HOME keeps the ledger of a folder outside Git inside the test folder, not in the real home.
const HOME = path.join(tmp, "home");
const inside = { ...clean, ORCA_CLI_COMMAND: "stub", INSTINCT_ORCA_STUB: STUB, INSTINCT_MODELS: TEAM, INSTINCT_HOME: HOME };
const outside = { ...clean, INSTINCT_MODELS: TEAM, INSTINCT_HOME: HOME };

let n = 0;
function repo() {
  const dir = path.join(tmp, `repo ${n++}`);
  fs.mkdirSync(dir);
  const g = (...a) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  g("init", "-q", "-b", "work");
  g("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "--allow-empty", "-m", "init");
  return dir;
}
const team = (args, { env = inside, cwd = repo() } = {}) => {
  fs.rmSync(LOG, { force: true });
  const r = spawnSync(process.execPath, [path.join(here, "team.mjs"), ...args], { env, cwd, encoding: "utf8" });
  const calls = fs.existsSync(LOG) ? fs.readFileSync(LOG, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
  return { code: r.status, text: r.stdout + r.stderr, calls, cwd };
};
const hook = (input, env = inside, cwd = tmp) => {
  const r = spawnSync(process.execPath, [path.join(here, "hook.mjs")], { env, cwd, encoding: "utf8", input: typeof input === "string" ? input : JSON.stringify({ cwd, ...input }) });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
};
const session = () => `test-${process.pid}-${n++}`;
const agent = (prompt, extra = {}) => ({ hook_event_name: "PreToolUse", session_id: session(), tool_name: "Agent", tool_input: { subagent_type: "general-purpose", prompt }, ...extra });
const decision = (r) => r?.hookSpecificOutput?.permissionDecision;
const opt = (call, name) => (call.includes(name) ? call[call.indexOf(name) + 1] : undefined);

test("parses seats, and rejects malformed ones", () => {
  assert.deepEqual(lib.parseSeat("opus xhigh"), { raw: "opus xhigh", agent: null });
  assert.equal(lib.parseSeat("Gemini Neon (XHigh)").agent, null);
  const s = lib.parseSeat("grok:grok-4.7 high");
  assert.deepEqual([s.agent, s.model, s.effort, s.error], ["grok", "grok-4.7", "high", undefined]);
  for (const bad of ["grok: low", "grok:", "grok:a b", "grok:default high", "grok:grok-4.7 max"]) assert.ok(lib.parseSeat(bad).error, bad);
});
test("effort never rises above the setting", () => {
  assert.equal(lib.fitEffort("xhigh", ["low", "high"]), "high");
  assert.equal(lib.fitEffort("low", ["high"]), null);
});

test("start launches the configured agent and model from the current branch", () => {
  const r = team(["start", "--role", "bug-fix", "--brief", BRIEF]);
  assert.equal(r.code, 0, r.text);
  assert.equal(r.calls.length, 1);
  const [c] = r.calls;
  assert.deepEqual(["--agent", "--model", "--effort", "--worktree", "--base-branch", "--environment"].map((o) => opt(c, o)), ["grok", "grok-4.7", "high", "new-child", "work", "local"]);
  assert.match(fs.readFileSync(opt(c, "--spec-file"), "utf8"), /^Read .*worker\.md before anything else\.\n\nGoal: g[\s\S]*\n\nTest runner: run each test command as `node "[^"]+test-runs\.mjs" run --tier focused -- "<command>"`/);
  const rep = team(["report"], { cwd: r.cwd });
  assert.match(rep.text, /bug-fix \| - \| grok \| grok-4\.7 high \| succeeded/);
});
test("a level moves the effort, or uses the role's own line for that level", () => {
  const start = (...a) => team(["start", "--brief", BRIEF, ...a]);
  const s = start("--role", "bug-fix", "--level", "s");
  assert.equal(opt(s.calls[0], "--effort"), "medium");
  assert.equal(opt(s.calls[0], "--task-title"), "bug-fix S (grok)");
  assert.match(team(["report"], { cwd: s.cwd }).text, /bug-fix \| S \| grok \| grok-4\.7 medium/);
  assert.equal(opt(start("--role", "bug-fix", "--level", "M").calls[0], "--effort"), "high");
  const l = start("--role", "bug-fix", "--level", "L");
  assert.match(l.text, /"bug-fix L" has no Orca seat \(opus xhigh\)/);
  assert.equal(l.calls.length, 0);
  const f = start("--role", "feature", "--level", "S");
  assert.deepEqual([opt(f.calls[0], "--agent"), opt(f.calls[0], "--effort")], ["grok", "low"]);
  assert.match(start("--role", "feature", "--level", "M").text, /no Orca seat/);
  assert.match(start("--role", "bug-fix", "--level", "XL").text, /--level must be one of S, M, L/);
  const panel = start("--role", "interrogate reviewers", "--level", "S", "--base", "work");
  assert.deepEqual(panel.calls.map((c) => opt(c, "--effort")).sort(), ["high", undefined].sort());
});
test("a project config adds to the user's and wins per role", () => {
  const home = path.join(tmp, "home"), proj = repo();
  fs.mkdirSync(path.join(home, ".claude/rules"), { recursive: true });
  fs.mkdirSync(path.join(proj, ".claude/rules"), { recursive: true });
  fs.writeFileSync(path.join(home, ".claude/rules/instinct-models.md"), "bug-fix: opus xhigh\nswarm workers: opus high\n");
  fs.writeFileSync(path.join(proj, ".claude/rules/instinct-models.md"), "bug-fix: grok:grok-4.7 high\n");
  const { roles } = lib.loadConfig(undefined, {}, home, proj);
  assert.deepEqual([roles.get("bug-fix")[0].agent, roles.get("swarm workers")[0].raw], ["grok", "opus high"]);
});
test("a panel starts every Orca seat, lowers effort, and names the native seat", () => {
  const r = team(["start", "--role", "interrogate reviewers", "--brief", BRIEF, "--base", "work"]);
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(r.calls.map((c) => [opt(c, "--agent"), opt(c, "--effort")]).sort(), [["antigravity", undefined], ["grok", "high"]]);
  assert.match(r.text, /does not take xhigh; using high/);
  assert.match(r.text, /own harness: opus high/);
});
test("default sends neither model nor effort", () => {
  const [c] = team(["start", "--role", "swarm workers", "--brief", READ_ONLY, "--here"]).calls;
  assert.ok(!/Test runner/.test(fs.readFileSync(opt(c, "--spec-file"), "utf8")), "a worker that only reads runs no test");
  assert.deepEqual([opt(c, "--agent"), opt(c, "--model"), opt(c, "--worktree"), opt(c, "--name")], ["antigravity", undefined, "current", undefined]);
});
test("bad input starts nothing", () => {
  const cases = [
    [["--role", "perf-issue", "--brief", BRIEF], /no model "nope"/],
    [["--role", "hillclimb", "--brief", BRIEF], /"ghost" is not installed/],
    [["--role", "arena runners", "--brief", BRIEF], /takes no effort|has no model/],
    [["--role", "feature", "--brief", BRIEF], /no Orca seat/],
    [["--role", "bug-fix", "--brief", write("bad.md", "Goal: g\nTask:\n")], /lacks: "Task:", "May edit:"/],
    [["--role", "bug-fix", "--brief", BRIEF, "--here"], /May edit: nothing/],
    [["--role", "bug-fix", "--brief", BRIEF, "--base", "missing"], /not a commit/],
    [["--role", "bug-fix", "--brief", path.join(tmp, "absent.md")], /ENOENT/],
  ];
  for (const [args, want] of cases) {
    const r = team(["start", ...args]);
    assert.equal(r.code, 1, args.join(" "));
    assert.match(r.text, want);
    assert.equal(r.calls.length, 0);
  }
});
test("a start that fails is reported once, never retried", () => {
  const r = team(["start", "--role", "bug-fix", "--brief", BRIEF], { env: { ...inside, STUB_FAIL: "1" } });
  assert.equal(r.code, 1);
  assert.equal(r.calls.length, 1);
  assert.match(r.text, /NOT CONFIRMED[\s\S]*Do not rerun/);
});
test("an effort Orca lists but refuses at start is lowered one step, and the report shows what ran", () => {
  const r = team(["start", "--role", "bug-fix", "--brief", BRIEF], { env: { ...inside, STUB_REFUSE_EFFORT: "high" } });
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(r.calls.map((c) => opt(c, "--effort")), ["high", "medium"]);
  assert.match(r.text, /note: Orca refused grok-4\.7 at high; starting it at medium/);
  assert.match(team(["report"], { cwd: r.cwd }).text, /bug-fix \| - \| grok \| grok-4\.7 medium \| succeeded/);
});

test("outside Orca start refuses and doctor says why", () => {
  assert.match(team(["start", "--role", "bug-fix", "--brief", BRIEF], { env: outside }).text, /not inside Orca/);
  const d = team(["doctor"], { env: outside });
  assert.equal(d.code, 1);
  assert.match(d.text, /FAIL not inside Orca/);
});

test("guard: denies another agent's role and gives the command", () => {
  const r = hook(agent("Read x/worker.md before anything else.\nRole: bug-fix\nfix it"));
  assert.equal(decision(r), "deny");
  assert.match(r.hookSpecificOutput.permissionDecisionReason, /team\.mjs" start --role "bug-fix"/);
});
test("guard: lets the right calls through", () => {
  assert.equal(hook(agent("Role: feature\nx")), null);
  assert.equal(hook(agent("Role: feature, refactoring\nx")), null);
  assert.equal(hook(agent("Role: none\nx")), null);
  assert.equal(hook(agent("find x", { tool_input: { subagent_type: "Explore", prompt: "find x" } })), null);
  assert.equal(hook(agent("nested", { agent_id: "a1" })), null);
  const panel = hook(agent("Role: interrogate reviewers\nx"));
  assert.equal(decision(panel), undefined);
  assert.match(panel.hookSpecificOutput.additionalContext, /grok:grok-4\.7/);
});
test("guard: the level decides whose step it is", () => {
  assert.equal(hook(agent("Role: bug-fix\nLevel: L\nx")), null);
  const s = hook(agent("Role: bug-fix\nLevel: S\nx"));
  assert.equal(decision(s), "deny");
  assert.match(s.hookSpecificOutput.permissionDecisionReason, /--role "bug-fix" --level S/);
  assert.equal(decision(hook(agent("Role: feature\nLevel: S (one file)\nx"))), "deny");
  assert.equal(hook(agent("Role: feature\nLevel: M\nx")), null);
});
test("guard: asks for a missing or unknown role", () => {
  assert.equal(decision(hook(agent("fix it"))), "deny");
  assert.equal(decision(hook(agent("Role: goalkeeper\nx"))), "deny");
});
test("guard: a fallback passes and is recorded", () => {
  const cwd = repo();
  assert.equal(hook(agent("Role: bug-fix\nFallback: grok quota ended\nx"), inside, cwd), null);
  assert.match(team(["report"], { cwd }).text, /fallback: grok quota ended/);
});
test("report shows this session's work, with the native seats, and --all shows the rest", () => {
  const cwd = repo();
  const mine = { ...inside, CLAUDE_CODE_SESSION_ID: "s-mine" };
  assert.equal(team(["start", "--role", "bug-fix", "--brief", BRIEF], { cwd, env: { ...inside, CLAUDE_CODE_SESSION_ID: "s-old" } }).code, 0);
  assert.equal(team(["start", "--role", "bug-fix", "--brief", BRIEF], { cwd, env: mine }).code, 0);
  assert.equal(hook({ ...agent("Role: feature\nLevel: M\nx"), session_id: "s-mine", tool_input: { subagent_type: "general-purpose", model: "opus", effort: "xhigh", prompt: "Role: feature\nLevel: M\nx" } }, inside, cwd), null);
  const rep = team(["report"], { cwd, env: mine }).text;
  assert.match(rep, /This session's work\. 1 other row from the last 24 hours: add --all\./);
  assert.match(rep, /\| feature \| M \| this harness \| opus xhigh \| native subagent \| - \|/);
  assert.equal(rep.match(/\| bug-fix \|/g).length, 1);
  assert.equal(team(["report", "--all"], { cwd, env: mine }).text.match(/\| bug-fix \|/g).length, 2);
  assert.equal(team(["report"], { cwd }).text.match(/\| bug-fix \|/g).length, 2, "with no session to go by, the window decides");
  assert.match(team(["report"], { cwd, env: { ...inside, CLAUDE_CODE_SESSION_ID: "s-new" } }).text, /This session started no team work\. These 3 rows are what other sessions recorded/);
});

test("the native seat of a panel that also has Orca seats is recorded", () => {
  const cwd = repo();
  const prompt = "Role: interrogate reviewers\nLevel: L\nx";
  const said = hook({ ...agent(prompt), session_id: "s-panel", tool_input: { subagent_type: "general-purpose", model: "opus", effort: "high", prompt } }, inside, cwd);
  assert.match(said.hookSpecificOutput.additionalContext, /also has Orca seats/);
  assert.match(team(["report", "--all"], { cwd }).text, /\| interrogate reviewers \| L \| this harness \| opus high \| native subagent \| - \|/);
});

test("roster: told once, again after compaction, never to a worker", () => {
  const id = session();
  const ask = (prompt, s = id) => hook({ hook_event_name: "UserPromptSubmit", session_id: s, prompt });
  assert.match(ask("hello").hookSpecificOutput.additionalContext, /bug-fix: grok:grok-4\.7 high/);
  assert.equal(ask("again"), null);
  assert.ok(hook({ hook_event_name: "SessionStart", source: "compact", session_id: id }));
  const w = session();
  assert.equal(ask("You are working inside Orca, a multi-agent IDE.\nYour task ID is: task_6fc49c14ebfe", w), null);
  assert.equal(hook(agent("fix it", { session_id: w })), null);
  assert.equal(hook({ hook_event_name: "SessionStart", source: "compact", session_id: w }), null);
});
test("outside Orca: one notice, and no call is ever blocked", () => {
  const id = session();
  assert.match(hook({ hook_event_name: "UserPromptSubmit", session_id: id, prompt: "x" }, outside).systemMessage, /not inside Orca/);
  assert.equal(hook({ hook_event_name: "UserPromptSubmit", session_id: id, prompt: "x" }, outside), null);
  assert.equal(hook(agent("Role: bug-fix\nx"), outside), null);
  assert.equal(hook(agent("fix it"), outside), null);
});
test("a Claude-only config stays silent inside and outside Orca", () => {
  for (const base of [inside, outside]) {
    const env = { ...base, INSTINCT_MODELS: CLAUDE_ONLY };
    assert.equal(hook({ hook_event_name: "UserPromptSubmit", session_id: session(), prompt: "x" }, env), null);
    assert.equal(hook(agent("fix it"), env), null);
  }
});
test("broken hook input never blocks", () => {
  assert.match(hook("not json").systemMessage, /skipped/);
});
test("hooks are declared in the Claude manifest, not at the path other harnesses convert", () => {
  // agy 1.6.4 converts hooks/hooks.json but drops "args", which leaves a bare `node` on its subagent calls.
  const root = path.resolve(here, "../../../..");
  if (!fs.existsSync(path.join(root, ".claude-plugin"))) return; // copied by install.mjs: no manifest
  assert.equal(fs.existsSync(path.join(root, "hooks/hooks.json")), false);
  const file = JSON.parse(fs.readFileSync(path.join(root, ".claude-plugin/plugin.json"), "utf8")).hooks;
  const { hooks } = JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
  for (const h of Object.values(hooks).flat().flatMap((g) => g.hooks)) assert.ok(fs.existsSync(h.args[0].replace("${CLAUDE_PLUGIN_ROOT}", root)));
});

test("cleanup removes a worker's worktree only when nothing would be lost", async () => {
  const cwd = repo();
  const g = (dir, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { cwd: dir, encoding: "utf8" });
  const mine = { ...inside, CLAUDE_CODE_SESSION_ID: "s-clean" };
  const trees = {};
  for (const name of ["merged", "unmerged", "dirty", "notes", "running", "other"]) {
    trees[name] = path.join(tmp, `wt ${n++} ${name}`);
    g(cwd, "worktree", "add", "-q", "-b", `w-${name}`, trees[name]);
    await lib.appendLedger({ kind: "worker", session: name === "other" ? "s-else" : "s-clean", role: "bug-fix", agent: "grok", model: "grok-4.7", dispatch: `ctx_${name}`, started: true }, cwd);
  }
  fs.writeFileSync(path.join(trees.merged, "a.txt"), "a");
  g(trees.merged, "add", "a.txt"); g(trees.merged, "commit", "-q", "-m", "a");
  g(cwd, "cherry-pick", "w-merged"); // the lead took the work by cherry-pick, so the hashes differ
  g(cwd, "commit", "-q", "--allow-empty", "-m", "later");
  fs.writeFileSync(path.join(trees.unmerged, "b.txt"), "b");
  g(trees.unmerged, "add", "b.txt"); g(trees.unmerged, "commit", "-q", "-m", "b");
  fs.writeFileSync(path.join(trees.merged, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n"); // what Orca's setup leaves in every new worktree
  g(trees.dirty, "commit", "-q", "--allow-empty", "-m", "x"); g(cwd, "merge", "-q", "--no-edit", "w-dirty");
  fs.writeFileSync(path.join(trees.dirty, "README.md"), "changed");
  g(trees.dirty, "add", "README.md");
  fs.writeFileSync(path.join(trees.notes, "report.md"), "notes");
  const STUB_WORKERS = JSON.stringify(Object.entries(trees).map(([name, dir]) => ({ dispatchId: `ctx_${name}`, state: name === "running" ? "running" : "succeeded", liveness: name === "running" ? "alive" : "exited", workspace: `repo-id::${dir}` })));
  const env = { ...mine, STUB_WORKERS };

  const dry = team(["cleanup", "--dry-run"], { cwd, env }).text;
  assert.match(dry, /merged \| w-merged \| would remove \| drops pnpm-lock\.yaml/);
  assert.ok(fs.existsSync(trees.merged), "a dry run removes nothing");

  const r = team(["cleanup"], { cwd, env });
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /merged \| w-merged \| removed \| branch deleted; dropped pnpm-lock\.yaml/);
  assert.match(r.text, /unmerged \| w-unmerged \| kept \| 1 commit\(s\) are on no other branch and not in HEAD/);
  assert.match(r.text, /dirty \| - \| kept \| 1 uncommitted change\(s\) to tracked files/);
  assert.match(r.text, /notes \| - \| kept \| untracked: report\.md\. Look at them, then add --drop-untracked/);
  assert.match(r.text, /running \| - \| kept \| its worker is still running/);
  assert.match(r.text, /4 kept\. Nothing was forced/);
  assert.doesNotMatch(r.text, /w-other/, "another session's worktree is not looked at");
  assert.ok(!fs.existsSync(trees.merged) && fs.existsSync(trees.unmerged) && fs.existsSync(trees.dirty) && fs.existsSync(trees.other));
  const branches = g(cwd, "branch", "--format=%(refname:short)");
  assert.doesNotMatch(branches, /w-merged/);
  assert.match(branches, /w-unmerged/);

  const dropped = team(["cleanup", "--drop-untracked"], { cwd, env }).text;
  assert.match(dropped, /notes \| w-notes \| removed \| branch deleted; dropped report\.md/);
  assert.match(dropped, /dirty \| - \| kept \| 1 uncommitted change/, "a change to a tracked file is never dropped");
  assert.match(team(["cleanup", "--all"], { cwd, env }).text, /other \| w-other \| removed \| branch deleted/);
  assert.match(team(["cleanup"], { cwd, env: outside }).text, /not inside Orca/);
});
