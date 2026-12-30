// The record of the test runs, .git/instinct/test-runs.jsonl. Lines are only ever added. Every worktree shares it.
//
// One run has one main result, whoever writes it: its worker, the front end after the worker died, or a later run that
// finds the ticket of a dead one. All of them go through publish(), where the first one wins for good.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as lib from "./lib.mjs";

export const runsFile = (common) => path.join(common, "instinct", "test-runs.jsonl");
export const runningDir = (common) => path.join(common, "instinct", "running");
const doneDir = (file) => path.join(path.dirname(file), "done");
const parse = (text) => { try { const x = JSON.parse(text); return x && typeof x === "object" ? x : null; } catch { return null; } };
const readDone = (file, exec) => { try { return parse(fs.readFileSync(path.join(doneDir(file), `${exec}.json`), "utf8")); } catch { return null; } };

// Every row, and one main result for each run. A result that was published and not yet added to the file counts too, so
// the answer is the same before and after somebody adds it. A real result wins over "interrupted", in either order.
export function readRuns(file) {
  const rows = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map(parse).filter(Boolean) : [];
  let waiting = [];
  try { waiting = fs.readdirSync(doneDir(file)).filter((n) => /^[0-9a-f]+\.json$/.test(n)).map((n) => readDone(file, n.slice(0, -5))).filter(Boolean); } catch { /* nothing waits */ }
  const at = new Map(), out = [];
  for (const x of [...rows, ...waiting]) {
    if (!x.exec || x.kind) { out.push(x); continue; }
    const i = at.get(x.exec);
    if (i === undefined) at.set(x.exec, out.push(x) - 1);
    else if (out[i].result === "interrupted" && x.result !== "interrupted") out[i] = x;
  }
  return out;
}
// The runs that stand before a line that cannot be read. That line may be a newer
// result. The first part of a line that stands whole elsewhere is none: its writer was stopped and it was written again.
export function cutAfter(file) {
  const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean) : [], bad = lines.map((l) => !parse(l) && !lines.some((m) => m !== l && m.startsWith(l) && parse(m)));
  return new Set(lines.slice(0, bad.lastIndexOf(true) + 1).map(parse).filter((x) => x?.exec).map((x) => x.exec));
}
export const resultOf = (file, exec) => readRuns(file).find((x) => x.exec === exec && !x.kind) || null;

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
  const settled = resultOf(file, row.exec);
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
  return settle(file, row.exec, row);
}
// Moves the published result into the file. The file is read after the result was won and before the result is removed, so
// whoever wins the empty place later finds the row here and adds nothing.
function settle(file, exec, mine) {
  const won = readDone(file, exec);
  const all = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").map(parse).filter((x) => x?.exec === exec && !x.kind) : [];
  let stands = all.find((x) => x.result !== "interrupted") || all[0];
  // Without links a writer can die half way. What it left is no result, and the caller knows that the writer is gone.
  const next = won || { ...mine, result: "interrupted" };
  if (!stands || (stands.result === "interrupted" && next.result !== "interrupted")) append(file, (stands = next));
  fs.rmSync(path.join(doneDir(file), `${exec}.json`), { force: true, maxRetries: 10, retryDelay: 20 });
  return stands;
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
