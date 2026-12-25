// Shared by team.mjs (dispatcher) and hook.mjs (roster + guard). No dependencies.
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const WORKER_MD = path.resolve(HERE, "../../worker.md");
export const TEAM_CLI = path.join(HERE, "team.mjs");

export const ROLES = [
  "feature", "refactoring", "bug-fix", "perf-issue", "hillclimb", "judgment and prose",
  "arena runners", "arena cross-judge pool", "swarm workers", "interrogate reviewers",
];
const LADDER = ["low", "medium", "high", "xhigh"];
const EFFORT = /\s+(none|low|medium|high|xhigh|max)$/i;

export const inOrca = (env = process.env) => Boolean(env.ORCA_CLI_COMMAND || env.ORCA_TERMINAL_HANDLE);

// "grok:grok-4.7 high" -> {agent, model, effort}; no prefix -> agent null (the harness's own model).
export function parseSeat(text) {
  const raw = text.trim();
  const m = raw.match(/^([a-z][a-z0-9_-]*):(.*)$/i);
  if (!m) return { raw, agent: null };
  let model = m[2].trim();
  let effort = null;
  const e = ` ${model}`.match(EFFORT);
  if (e) {
    effort = e[1].toLowerCase();
    model = ` ${model}`.slice(0, e.index).trim();
  }
  const seat = { raw, agent: m[1].toLowerCase(), model, effort };
  if (!model) seat.error = `"${raw}" has no model; write <agent>:<model> <effort> or <agent>:default`;
  else if (/\s/.test(model)) seat.error = `"${raw}" is not <agent>:<model> <effort>`;
  else if (model === "default" && effort) seat.error = `"${raw}": <agent>:default takes no effort`;
  else if (effort && !LADDER.includes(effort)) seat.error = `"${raw}": effort must be one of ${LADDER.join(", ")}`;
  return seat;
}

// Returns Map of lower-case role -> seats. "feature, refactoring: x" sets both roles.
export function parseConfig(text) {
  const roles = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(#|$)/.test(line)) continue;
    const at = line.indexOf(":");
    if (at < 1) continue;
    const seats = line.slice(at + 1).split(",").map((s) => s.trim()).filter(Boolean).map(parseSeat);
    if (!seats.length) continue;
    for (const name of line.slice(0, at).split(",")) roles.set(name.trim().toLowerCase(), seats);
  }
  return roles;
}

export function configPath(explicit, env = process.env, home = os.homedir()) {
  if (explicit) return explicit;
  if (env.INSTINCT_MODELS) return env.INSTINCT_MODELS;
  const found = [
    env.CLAUDE_CONFIG_DIR && path.join(env.CLAUDE_CONFIG_DIR, "rules", "instinct-models.md"),
    path.join(home, ".claude", "rules", "instinct-models.md"),
  ].filter(Boolean);
  return found.find((p) => fs.existsSync(p)) || found.at(-1);
}

export function loadConfig(explicit, env, home) {
  const file = configPath(explicit, env, home);
  return { file, roles: fs.existsSync(file) ? parseConfig(fs.readFileSync(file, "utf8")) : new Map() };
}

// Accepts one role or the whole "feature, refactoring" label.
export function findRole(roles, name) {
  const key = name.trim().toLowerCase();
  for (const k of [key, ...key.split(",").map((s) => s.trim())]) if (roles.has(k)) return roles.get(k);
  return null;
}
export const isKnownRole = (roles, name) =>
  Boolean(findRole(roles, name)) || name.toLowerCase().split(",").some((s) => ROLES.includes(s.trim()));
export const hasOrcaSeats = (roles) => [...roles.values()].some((seats) => seats.some((s) => s.agent));

// Highest accepted level at or below the wanted one, else null.
export function fitEffort(wanted, accepted) {
  for (let i = LADDER.indexOf(wanted); i >= 0; i--) if (accepted.includes(LADDER[i])) return LADDER[i];
  return null;
}

export function orca(args, { env = process.env, cwd = process.cwd(), timeout = 60000 } = {}) {
  const command = env.ORCA_CLI_COMMAND || (env.ORCA_DEV_REPO_ROOT ? "orca-dev" : "orca");
  // INSTINCT_ORCA_STUB lets the tests stand in for the Orca CLI.
  const [file, argv] = env.INSTINCT_ORCA_STUB ? [process.execPath, [env.INSTINCT_ORCA_STUB, ...args]] : [command, args];
  return new Promise((resolve) => {
    execFile(file, [...argv, "--json"], { env, cwd, timeout, windowsHide: true, maxBuffer: 32 << 20 }, (err, stdout, stderr) => {
      let json = null;
      try { json = JSON.parse(stdout); } catch { /* reported through json: null */ }
      resolve({ exit: err ? (err.code ?? "killed") : 0, killed: Boolean(err?.killed), json, stdout, stderr });
    });
  });
}
export const orcaError = (r) => r.json?.error?.message || r.stderr.trim() || r.stdout.trim().slice(0, 400) || `exit ${r.exit}`;

export function git(args, cwd = process.cwd()) {
  return new Promise((resolve) => {
    execFile("git", args, { cwd, windowsHide: true }, (err, stdout) => resolve(err ? null : stdout.trim()));
  });
}

// Inside .git, so it is never committed and every worktree of the repository shares it.
export async function ledgerPath(cwd = process.cwd()) {
  const common = await git(["rev-parse", "--path-format=absolute", "--git-common-dir"], cwd);
  if (common) return path.join(common, "instinct", "orca-ledger.jsonl");
  const id = crypto.createHash("sha256").update(path.resolve(cwd)).digest("hex").slice(0, 16);
  return path.join(os.homedir(), ".instinct", `orca-ledger-${id}.jsonl`);
}
export async function appendLedger(entry, cwd) {
  const file = await ledgerPath(cwd);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
}
export async function readLedger(cwd) {
  const file = await ledgerPath(cwd);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).flatMap((l) => {
    try { return [JSON.parse(l)]; } catch { return []; }
  });
}
