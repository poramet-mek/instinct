#!/usr/bin/env node
// What proves each piece of work. It puts the worklog, the task files, git, the record of the tests, files and the owner's
// decisions together, and says for each piece of work what is proven right now, and why.
//
// No status is stored. It is worked out on every read, so a proof ends by itself when the files of the work change.
// What an agent says is one thing, what this computer saw is another, and what the owner decided is a third.
// Reading changes nothing: no file, no index and no cache of a project.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { hash, readActivity, redact } from "./activity.mjs";
import { taskRows } from "./docs-check.mjs";
import * as lib from "./lib.mjs";
import { isRed, runId, sameCheck, TEST_RUNS } from "./policy.mjs";
import { evidenceFile, fileHash, inside, pointer, readEvidence, WORK } from "./proof.mjs";
import { append, readRuns, runsFile } from "./run-log.mjs";
import { entriesOf, loose } from "./worklog.mjs";

export const STATUSES = ["FAILED", "STALE", "PENDING OWNER REVIEW", "REPORTED", "UNVERIFIED", "VERIFIED"]; // the first needs the owner most
const MAX_FULL = 40, US = "\x1f";
const iso = (t) => { const d = new Date(t); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
const byTime = (a, b) => String(a.at).localeCompare(String(b.at));
const uniq = (xs) => [...new Set(xs)];

// Every sentence that explains a status, in both languages of the page. {x} is filled from the facts beside the code.
export const WHY = {
  "reported-only": ["The agent says that it is done, and gave nothing that can be checked.", "agent บอกว่าเสร็จ แต่ไม่ได้ให้อะไรที่ตรวจได้"],
  "commit-only": ["The commit is real. It shows what changed, and not that it works.", "commit มีจริง แต่บอกได้แค่ว่าแก้อะไร ยังไม่ได้พิสูจน์ว่าใช้ได้"],
  "not-done": ["Nobody has said that it is done.", "ยังไม่มีใครบอกว่าเสร็จ"],
  "pass": ["This computer saw the check pass on the files of this work: {cmd}", "เครื่องนี้เห็นการตรวจผ่านบนไฟล์ของงานนี้: {cmd}"],
  "pass-declared": ["The agent chose which check belongs to this work.", "agent เป็นผู้เลือกว่าการตรวจนี้เป็นของงานนี้"],
  "pass-full": ["It is the full test of the project, and the tested files hold this work.", "เป็นชุดเต็มของโปรเจกต์ และไฟล์ที่ตรวจมีงานนี้อยู่"],
  "red": ["The newest result of this check is {result}: {cmd}", "ผลล่าสุดของการตรวจนี้คือ {result}: {cmd}"],
  "red-before": ["The same check failed before the work and passes with it.", "การตรวจเดียวกันเคยล้มก่อนแก้ และผ่านหลังแก้"],
  "full-red-later": ["The full test of the project failed later, on other files. It may be another change.", "ชุดเต็มของโปรเจกต์ล้มในภายหลังบนไฟล์ชุดอื่น อาจมาจากงานอื่น"],
  "files-changed": ["{n} files of this work changed after the check: {files}", "ไฟล์ของงานนี้เปลี่ยนหลังการตรวจ {n} ไฟล์: {files}"],
  "files-edited": ["{n} files of this work have edits that are not committed: {files}", "ไฟล์ของงานนี้มีการแก้ที่ยังไม่ commit {n} ไฟล์: {files}"],
  "tree-moved": ["The project changed after the check, and the work names no commit, so nothing shows whether its files are among them.", "โปรเจกต์เปลี่ยนหลังการตรวจ และงานนี้ไม่ได้ระบุ commit จึงบอกไม่ได้ว่าไฟล์ของงานเปลี่ยนด้วยหรือไม่"],
  "changed-unchecked": ["Later commits changed {n} files of this work. No check covers them.", "commit หลังจากนั้นแก้ไฟล์ของงานนี้ {n} ไฟล์ และไม่มีการตรวจครอบคลุม"],
  "commit-missing": ["Commit {commit} is in no repository of this project.", "ไม่พบ commit {commit} ใน repository ของโปรเจกต์นี้"],
  "commit-elsewhere": ["Commit {commit} belongs to another project ({project}), so it proves nothing here.", "commit {commit} เป็นของโปรเจกต์อื่น ({project}) จึงไม่เป็นหลักฐานของงานนี้"],
  "run-missing": ["No recorded run {run} is here.", "ไม่พบการรัน {run} ในบันทึกของโปรเจกต์นี้"],
  "run-weak": ["Run {run} does not count: {why}", "การรัน {run} นับไม่ได้: {why}"],
  "run-other-files": ["Run {run} tested files that do not hold this work.", "การรัน {run} ตรวจไฟล์ที่ไม่มีงานนี้อยู่"],
  "unfinished": ["A check of this work was {result}. That is no pass and no failure.", "การตรวจของงานนี้ถูกตัดจบ ({result}) ไม่นับว่าผ่านหรือไม่ผ่าน"],
  "artifact-missing": ["The file {path} is gone.", "ไฟล์ {path} หายไป"],
  "artifact-changed": ["The file {path} is not the one that was recorded.", "ไฟล์ {path} ไม่ตรงกับที่บันทึกไว้"],
  "artifact-outside": ["{path} is outside the project, so it is not opened.", "{path} อยู่นอกโปรเจกต์ จึงไม่เปิด"],
  "artifact-unproven": ["{path} is there, and nothing was recorded that shows whether it changed.", "มีไฟล์ {path} แต่ไม่มีบันทึกให้เทียบว่าเปลี่ยนหรือไม่"],
  "look": ["A person has to look at it: {paths}", "ต้องให้คนดู: {paths}"],
  "asked-owner": ["The agent asked for the owner's decision.", "agent ขอให้เจ้าของตัดสิน"],
  "owner-settles": ["Work of this kind has no test. The owner settles it.", "งานชนิดนี้ไม่มี test เจ้าของเป็นผู้ตัดสิน"],
  "accepted": ["The owner accepted it on {at}.", "เจ้าของรับงานเมื่อ {at}"],
  "rejected": ["The owner did not accept it: {why}", "เจ้าของไม่รับงาน: {why}"],
  "decision-old": ["The work changed after the owner decided.", "งานเปลี่ยนหลังจากเจ้าของตัดสิน"],
  "not-landed": ["It is not on {trunk} yet. It is on {branch}.", "ยังไม่อยู่บน {trunk} อยู่บน {branch}"],
  "nowhere": ["Its commits are on no branch now.", "commit ของงานนี้ไม่อยู่บน branch ใดแล้ว"],
  "no-repository": ["The folder of the project was not found, so git and tests could not be read.", "ไม่พบโฟลเดอร์ของโปรเจกต์ จึงอ่าน git และผล test ไม่ได้"],
  "agent-words": ["Told by the agent and not checked here: {note}", "agent บอกเอง ยังไม่ได้ตรวจที่นี่: {note}"],
};
export const say = (w, lang = "en") => WHY[w.code][lang === "th" ? 1 : 0].replace(/\{(\w+)\}/g, (_, k) => String(w[k] ?? "?"));

// What is still missing, by the kind of the work.
export const MISSING = {
  test: ["no check on this computer passed on the files of this work", "ยังไม่มีการตรวจที่ผ่านบนไฟล์ของงานนี้"],
  commit: ["it names no commit, so its files are not known", "ไม่ได้ระบุ commit จึงไม่รู้ว่าเป็นไฟล์ใด"],
  before: ["nothing shows the fault before the fix", "ไม่มีผลที่แสดงอาการก่อนแก้"],
  picture: ["no picture of the screen", "ไม่มีภาพหน้าจอ"],
  result: ["no file or source to look at", "ไม่มีไฟล์ผลหรือแหล่งข้อมูลให้ดู"],
  kind: ["the kind of work was not said", "ไม่ได้บอกชนิดงาน"],
  owner: ["the owner has not decided", "เจ้าของยังไม่ตัดสิน"],
  landing: ["it is not on the main branch", "ยังไม่ได้รวมเข้า branch หลัก"],
  wider: ["only a focused check ran, so nothing says what else changed", "ตรวจเฉพาะจุด จึงไม่รู้ผลต่อส่วนอื่น"],
};

const read = (cwd, args, input) => {
  try { return execFileSync("git", ["--no-optional-locks", "-c", "core.quotePath=false", "-c", "core.fsmonitor=false", ...args], { cwd, input, encoding: "utf8", windowsHide: true, stdio: ["pipe", "pipe", "ignore"], maxBuffer: 1 << 29, env: { ...process.env, LC_ALL: "C" } }); } catch { return null; }
};
const unquote = (p) => { if (p[0] !== '"') return p; try { return JSON.parse(p); } catch { return p; } };

// One repository, asked as few times as possible: each question goes to git once, for all the work together.
class Repo {
  constructor(root, project) {
    const r = lib.roots(root);
    Object.assign(this, { root: r.workRoot, common: r.common, commits: new Map(), trees: new Map(), homes: new Map(), disk: new Map() });
    this.taskDir = `${lib.docsMap(project).task.replace(/\\/g, "/").replace(/\/+$/, "")}/`;
    this.full = project.tests?.full || null;
    this.trunk = lib.trunkOf(root, project);
    this.refs = new Map((read(root, ["for-each-ref", "--format=%(refname)%09%(objectname)", "refs/heads", "refs/remotes/origin"]) || "").split("\n").filter(Boolean).map((l) => l.split("\t")));
    this.trunkRef = [`refs/heads/${this.trunk}`, `refs/remotes/origin/${this.trunk}`].filter((x) => this.refs.has(x));
    this.worktrees = (read(root, ["worktree", "list", "--porcelain"]) || "").split("\n\n").map((b) => ({ path: b.match(/^worktree (.+)$/m)?.[1], ref: b.match(/^branch (.+)$/m)?.[1] || null })).filter((w) => w.path && fs.existsSync(w.path));
    const rows = readRuns(runsFile(r.common));
    this.voids = new Set(rows.filter((x) => x.kind === "void").map((x) => x.voids));
    this.shared = rows.filter((x) => x.kind === "shared");
    this.cleanups = rows.filter((x) => x.kind === "cleanup");
    this.runs = rows.filter((x) => !x.kind && x.result && x.at).map((x) => ({ ...x, id: x.exec || runId(x) }));
    const fullTrees = uniq(this.runs.filter((x) => this.isFull(x) && x.tree).map((x) => x.tree).reverse());
    this.recent = new Set(fullTrees.slice(0, MAX_FULL));
  }
  isFull(x) { return x.tier === "full" && Boolean(this.full) && x.cmd === this.full && (x.cwd ?? ".") === "."; }
  // What each of these names is as a commit, and what it changed against its first parent.
  load(names) {
    const todo = uniq(names).filter((n) => /^[0-9a-f]{7,64}$/.test(n) && !this.commits.has(n));
    if (!todo.length) return;
    const found = (read(this.root, ["cat-file", "--batch-check=%(objectname) %(objecttype)"], `${todo.map((n) => `${n}^{commit}`).join("\n")}\n`) || "").split("\n");
    const full = new Map(todo.map((n, i) => [n, /^[0-9a-f]+ commit$/.test(found[i] || "") ? found[i].split(" ")[0] : null]));
    const real = uniq([...full.values()].filter(Boolean)), out = real.length ? read(this.root, ["log", "--no-walk=unsorted", "--stdin", "--root", "--diff-merges=first-parent", "--no-show-signature", "--raw", "--numstat", "--no-abbrev", "--no-renames", `--format=%x01%H${US}%T${US}%P${US}%cI${US}%s`], `${real.join("\n")}\n`) || "" : "";
    const by = new Map();
    for (const block of out.split("\x01").slice(1)) {
      const [head, ...rest] = block.split("\n"), [commit, tree, parents, at, subject] = head.split(US), files = new Map();
      for (const l of rest) {
        const raw = l.match(/^:\d+ (\d+) [0-9a-f]+ ([0-9a-f]+) (\w)\d*\t(.+)$/), num = l.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
        if (raw) files.set(unquote(raw[4]), { blob: raw[1] === "160000" || !/^0+$/.test(raw[2]) ? raw[2] : null, status: raw[3] });
        else if (num && files.has(unquote(num[3]))) Object.assign(files.get(unquote(num[3])), { plus: num[1] === "-" ? null : Number(num[1]), minus: num[2] === "-" ? null : Number(num[2]) });
      }
      by.set(commit, { commit, tree, parent: parents.split(" ")[0] || null, at: iso(at), subject: redact(subject), files });
    }
    for (const [n, c] of full) this.commits.set(n, c ? by.get(c) || null : null);
  }
  // path -> blob for a tree or a commit, or null when the repository no longer has it.
  tree(oid) {
    if (!oid) return null;
    if (!this.trees.has(oid)) {
      const out = read(this.root, ["ls-tree", "-r", "-z", oid]);
      this.trees.set(oid, out === null ? null : new Map(out.split("\0").filter(Boolean).map((l) => { const i = l.indexOf("\t"); return [l.slice(i + 1), l.slice(0, i).split(" ")[2]]; })));
    }
    return this.trees.get(oid);
  }
  landed(commit) {
    this.onTrunk ??= new Set(this.trunkRef.length ? (read(this.root, ["rev-list", ...this.trunkRef]) || "").split("\n") : []);
    return this.onTrunk.has(commit);
  }
  // Where a commit is now: the branch it is on. A branch that holds it is no proof of what else that branch holds.
  homeOf(commit) {
    if (!this.homes.has(commit)) this.homes.set(commit, (read(this.root, ["for-each-ref", "--sort=-committerdate", "--contains", commit, "--format=%(refname)", "refs/heads", "refs/remotes/origin"]) || "").split("\n").filter((x) => x && !x.endsWith("/HEAD")));
    return this.homes.get(commit);
  }
  // Which of these files hold something else on the disk than in git, by their content. No flag of git is asked, because a
  // flag can hide an edit.
  edited(ref, blobs) {
    const w = this.worktrees.find((x) => x.ref === ref);
    if (!w) return [];
    const files = [...blobs].filter(([f, b]) => !/[\n\r"]/.test(f) && (b === null || !/^0+$/.test(b))), out = [], there = [];
    for (const [f, b] of files) {
      const s = fs.lstatSync(path.join(w.path, f), { throwIfNoEntry: false });
      if (!s) { if (b !== null && !this.sparse(w)) out.push(f); } else if (b === null) { if (s.isFile()) out.push(f); } else if (s.isFile()) there.push([f, b]);
    }
    const ask = (more) => (read(w.path, ["hash-object", "--stdin-paths", ...more], `${there.map(([f]) => f).join("\n")}\n`) || "").trim().split(/\r?\n/);
    if (!there.length) return out;
    const a = ask([]), odd = there.filter(([, b], i) => a[i] !== b);
    if (!odd.length) return out;
    const raw = ask(["--no-filters"]); // a file that was committed with other line endings than the rules say
    return [...out, ...there.filter(([, b], i) => a[i] !== b && raw[i] !== b).map(([f]) => f)];
  }
  sparse(w) { w.sparse ??= read(w.path, ["config", "--type=bool", "--default=false", "core.sparseCheckout"])?.trim() === "true"; return w.sparse; }
  // Everything that differs from git in the folder of a branch: what status says, and what a flag may hide.
  loose(ref) {
    if (this.disk.has(ref)) return this.disk.get(ref);
    const w = this.worktrees.find((x) => x.ref === ref);
    let out = [];
    if (w) {
      const told = (read(w.path, ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=no"]) || "").split("\0").filter(Boolean).map((l) => l.slice(3));
      const hidden = (read(w.path, ["ls-files", "-s", "-v", "-z"]) || "").split("\0").filter((l) => /^([a-z]|S) /.test(l)).map((l) => { const i = l.indexOf("\t"); return [l.slice(i + 1), l.slice(2, i).split(" ")[1]]; });
      out = uniq([...told, ...(hidden.length ? this.edited(ref, new Map(hidden)) : [])]).filter((f) => !f.startsWith(this.taskDir));
    }
    this.disk.set(ref, out);
    return out;
  }
}

// Why a run proves nothing by itself, or null when this computer saw it test a known set of files to its end.
function weak(x) {
  if (x.ci) return "it is a note about CI, and nothing here checked it";
  if (!x.exec) return "it was typed in, and not run by test-runs.mjs";
  if (["cancelled", "interrupted", "error"].includes(x.result)) return `it was ${x.result === "error" ? "never started" : x.result}`;
  if (x.dirty) return "the files had edits that were not committed";
  if (x.steady !== true) return "files changed while it ran";
  if (x.proof !== "content") return "it did not compare the files with the commit";
  if (x.sparse) return "a sparse checkout left out some files";
  return x.tree ? null : "nothing says which files it tested";
}
const holds = (tree, blobs) => Boolean(tree) && blobs.size > 0 && [...blobs].every(([f, b]) => (tree.get(f) ?? null) === b);
const covers = (repo, x, blobs) => holds(repo.tree(x.tree), blobs);
const publicRun = (x, link) => ({ id: x.id, at: iso(x.at), started: iso(x.started), tier: x.tier || null, cmd: redact(x.cmd), cwd: x.cwd || ".", result: x.result, seconds: typeof x.seconds === "number" ? x.seconds : null, queued: x.queued || null, link, seen: !weak(x), weak: weak(x), harness: x.harness || null, who: x.who || null, branch: x.branch || null, commit: x.head || null, os: x.env?.os || null });

// What the checks say about work whose files are known. blobs: what the files are now. was: what the work made them.
function weigh(repo, linked, was, now, last) {
  const live = linked.filter(({ x }) => !repo.voids.has(runId(x))), strong = live.filter(({ x }) => !weak(x));
  const passOn = (blobs) => strong.filter(({ x }) => x.result === "pass" && covers(repo, x, blobs)).sort((a, b) => byTime(a.x, b.x)).at(-1) || null;
  const pass = passOn(now), old = pass || passOn(was);
  const closes = (p, f) => p.result === "pass" && !weak(p) && sameCheck(p, f) && p.started >= f.at && !(p.env?.os && f.env?.os && p.env.os !== f.env.os) && covers(repo, p, now);
  const reds = live.filter(({ x, link }) => isRed(x) && !x.dirty && !x.ci && covers(repo, x, now) && !live.some(({ x: p }) => closes(p, x))
    // The full test covers everybody's work. It speaks against this one only on the very files that this one left or passed on.
    && (link !== "same files" || x.tree === last || x.tree === pass?.x.tree)).sort((a, b) => byTime(a.x, b.x));
  const later = live.some(({ x, link }) => link === "same files" && isRed(x) && !x.dirty && covers(repo, x, now) && !live.some(({ x: p }) => closes(p, x)) && !reds.some((r) => r.x === x));
  const before = pass && live.filter(({ x }) => isRed(x) && x.at < pass.x.at && sameCheck(x, pass.x) && x.tree !== pass.x.tree && !covers(repo, x, was)).sort((a, b) => byTime(a.x, b.x))[0];
  return { pass, old, red: reds.at(-1) || null, later, before: before || null };
}

function judge(u, repos, project, others) {
  const why = [], missing = new Set(), risks = new Set(), runs = new Map(), commits = [], files = new Map();
  const add = (code, more = {}) => { if (!why.some((w) => w.code === code && JSON.stringify(w) === JSON.stringify({ code, ...more }))) why.push({ code, ...more }); };
  const named = (xs) => ({ n: xs.length, files: xs.slice(0, 3).join(", ") + (xs.length > 3 ? ", ..." : "") });
  const states = [], basis = [];
  let landed = null, branch = null, scope = null;

  const asked = uniq(u.proof.filter((p) => p.type === "commit" && !p.before).map((p) => p.commit)), hit = new Set();
  for (const repo of repos) {
    const mine = uniq(asked.map((c) => repo.commits.get(c)).filter(Boolean)).sort(byTime);
    for (const c of asked) if (repo.commits.get(c)) hit.add(c);
    const linked = [];
    for (const x of repo.runs) {
      const said = u.proof.find((p) => p.type === "run" && (p.run === x.id || p.run === runId(x)));
      const link = said ? (said.before ? "before" : "declared") : u.task && x.task === u.task ? "same task" : mine.length && repo.isFull(x) && repo.recent.has(x.tree) ? "same files" : null;
      if (link) linked.push({ x, link });
    }
    for (const p of u.proof) if (p.type === "run" && linked.some(({ x }) => p.run === x.id || p.run === runId(x))) hit.add(p.run);
    if (!mine.length && !linked.length) continue;
    for (const { x, link } of linked) if (link !== "same files") runs.set(x.id, publicRun(x, link));
    for (const { x, link } of linked) if (link === "declared" && weak(x)) add("run-weak", { run: x.id, why: weak(x) });
    for (const { x, link } of linked) if (link !== "same files" && ["cancelled", "interrupted"].includes(x.result) && !linked.some(({ x: y }) => sameCheck(x, y) && y.at > x.at && !weak(y))) add("unfinished", { result: x.result });

    let got, edits = [], changed = [];
    if (mine.length) {
      let was = new Map();
      for (const c of mine) for (const [f, v] of c.files) was.set(f, v.blob);
      const outside = new Map([...was].filter(([f]) => !f.startsWith(repo.taskDir)));
      if (outside.size) was = outside; // the ticks of a task file change with every step
      const last = mine.at(-1);
      // Commits that change nothing name no file. All files as they were stand for them, for no file would fit any run.
      if (!was.size) was = new Map([...(repo.tree(last.tree) || [])].filter(([f]) => !f.startsWith(repo.taskDir)));
      const on = (ref) => repo.tree(repo.refs.get(ref));
      const homes = repo.homeOf(last.commit), own = u.branch && `refs/heads/${u.branch}`;
      let ref = repo.landed(last.commit) ? repo.trunkRef.find((r) => homes.includes(r)) : homes.find((r) => r === own) || homes[0] || null;
      // A squash, a rebase or a cherry-pick makes other commits with the same files.
      const same = !repo.landed(last.commit) && repo.trunkRef.find((r) => holds(on(r), was));
      if (same) ref = same;
      const isLanded = Boolean(repo.landed(last.commit) || same);
      if (!ref && own && repo.refs.has(own)) ref = own; // rewritten, and changed on the way
      landed = landed === null ? isLanded : landed && isLanded;
      if (ref) branch ??= ref.replace(/^refs\/(heads|remotes)\//, "");
      if (!isLanded && repo.trunk) { risks.add("landing"); if (ref) add("not-landed", { trunk: repo.trunk, branch: ref.replace(/^refs\/(heads|remotes)\//, "") }); else add("nowhere"); }
      const tree = ref && on(ref), now = tree ? new Map([...was.keys()].map((f) => [f, tree.get(f) ?? null])) : was;
      changed = [...was].filter(([f, b]) => now.get(f) !== b).map(([f]) => f);
      edits = ref ? repo.edited(ref, now) : [];
      got = weigh(repo, linked, was, now, last.tree);
      for (const c of mine) {
        commits.push({ commit: c.commit, at: c.at, subject: c.subject, parent: c.parent, repo: repo.root });
        for (const [f, v] of c.files) { const e = files.get(f) || files.set(f, { path: f, plus: 0, minus: 0, status: v.status }).get(f); e.plus = v.plus == null ? null : (e.plus ?? 0) + v.plus; e.minus = v.minus == null ? null : (e.minus ?? 0) + v.minus; e.status = v.status; }
      }
      for (const { x, link } of linked) if (link === "declared" && !weak(x) && !covers(repo, x, was) && !covers(repo, x, now)) add("run-other-files", { run: x.id });
      basis.push([...was].map(([f]) => [f, now.get(f)]));
      if (got.red) states.push("FAILED");
      else if (edits.length || (changed.length && !got.pass)) { states.push(got.old ? "STALE" : "REPORTED"); if (edits.length) add("files-edited", named(edits)); else add(got.old ? "files-changed" : "changed-unchecked", named(changed)); } else states.push(got.pass ? "VERIFIED" : "REPORTED");
      if (!got.old) add("commit-only");
    } else {
      // No commit is named, so the only files that are known to be tested are all of them, as they were.
      const strong = linked.filter(({ x, link }) => !weak(x) && link !== "before" && !repo.voids.has(runId(x))).sort((a, b) => byTime(a.x, b.x));
      const latest = strong.filter(({ x }, i) => !strong.slice(i + 1).some(({ x: y }) => sameCheck(x, y)));
      const pass = latest.filter(({ x }) => x.result === "pass").at(-1) || null, red = latest.filter(({ x }) => isRed(x)).at(-1) || null;
      got = { pass, old: pass, red, later: false, before: pass && strong.find(({ x }) => isRed(x) && sameCheck(x, pass.x)) };
      if (red) states.push("FAILED");
      else if (pass) {
        const refs = [pass.x.branch && `refs/heads/${pass.x.branch}`, ...repo.trunkRef].filter((r) => r && repo.refs.has(r)), then = repo.tree(pass.x.tree);
        const alike = (r) => { const t = repo.tree(repo.refs.get(r)); return t && then && [...t, ...then].every(([f]) => f.startsWith(repo.taskDir) || t.get(f) === then.get(f)); };
        const at = refs.find(alike), dirty = at ? repo.loose(at) : [];
        basis.push([pass.x.tree]);
        if (at && !dirty.length) states.push("VERIFIED"); else { states.push("STALE"); if (dirty.length) add("files-edited", named(dirty)); else add("tree-moved"); }
      }
    }
    if (got.red) { runs.set(got.red.x.id, publicRun(got.red.x, got.red.link)); add("red", { result: got.red.x.result, cmd: redact(got.red.x.cmd) }); }
    const shown = got.pass || got.old;
    if (shown) {
      runs.set(shown.x.id, publicRun(shown.x, shown.link));
      add("pass", { cmd: redact(shown.x.cmd) });
      if (shown.link === "declared") add("pass-declared"); else if (shown.link === "same files") add("pass-full");
      if (!scope || lib.TIERS.indexOf(shown.x.tier) < lib.TIERS.indexOf(scope)) scope = shown.x.tier;
    }
    if (got.before) { runs.set(got.before.x.id, { ...publicRun(got.before.x, got.before.link), before: true }); add("red-before"); }
    if (got.later) add("full-red-later");
  }
  for (const p of u.proof) {
    if (p.type === "commit" && !hit.has(p.commit)) { const at = !p.before && others(p.commit); if (at) add("commit-elsewhere", { commit: p.commit.slice(0, 10), project: at }); else if (repos.length && !p.before) add("commit-missing", { commit: p.commit.slice(0, 10) }); }
    if (p.type === "run" && repos.length && !hit.has(p.run)) add("run-missing", { run: p.run });
    if (["ci", "review", "manual", "note", "link"].includes(p.type)) add("agent-words", { note: redact(p.note || p.url) });
  }
  if (!repos.length && project.roots?.length) add("no-repository");

  // Files that somebody can look at.
  const folders = [...repos.flatMap((r) => [r.root, ...r.worktrees.map((w) => w.path)]), ...(project.roots || []), project.home];
  const artifacts = u.proof.filter((p) => p.path).map((p) => {
    const a = { type: p.type, path: p.path, sha256: p.sha256 || null, size: p.size ?? null, before: Boolean(p.before), state: "outside", file: null };
    const full = path.isAbsolute(p.path) ? [p.path] : folders.map((f) => path.join(f, p.path)), ok = full.filter((f) => inside(f, folders)), at = ok.find((f) => fs.existsSync(f));
    if (p.outside || !ok.length) { add("artifact-outside", { path: p.path }); return a; }
    if (!at) { add("artifact-missing", { path: p.path }); return { ...a, state: "missing" }; }
    a.file = path.resolve(at);
    if (!p.sha256) { add("artifact-unproven", { path: p.path }); return { ...a, state: "unknown" }; }
    // More than one worktree may hold a file of that name. One that still is the recorded file is the one.
    const same = ok.find((f) => { try { return fileHash(f).sha256 === p.sha256; } catch { return false; } });
    if (!same) { add("artifact-changed", { path: p.path }); return { ...a, state: "changed" }; }
    return { ...a, state: "intact", file: path.resolve(same) };
  });
  basis.push(artifacts.map((a) => [a.path, a.sha256]), u.entries.map((e) => e.id));

  const seen = artifacts.filter((a) => a.state === "intact"), lost = artifacts.filter((a) => ["missing", "changed"].includes(a.state));
  let verification = states.includes("FAILED") ? "FAILED" : states.includes("STALE") ? "STALE" : states.length && states.every((s) => s === "VERIFIED") ? "VERIFIED" : u.done ? "REPORTED" : "UNVERIFIED";
  const settles = u.work ? WORK[u.work] : null, tested = verification === "VERIFIED";
  if (["REPORTED", "UNVERIFIED"].includes(verification) && lost.length && settles !== "test") verification = "STALE";
  if (verification === "REPORTED" && !why.length) add("reported-only");
  if (!u.done && verification === "UNVERIFIED") add("not-done");

  // The owner's word holds for the work as it was then.
  const key = hash(basis), last = u.decisions.at(-1) || null, current = last && last.basis === key;
  let approval = !last ? "none" : !current ? "outdated" : last.verdict === "accept" ? "accepted" : "rejected";
  if (approval === "accepted") { add("accepted", { at: last.at.slice(0, 10) }); if ((settles === "owner" || settles === "either" || (!settles && seen.length)) && ["REPORTED", "UNVERIFIED"].includes(verification)) verification = "VERIFIED"; }
  if (approval === "rejected") { add("rejected", { why: redact(last.why) }); verification = "FAILED"; }
  if (approval === "outdated") add("decision-old");
  const looks = u.done && !tested && seen.length && settles !== "test", kindAsks = u.done && ["investigation", "decision"].includes(u.work) && !tested;
  const waits = ["none", "outdated"].includes(approval) && (u.owner || looks || kindAsks);
  if (waits) { approval = approval === "outdated" ? "outdated" : "waiting"; if (u.owner) add("asked-owner"); if (looks) add("look", { paths: seen.slice(0, 3).map((a) => a.path).join(", ") }); else if (kindAsks) add("owner-settles"); }
  const status = ["FAILED", "STALE"].includes(verification) || !waits ? verification : "PENDING OWNER REVIEW";

  if (u.done && !tested && verification !== "VERIFIED" && settles !== "owner") missing.add("test");
  if (!commits.length && ["bug", "feature", "ui", "docs"].includes(u.work)) missing.add("commit");
  if (u.work === "bug" && !why.some((w) => w.code === "red-before") && !u.proof.some((p) => p.before)) missing.add("before");
  if (u.work === "ui" && !artifacts.some((a) => a.type === "screenshot")) missing.add("picture");
  if (settles === "owner" && u.done && !artifacts.length && !u.proof.some((p) => p.url)) missing.add("result");
  if (!u.work && u.done) missing.add("kind");
  if (waits) missing.add("owner");
  if (risks.has("landing")) missing.add("landing");
  if (tested && scope === "focused") missing.add("wider");
  return { status, verification, approval, basis: key, scope: tested ? scope : null, why, missing: [...missing], commits: commits.sort(byTime), files: [...files.values()].sort((a, b) => a.path.localeCompare(b.path)), runs: [...runs.values()].sort(byTime), artifacts, landed, branch: branch || u.branch };
}

const SHA_IN_TEXT = /(?<![\w./#-])(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{7,64}(?![\w-])/g, FILE_IN_TEXT = /(?<![\w/])[\w.-]+(?:[\\/][\w.-]+)*\.(?:png|jpe?g|webp|gif|pdf|md|docx?|xlsx?|html?|csv|zip|pptx?)\b/gi;
// Evidence of an entry. Before entries kept typed pieces, there were only words, and those are read again here.
function proofOf(e, cwd) {
  if (Array.isArray(e.proof)) return e.proof.filter((p) => p && typeof p.type === "string").map((p) => ({ ...p }));
  return (Array.isArray(e.evidence) ? e.evidence : []).filter((x) => typeof x === "string" && x.trim()).map((x) => {
    if (cwd) { const { sha256, size, ...p } = pointer(x, cwd); return p; } // the file of today is no proof of the file of then
    return /^[0-9a-f]{7,64}$/i.test(x) ? { type: "commit", commit: x.toLowerCase() } : { type: "note", note: redact(x) };
  });
}

// Everything about one project. others tells which other project has a commit.
export function inspect(project, env = process.env, others = () => null) {
  const p = { ...project, home: lib.homeDir(env) }, log = entriesOf(project, env), kept = readEvidence(project, env);
  const repos = [], seen = new Set();
  for (const root of project.roots || []) {
    if (!fs.existsSync(root)) continue;
    const { common } = lib.roots(root);
    if (common && !seen.has(lib.norm(common))) { seen.add(lib.norm(common)); repos.push(new Repo(root, project)); }
  }
  const units = new Map(), notes = [];
  const unit = (key, more) => units.get(key) || units.set(key, { key, task: null, title: "", work: null, owner: false, done: false, blocked: false, branch: null, entries: [], proof: [], decisions: [], ...more }).get(key);
  for (const r of repos) for (const t of taskRows(r.root, lib.docsMap(project).task)) {
    const u = unit(`task:${t.name}`, { task: t.name });
    Object.assign(u, { goal: redact(t.goal.replace(/\\\|/g, "|")), title: redact(t.goal), ticket: t.ticket, file: t.file, state: t.status, done: t.status === "done", blocked: t.status === "blocked" });
  }
  const cwd = repos[0]?.root;
  for (const e of log.rows.sort((a, b) => new Date(a.ts) - new Date(b.ts))) {
    const proof = proofOf(e, cwd), alone = e.kind === "done" || e.kind === "blocked" || e.work || e.owner || proof.length;
    const row = { id: e.id, at: iso(e.ts), kind: String(e.kind), text: redact(e.text), harness: e.harness || null, session: e.session || null, rev: e.rev || null, branch: e.branch || null, evidence: proof.length };
    if (!e.task && !alone) { notes.push(row); continue; }
    const u = unit(e.task ? `task:${e.task}` : e.id, { task: e.task || null });
    u.entries.push(row);
    u.proof.push(...proof);
    if (!u.goal) u.title = row.text;
    if (e.work && Object.hasOwn(WORK, e.work)) u.work = e.work;
    if (e.owner) u.owner = true;
    if (e.ticket && e.ticket !== lib.NO_TICKET) u.ticket = e.ticket;
    if (e.branch && e.branch !== "HEAD") u.branch = e.branch;
    // The task file says how the task stands. Without one, the newest entry does.
    if (!u.file) { if (e.kind === "done") { u.done = true; u.blocked = false; } else if (e.kind === "blocked") u.blocked = true; else if (e.kind === "start") { u.done = false; u.blocked = false; } }
    else if (e.kind === "done") u.done = true;
    if (e.kind === "start" && u.wasDone) u.reopened = true;
    if (e.kind === "done") u.wasDone = true;
  }
  const byEntry = new Map([...units.values()].flatMap((u) => [[u.key, u], ...u.entries.map((e) => [e.id, u])]));
  let orphans = 0;
  for (const x of kept.rows) {
    const u = byEntry.get(x.for);
    if (!u) { orphans++; continue; }
    if (x.type === "approval") u.decisions.push(x); else u.proof.push({ ...x });
  }
  const hexes = [...units.values()].flatMap((u) => u.proof.filter((q) => q.type === "commit" && typeof q.commit === "string").map((q) => q.commit));
  const inText = new Map([...units.values()].flatMap((u) => u.entries.map((e) => [e.id, uniq(e.text.match(SHA_IN_TEXT) || [])])));
  for (const r of repos) r.load([...hexes, ...[...inText.values()].flat()]);

  const works = [...units.values()].map((u) => {
    const j = judge(u, repos, p, others), times = [...u.entries.map((e) => e.at), ...j.runs.map((r) => r.at), ...j.commits.map((c) => c.at)].filter(Boolean).sort();
    // A guess is shown to a person and counts for nothing.
    const guesses = [];
    for (const e of u.entries) for (const h of inText.get(e.id)) { const c = repos.map((r) => r.commits.get(h)).find(Boolean); if (c && j.commits.some((x) => x.commit === c.commit)) continue; guesses.push(c ? { type: "commit", commit: c.commit, subject: c.subject, from: "text" } : { type: "commit", commit: h, found: repos.length ? false : null, from: "text" }); }
    if (u.branch && !u.proof.some((q) => q.type === "run")) for (const r of repos) if (u.branch !== r.trunk) for (const x of r.runs.filter((x) => x.branch === u.branch && !x.task && !j.runs.some((y) => y.id === x.id)).slice(-3)) guesses.push({ type: "run", run: x.id, result: x.result, cmd: redact(x.cmd), from: "branch" });
    const start = u.entries.find((e) => e.kind === "start"), end = u.entries.filter((e) => e.kind === "done").at(-1);
    const line = [
      ...u.entries.map((e) => ({ at: e.at, what: "entry", kind: e.kind, text: e.text, by: e.harness })), ...j.commits.map((c) => ({ at: c.at, what: "commit", text: c.subject, ref: c.commit })),
      ...j.runs.map((r) => ({ at: r.at, what: "run", kind: r.result, text: r.cmd, ref: r.id, by: r.harness })), ...u.decisions.map((d) => ({ at: iso(d.at), what: "decision", kind: d.verdict, text: redact(d.why || ""), by: "owner" })),
      ...kept.rows.filter((x) => x.type !== "approval" && byEntry.get(x.for) === u).map((x) => ({ at: iso(x.at), what: "evidence", kind: x.type, text: redact(x.path || x.url || x.note || x.commit || x.run || "") })),
      ...repos.flatMap((r) => r.shared.filter((s) => (u.task && s.task === u.task) || j.runs.some((x) => x.id === s.of && x.link !== "same files")).map((s) => ({ at: iso(s.at), what: "shared", kind: s.gave, ref: s.of, text: "", by: s.harness || null }))),
    ].filter((x) => x.at).sort(byTime);
    return {
      id: `${lib.slug(project.group)}/${lib.slug(project.name)}/${u.key}`, for: u.task && !u.entries.length ? u.key : u.entries.at(-1)?.id || u.key, project: project.name, group: project.group, task: u.task, title: u.title, goal: u.goal || null, ticket: u.ticket && u.ticket !== lib.NO_TICKET ? u.ticket : null, file: u.file || null, work: u.work,
      stage: u.done ? "done" : u.blocked ? "blocked" : u.state === "open" ? "open" : u.state === "unknown" && !u.entries.length ? "unknown" : "active", reopened: Boolean(u.reopened), ...j,
      harnesses: uniq([...u.entries.map((e) => e.harness), ...j.runs.filter((r) => r.link !== "same files").map((r) => r.harness)].filter(Boolean)), sessions: uniq(u.entries.map((e) => e.session).filter(Boolean)).length, revs: uniq(u.entries.map((e) => e.rev).filter(Boolean)),
      started: start?.at || null, ended: end?.at || null, minutes: start && end && end.at > start.at ? Math.round((new Date(end.at) - new Date(start.at)) / 60000) : null, updated: times.at(-1) || null,
      entries: u.entries, said: u.proof.map(({ sha256, size, basis, ...q }) => ({ ...q, ...(q.note && { note: redact(q.note) }), by: q.source === "operator" ? "owner" : "agent" })), guesses, timeline: line, again: againOf(j),
    };
  });
  return { works, notes, repos, bad: log.bad + kept.bad, twice: log.twice, orphans };
}

// What a person can type to check it again. It is text for the owner to read and copy, and nothing here runs it.
const q = (s) => `"${String(s).replace(/\\/g, "/")}"`;
function againOf(j) {
  const out = [], c = j.commits.at(-1), r = j.runs.filter((x) => x.seen && !x.before).at(-1);
  if (c) out.push({ what: "diff", line: `git -C ${q(c.repo)} show --stat ${c.commit}` });
  if (r) out.push({ what: "test", line: `${TEST_RUNS} run --tier ${r.tier} --dir ${q(c?.repo || ".")} -- ${r.cmd}`, note: r.cwd !== "." ? r.cwd : null });
  return out;
}

// All projects, with the work that needs the owner first. The page, --json and the text all come from this.
export function survey(o = {}, env = process.env) {
  const reg = lib.readRegistry(env), cwd = path.resolve(o.dir || process.cwd()), one = !o.all && !o.project && !o.group;
  const all = [...Object.entries(reg.projects).map(([name, r]) => ({ name, group: "ungrouped", ...r })), ...loose(reg, env).map((p) => ({ ...p, roots: p.root ? [p.root] : [] }))];
  const here = one && (lib.findProject(cwd, env) || all.find((p) => p.root && lib.norm(p.root) === lib.norm(lib.roots(cwd).idRoot)));
  const picked = all.filter((p) => (one ? here && p.name === here.name && p.group === (here.group || "ungrouped") : (!o.project || p.name === o.project) && (!o.group || p.group === o.group)));
  const homes = all.flatMap((p) => (p.roots || []).filter((r) => fs.existsSync(r)).map((r) => [p.name, r]));
  const projects = picked.map((p) => {
    const others = (commit) => homes.find(([name, root]) => name !== p.name && !(p.roots || []).some((r) => lib.norm(r) === lib.norm(root)) && read(root, ["cat-file", "-e", `${commit}^{commit}`]) !== null)?.[0] || null;
    const { works, notes, repos, bad, twice, orphans } = inspect(p, env, others);
    return { name: p.name, group: p.group, mode: p.mode || "ask", recorded: !p.loose, found: Boolean(repos.length), hasFolder: Boolean(p.roots?.length), works, notes, bad, twice, orphans, repos };
  });
  return { at: new Date().toISOString(), projects };
}

// Where the evidence of each entry is, or why there is none. It proposes and never writes.
export function audit(o, env = process.env) {
  const s = survey(o, env), causes = {};
  const rows = s.projects.flatMap((p) => p.works.flatMap((w) => w.entries.map((e) => {
    const g = w.guesses.filter((x) => x.from === "text" && e.text.includes((x.commit || "").slice(0, 7))), real = g.filter((x) => x.subject), names = uniq(e.text.match(FILE_IN_TEXT) || []);
    const proven = w.why.filter((x) => ["commit-missing", "commit-elsewhere", "run-missing", "artifact-missing", "artifact-changed"].includes(x.code));
    const cause = e.evidence ? (proven.length ? "linked, and part of it does not hold" : "linked") : real.length ? "a commit in the text, and git has it" : g.length ? "a commit in the text, and git does not have it" : w.guesses.some((x) => x.from === "branch") ? "test runs on the same branch, not linked" : names.length ? "a file name in the text" : e.kind === "done" ? "never sent" : "none needed";
    causes[cause] = (causes[cause] || 0) + 1;
    return { project: p.name, id: e.id, at: e.at, kind: e.kind, status: w.status, cause, candidates: [...real.map((x) => ({ type: "commit", commit: x.commit, subject: x.subject })), ...w.guesses.filter((x) => x.from === "branch").map((x) => ({ type: "run", run: x.run, result: x.result })), ...names.map((n) => ({ type: "file", name: n }))], text: e.text };
  })));
  const count = Object.fromEntries(s.projects.map((p) => [p.name, { entries: p.works.reduce((n, w) => n + w.entries.length, 0) + p.notes.length, withEvidence: p.works.reduce((n, w) => n + w.entries.filter((e) => e.evidence).length, 0), runs: p.repos.reduce((n, r) => n + r.runs.length, 0), damaged: p.bad, twice: p.twice }]));
  return { at: s.at, wrote: "nothing", projects: count, causes, rows };
}

const words = (w) => [`${w.status.padEnd(20)} ${w.project}  ${w.task || w.for}  ${w.title.length > 100 ? `${w.title.slice(0, 100)}...` : w.title}`, ...w.why.map((x) => `    ${say(x)}`), ...(w.missing.length ? [`    not shown yet: ${w.missing.map((m) => MISSING[m][0]).join("; ")}`] : [])];

if (lib.isMain(import.meta.url)) {
  const { command, o } = lib.readArgs(process.argv.slice(2), {
    usage: `Usage: evidence.mjs status [--project <p> | --group <g> | --all] [--task <name>] [--status <word>] [--json]
       evidence.mjs audit [--project <p> | --group <g> | --all] [--dry-run] [--json]
       evidence.mjs add --for <entry id | task:name> --evidence <pointer>...
       evidence.mjs accept --for <entry id | task:name> [--why <words>]
       evidence.mjs reject --for <entry id | task:name> --why <words>
status says what is proven now, and why. audit says where the evidence of old entries is. Neither writes anything.
add links evidence to an entry that is there. A pointer is a commit, the id of a test run, a file in the project, or an address.
accept and reject are for the owner alone, in a terminal of their own.`,
    options: { project: "value", group: "value", all: "flag", task: "value", status: ["failed", "stale", "pending", "reported", "unverified", "verified"], json: "flag", "dry-run": "flag", for: "value", evidence: "many", why: "value" },
    commands: { status: "project group all task status json", audit: "project group all dry-run json", add: "for evidence", accept: "for why", reject: "for why" }, fallback: "status",
    oneOf: [["project", "group", "all"]],
  });
  const cwd = path.resolve(o.dir || process.cwd());
  if (command === "status") {
    const s = survey(o), want = o.status && STATUSES.find((x) => x.toLowerCase().startsWith(o.status));
    const works = s.projects.flatMap((p) => p.works).filter((w) => (!o.task || w.task === o.task) && (!want || w.status === want)).sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || String(b.updated).localeCompare(String(a.updated)));
    if (o.json) console.log(JSON.stringify({ at: s.at, works: works.map((w) => ({ ...w, why: w.why.map((x) => ({ ...x, text: say(x) })) })) }, null, 2));
    else {
      if (!s.projects.length) console.log("No recorded project matches. Run the setup-project skill, or pass --all.");
      console.log(works.length ? works.flatMap(words).join("\n") : "No work is logged here yet.");
      console.log(`\n${STATUSES.map((x) => `${works.filter((w) => w.status === x).length} ${x.toLowerCase()}`).join(", ")}`);
      const bad = s.projects.reduce((n, p) => n + p.bad, 0);
      if (bad) console.log(`${bad} lines cannot be read and were left out.`);
    }
  } else if (command === "audit") {
    const a = audit(o);
    if (o.json) { console.log(JSON.stringify(a, null, 2)); process.exit(0); }
    console.log(`# Evidence of the logged work. Nothing was written.`);
    for (const [name, c] of Object.entries(a.projects)) console.log(`${name}: ${c.entries} entries, ${c.withEvidence} with evidence, ${c.runs} recorded test runs${c.damaged ? `, ${c.damaged} lines that cannot be read` : ""}`);
    console.log("");
    for (const [cause, n] of Object.entries(a.causes).sort((x, y) => y[1] - x[1])) console.log(`${String(n).padStart(5)}  ${cause}`);
    const open = a.rows.filter((r) => r.candidates.length);
    if (open.length) console.log(`\nFor a person to look at. None of these counts as evidence until somebody links it:`);
    for (const r of open) console.log(`  ${r.project}  ${r.id}  ${r.candidates.map((c) => (c.type === "commit" ? `commit ${c.commit.slice(0, 10)} "${c.subject}"` : c.type === "run" ? `run ${c.run} ${c.result}` : `file ${c.name}`)).join(", ")}`);
  } else {
    const project = lib.findProject(cwd) || loose(lib.readRegistry()).filter((p) => p.root && lib.norm(p.root) === lib.norm(lib.roots(cwd).idRoot)).map((p) => ({ ...p, roots: [p.root] }))[0] || lib.fail("Nothing is logged for this folder, and it is no recorded project. Run it in the project, or pass --dir.");
    if (!o.for) lib.misuse(`${command} needs --for: the id that worklog.mjs add printed, or task:<name>. Nothing was done.`);
    if (command === "add" && !o.evidence?.length) lib.misuse("add needs --evidence. Nothing was done.");
    if (command === "reject" && !o.why?.trim()) lib.misuse("reject needs --why. Nothing was done.");
    const work = inspect(project).works.find((w) => w.for === o.for || (w.task && o.for === `task:${w.task}`) || w.entries.some((e) => e.id === o.for)) || lib.fail(`There is no work ${o.for} in ${project.name}. evidence.mjs status lists it. Nothing was done.`);
    const file = evidenceFile(project), target = work.task ? `task:${work.task}` : work.for;
    if (command === "add") {
      const have = new Set(readEvidence(project).rows.map((x) => x.id));
      let bad = 0;
      for (const given of o.evidence) {
        const p = pointer(given, cwd), row = { id: `p${hash(target, p)}`, at: new Date().toISOString(), for: target, source: "agent", ...p };
        if (p.found === false) { console.log(`not added: ${given} is no ${p.path ? "file" : "commit or run"} here.`); bad++; } else if (have.has(row.id)) console.log(`already there: ${row.id}`);
        else { append(file, row); have.add(row.id); console.log(`added ${p.type} ${p.commit || p.run || p.path || p.url || p.note} as ${row.id}`); }
      }
      const after = inspect(project).works.find((w) => w.for === work.for || (w.task && w.task === work.task));
      console.log(words(after).join("\n"));
      process.exit(bad ? 1 : 0);
    }
    // An agent's shell has no terminal, and says whose shell it is. This keeps an honest agent from deciding for the owner.
    const agent = ["CLAUDECODE", "CODEX_SANDBOX", "CODEX_THREAD_ID", "CURSOR_AGENT", "GEMINI_CLI", "OPENCODE"].some((k) => process.env[k]);
    const self = `node "${process.argv[1].replace(/\\/g, "/")}" ${command} --for ${target} --dir "${cwd.replace(/\\/g, "/")}"${o.why ? ` --why "${o.why.replace(/["`$]/g, "'").replace(/\s+/g, " ")}"` : ""}`;
    if (agent || !process.stdin.isTTY || !process.stdout.isTTY) lib.fail(`Only the owner decides this. Nothing was recorded. Give them this line, to run in a terminal of their own:\n  ${self}`);
    console.log(`${words(work).join("\n")}\n\nType ${command} to ${command} this work as it is now:`);
    const typed = Buffer.alloc(100);
    if (typed.toString("utf8", 0, fs.readSync(0, typed)).trim() !== command) lib.fail("Not confirmed. Nothing was recorded.");
    const row = { at: new Date().toISOString(), for: target, type: "approval", source: "operator", verdict: command, basis: work.basis, ...(o.why && { why: redact(o.why.trim()) }) };
    append(file, { id: `a${hash(row)}`, ...row });
    console.log(`recorded: ${command}`);
  }
}
