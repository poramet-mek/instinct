// What health.mjs says about installs, in a home folder of the test. The installs are made by scripts/install.mjs itself.
// (n) in the name of a test is the case of the acceptance list in docs/task/evidence-observability.md.
// Run: node --test skills/instinct/scripts/project/health.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { hash } from "./activity.mjs";
import { HOOKS } from "./health.mjs";
import * as lib from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), plugin = path.resolve(here, "../../../.."), win = process.platform === "win32";
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "instinct health test ")));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const git = path.dirname(execFileSync(win ? "where" : "which", ["git"], { encoding: "utf8" }).split(/\r?\n/)[0]);
// A computer of its own: a home, a folder on the PATH for programs, and nothing of the real one.
function machine(name) {
  const home = path.join(tmp, name), bin = path.join(home, "bin");
  fs.mkdirSync(bin, { recursive: true });
  const env = { PATH: [bin, git].join(path.delimiter), SystemRoot: process.env.SystemRoot, ComSpec: process.env.ComSpec, TEMP: os.tmpdir(), TMPDIR: os.tmpdir(), HOME: home, USERPROFILE: home, APPDATA: path.join(home, "Roaming"), LOCALAPPDATA: path.join(home, "Local"), INSTINCT_HOME: path.join(home, ".instinct") };
  const m = {
    home, env, at: (...p) => path.join(home, ...p),
    install: (harness, ...more) => { const r = spawnSync(process.execPath, [path.join(plugin, "scripts/install.mjs"), harness, "--scope", "user", ...more], { cwd: home, env, encoding: "utf8" }); assert.equal(r.status, 0, r.stdout + r.stderr); },
    program: (id, says = "9.8.7") => { const f = path.join(bin, win ? `${id}.cmd` : id); put(f, win ? `@echo ${says}\r\n` : `#!/bin/sh\necho "${says}"\n`); fs.chmodSync(f, 0o755); },
    run: (...args) => spawnSync(process.execPath, [path.join(here, "health.mjs"), ...args], { cwd: home, env, encoding: "utf8", timeout: 60000, maxBuffer: 64 << 20 }),
    ask: (...args) => { const r = m.run("--json", ...args); assert.equal(r.status, 0, r.stderr); const d = JSON.parse(r.stdout); return Object.assign(d, { of: (id) => d.harnesses.find((h) => h.id === id) }); },
  };
  return m;
}
const tree = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const p = path.join(e.parentPath, e.name), s = fs.statSync(p); return `${p} ${s.size} ${s.mtimeMs}`; }).sort();

test("the hooks it knows are those of the plugin", () => {
  const { hooks } = JSON.parse(fs.readFileSync(path.join(plugin, "hooks/claude-code.json"), "utf8"));
  const real = Object.entries(hooks).flatMap(([event, groups]) => groups.flatMap((g) => g.hooks.map((h) => `${event} ${g.matcher ?? null} ${h.args[0].split("/scripts/")[1]}`)));
  assert.deepEqual(HOOKS.map((h) => `${h.event} ${h.matcher} ${h.script}`).sort(), real.sort());
});

test("(18)(22) an empty computer, and a program without the plugin", () => {
  const m = machine("empty");
  m.program("gemini");
  const d = m.ask();
  assert.deepEqual(d.harnesses.map((h) => [h.id, h.state]), [["claude", "absent"], ["codex", "absent"], ["antigravity", "absent"], ["cursor", "absent"], ["copilot", "absent"], ["gemini", "program only"], ["orca", "absent"], ["grok", "absent"], ["opencode", "absent"]]);
  assert.match(d.of("gemini").todo[0], /install\.mjs gemini/);
  assert.equal(d.reference, null);
});

test("(21)(23)(25)(26)(29)(33) files without a program, a chosen set, a copy without a runner and a shared folder", () => {
  const m = machine("some");
  m.install("cursor");
  m.install("gemini", "--skills", "principle-smallest-change");
  m.install("codex", "--skills", "instinct,log-work,setup-project");
  for (const p of ["gemini", "codex", "grok", "qwen"]) m.program(p);
  const before = tree(m.home), d = m.ask();
  assert.deepEqual(tree(m.home), before, "it wrote something");
  const [cursor, gemini, codex, grok] = ["cursor", "gemini", "codex", "grok"].map(d.of);
  assert.deepEqual([cursor.state, cursor.levels.files.state, cursor.levels.integrity.state, cursor.levels.runtime.state], ["files only", "yes", "yes", "unknown"]);
  assert.deepEqual([gemini.state, gemini.installs[0].skills, gemini.levels.script.state, gemini.levels.runtime.state], ["partial", 1, "no", "unknown"]);
  assert.equal(gemini.installs[0].can.find((c) => c.id === "runner").has, false);
  const all = cursor.installs[0].skills;
  assert.deepEqual([codex.state, codex.installs[0].state, codex.installs[0].skills, codex.installs[0].offered, codex.installs[0].missing.length], ["whole", "whole", 3, all, 0], "a chosen set is no damage");
  assert.ok(codex.why.some((w) => w.includes(`3 of ${all} skills were chosen`)));
  assert.equal(codex.levels.invoked.state, "unknown");
  assert.deepEqual([grok.support, grok.state, grok.levels.runtime.state], ["shared", "shared", "unknown"], "reading a folder is no use of a skill");
  assert.deepEqual([d.of("qwen").support, d.of("qwen").state], ["none", "unsupported"]);
  const probed = m.ask("--probe", "--harness", "codex");
  assert.deepEqual(probed.harnesses.map((h) => [h.id, h.programs[0].version, h.levels.script.state, h.levels.runtime.state]), [["codex", "9.8.7", "yes", "unknown"]], "a script that starts proves nothing about the program");
});

test("(20) the same version from two commits is not the same build", () => {
  const m = machine("commits"), src = path.join(tmp, "source"), g = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...a], { cwd: src, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  for (const d of ["scripts", "agents", ".claude-plugin", "skills/principle-smallest-change", "docs/guide"]) fs.cpSync(path.join(plugin, d), path.join(src, d), { recursive: true });
  g("init", "-q", "-b", "main"); g("add", "-A"); g("commit", "-q", "-m", "one");
  const old = g("rev-parse", "HEAD");
  const r = spawnSync(process.execPath, [path.join(src, "scripts/install.mjs"), "gemini", "--scope", "user"], { cwd: m.home, env: m.env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  m.program("gemini");
  const at = () => m.ask("--reference", src).of("gemini").installs[0];
  assert.deepEqual([at().commit, at().reference.state], [old, "same"]);
  fs.appendFileSync(path.join(src, "skills/principle-smallest-change/SKILL.md"), "\nmore\n");
  g("commit", "-q", "-am", "two");
  const now = at();
  assert.equal(now.version, JSON.parse(fs.readFileSync(path.join(src, ".claude-plugin/plugin.json"), "utf8")).version, "the version did not change");
  assert.deepEqual([now.reference.state, now.reference.behind], ["behind", 1]);
});

test("(24) an own setting is told apart from damage", () => {
  const m = machine("custom");
  m.install("claude");
  m.program("claude");
  const skill = m.at(".claude/skills/instinct/SKILL.md"), text = fs.readFileSync(skill, "utf8"), line = /^disable-model-invocation: true\r?\n/m;
  assert.match(text, line);
  fs.writeFileSync(skill, text.replace(line, ""));
  let c = m.ask().of("claude");
  assert.deepEqual([c.installs[0].state, c.installs[0].custom, c.installs[0].modified], ["whole", [".claude/skills/instinct/SKILL.md"], []]);
  fs.writeFileSync(skill, `${text.replace(line, "")}\nand one more line\n`);
  fs.rmSync(m.at(".claude/skills/log-work/SKILL.md"));
  c = m.ask().of("claude");
  assert.deepEqual([c.state, c.installs[0].missing, c.installs[0].modified], ["damaged", [".claude/skills/log-work/SKILL.md"], [".claude/skills/instinct/SKILL.md"]]);
  fs.writeFileSync(m.at(".claude/instinct-install.json"), "{");
  assert.equal(m.ask().of("claude").state, "unknown");
});

test("(27)(28) a hook is wired, broken, wired twice, switched off or seen, and the plan writes nothing", () => {
  const m = machine("hooks"), dir = m.at(".claude"), settings = path.join(dir, "settings.json");
  m.install("claude");
  m.program("claude");
  const hook = (id) => m.ask().configs[0].hooks.find((h) => h.id === id), at = lib.norm(dir);
  assert.deepEqual([hook("trunk-guard").present, hook("trunk-guard").configured, hook("trunk-guard").state], [true, "no", "not wired"]);
  const wire = (script, matcher) => ({ matcher, hooks: [{ type: "command", command: `node "${at}/skills/instinct/scripts/${script}"` }] });
  const write = (x) => put(settings, JSON.stringify(x, null, 2));
  write({ theme: "dark", hooks: { SessionStart: [wire("project/hook.mjs", "startup|resume|clear|compact")], PreToolUse: [wire("project/guard.mjs", "Bash")] } });
  assert.deepEqual([hook("project-session").state, hook("project-session").enabled.state, hook("project-session").last], ["wired", "unknown", null]);
  assert.equal(hook("trunk-guard").state, "partial", "it does not cover PowerShell");
  assert.equal(hook("project-subagent").state, "not wired", "the same script on another event");

  // The plan holds the present settings and what is missing, and applying it by hand wires all of them.
  const before = tree(m.home), r = m.run("hooks", "--json");
  assert.deepEqual(tree(m.home), before);
  const [plan] = JSON.parse(r.stdout);
  assert.deepEqual(plan.missing, ["orca-prompt", "orca-compact", "project-subagent", "orca-agent"]);
  const shown = m.run("hooks").stdout;
  assert.match(shown, /^\+ .*SubagentStart/m);
  assert.doesNotMatch(shown, /^- /m);
  put(settings, plan.after);
  assert.equal(JSON.parse(plan.after).theme, "dark");
  assert.deepEqual(m.ask().configs[0].hooks.map((h) => h.state), ["wired", "wired", "wired", "wired", "partial", "wired"]);

  // A run of the hook leaves its trace, and only then it counts as working.
  fs.mkdirSync(m.env.INSTINCT_HOME);
  const ran = spawnSync(process.execPath, [path.join(dir, "skills/instinct/scripts/project/hook.mjs")], { cwd: m.home, env: m.env, encoding: "utf8", input: JSON.stringify({ cwd: m.home, hook_event_name: "SessionStart" }) });
  assert.equal(ran.stdout, "", ran.stderr);
  const seen = hook("project-session"), claude = m.ask().of("claude");
  assert.deepEqual([seen.enabled.state, Boolean(seen.last)], ["yes", true]);
  assert.deepEqual([claude.levels.runtime.state, claude.levels.discovered.state], ["yes", "yes"]);
  write({ disableAllHooks: true, hooks: { SessionStart: [wire("project/hook.mjs", "startup|resume|clear|compact")] } });
  assert.equal(hook("project-session").state, "switched off");
  write({ hooks: { SessionStart: [wire("project/hook.mjs"), wire("project/hook.mjs")], SubagentStart: [{ hooks: [{ type: "command", command: "node", args: [`${at}/gone/skills/instinct/scripts/project/hook.mjs`] }] }] } });
  assert.deepEqual([hook("project-session").state, hook("project-subagent").state], ["twice", "broken"]);
  put(settings, "{ not json");
  assert.deepEqual([hook("project-session").state, hook("project-session").configured], ["unknown", "unknown"]);
  assert.match(m.run("hooks").stdout, /not readable JSON/);
});

test("a trace of another build is past use and not proof of this one", () => {
  const m = machine("past");
  m.install("codex");
  m.program("codex");
  const row = { kind: "policy", harness: "codex", rev: "0".repeat(40), project: "p" };
  put(path.join(m.env.INSTINCT_HOME, "activity", `${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ id: hash(row), at: new Date().toISOString(), ...row })}\nbroken\n`);
  const d = m.ask(), l = d.of("codex").levels;
  assert.deepEqual([l.lastUse.state, l.runtime.state, l.restart.state], ["yes", "unknown", "maybe"]);
  assert.match(l.runtime.how, /another build/);
  assert.equal(d.activity.bad, 1);
});

test("a copy from a source without git is proven by a trace that is younger than the install", () => {
  const m = machine("no git"), src = path.join(tmp, "unpacked"), dir = m.at(".claude");
  for (const d of ["scripts", "agents", "hooks", ".claude-plugin", "skills/instinct", "docs/guide"]) fs.cpSync(path.join(plugin, d), path.join(src, d), { recursive: true });
  const r = spawnSync(process.execPath, [path.join(src, "scripts/install.mjs"), "claude", "--scope", "user"], { cwd: m.home, env: m.env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  m.program("claude");
  put(path.join(dir, "settings.json"), "{}");
  fs.mkdirSync(m.env.INSTINCT_HOME, { recursive: true });
  const state = () => { const c = m.ask().of("claude"); return [c.installs[0].commit, c.levels.runtime.state]; };
  assert.deepEqual(state(), [null, "unknown"]);
  spawnSync(process.execPath, [path.join(dir, "skills/instinct/scripts/project/hook.mjs")], { cwd: m.home, env: m.env, encoding: "utf8", input: JSON.stringify({ cwd: m.home, hook_event_name: "SessionStart" }) });
  assert.deepEqual(state(), [null, "yes"]);
  const record = path.join(dir, "instinct-install.json"), late = new Date(Date.now() + 60000);
  fs.utimesSync(record, late, late);
  assert.deepEqual(state(), [null, "unknown"], "installed again after the trace");
});

test("(26) Orca profiles share the skills of Claude, and each has settings of its own", { skip: win && !canLink() && "this account cannot make links" }, () => {
  const m = machine("orca"), profile = m.at(win ? "Roaming/orca" : ".config/orca", "claude-profiles/one/home");
  m.install("claude");
  m.program("orca");
  fs.mkdirSync(profile, { recursive: true });
  fs.symlinkSync(m.at(".claude/skills"), path.join(profile, "skills"), "junction");
  const d = m.ask();
  assert.equal(d.of("orca").state, "shared");
  assert.deepEqual(d.configs.map((c) => [c.kind, Boolean(c.linked)]), [["own", false], ["Orca profile", true]]);
  assert.ok(d.configs[1].hooks.every((h) => h.present && h.configured === "no"));
});
function canLink() { try { fs.symlinkSync(tmp, path.join(tmp, "l"), "junction"); fs.unlinkSync(path.join(tmp, "l")); return true; } catch { return false; } }

test("a plugin of Claude Code and a copy at once are two copies", () => {
  const m = machine("twice"), cache = m.at(".claude/plugins/cache/instinct/instinct/0.21.0");
  m.install("claude");
  m.program("claude");
  for (const d of [".claude-plugin", "hooks"]) fs.cpSync(path.join(plugin, d), path.join(cache, d), { recursive: true });
  fs.cpSync(here, path.join(cache, "skills/instinct/scripts/project"), { recursive: true });
  assert.equal(m.ask().of("claude").duplicates, null, "a cache nobody uses is no second copy");
  put(m.at(".claude/settings.json"), JSON.stringify({ enabledPlugins: { "instinct@instinct": true } }));
  const c = m.ask().of("claude");
  assert.equal(c.duplicates.length, 2);
  assert.equal(c.plugins[0].enabled, true);
});

test("a command line that is wrong, and help, do nothing", () => {
  const m = machine("cli"), before = tree(m.home);
  for (const [args, status] of [[["--help"], 0], [["check", "--harness", "vim"], 2], [["--unknown"], 2], [["hooks", "--probe"], 2], [["--reference", m.home], 2]]) assert.equal(m.run(...args).status, status, args.join(" "));
  assert.deepEqual(tree(m.home), before);
});
