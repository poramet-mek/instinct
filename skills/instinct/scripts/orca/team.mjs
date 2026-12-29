#!/usr/bin/env node
// Starts the Orca workers a role's model config line names. Reference: docs/harness/orca.md
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import * as lib from "./lib.mjs";
import { findProject, longBranches } from "../project/lib.mjs";
import { TEST_RUNS } from "../project/policy.mjs";

const USAGE = `Usage: node team.mjs <command> [--config <instinct-models.md>]
  doctor                                    check Orca, the project, and every Orca seat
  start --role <role> --brief <file>        start one worker per Orca seat of the role
        [--level S|M|L]                     the step's level from the task file's Team table
        [--base <ref>]                      branch new worktrees start from (default: current branch)
        [--here]                            share this workspace; only for a read-only brief
        [--title <text>] [--dry-run]
  report [--hours <n>] [--all]              who did what: this session's work, or with --all everything in the last 24 hours
  cleanup [--all] [--into <ref>] [--dry-run]  remove the worker worktrees and branches this session opened, once nothing would be lost
          [--drop-untracked]                also drop the untracked files it listed, after you looked at them`;
const FIELDS = ["Goal", "Task", "May edit", "May merge", "Done when", "Report"];
const MAX_PARALLEL = 4;
const fail = (message) => { throw Object.assign(new Error(message), { expected: true }); };

export function briefProblems(text) {
  return FIELDS.filter((f) => !new RegExp(`^${f}:[ \\t]*(\\S|\\r?\\n[ \\t]*\\S)`, "mi").test(text));
}
const isReadOnly = (text) => /^May edit:\s*(nothing|none|read-only)\b/im.test(text);

// Turns config seats into launch options, or explains what is wrong. Never swaps in another agent.
async function checkSeats(seats) {
  const listed = await lib.orca(["agent", "installed"]);
  if (!listed.json?.ok) fail(`cannot list Orca agents: ${lib.orcaError(listed)}`);
  const installed = listed.json.result.agents.map((a) => a.id);
  const catalogs = new Map();
  const needed = seats.filter((s) => !s.error && installed.includes(s.agent) && s.model !== "default");
  await Promise.all([...new Set(needed.map((s) => s.agent))].map(async (agent) => {
    catalogs.set(agent, await lib.orca(["agent", "models", "--agent", agent]));
  }));
  return seats.map((seat) => {
    if (seat.error) return { seat, problem: seat.error };
    if (!installed.includes(seat.agent)) return { seat, problem: `agent "${seat.agent}" is not installed in Orca (installed: ${installed.join(", ")})` };
    if (seat.model === "default") return { seat, args: ["--agent", seat.agent] };
    const catalog = catalogs.get(seat.agent);
    if (!catalog.json?.ok) return { seat, problem: `cannot list ${seat.agent} models (${lib.orcaError(catalog)}); use ${seat.agent}:default` };
    const model = catalog.json.result.models.find((m) => m.id === seat.model);
    if (!model) return { seat, problem: `${seat.agent} has no model "${seat.model}" (has: ${catalog.json.result.models.map((m) => m.id).join(", ")})` };
    const args = ["--agent", seat.agent, "--model", seat.model];
    if (!seat.effort) return { seat, args };
    const effort = lib.fitEffort(seat.effort, (model.efforts || []).map((e) => e.value));
    const note = effort === seat.effort ? undefined : `${seat.model} does not take ${seat.effort}; ${effort ? `using ${effort}` : "sending no effort"}`;
    return { seat, args: effort ? [...args, "--effort", effort] : args, note };
  });
}

async function doctor(roles, file) {
  let bad = 0;
  const line = (ok, text) => { if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${text}`); };
  line(roles.size > 0, `model config: ${file}${roles.size ? "" : " (missing or empty; run setup-models)"}`);
  line(lib.inOrca(), lib.inOrca() ? "inside Orca" : "not inside Orca: open this project's chat from the Orca app");
  const seats = [...new Map([...roles.values()].flat().filter((s) => s.agent).map((s) => [s.raw, s])).values()];
  line(seats.length > 0, seats.length ? `${seats.length} Orca seats in the config` : "no role names an Orca agent, so every role runs on this harness");
  if (lib.inOrca()) {
    const here = await lib.orca(["worktree", "current"]);
    line(here.json?.ok, here.json?.ok ? "this folder is an Orca workspace" : `workspace: ${lib.orcaError(here)}`);
    if ((await lib.git(["rev-parse", "HEAD"])) === null) line(false, "not a Git repository with a commit: workers cannot get their own worktree");
    if (seats.length) for (const c of await checkSeats(seats)) line(!c.problem, c.problem || `${c.seat.raw}${c.note ? ` (${c.note})` : ""}`);
  }
  console.log("\nTeam:");
  for (const [role, list] of roles) console.log(`  ${role}: ${list.map((s) => s.raw).join(", ")}`);
  return bad ? 1 : 0;
}

const refusedEffort = (r) => r.json?.ok === false && /does not support effort/i.test(r.json.error?.message || "");

async function start(roles, o) {
  if (!o.role || !o.brief) fail(USAGE);
  if (!lib.inOrca()) fail("not inside Orca, so no worker can start. Use this harness's own subagents and the role's default model, and tell the user in one line.");
  const level = o.level === undefined ? null : lib.parseLevel(o.level);
  if (o.level !== undefined && !level) fail(`--level must be one of ${lib.LEVELS.join(", ")}`);
  const found = lib.findRole(roles, o.role, level);
  if (!found) fail(`role "${o.role}" is not in the model config (has: ${[...roles.keys()].join(", ")})`);
  const all = found.seats;
  const named = level ? `${o.role} ${level}` : o.role;
  let seats = all.filter((s) => s.agent);
  if (!seats.length) fail(`role "${named}" has no Orca seat (${all.map((s) => s.raw).join(", ")}); start it as a native subagent`);
  // No line for this level: keep the model and move the effort. A panel keeps its listed efforts.
  if (level && !found.leveled && all.length === 1) {
    seats = seats.map((s) => {
      if (!s.effort || s.error) return s;
      const effort = lib.shiftEffort(s.effort, level);
      return { ...s, effort, raw: `${s.agent}:${s.model} ${effort}` };
    });
  }

  const brief = fs.readFileSync(o.brief, "utf8").replace(/^\uFEFF/, "");
  const missing = briefProblems(brief);
  if (missing.length) fail(`the brief lacks: ${missing.map((f) => `"${f}:"`).join(", ")}. A worker sees only this file.`);
  if (o.here && !isReadOnly(brief)) fail(`--here shares your workspace, so the brief must say "May edit: nothing"`);

  const checks = await checkSeats(seats);
  const problems = checks.filter((c) => c.problem);
  if (problems.length) fail(`nothing started:\n${problems.map((c) => `- ${c.problem}`).join("\n")}\nFix the model config or ask the user. Do not hand the work to another agent on your own.`);

  let place = ["--worktree", "current"];
  if (!o.here) {
    // Slices of a task start from the task's own branch, so they see its work. A new task never starts from
    // another long-lived branch that happens to be checked out.
    const here = await lib.git(["symbolic-ref", "--short", "-q", "HEAD"]);
    const trunk = findProject()?.trunk;
    const astray = !o.base && trunk && here && here !== trunk && longBranches(process.cwd()).includes(here);
    if (astray) console.log(`note: ${here} is checked out, and tasks of this project start from ${trunk}. The workers start from ${trunk}. Pass --base to choose another branch.`);
    const base = o.base || (astray ? trunk : here) || (await lib.git(["rev-parse", "HEAD"]));
    if (!base || (await lib.git(["rev-parse", "--verify", "-q", `${base}^{commit}`])) === null) fail(`base "${base || "HEAD"}" is not a commit in a Git repository; workers that edit need one`);
    place = ["--worktree", "new-child", "--base-branch", base];
    if (!o.base && (await lib.git(["status", "--porcelain"]))) console.log("note: this workspace has uncommitted changes; the workers start from the last commit and will not see them");
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "instinct-orca-"));
  const spec = path.join(dir, "brief.md");
  const kickoff = `Read ${lib.WORKER_MD} before anything else.`;
  // The worker sees no hook of this harness, so the brief itself says how a test leaves a record.
  const runner = isReadOnly(brief) || brief.includes("test-runs.mjs") ? "" : `\n\nTest runner: run each test command as \`${TEST_RUNS} run --tier focused -- "<command>"\`, with another tier only when this brief names it. It runs the command unchanged and records the result. When the command has quotes of its own, leave out the outer ones.`;
  fs.writeFileSync(spec, `${brief.includes(kickoff) ? brief : `${kickoff}\n\n${brief}`}${runner}`);
  const slug = o.role.toLowerCase().split(",")[0].trim().replace(/[^a-z0-9]+/g, "-");
  const jobs = checks.map(({ seat, args, note }) => {
    const title = `${o.title || named} (${seat.agent})`;
    const name = o.here ? [] : ["--name", `${slug}-${seat.agent}-${crypto.randomBytes(2).toString("hex")}`];
    return { seat, note, title, argv: ["orchestration", "worker-start", "--environment", "local", "--spec-file", spec, "--task-title", title, ...place, ...name, ...args] };
  });
  for (const j of jobs) if (j.note) console.log(`note: ${j.note}`);
  if (o["dry-run"]) {
    for (const j of jobs) console.log(`would run: orca ${j.argv.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(" ")}`);
    return 0;
  }

  let failed = 0;
  for (let i = 0; i < jobs.length; i += MAX_PARALLEL) {
    await Promise.all(jobs.slice(i, i + MAX_PARALLEL).map(async (j) => {
      let r = await lib.orca(j.argv, { timeout: 180000 });
      // Orca can list an effort for a model and still refuse it at start. That refusal starts nothing, so a lower effort is safe to try.
      const at = j.argv.indexOf("--effort") + 1;
      for (let lower; at && refusedEffort(r) && (lower = lib.lowerEffort(j.argv[at])); r = await lib.orca(j.argv, { timeout: 180000 })) {
        console.log(`note: Orca refused ${j.seat.model} at ${j.argv[at]}; starting it at ${lower}`);
        j.argv[at] = lower;
      }
      const got = r.json?.result || {};
      const dispatch = got.dispatchId || got.dispatch?.id || got.worker?.dispatchId || null;
      const ok = r.exit === 0 && r.json?.ok === true;
      if (!ok) failed++;
      const workspace = o.here ? null : got.workspace || got.worker?.workspace || got.worktree?.id || null;
      await lib.appendLedger({ kind: "worker", session: process.env.CLAUDE_CODE_SESSION_ID || null, role: o.role, level, agent: j.seat.agent, model: j.seat.model, effort: at ? j.argv[at] : null, title: j.title, dispatch, workspace, started: ok });
      console.log(`\n== ${j.title}: ${ok ? `started, dispatch ${dispatch}` : "NOT CONFIRMED"}`);
      if (!ok) console.log(r.json ? JSON.stringify(r.json, null, 1) : lib.orcaError(r));
      else if (got.next) console.log(`next: ${typeof got.next === "string" ? got.next : JSON.stringify(got.next)}`);
    }));
  }
  const native = all.filter((s) => !s.agent);
  if (native.length) console.log(`\nThis role also has seats on your own harness: ${native.map((s) => s.raw).join(", ")}. Start them as native subagents with the line "Role: ${o.role}"${level ? ` and "Level: ${level}"` : ""}.`);
  console.log(failed
    ? "\nDo not rerun a start that is not confirmed: the worker may be running. Check `orca orchestration worker-list --environment local`, then follow the recovery-and-cleanup reference."
    : "\nEnd your turn now. Orca wakes you when a worker reports. Do not poll.");
  return failed ? 1 : 0;
}

async function report(o) {
  const hours = Number(o.hours ?? 24);
  if (!(hours > 0)) fail("--hours needs a positive number");
  const recent = (await lib.readLedger()).filter((e) => Date.parse(e.at) >= Date.now() - hours * 3600000);
  const session = o.all ? null : o.session || process.env.CLAUDE_CODE_SESSION_ID || null;
  const mine = session ? recent.filter((e) => e.session === session) : [];
  const entries = mine.length ? mine : recent;
  if (!entries.length) { console.log(`No team work was recorded here in the last ${hours} hours.`); return 0; }
  if (session && !mine.length) console.log(`This session started no team work. These ${recent.length} row${recent.length === 1 ? " is" : "s are"} what other sessions recorded in the last ${hours} hours.\n`);
  if (mine.length && mine.length < recent.length) console.log(`This session's work. ${recent.length - mine.length} other row${recent.length - mine.length === 1 ? "" : "s"} from the last ${hours} hours: add --all.\n`);
  const live = lib.inOrca() ? await lib.orca(["orchestration", "worker-list", "--environment", "local"]) : null;
  const workers = new Map((live?.json?.result?.workers || []).map((w) => [w.dispatchId, w]));
  console.log("| role | level | agent | model | state | commit |\n|---|---|---|---|---|---|");
  for (const e of entries) {
    if (e.kind === "native") { console.log(`| ${e.role} | ${e.level || "-"} | this harness | ${e.model}${e.effort ? ` ${e.effort}` : ""} | native subagent | - |`); continue; }
    if (e.kind === "fallback") { console.log(`| ${e.role} | ${e.level || "-"} | this harness | fallback: ${e.reason} | - | - |`); continue; }
    const w = workers.get(e.dispatch);
    const where = w?.workspace?.split("::")[1];
    const head = where && fs.existsSync(where) ? await lib.git(["rev-parse", "--short", "HEAD"], where) : null;
    console.log(`| ${e.role} | ${e.level || "-"} | ${e.agent} | ${e.model}${e.effort ? ` ${e.effort}` : ""} | ${w?.state || (e.started ? "started" : "not confirmed")} | ${head || "-"} |`);
  }
  return 0;
}

const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
// A package manager writes these when Orca sets a new worktree up. Untracked, they are never a worker's work.
const SETUP_RESIDUE = ["pnpm-lock.yaml", "package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "bun.lock", "bun.lockb"];
const FINISHED = ["succeeded", "failed", "cancelled", "canceled", "completed", "done", "stopped"];

// Removes only worktrees a team.mjs start opened, and only when that loses nothing: no running worker, no change to a tracked file, no untracked file but setup residue, and every commit held by another ref or already in --into.
async function cleanup(o) {
  if (!lib.inOrca()) fail("not inside Orca, so there are no Orca worker worktrees here. For plain Git worktrees follow the Worktree cleanup playbook.");
  const rows = (await lib.readLedger()).filter((e) => e.kind === "worker" && e.dispatch);
  const session = o.all ? null : o.session || process.env.CLAUDE_CODE_SESSION_ID || null;
  const mine = session ? rows.filter((e) => e.session === session) : rows;
  const live = await lib.orca(["orchestration", "worker-list", "--environment", "local"]);
  if (!live.json?.ok) fail(`cannot list Orca workers: ${lib.orcaError(live)}`);
  const workers = new Map((live.json.result?.workers || []).map((w) => [w.dispatchId, w]));
  const into = o.into || "HEAD";
  if ((await lib.git(["rev-parse", "--verify", "-q", `${into}^{commit}`])) === null) fail(`--into "${into}" is not a commit here`);
  const top = await lib.git(["rev-parse", "--show-toplevel"]);
  const listed = (await lib.git(["worktree", "list", "--porcelain"])) || "";
  const main = listed.match(/^worktree (.+)$/m)?.[1];

  const out = [];
  const seen = new Set();
  for (const e of mine) {
    const w = workers.get(e.dispatch);
    const id = w?.workspace || e.workspace;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const dir = id.slice(id.indexOf("::") + 2);
    if ((top && same(dir, top)) || (main && same(dir, main))) continue; // a --here worker shared the lead's workspace
    const row = { name: path.basename(dir), branch: "-", result: "kept", why: "" };
    out.push(row);
    if (!fs.existsSync(dir)) { row.result = "gone"; row.why = "already removed"; continue; }
    if (w && w.liveness !== "exited" && !FINISHED.includes(w.state)) { row.why = `its worker is still ${w.state || "running"}`; continue; }
    const status = await lib.git(["status", "--porcelain", "-z"], dir);
    if (status === null) { row.why = "not a Git worktree any more"; continue; }
    const entries = status.split("\0").filter(Boolean);
    const changed = entries.filter((e) => !e.startsWith("?? "));
    if (changed.length) { row.why = `${changed.length} uncommitted change(s) to tracked files`; continue; }
    const untracked = entries.map((e) => e.slice(3));
    const extra = untracked.filter((f) => !SETUP_RESIDUE.includes(f));
    if (extra.length && !o["drop-untracked"]) { row.why = `untracked: ${extra.slice(0, 4).join(", ")}${extra.length > 4 ? ` and ${extra.length - 4} more` : ""}. Look at them, then add --drop-untracked when nothing there is worth keeping`; continue; }
    const tip = await lib.git(["rev-parse", "HEAD"], dir);
    const branch = await lib.git(["symbolic-ref", "--short", "-q", "HEAD"], dir);
    row.branch = branch || "(detached)";
    const holders = ((await lib.git(["for-each-ref", "--format=%(refname)", "--contains", tip, "refs/heads", "refs/remotes"])) || "").split("\n").filter((r) => r && r !== `refs/heads/${branch}`);
    if (!holders.length) {
      const cherry = await lib.git(["cherry", into, tip]);
      const lost = cherry === null ? null : cherry.split("\n").filter((l) => l.startsWith("+")).length;
      if (lost !== 0) { row.why = `${lost ?? "some"} commit(s) are on no other branch and not in ${into}: merge or cherry-pick them first`; continue; }
    }
    const dropped = untracked.length ? `dropped ${untracked.join(", ")}` : "";
    if (o["dry-run"]) { row.result = "would remove"; row.why = dropped.replace("dropped", "drops"); continue; }
    for (const f of untracked) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
    const rm = await lib.orca(["worktree", "rm", "--worktree", `id:${id}`], { timeout: 180000 });
    if (!(rm.exit === 0 && rm.json?.ok === true)) { row.why = `Orca refused: ${lib.orcaError(rm)}`; continue; }
    row.result = "removed";
    if (branch && (await lib.git(["rev-parse", "-q", "--verify", `refs/heads/${branch}`])) === tip) {
      row.why = (await lib.git(["branch", "-D", branch])) === null ? "the branch could not be deleted" : "branch deleted";
    }
    if (dropped) row.why = [row.why, dropped].filter(Boolean).join("; ");
  }
  if (!out.length) { console.log(session && rows.length > mine.length ? "This session opened no worker worktree. Other sessions did: add --all." : "No worker worktree to clean."); return 0; }
  console.log("| worktree | branch | result | note |\n|---|---|---|---|");
  for (const r of out) console.log(`| ${r.name} | ${r.branch} | ${r.result} | ${r.why || "-"} |`);
  const kept = out.filter((r) => r.result === "kept").length;
  if (kept) console.log(`\n${kept} kept. Nothing was forced: say in your reply which ones stay and why.`);
  if (session && rows.length > mine.length) console.log("Worktrees other sessions opened were not looked at: add --all.");
  return 0;
}

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: "string" }, role: { type: "string" }, level: { type: "string" }, brief: { type: "string" }, base: { type: "string" },
      title: { type: "string" }, hours: { type: "string" }, all: { type: "boolean" }, session: { type: "string" }, into: { type: "string" }, "drop-untracked": { type: "boolean" }, here: { type: "boolean" }, "dry-run": { type: "boolean" }, help: { type: "boolean", short: "h" },
    },
  });
  const command = positionals[0];
  if (values.help || !["doctor", "start", "report", "cleanup"].includes(command)) {
    console.log(USAGE);
    process.exitCode = values.help ? 0 : 2;
  } else {
    const { file, roles } = lib.loadConfig(values.config);
    process.exitCode = command === "doctor" ? await doctor(roles, file) : command === "start" ? await start(roles, values) : command === "cleanup" ? await cleanup(values) : await report(values);
  }
} catch (err) {
  console.error(err.expected || err.code?.startsWith?.("ERR_PARSE_ARGS") || err.code === "ENOENT" ? `team: ${err.message}` : err.stack);
  process.exitCode = 1;
}
