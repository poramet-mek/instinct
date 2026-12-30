// What the scripts saw happen: a session that started, an answer of the test policy, and the last time each hook ran.
// Only what goes through these scripts is here. An agent that is missing from it may still use the skills.
// Nothing here may stop its caller, and nothing here makes ~/.instinct where nobody recorded a project.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as lib from "./lib.mjs";
import { append } from "./run-log.mjs";

export const MAX_BYTES = 4 << 20; // of one month. After that the month is full, and health.mjs says so
const SEEN_EVERY = 60 * 60 * 1000, SAME_WITHIN = 10 * 60 * 1000, TAIL = 64 << 10;
export const activityDir = (env = process.env) => path.join(lib.homeDir(env), "activity");
export const hash = (...parts) => crypto.createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 12);

// Every JSON line of a file. bad counts the lines nobody can read, and cut is how many rows stand before the last of them.
// A last line without its end is one that is being written right now, or that a crash cut short.
export function readLines(file) {
  let text, bad = 0, cut = 0;
  const rows = [];
  try { text = fs.readFileSync(file, "utf8"); } catch (err) { return { rows, bad: err.code === "ENOENT" ? 0 : 1, cut }; }
  for (const l of text.split("\n")) {
    if (!l.trim()) continue;
    let x = null;
    try { x = JSON.parse(l); } catch { /* counted */ }
    if (x && typeof x === "object" && !Array.isArray(x)) rows.push(x); else { bad++; cut = rows.length; }
  }
  return { rows, bad, cut };
}

// Credentials that have a known shape. It is a net and no promise: the rule stays that nobody writes one down.
const SECRETS = [
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|sk-[\w-]{16,}|xox[abeoprs]-[\w-]{10,}|AIza[\w-]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16}|npm_[A-Za-z0-9]{30,})/g,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /(?<=\bbearer\s+)[\w.~+/=-]{12,}/gi,
  /(?<=:\/\/[^\s/:@]*:)[^\s/@]+(?=@)/g,
  /(?<=(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret)["']?\s*[=:]\s*["']?)[^\s"'&,;]{6,}/gi,
];
export const redact = (text) => SECRETS.reduce((t, re) => t.replace(re, "[removed]"), String(text ?? ""));

// The harness this process runs under, from the names the harnesses set for their own shells. More than one means that one
// was started inside another, and then nothing says which of them asked.
const MARKS = { claude: ["CLAUDECODE"], codex: ["CODEX_THREAD_ID", "CODEX_SANDBOX"], cursor: ["CURSOR_AGENT"], gemini: ["GEMINI_CLI"], antigravity: ["ANTIGRAVITY_AGENT"], copilot: ["COPILOT_CLI"], opencode: ["OPENCODE"] };
const SESSION = { claude: "CLAUDE_CODE_SESSION_ID", codex: "CODEX_THREAD_ID" };
export function who(env = process.env) {
  const on = Object.keys(MARKS).filter((h) => MARKS[h].some((k) => env[k])), harness = on.length === 1 ? on[0] : null;
  return { harness, session: (harness && env[SESSION[harness]]) || null, rev: revision() };
}

// Which build of the plugin these scripts are: the commit in the record of the install, else that of the checkout.
let rev;
export function revision() {
  if (rev !== undefined) return rev;
  const plugin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
  try { const r = JSON.parse(fs.readFileSync(path.join(plugin, "instinct-install.json"), "utf8")); rev = r.commit || (r.version ? `v${r.version}` : null); } catch { rev = null; }
  if (!rev && fs.existsSync(path.join(plugin, ".git"))) rev = lib.git(["rev-parse", "HEAD"], plugin);
  if (!rev) try { rev = `v${JSON.parse(fs.readFileSync(path.join(plugin, ".claude-plugin", "plugin.json"), "utf8")).version}`; } catch { rev = null; }
  return rev;
}

// Adds one row, unless the same one was added a few minutes ago or the month is full.
export function note(row, env = process.env, now = new Date()) {
  try {
    if (!fs.existsSync(lib.homeDir(env))) return false;
    const file = path.join(activityDir(env), `${lib.day(now).slice(0, 7)}.jsonl`), id = hash(row);
    let size = 0;
    try { size = fs.statSync(file).size; } catch { /* the first row of the month */ }
    if (size > MAX_BYTES) return false;
    if (size) {
      const fd = fs.openSync(file, "r"), last = Buffer.alloc(Math.min(size, TAIL));
      try { fs.readSync(fd, last, 0, last.length, size - last.length); } finally { fs.closeSync(fd); }
      for (const l of last.toString("utf8").split("\n").reverse()) {
        let x = null;
        try { x = JSON.parse(l); } catch { continue; }
        if (now - new Date(x.at) > SAME_WITHIN) break;
        if (x.id === id) return false;
      }
    }
    append(file, { id, at: now.toISOString(), ...row });
    return true;
  } catch { return false; }
}

export function readActivity(env = process.env, since = null) {
  const dir = activityDir(env);
  const out = { rows: [], bad: 0, full: [] };
  let names = [];
  try { names = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}\.jsonl$/.test(f)).sort(); } catch { return out; }
  const from = since && lib.day(since).slice(0, 7);
  for (const f of names) {
    if (from && f.slice(0, 7) < from) continue;
    const { rows, bad } = readLines(path.join(dir, f));
    out.rows.push(...rows.filter((x) => x.at && (!since || new Date(x.at) >= since)));
    out.bad += bad;
    if (fs.statSync(path.join(dir, f)).size > MAX_BYTES) out.full.push(f.slice(0, 7));
  }
  return out;
}

// The last time a hook ran, kept as one small file for each hook and settings folder. A hook runs with every command of an
// agent, so most calls only look at the time of the file.
const seenDir = (env) => path.join(activityDir(env), "seen");
export const configDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || path.join(userHome(env), ".claude");
export const userHome = (env = process.env) => (process.platform === "win32" ? env.USERPROFILE : env.HOME) || lib.homeDir(env);
export function seen(hook, env = process.env) {
  try {
    if (!fs.existsSync(lib.homeDir(env))) return;
    const dir = configDir(env), file = path.join(seenDir(env), `${hash(hook, lib.norm(dir))}.json`);
    const s = fs.statSync(file, { throwIfNoEntry: false });
    if (s && Date.now() - s.mtimeMs < SEEN_EVERY) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ hook, config: dir, at: new Date().toISOString(), rev: revision() }));
    fs.renameSync(tmp, file);
  } catch { /* a hook goes on without its trace */ }
}
export function lastSeen(env = process.env) {
  try { return fs.readdirSync(seenDir(env)).filter((f) => f.endsWith(".json")).flatMap((f) => { try { return [JSON.parse(fs.readFileSync(path.join(seenDir(env), f), "utf8"))]; } catch { return []; } }); } catch { return []; }
}
