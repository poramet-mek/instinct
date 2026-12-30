// Shared by the tests of the runner: a repository of its own, a stand-in for a test suite, and a list of every process
// that was started, so that each test can say which ones have to be gone and which ones have to be there.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

export const here = path.dirname(fileURLToPath(import.meta.url));
export const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "instinct runner test ")));
export const HOME = path.join(tmp, "home"), PIDS = path.join(tmp, "pids");
export const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ORCA|INSTINCT|NODE_)/.test(k))), INSTINCT_HOME: HOME, PIDS, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
// One that has ended and that nobody has asked about still has its number on Linux, such as in a container without an init.
const ended = (pid) => { try { return process.platform === "linux" && /\) [ZX] /.test(fs.readFileSync(`/proc/${pid}/stat`, "utf8")); } catch { return false; } };
export const alive = (pid) => { if (ended(pid)) return false; try { process.kill(pid, 0); return true; } catch (err) { return err.code === "EPERM"; } };
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
// Waits for a thing to be true and never for a time to pass. The limit only ends a test that is broken.
export async function until(what, yes, ms = 30000) {
  for (const end = performance.now() + ms; ;) { const x = await yes(); if (x) return x; if (performance.now() > end) assert.fail(`waited ${ms / 1000}s in vain: ${what}`); await wait(20); }
}
// Names and numbers that the stand-ins wrote. Only these are ever stopped here.
export const pids = (name) => (fs.existsSync(PIDS) ? fs.readFileSync(PIDS, "utf8").trim().split("\n").filter(Boolean).map((l) => l.split(" ")).filter(([n]) => !name || n === name).map(([, p]) => Number(p)) : []);
export const forget = () => fs.rmSync(PIDS, { force: true });
export const reap = () => { for (const p of pids()) try { process.kill(p, "SIGKILL"); } catch { /* gone, as it should be */ } forget(); };
test.after(() => { reap(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });

// suite.mjs <name> [child | grandchild | orphan | bare | as=<name of the orphan> | stubborn | hold | exit=<n> | ms=<n> | flood | gate=<file> | count=<file>] ...
fs.writeFileSync(path.join(tmp, "suite.mjs"), `import { spawn } from "node:child_process"; import fs from "node:fs"; import { fileURLToPath } from "node:url";
const [name, ...how] = process.argv.slice(2), me = fileURLToPath(import.meta.url), has = (x) => how.includes(x), of = (k) => how.find((x) => x.startsWith(k + "="))?.slice(k.length + 1);
fs.appendFileSync(process.env.PIDS, name + " " + process.pid + "\\n");
if (of("count")) fs.appendFileSync(of("count"), "x");
if (has("stubborn")) for (const s of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(s, () => {});
const more = has("stubborn") ? ["stubborn"] : [];
if (has("grandchild")) spawn(process.execPath, [me, "child", "leaf", ...more, "hold"], { stdio: "ignore" });
else if (has("child")) spawn(process.execPath, [me, "child", ...more, "hold"], { stdio: "ignore" });
if (has("leaf")) spawn(process.execPath, [me, "grandchild", ...more, "hold"], { stdio: "ignore" });
// A middle process starts one and leaves at once, so nothing on Windows says any more whose it is.
// bare: that one gets no environment either, so nothing on Linux says it.
if (has("orphan") || has("bare")) spawn(process.execPath, [me, "middle", has("bare") ? "strip" : "drop", "as=" + (of("as") || "orphan")], { stdio: "ignore" });
if (has("drop") || has("strip")) { spawn(process.execPath, [me, of("as"), "hold"], { stdio: "ignore", detached: true, ...(has("strip") && { env: { PIDS: process.env.PIDS } }) }).unref(); process.exit(0); }
if (has("server")) spawn(process.execPath, [me, "served", "hold"], { stdio: "ignore", detached: true }).unref();
if (has("flood")) { const line = "x".repeat(1023) + "\\n"; for (let i = 0; i < 10240; i++) fs.writeSync(1, line); }
if (has("stdin")) process.stdout.write("got " + fs.readFileSync(0, "utf8"));
const end = () => process.exit(Number(of("exit") || 0));
if (of("gate")) { const t = setInterval(() => { if (fs.existsSync(of("gate"))) { clearInterval(t); end(); } }, 20); }
else if (of("ms")) setTimeout(end, Number(of("ms")));
else if (has("hold")) setInterval(() => {}, 1000);
else end();
`);
export const suite = (...words) => `node "${path.join(tmp, "suite.mjs").replace(/\\/g, "/")}" ${words.map((w) => (/\s/.test(w) ? `"${w}"` : w)).join(" ")}`;

export const run = (args, cwd, more = {}) => spawnSync(process.execPath, [path.join(here, more.script || "test-runs.mjs"), ...args], { cwd, env: { ...env, ...more.env }, encoding: "utf8", input: more.input ?? "", timeout: 90000, maxBuffer: 64 << 20 });
// A run that goes on while the test does other things.
export function start(args, cwd, more = {}) {
  const p = spawn(process.execPath, [path.join(here, more.script || "test-runs.mjs"), ...args], { cwd, env: { ...env, ...more.env }, stdio: ["pipe", "pipe", "pipe"] });
  p.out = "";
  for (const s of [p.stdout, p.stderr]) { s.setEncoding("utf8"); s.on("data", (d) => { p.out += d; }); }
  p.over = new Promise((done) => p.on("exit", (code, signal) => done({ code, signal })));
  return p;
}
export const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
export const put = (root, file, text) => { const p = path.join(root, file); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
export function repo(name, ...settings) {
  const root = path.join(tmp, name);
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  git(root, "config", "core.autocrlf", "false");
  put(root, "a.txt", "1\n");
  put(root, "sub/b.txt", "1\n");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "init");
  if (settings.length) set(root, "--name", name, "--group", "g", "--trunk", "main", "--upstream", "none", "--full-on", "release", ...settings);
  return root;
}
export const set = (root, ...args) => { const r = run(["set", ...args], root, { script: "project.mjs" }); assert.equal(r.status, 0, r.stderr); };
export const log = (root) => path.join(root, ".git/instinct/test-runs.jsonl");
export const lines = (root) => (fs.existsSync(log(root)) ? fs.readFileSync(log(root), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
export const results = (root) => lines(root).filter((x) => x.result);
export const running = (root) => { try { return fs.readdirSync(path.join(root, ".git/instinct/running")).filter((f) => f.endsWith(".json")); } catch { return []; } };
export const policy = (root, event, ...args) => { const r = run(["policy", "--event", event, ...args, "--json"], root); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
