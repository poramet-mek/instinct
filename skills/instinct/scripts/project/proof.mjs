// One piece of evidence: what a pointer names, as it was at that moment. worklog.mjs writes it with an entry, and
// evidence.mjs adds later pieces and judges all of them. Nothing here says that a piece is good: that is decided when it is
// read, against git, the record of the tests and the files as they are then.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { redact, readLines } from "./activity.mjs";
import * as lib from "./lib.mjs";
import { runId } from "./policy.mjs";
import { readRuns, runsFile } from "./run-log.mjs";

// The kinds of work, and what settles each. test: only a check that this computer saw pass. either: such a check, or the
// owner who looked at it. owner: nothing here can test it, so the owner says.
export const WORK = { bug: "test", feature: "test", ui: "either", docs: "test", investigation: "owner", decision: "owner", other: "owner" };
const MAX_HASH = 64 << 20, IMAGE = /\.(png|jpe?g|gif|webp)$/i, HEX = /^[0-9a-f]{7,64}$/i;

// Whether a path lies in one of these folders, first by its words and then by where its links lead. A path that somebody
// typed is not touched before the first answer is yes, so a path on another computer is never opened.
export function inside(p, folders) {
  if (typeof p !== "string" || /^[\\/]{2}/.test(p) || p.includes("\0")) return false;
  const within = (a, b) => a === b || a.startsWith(`${b}/`), full = lib.norm(p), at = folders.filter(Boolean);
  if (!at.some((f) => within(full, lib.norm(f)))) return false;
  try { const real = lib.norm(fs.realpathSync(p)); return at.some((f) => { try { return within(real, lib.norm(fs.realpathSync(f))); } catch { return false; } }); } catch { return !fs.existsSync(p); }
}
export function fileHash(p) {
  const s = fs.statSync(p);
  return { size: s.size, sha256: s.isFile() && s.size <= MAX_HASH ? crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex") : null };
}
// The run a pointer names, by the number of the run or by the short id that policy prints.
export const findRun = (rows, id) => rows.find((x) => !x.kind && x.result && (x.exec === id || runId(x) === id)) || null;

// A pointer may say what it is: commit:, run:, file:, ci:, review:, manual:. before: in front means the state before the work.
export function pointer(given, cwd) {
  let text = redact(given).trim(), before = false;
  if (/^before:/i.test(text)) { before = true; text = text.slice(7).trim(); }
  const [, said, rest] = text.match(/^(commit|run|file|ci|review|manual):\s*([\s\S]+)$/i) || [null, null, text], kind = said?.toLowerCase(), more = before ? { before } : {};
  const { common, workRoot } = lib.roots(cwd);
  if (kind === "ci" || kind === "review" || kind === "manual") return { type: kind, note: rest, ...more };
  if (/^https?:\/\//i.test(rest)) return { type: /\/actions\/runs\/|\/pipelines?\/|\/builds?\//i.test(rest) ? "ci" : "link", url: rest, ...more };
  if (HEX.test(rest) && kind !== "file") {
    const commit = common && kind !== "run" && lib.git(["rev-parse", "--verify", "-q", `${rest}^{commit}`], cwd);
    if (commit) return { type: "commit", commit, ...more };
    const run = common && kind !== "commit" && findRun(readRuns(runsFile(common)), rest.toLowerCase());
    if (run) return { type: "run", run: run.exec || runId(run), ...more };
    return { type: kind || "commit", [kind === "run" ? "run" : "commit"]: rest.toLowerCase(), found: false, ...more };
  }
  if (kind === "run") return { type: "run", run: rest, found: false, ...more };
  const at = path.resolve(cwd, rest), home = [workRoot, lib.homeDir()];
  if (kind === "file" || (rest.length < 400 && !/[\n\r]/.test(rest) && inside(at, home) && fs.existsSync(at))) {
    const type = IMAGE.test(rest) ? "screenshot" : "artifact", mine = inside(at, home);
    const shown = (inside(at, [workRoot]) ? path.relative(workRoot, at) : at).replace(/\\/g, "/");
    if (!mine) return { type, path: shown, outside: true, ...more };
    if (!fs.existsSync(at)) return { type, path: shown, found: false, ...more };
    return { type, path: shown, ...fileHash(at), ...more };
  }
  return { type: "note", note: rest, ...more };
}

// Evidence that came after its entry, and what the owner decided. Lines are only ever added. A line that cannot be read may
// hold a newer decision, so an older one is in doubt until the owner decides again.
export const evidenceFile = (project, env) => path.join(lib.homeDir(env), "evidence", lib.slug(project.group), `${lib.slug(project.name)}.jsonl`);
export function readEvidence(project, env) {
  const { rows, bad, cut } = readLines(evidenceFile(project, env)), ids = new Set();
  const whole = (x) => [x.id, x.for, x.type].every((v) => typeof v === "string" && v) && (x.type !== "approval" || (["accept", "reject"].includes(x.verdict) && typeof x.at === "string"));
  const from = Math.max(cut, rows.findLastIndex((x) => !whole(x)));
  return { rows: rows.flatMap((x, i) => (whole(x) && !ids.has(x.id) && ids.add(x.id) ? [i < from && x.type === "approval" ? { ...x, doubt: true } : x] : [])), bad: bad + rows.filter((x) => !whole(x)).length };
}
