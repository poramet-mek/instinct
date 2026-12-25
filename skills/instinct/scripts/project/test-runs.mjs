#!/usr/bin/env node
// Record test runs against the tree they ran on, so another agent or worktree can reuse a pass.
// Usage: test-runs.mjs run|record|check|stats [flags]. See references/test-scope.md.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import * as lib from "./lib.mjs";

const o = lib.parseArgs(process.argv.slice(3));
const cwd = path.resolve(o.dir || process.cwd());
const { common } = lib.roots(cwd);
if (!common) lib.fail("test-runs.mjs needs a git repository: the tree hash is the key of a run.");
// Inside .git, so it is never committed and every worktree of the repository shares it.
const file = path.join(common, "instinct", "test-runs.jsonl");
const rows = () => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);
const tier = () => (lib.TIERS.includes(o.tier) ? o.tier : lib.fail(`--tier is one of ${lib.TIERS.join(", ")}`));
const state = () => ({
  tree: lib.git(["rev-parse", "HEAD^{tree}"], cwd),
  head: lib.git(["rev-parse", "--short=10", "HEAD"], cwd),
  dirty: Boolean(lib.git(["status", "--porcelain"], cwd)),
});
function record(entry) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
}

const command = process.argv[2];
if (command === "run") {
  const t = tier();
  if (!o.rest.length) lib.fail("Put the test command after --, such as: test-runs.mjs run --tier full -- npm test");
  const cmd = o.rest.join(" ");
  const before = state();
  const start = Date.now();
  const r = spawnSync(cmd, { cwd, shell: true, stdio: "inherit" });
  const seconds = Math.round((Date.now() - start) / 100) / 10;
  const result = r.status === 0 ? "pass" : "fail";
  record({ tier: t, cmd, ...before, result, seconds, who: typeof o.who === "string" ? o.who : null });
  console.log(`\n${result.toUpperCase()} ${t} in ${seconds}s at ${before.head}${before.dirty ? " (dirty tree, not reusable)" : ""}: ${cmd}`);
  process.exit(r.status ?? 1);
} else if (command === "record") {
  const t = tier();
  if (!["pass", "fail"].includes(o.result)) lib.fail("--result is pass or fail");
  if (typeof o.cmd !== "string") lib.fail("--cmd is required: the command that ran");
  record({ tier: t, cmd: o.cmd, ...state(), result: o.result, seconds: Number(o.seconds) || null, who: typeof o.who === "string" ? o.who : null });
  console.log(`recorded ${o.result} ${t}`);
} else if (command === "check") {
  const t = tier();
  const now = state();
  if (now.dirty) { console.log("MISS: the tree has uncommitted changes, so no recorded run describes it."); process.exit(1); }
  // A wider tier that passed on this tree covers a narrower one.
  const covers = lib.TIERS.slice(lib.TIERS.indexOf(t));
  const hit = rows().reverse().find((x) => x.tree === now.tree && !x.dirty && x.result === "pass" && covers.includes(x.tier) && (typeof o.cmd !== "string" || x.cmd === o.cmd));
  if (!hit) { console.log(`MISS: no recorded pass of ${covers.join(" or ")} for tree ${now.tree?.slice(0, 10)}.`); process.exit(1); }
  console.log(`HIT: ${hit.tier} passed at ${hit.at} on head ${hit.head} in ${hit.seconds ?? "?"}s: ${hit.cmd}`);
} else if (command === "stats") {
  const groups = new Map();
  for (const x of rows().filter((x) => typeof x.seconds === "number")) (groups.get(`${x.tier}\t${x.cmd}`) || groups.set(`${x.tier}\t${x.cmd}`, []).get(`${x.tier}\t${x.cmd}`)).push(x.seconds);
  if (!groups.size) console.log("no timed runs recorded yet");
  for (const [key, list] of [...groups].sort()) {
    const s = list.sort((a, b) => a - b);
    const [t, cmd] = key.split("\t");
    console.log(`${t.padEnd(9)} median ${s[Math.floor(s.length / 2)]}s over ${s.length} run${s.length > 1 ? "s" : ""}: ${cmd}`);
  }
} else {
  lib.fail("Usage: test-runs.mjs run --tier <tier> -- <command> | record --tier <tier> --cmd <command> --result pass|fail [--seconds n] | check --tier <tier> [--cmd <command>] | stats   (all take --dir <folder>)");
}
