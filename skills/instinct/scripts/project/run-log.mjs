// The record of the test runs, .git/instinct/test-runs.jsonl. Lines are only ever added. Every worktree shares it.
//
// One run has one main result, whoever writes it: its worker, the front end after the worker died, or a later run that
// finds the ticket of a dead one. All of them go through publish(), where the first one wins for good.
import { isUtf8 } from "node:buffer";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as lib from "./lib.mjs";
import { validStudioPass } from "./studio.mjs";
import { lifeOf } from "./proc.mjs";

export const runsFile = (common) => path.join(common, "instinct", "test-runs.jsonl");
export const runningDir = (common) => path.join(common, "instinct", "running");
const doneDir = (file) => path.join(path.dirname(file), "done");
// Where a row stands: its line, and the byte that line begins at. A symbol, so that no copy or comparison of the row as text sees it.
const PLACE = Symbol("place");
const RESULTS = new Set(["pass", "fail", "timeout", "cancelled", "interrupted", "error"]);
const word = (x) => typeof x === "string" && x !== "", none = (x) => x === undefined || x === null;
const flag = (x) => none(x) || typeof x === "boolean";
const object = (text) => { try { const x = JSON.parse(text); return x && typeof x === "object" && !Array.isArray(x) ? x : null; } catch { return null; } };
// A clean proof must identify its tree. If the two names disagree, neither can scope a failure.
function badTree(x) {
  if (x.proof !== "content") return false;
  if (!word(x.tree)) return true;
  return word(x.input) && x.input !== x.tree && !(word(x.sparse) && x.input === `${x.tree}+sparse:${x.sparse}`);
}
const sound = (x) => !badTree(x) && (none(x.kind) ? RESULTS.has(x.result) && word(x.at) && (!["pass", "fail", "timeout"].includes(x.result) || (word(x.tier) && word(x.cmd))) && (none(x.exec) || word(x.exec)) && [x.tree, x.input, x.started, x.cwd, x.proof].every((v) => none(v) || typeof v === "string") && [x.dirty, x.steady].every(flag) : word(x.kind));

const readDone = (file, exec) => { try { const x = object(fs.readFileSync(path.join(doneDir(file), `${exec}.json`), "utf8")); return x && sound(x) ? x : null; } catch { return null; } };

// What the beginning of a line still says for certain: the fields that stand whole before the cut. A line that is no
// beginning of a row, such as two that ran into each other, says nothing.
export function beginning(text) {
  text = text.replace(/\ufffd+$/, ""); // a letter of several bytes that was cut
  if (text[0] !== "{" || /\{"(exec|at|kind)":/.test(text.slice(1)) || text.includes("\ufffd")) return {};
  const out = {}, string = /"(?:[^"\\]|\\.)*"/y, plain = /(?:true|false|null|-?\d[\d.eE+-]*)(?=[,}])/y;
  const take = (re, i) => { re.lastIndex = i; return re.exec(text)?.[0]; };
  for (let i = 1; ;) {
    const key = take(string, i);
    if (!key || text[i + key.length] !== ":") return out;
    i += key.length + 1;
    if (key === '"kind"') out.kind = "cut"; // no result has one, whatever its value is
    let value = take(string, i) || take(plain, i);
    if (!value && "{[".includes(text[i])) {
      let depth = 0, j = i;
      for (; j < text.length; j++) { if (text[j] === '"') { const s = take(string, j); if (!s) return out; j += s.length - 1; } else if ("{[".includes(text[j])) depth++; else if ("}]".includes(text[j]) && !--depth) break; }
      if (j < text.length) value = text.slice(i, j + 1);
    }
    if (!value) return out;
    try { out[JSON.parse(key)] = JSON.parse(value); } catch { return {}; }
    i += value.length;
    if (i >= text.length) return out;
    if (text[i++] !== ",") return {};
  }
}

const unread = (err) => ({ why: `cannot be read (${err.code || err.message})`, all: true });
// Reserve a record before spawning. If publication fails, the reservation survives
// the worker and blocks older passes until the next worker records the gap.
const reservation = (file, exec) => path.join(doneDir(file), `${exec}.start`);
export function reserve(file, owner, tree) {
  fs.mkdirSync(doneDir(file), { recursive: true });
  const to = reservation(file, owner.exec), tmp = to + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ owner, tree }), { flag: "wx" });
  try { fs.renameSync(tmp, to); } catch (err) { fs.rmSync(tmp, { force: true }); throw err; }
}

// Results that were published and not yet added to the file.
function pending(file) {
  let names;
  try { names = fs.readdirSync(doneDir(file)).filter((n) => /^[0-9a-f]+\.(json|start)$/.test(n)); } catch (err) { return err.code === "ENOENT" ? [] : [unread(err)]; }
  return names.flatMap((n) => {
    if (n.endsWith(".start")) {
      const exec = n.slice(0, -6);
      try {
        const x = object(fs.readFileSync(reservation(file, exec), "utf8"));
        return [{ why: `run ${exec} has no confirmed result yet`, has: { exec, tree: x?.tree } }];
      } catch (err) { return err.code === "ENOENT" ? [] : [unread(err)]; }
    }
    const exec = n.slice(0, -5);
    try { const text = fs.readFileSync(path.join(doneDir(file), n), "utf8"), row = object(text); return [row && sound(row) ? { row } : { why: `result of run ${exec} was not written to its end`, has: { ...beginning(text), exec } }]; } catch (err) { return err.code === "ENOENT" ? [] : [{ why: `result of run ${exec} cannot be read (${err.code})`, has: { exec } }]; }
  });
}

// One reading of the record, for everything that one command decides: rows, with one main result for each run, and damage,
// every place where a result may be lost. A real result wins over "interrupted", in either order.
//
// Damage counts until it is proven harmless. It is when the line names a run whose result stands whole elsewhere, since a
// writer that was stopped writes its line again, or when it says that it is a note. That a line begins like another one
// proves nothing: all of them begin alike.
export function readLog(file) {
  const waiting = pending(file); // first, or a result that moves into the file meanwhile would be in neither
  const rows = [], damage = [], at = new Map();
  let buf = Buffer.alloc(0), line = 0;
  try { buf = fs.readFileSync(file); } catch (err) { if (err.code !== "ENOENT") waiting.push(unread(err)); }
  const lose = (place, why, has = {}) => damage.push({ why, ...Object.fromEntries(["exec", "tree", "at", "result"].filter((k) => word(has[k]) && !has[k].includes("\ufffd")).map((k) => [k, has[k]])), [PLACE]: place });
  const keep = (x, place) => {
    if (!validStudioPass(x)) {
      lose(place, "unverified Studio observation", x);
      return;
    }
    x[PLACE] = place;
    // What its writer left was half a result. It is known that there was one, and not which.
    if (x.torn) lose(place, `result of run ${x.exec} was not written to its end`, { tree: x.tree, at: x.at });
    if (!x.exec || x.kind) { rows.push(x); return; }
    const i = at.get(x.exec);
    if (i === undefined) at.set(x.exec, rows.push(x) - 1);
    else if (rows[i].result === "interrupted") { if (x.result !== "interrupted") rows[i] = x; }
    // The first one stands. That there is another says that one of them is wrong.
    else if (x.result !== "interrupted" && x.result !== rows[i].result) lose(place, `run ${x.exec} has two results, ${rows[i].result} and ${x.result}`, { tree: x.tree, at: x.at });
  };
  const whole = isUtf8(buf);
  for (let from = 0, to; from < buf.length; from = to + 1) {
    to = buf.indexOf(10, from);
    if (to < 0) to = buf.length;
    line++;
    const text = buf.toString("utf8", from, to).trim(), place = { line, byte: from };
    if (!text) continue;
    const x = object(text);
    if (x && sound(x) && (whole || isUtf8(buf.subarray(from, to)))) { keep(x, place); continue; }
    const has = x || beginning(text);
    if (!word(has.kind)) lose(place, `line ${line} cannot be read`, x && badTree(x) ? { exec: x.exec, result: x.result } : has);
  }
  for (const w of waiting) { const place = { line: ++line, byte: buf.length }; if (w.row) keep(w.row, place); else lose(w.all ? { line: Infinity, byte: Infinity } : place, w.why, w.has); }
  const settled = (d) => { const x = d.exec && rows[at.get(d.exec)]; return x && (x.result !== "interrupted" || d.result === "interrupted") && (!d.result || d.result === "interrupted" || d.result === x.result); };
  return { file, rows, damage: damage.filter((d) => !settled(d)), lost: waiting.find((w) => w.all)?.why || null };
}
export const readRuns = (file) => readLog(file).rows;
export const resultOf = (file, exec) => readRuns(file).find((x) => x.exec === exec && !x.kind) || null;

// The order in which results were added.
export const inOrder = (a, b) => (a[PLACE]?.line ?? 0) - (b[PLACE]?.line ?? 0) || 0;
// Whether run p began when result f was already there. A run notes how long the record was when it began. When f stood in it
// by then, that is proof, whatever the clock says. When f was added after p, no clock can make p the later one. In between
// the times decide, as they do for a run of an older version, which noted nothing.
export function beganAfter(p, f) {
  const a = p[PLACE], b = f[PLACE];
  if (a && b && Number.isInteger(p.log) && p.log <= a.byte) {
    if (p.log > b.byte) return true;
    if (a.line < b.line) return false;
  }
  return Date.parse(p.started) >= Date.parse(f.at);
}
// The last place where a newer result than this pass may be lost, or null. about says whether a result on these files
// would count: a line that still names other files hides nothing here. A run that began after it answers for it.
export const lostAfter = (log, p, about = (tree) => tree === p.tree) => log.damage.findLast((d) => (!d.tree || about(d.tree)) && !(inOrder(p, d) > 0 && beganAfter(p, d))) || null;
export const lengthOf = (file) => { try { return fs.statSync(file).size; } catch { return 0; } };

// A line that a crash cut in half gets its end first, so the new line is not lost with it.
export function append(file, row) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let cut = false;
  try { const fd = fs.openSync(file, "r"), size = fs.fstatSync(fd).size, last = Buffer.alloc(1); if (size) cut = fs.readSync(fd, last, 0, 1, size - 1) === 1 && last[0] !== 10; fs.closeSync(fd); } catch { /* no file yet */ }
  fs.appendFileSync(file, `${cut ? "\n" : ""}${JSON.stringify(row)}\n`);
}

// Gives the run in row.exec this result, unless it has one. Returns the result that stands. Safe to stop at any point and
// to do again, by any number of processes at once. link: false is for a disk that has no hard links.
export function publish(file, row, { link = true } = {}) {
  const dir = doneDir(file), to = path.join(dir, `${row.exec}.json`);
  // The name comes first in the line, so that a line cut in half still says whose it was.
  row = { exec: row.exec, at: row.at, started: row.started, tree: row.tree, ...row };
  const log = readLog(file), settled = log.rows.find((x) => x.exec === row.exec && !x.kind);
  if (settled && settled.result !== "interrupted") return settle(file, row.exec, settled);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${crypto.randomBytes(6).toString("hex")}.tmp`), text = JSON.stringify(row);
  fs.writeFileSync(tmp, text);
  try {
    try { if (!link) throw Object.assign(new Error("no links"), { code: "ENOTSUP" }); fs.linkSync(tmp, to); }
    catch (err) {
      if (err.code !== "EEXIST") { const fd = fs.openSync(to, "wx"); try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } }
    }
  } catch (err) { if (err.code !== "EEXIST") throw err; } finally { fs.rmSync(tmp, { force: true }); }
  // From here on the result counts, also when it cannot be added now: every reader looks at what waits.
  try {
    if (log.lost) throw new Error(`the record ${log.lost}`);
    return settle(file, row.exec, row);
  } catch (err) { throw Object.assign(err, { waits: fs.existsSync(to) }); }
}
// Moves the published result into the file. The file is read after the result was won and before the result is removed, so
// whoever wins the empty place later finds the row here and adds nothing.
function settle(file, exec, mine) {
  const won = readDone(file, exec);
  const all = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").map(object).filter((x) => x?.exec === exec && !x.kind && sound(x)) : [];
  let stands = all.find((x) => x.result !== "interrupted") || all[0];
  // Without links a writer can die half way. What it left is no result, and the caller knows that the writer is gone.
  const next = won || { ...mine, result: "interrupted", torn: true };
  if (!stands || (stands.result === "interrupted" && next.result !== "interrupted")) append(file, (stands = next));
  fs.rmSync(path.join(doneDir(file), `${exec}.json`), { force: true, maxRetries: 10, retryDelay: 20 });
  fs.rmSync(reservation(file, exec), { force: true, maxRetries: 10, retryDelay: 20 });
  return stands;
}

// Adds what waits and has nobody left to add it, such as a result from when the record could not be opened. busy: the runs that
// still have a ticket, whose own writer does it. Without this it would stand behind every later run and never be older than one.
export async function adopt(file, busy) {
  let names = [];
  try { names = fs.readdirSync(doneDir(file)).filter((n) => /^[0-9a-f]+\.(json|start)$/.test(n)); } catch { return; }
  for (const name of names) {
    const exec = name.split(".")[0];
    if (busy.has(exec)) continue;
    try {
      if (name.endsWith(".start")) {
        const x = object(fs.readFileSync(reservation(file, exec), "utf8"));
        if (x?.owner && await lifeOf(x.owner) !== "dead") continue;
        settle(file, exec, { exec, tree: x?.tree, at: new Date().toISOString() });
      } else settle(file, exec, readDone(file, exec) || { exec, at: new Date().toISOString() });
    } catch { /* the next run tries again */ }
  }
}

// The ticket of a run that is proven dead. Its result stands when it left one. A run that had started and left none was
// interrupted. One that only waited leaves no trace.
export function recover(file, ticket) {
  if (!ticket?.exec) return null;
  const has = resultOf(file, ticket.exec) || readDone(file, ticket.exec);
  if (!has && !ticket.row) return null;
  return publish(file, has || { at: new Date().toISOString(), ...ticket.row, exec: ticket.exec, result: "interrupted", seconds: null });
}

// The branch, the task, and the first and last commit that changed code on this branch. A squash merge later
// replaces those commits with one, so this row is then the only record of when the coding happened.
// The task is the one named, else the one task file this branch adds or changes.
export function context(cwd, named) {
  const head = lib.git(["rev-parse", "--abbrev-ref", "HEAD"], cwd);
  const out = { branch: head && head !== "HEAD" ? head : null, task: typeof named === "string" ? named : null, work: null };
  const project = lib.findProject(cwd);
  const trunk = project ? lib.trunkOf(cwd, project) : null;
  const base = trunk && out.branch !== trunk ? lib.git(["merge-base", "HEAD", trunk], cwd) : null;
  if (!base) return out;
  const taskDir = lib.docsMap(project).task.replace(/\\/g, "/").replace(/\/+$/, "");
  if (!out.task) {
    const z = (args) => (lib.git(args, cwd) || "").split("\0").filter(Boolean);
    const touched = [...z(["diff", "--name-only", "-z", base, "--", `:(top)${taskDir}`]), ...z(["ls-files", "-z", "--full-name", "--others", "--exclude-standard", "--", `:(top)${taskDir}`])];
    const tasks = [...new Set(touched.filter((f) => /\.md$/i.test(f) && !/readme\.md$/i.test(f) && path.posix.dirname(f) === taskDir).map((f) => path.posix.basename(f).replace(/\.md$/i, "")))];
    if (tasks.length === 1) out.task = tasks[0];
  }
  const dates = (paths) => (lib.git(["log", "--no-merges", "--format=%aI", `${base}..HEAD`, "--", ...paths], cwd) || "").split("\n").filter(Boolean).map((d) => new Date(d).toISOString()).sort();
  const all = dates([":(top)"]), code = dates([":(top)", `:(top,exclude)${taskDir}`]);
  if (all.length) out.work = { opened: all[0], first: code[0] || null, last: code.at(-1) || null, commits: code.length };
  return out;
}
