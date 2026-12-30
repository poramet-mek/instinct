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
import { changesNow, compareNow, indexOf, LOOK, look } from "./input.mjs";
import * as lib from "./lib.mjs";
import { isRed, lostWords, mends, runId, sameCheck, TEST_RUNS } from "./policy.mjs";
import { evidenceFile, fileHash, inside, pointer, readEvidence, WORK } from "./proof.mjs";
import { append, inOrder, lostAfter, readLog, runsFile } from "./run-log.mjs";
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
  "full-red-later": ["The full test of the project or this same check failed later, with other files changed as well. It may be another change.", "ชุดเต็มหรือการตรวจเดียวกันนี้ล้มในภายหลัง หลังจากไฟล์อื่นเปลี่ยนไปด้วย อาจมาจากงานอื่น"],
  "files-changed": ["{n} files of this work changed after the check: {files}", "ไฟล์ของงานนี้เปลี่ยนหลังการตรวจ {n} ไฟล์: {files}"],
  "files-edited": ["{n} files of this work have edits that are not committed: {files}", "ไฟล์ของงานนี้มีการแก้ที่ยังไม่ commit {n} ไฟล์: {files}"],
  "files-gone": ["{n} files of this work are not in the folder any more: {files}", "ไฟล์ของงานนี้หายไปจากโฟลเดอร์ {n} ไฟล์: {files}"],
  "files-back": ["{n} files that this work removed are there again: {files}", "ไฟล์ที่งานนี้ลบไปแล้วกลับมาอีก {n} ไฟล์: {files}"],
  "files-type": ["{n} files of this work are no longer the same kind of thing. A folder or a link stands in their place, or the other way round: {files}", "ไฟล์ของงานนี้เปลี่ยนชนิดไป {n} ไฟล์ เช่น กลายเป็นโฟลเดอร์หรือ link หรือกลับกัน: {files}"],
  "files-mode": ["{n} files of this work can be started as a program now and could not before, or the other way round: {files}", "ไฟล์ของงานนี้เปลี่ยนสิทธิ์การสั่งรัน {n} ไฟล์: {files}"],
  "files-new": ["The work names no commit, and {n} files that are in no commit came after the check: {files}", "งานนี้ไม่ได้ระบุ commit และมีไฟล์ใหม่ที่ยังไม่ commit {n} ไฟล์หลังการตรวจ: {files}"],
  "files-unread": ["The check passed, but nothing proves that the files are still the ones it saw: {why}", "การตรวจเคยผ่าน แต่พิสูจน์ไม่ได้ว่าไฟล์ยังเป็นชุดเดิม: {why}"],
  "runs-damaged": ["The check passed, but {where}. Run the check again.", "การตรวจเคยผ่าน แต่บันทึก test หลังจากนั้นมีส่วนที่อ่านไม่ได้ ({where}) ซึ่งอาจเป็นผลล้มที่ใหม่กว่า ให้รันการตรวจอีกครั้ง ไม่ต้องแก้บันทึก"],
  "partly": ["Part of what the agent named is not here, so the work as a whole is not proven.", "บางส่วนที่ agent อ้างไม่อยู่ที่นี่ จึงยังพิสูจน์งานทั้งก้อนไม่ได้"],
  "before-only": ["Run {run} was given as the state before the work. It does not show that the work is right.", "การรัน {run} ถูกระบุว่าเป็นผลก่อนแก้ จึงไม่ยืนยันว่างานหลังแก้ถูกต้อง"],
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
  "decision-damaged": ["A line after the owner's decision cannot be read, and it may be a newer decision. The owner decides again.", "หลังคำตัดสินของเจ้าของมีบรรทัดที่อ่านไม่ได้ ซึ่งอาจเป็นคำตัดสินที่ใหม่กว่า ให้เจ้าของตัดสินอีกครั้ง"],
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
  try { return execFileSync("git", [...LOOK, ...args], { cwd, input, encoding: "utf8", windowsHide: true, stdio: ["pipe", "pipe", "ignore"], maxBuffer: 1 << 29, env: { ...process.env, LC_ALL: "C" } }); } catch { return null; }
};
// Git writes a name with a control character, a quote or a backslash as a word of C.
const C = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13 };
const unquote = (p) => (p[0] === '"' ? p.slice(1, -1).replace(/\\([0-3][0-7]{2}|.)/g, (_, x) => (/^\d/.test(x) ? String.fromCharCode(parseInt(x, 8)) : x in C ? String.fromCharCode(C[x]) : x)) : p);
// A file as git has it: whether it is a plain file, a program, a link or another repository, and its content.
const state = (mode, oid) => `${mode === "100664" ? "100644" : mode} ${oid}`, LINK = "120000 ";

// One repository, asked as few times as possible: each question goes to git once, for all the work together.
class Repo {
  constructor(root, project) {
    const r = lib.roots(root);
    Object.assign(this, { root: r.workRoot, common: r.common, commits: new Map(), trees: new Map(), homes: new Map(), blind: null });
    this.taskDir = `${lib.docsMap(project).task.replace(/\\/g, "/").replace(/\/+$/, "")}/`;
    this.full = project.tests?.full || null;
    this.trunk = lib.trunkOf(root, project);
    const refs = this.must(["for-each-ref", "--format=%(refname)%09%(objectname)%09%(tree)", "refs/heads", "refs/remotes/origin"]).split("\n").filter(Boolean).map((l) => l.split("\t"));
    this.refs = new Map(refs.map(([ref, commit]) => [ref, commit]));
    this.heads = new Map(refs.map(([, commit, tree]) => [commit, tree]));
    this.trunkRef = [`refs/heads/${this.trunk}`, `refs/remotes/origin/${this.trunk}`].filter((x) => this.refs.has(x));
    this.worktrees = this.must(["worktree", "list", "--porcelain"]).split("\n\n").map((b) => ({ path: b.match(/^worktree (.+)$/m)?.[1], head: b.match(/^HEAD (.+)$/m)?.[1], ref: b.match(/^branch (.+)$/m)?.[1] || null, gone: /^prunable/m.test(b), bare: /^bare$/m.test(b), known: new Map() })).filter((w) => w.path && !w.bare && !(w.gone && !fs.existsSync(w.path)));
    this.log = readLog(runsFile(r.common));
    const { rows } = this.log;
    this.gaps = this.log.damage.length;
    this.voids = new Set(rows.filter((x) => x.kind === "void").map((x) => x.voids));
    this.shared = rows.filter((x) => x.kind === "shared");
    this.cleanups = rows.filter((x) => x.kind === "cleanup");
    this.runs = rows.filter((x) => !x.kind && x.result && x.at).map((x) => ({ ...x, id: x.exec || runId(x) }));
    this.passes = this.runs.filter((x) => x.result === "pass" && !weak(x) && !(this.voids.size && this.voids.has(runId(x))));
    this.reds = this.runs.filter(against);
    const fullTrees = uniq(this.runs.filter((x) => this.isFull(x) && x.tree).map((x) => x.tree).reverse());
    this.recent = new Set(fullTrees.slice(0, MAX_FULL));
  }
  // For a question that git always answers in a sound repository. No answer is not the answer "nothing".
  must(args, input) { const out = read(this.root, args, input); if (out === null) this.blind = `git ${args[0]} gave no answer`; return out || ""; }
  isFull(x) { return x.tier === "full" && Boolean(this.full) && x.cmd === this.full && (x.cwd ?? ".") === "."; }
  // What each of these names is as a commit, and what it changed against its first parent.
  load(names) {
    const todo = uniq(names).filter((n) => /^[0-9a-f]{7,64}$/.test(n) && !this.commits.has(n));
    if (!todo.length) return;
    const found = this.must(["cat-file", "--batch-check=%(objectname) %(objecttype)"], `${todo.map((n) => `${n}^{commit}`).join("\n")}\n`).split("\n");
    const full = new Map(todo.map((n, i) => [n, /^[0-9a-f]+ commit$/.test(found[i] || "") ? found[i].split(" ")[0] : null]));
    const real = uniq([...full.values()].filter(Boolean)), out = real.length ? this.must(["log", "--no-walk=unsorted", "--stdin", "--root", "--diff-merges=first-parent", "--no-show-signature", "--raw", "--numstat", "--no-abbrev", "--no-renames", `--format=%x01%H${US}%T${US}%P${US}%cI${US}%s`], `${real.join("\n")}\n`) : "";
    const by = new Map();
    for (const block of out.split("\x01").slice(1)) {
      const [head, ...rest] = block.split("\n"), [commit, tree, parents, at, subject] = head.split(US), files = new Map();
      for (const l of rest) {
        const raw = l.match(/^:\d+ (\d+) [0-9a-f]+ ([0-9a-f]+) (\w)\d*\t(.+)$/), num = l.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
        if (raw) files.set(unquote(raw[4]), { blob: /^0+$/.test(raw[1]) ? null : state(raw[1], raw[2]), status: raw[3] });
        else if (num && files.has(unquote(num[3]))) Object.assign(files.get(unquote(num[3])), { plus: num[1] === "-" ? null : Number(num[1]), minus: num[2] === "-" ? null : Number(num[2]) });
      }
      by.set(commit, { commit, tree, parent: parents.split(" ")[0] || null, at: iso(at), subject: redact(subject), files });
    }
    if (by.size < real.length) this.blind = "git log left out a commit";
    for (const [n, c] of full) this.commits.set(n, c ? by.get(c) || null : null);
  }
  // path -> kind and blob for a tree or a commit, or null when the repository no longer has it. Git that says nothing did not say "empty".
  tree(oid) {
    if (!oid) return null;
    if (!this.trees.has(oid)) {
      const out = read(this.root, ["ls-tree", "-r", "-z", oid]);
      this.trees.set(oid, !out ? null : new Map(out.split("\0").filter(Boolean).map((l) => { const i = l.indexOf("\t"); const [mode, , blob] = l.slice(0, i).split(" "); return [l.slice(i + 1), state(mode, blob)]; })));
    }
    return this.trees.get(oid);
  }
  landed(commit) {
    this.onTrunk ??= new Set(this.trunkRef.length ? this.must(["rev-list", ...this.trunkRef]).split("\n") : []);
    return this.onTrunk.has(commit);
  }
  // Where a commit is now: the branch it is on. A branch that holds it is no proof of what else that branch holds.
  homeOf(commit) {
    if (!this.homes.has(commit)) this.homes.set(commit, this.must(["for-each-ref", "--sort=-committerdate", "--contains", commit, "--format=%(refname)", "refs/heads", "refs/remotes/origin"]).split("\n").filter((x) => x && !x.endsWith("/HEAD")));
    return this.homes.get(commit);
  }
  // Where the files of a branch are on the disk, or those of a commit that is on no branch.
  at(ref) { return { tree: this.refs.get(ref), folders: this.worktrees.filter((w) => w.ref === ref) }; }
  detached(commit) {
    const free = this.worktrees.filter((x) => !x.ref && x.head), w = commit && (free.find((x) => x.head.startsWith(commit)) || free.find((x) => read(this.root, ["merge-base", "--is-ancestor", commit, x.head]) !== null));
    return w ? { tree: w.head, folders: [w] } : null;
  }
  // The files that these links lead to. Work that is a link is only as good as the file behind it.
  behind(files, oid) {
    const tree = this.tree(oid), out = new Map(), todo = [...files].filter(([, b]) => b?.startsWith(LINK)), done = new Set();
    for (let e; tree && (e = todo.pop());) {
      if (done.has(e[0])) continue;
      done.add(e[0]);
      const to = path.posix.join(path.posix.dirname(e[0]), read(this.root, ["cat-file", "blob", e[1].slice(LINK.length)]) || "");
      for (const [f, b] of tree) if ((f === to || f.startsWith(`${to}/`)) && !files.has(f)) { out.set(f, b); if (b.startsWith(LINK)) todo.push([f, b]); }
    }
    return out;
  }
  // Which of these files are not on the disk as git has them, and how, by their kind and content: { off } or { unread }.
  // No answer of status is asked, because a flag can hide an edit from it.
  edited(place, files) {
    const off = [];
    for (const w of place.folders) {
      if (!this.open(w)) return { unread: `the folder ${w.path} could not be read` };
      const todo = [];
      for (const [file, b] of files) {
        if (w.known.has(`${file}\0${b}`)) continue;
        if (b === null) { const x = this.back(w, place, file); if (x.unread) return x; w.known.set(`${file}\0${b}`, x.how); } else { const [mode, oid] = b.split(" "); todo.push({ file, mode, oid, tag: w.tags.get(file) || "" }); }
      }
      if (todo.length) {
        const x = compareNow(w.path, w.gitDir, todo), how = new Map(x.differ?.map((d) => [d.file, d.how]));
        if (x.unread) return x;
        // Left out on purpose is only what a sparse checkout leaves out. The flag alone hides a file that somebody deleted.
        const left = new Set(this.sparse(w) ? [] : x.left);
        for (const e of todo) {
          const h = how.get(e.file) || (left.has(e.file) && e.mode !== "160000" ? "gone" : null);
          const lost = !h && e.mode === "120000" && !x.left.includes(e.file) && this.lost(w, place, e.file, e.oid);
          if (lost) return { unread: lost };
          w.known.set(`${e.file}\0${e.mode} ${e.oid}`, h);
        }
      }
      for (const [file, b] of files) { const how = w.known.get(`${file}\0${b}`); if (how) off.push({ file, how }); }
    }
    return { off };
  }
  // Why nothing can be said about what a link shows, or null. A file of git that is behind it is compared by itself.
  lost(w, place, file, oid) {
    const at = path.join(w.path, file);
    if (!fs.lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink()) return null;
    if (/^[\\/]{2}/.test(fs.readlinkSync(at))) return `the link ${file} leads to another computer`;
    return fs.existsSync(at) || this.behind(new Map([[file, `${LINK}${oid}`]]), place.tree).size ? null : `the link ${file} leads nowhere`;
  }
  open(w) {
    if (w.tags === undefined) {
      const dir = read(w.path, ["rev-parse", "--absolute-git-dir"]), index = dir && read(w.path, ["ls-files", "-s", "-v", "-z"]);
      Object.assign(w, { gitDir: dir?.trim(), tags: index === null ? null : new Map(indexOf(index).map((e) => [e.file, e.tag])) });
    }
    return w.tags;
  }
  // Whether something is at the place of a file that git does not have there.
  back(w, place, file) {
    const x = look(w.path, file), tree = this.tree(place.tree) || new Map();
    if (x.is === "unread") return { unread: `${file} could not be read (${x.code})` };
    if (["gone", "beyond"].includes(x.is)) return { how: null };
    if (x.is === "dir" && [...tree.keys()].some((f) => f.startsWith(`${file}/`))) return { how: null };
    // Renamed in its capital letters only, on a disk that takes both names for one.
    const id = (f) => { const s = fs.lstatSync(path.join(w.path, f), { bigint: true, throwIfNoEntry: false }); return s && `${s.dev} ${s.ino}`; }, low = file.toLowerCase();
    return { how: [...tree.keys()].some((f) => f.toLowerCase() === low && id(f) === id(file)) ? null : "back" };
  }
  sparse(w) { w.sparse ??= read(w.path, ["config", "--type=bool", "--default=false", "core.sparseCheckout"])?.trim() === "true"; return w.sparse; }
  // Everything that differs from git in the folders of a branch, whatever a flag hides.
  loose(place) {
    const off = [];
    for (const w of place.folders) {
      w.all ??= fs.existsSync(w.path) ? changesNow(w.path) : { unread: `the folder ${w.path} could not be read` };
      if (w.all.unread) return w.all;
      for (const [f, b] of this.tree(place.tree) || []) { const lost = b.startsWith(LINK) && !w.all.changed.some((x) => x.file === f) && this.lost(w, place, f, b.slice(LINK.length)); if (lost) return { unread: lost }; }
      off.push(...w.all.changed, ...(this.sparse(w) ? [] : w.all.left.filter((f) => this.open(w)?.has(f) && !this.tree(place.tree)?.get(f)?.startsWith("160000")).map((file) => ({ file, how: "gone" }))));
    }
    return { off: off.filter((x) => !x.file.startsWith(this.taskDir)) };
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
// Whether a run can speak against work. It need not be steady for that.
const against = (x) => isRed(x) && !x.dirty && !x.ci;
const holds = (tree, blobs) => Boolean(tree) && blobs.size > 0 && [...blobs].every(([f, b]) => (tree.get(f) ?? null) === b);
const covers = (repo, tree, blobs) => holds(repo.tree(tree), blobs);
const publicRun = (x, link) => ({ id: x.id, at: iso(x.at), started: iso(x.started), tier: x.tier || null, cmd: redact(x.cmd), cwd: x.cwd || ".", result: x.result, seconds: typeof x.seconds === "number" ? x.seconds : null, queued: x.queued || null, link, ...(link === "before" && { before: true }), seen: !weak(x), weak: weak(x), harness: x.harness || null, who: x.who || null, branch: x.branch || null, commit: x.head || null, os: x.env?.os || null });

// What the checks say about work. held: whether the files of a tree are the ones that count. same: whether a tree is one that
// the work itself left or passed on. A check that nobody tied to this work speaks against it only there, because it may have
// failed for the work of somebody else.
//
// A run that was given as the state before the work never speaks for it, whatever it says and however it was found. It can
// still speak against it: "before" says what a run is meant to show, and takes no failure back. A failure of this
// work ends only by a pass of the same check that belongs to it as well and began after it. One of somebody else ends as it
// does for policy, by any such pass on the same files.
// head: the files of the branch now. The same check failing there, with something else changed as well, is told and not judged.
function weigh(repo, linked, held, same, head, wasHeld = () => false) {
  const live = linked.filter(({ x }) => !repo.voids.has(runId(x))).sort((a, b) => inOrder(a.x, b.x)), after = live.filter(({ link }) => link !== "before"), strong = after.filter(({ x }) => !weak(x));
  const passOn = (on) => strong.filter(({ x }) => x.result === "pass" && on(x.tree)).at(-1) || null;
  const pass = passOn(held), old = pass || passOn(wasHeld), mine = new Set(live.map(({ x }) => x)), told = new Set(live.filter(({ link }) => link === "before").map(({ x }) => x));
  const others = pass ? repo.reds.filter((x) => !mine.has(x) && !repo.voids.has(runId(x)) && ((x.tree === pass.x.tree && (sameCheck(x, pass.x) || repo.isFull(x))) || (x.tree === head && sameCheck(x, pass.x)))).map((x) => ({ x, link: "same files" })) : [];
  const open = [...live, ...others].filter(({ x }) => against(x) && held(x.tree) && !repo.passes.some((p) => mends(p, x) && !told.has(p) && (mine.has(x) ? mine.has(p) && held(p.tree) : p.tree === x.tree)));
  const reds = open.filter(({ x, link }) => link !== "same files" || same(x.tree) || x.tree === pass?.x.tree);
  return { live, strong, pass, old, red: reds.at(-1) || null, later: open.length > reds.length };
}

const HOW = { edit: "files-edited", mode: "files-mode", type: "files-type", gone: "files-gone", back: "files-back", new: "files-new" };
function judge(u, repos, project, others) {
  const why = [], missing = new Set(), risks = new Set(), runs = new Map(), commits = [], files = new Map();
  const add = (code, more = {}) => { if (!why.some((w) => w.code === code && JSON.stringify(w) === JSON.stringify({ code, ...more }))) why.push({ code, ...more }); };
  const named = (xs) => ({ n: xs.length, files: xs.slice(0, 3).join(", ") + (xs.length > 3 ? ", ..." : "") });
  const states = [], basis = [];
  let landed = null, branch = null, scope = null, unproven = false, redBefore = false;
  const differ = (off) => { for (const how of uniq(off.map((x) => x.how))) add(HOW[how], named(uniq(off.filter((x) => x.how === how).map((x) => x.file)))); };

  const asked = uniq(u.proof.filter((p) => p.type === "commit" && !p.before).map((p) => p.commit)), hit = new Set();
  for (const repo of repos) {
    const mine = uniq(asked.map((c) => repo.commits.get(c)).filter(Boolean)).sort(byTime);
    for (const c of asked) if (repo.commits.get(c)) hit.add(c);
    const linked = [];
    for (const x of repo.runs) {
      const said = u.proof.filter((p) => p.type === "run" && (p.run === x.id || p.run === runId(x)));
      if (said.some((p) => p.before) && isRed(x)) redBefore = true;
      // One run cannot be the state before the work and the proof of it. Said to be both, it is the state before.
      const link = said.length ? (said.some((p) => p.before) ? "before" : "declared") : u.task && x.task === u.task ? "same task" : mine.length && repo.isFull(x) && repo.recent.has(x.tree) ? "same files" : null;
      if (link) linked.push({ x, link });
    }
    for (const p of u.proof) if (p.type === "run" && linked.some(({ x }) => p.run === x.id || p.run === runId(x))) hit.add(p.run);
    if (!mine.length && !linked.length) continue;
    for (const { x, link } of linked) if (link !== "same files") runs.set(x.id, publicRun(x, link));
    for (const { x, link } of linked) if (link === "declared" && weak(x)) add("run-weak", { run: x.id, why: weak(x) });
    for (const { x, link } of linked) if (link !== "same files" && ["cancelled", "interrupted"].includes(x.result) && !linked.some(({ x: y }) => sameCheck(x, y) && y.at > x.at && !weak(y))) add("unfinished", { result: x.result });

    let got, held, doubt = null;
    // Nothing that rests on an answer that git did not give is proven, and neither is a pass that a newer result may have ended.
    const settle = (state) => {
      const why = doubt || repo.blind;
      if (state === "VERIFIED" && why) add("files-unread", { why });
      else if (state === "VERIFIED" && lostAfter(repo.log, got.pass.x, held)) add("runs-damaged", { where: lostWords(repo.log.file, lostAfter(repo.log, got.pass.x, held)) });
      else return states.push(state);
      unproven = true;
      return states.push("UNPROVEN");
    };
    if (mine.length) {
      let was = new Map();
      for (const c of mine) for (const [f, v] of c.files) was.set(f, v.blob);
      const outside = new Map([...was].filter(([f]) => !f.startsWith(repo.taskDir)));
      if (outside.size) was = outside; // the ticks of a task file change with every step
      const last = mine.at(-1);
      // Commits that change nothing name no file. All files as they were stand for them, for no file would fit any run.
      if (!was.size) was = new Map([...(repo.tree(last.tree) || [])].filter(([f]) => !f.startsWith(repo.taskDir)));
      for (const [f, b] of repo.behind(was, last.tree)) was.set(f, b);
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
      const place = ref ? repo.at(ref) : repo.detached(last.commit), tree = place && repo.tree(place.tree), now = tree ? new Map([...was.keys()].map((f) => [f, tree.get(f) ?? null])) : was;
      const changed = [...was].filter(([f, b]) => now.get(f) !== b).map(([f]) => f);
      const disk = place ? repo.edited(place, now) : { off: [] }, edits = disk.off || [];
      doubt = disk.unread || (place && !tree ? "git does not have the files of the branch" : !place ? "its commits are on no branch, so nothing says what became of the files" : null);
      held = (t) => covers(repo, t, now);
      got = weigh(repo, linked, held, (t) => t === last.tree, repo.heads.get(place?.tree), (t) => covers(repo, t, was));
      const pass = got.pass?.x;
      // The full test may have failed for the work of anybody, so only a run that belongs to this work shows its fault.
      got.before = pass && got.live.find(({ x, link }) => link !== "same files" && repo.tree(x.tree) && isRed(x) && x.at < pass.at && sameCheck(x, pass) && x.tree !== pass.tree && !covers(repo, x.tree, was));
      for (const c of mine) {
        commits.push({ commit: c.commit, at: c.at, subject: c.subject, parent: c.parent, repo: repo.root });
        for (const [f, v] of c.files) { const e = files.get(f) || files.set(f, { path: f, plus: 0, minus: 0, status: v.status }).get(f); e.plus = v.plus == null ? null : (e.plus ?? 0) + v.plus; e.minus = v.minus == null ? null : (e.minus ?? 0) + v.minus; e.status = v.status; }
      }
      for (const { x, link } of linked) if (link === "declared" && !weak(x) && !covers(repo, x.tree, was) && !held(x.tree)) add("run-other-files", { run: x.id });
      basis.push([...was].map(([f]) => [f, now.get(f)]));
      if (got.red) states.push("FAILED");
      else if (edits.length || (changed.length && !got.pass)) { states.push(got.old ? "STALE" : "REPORTED"); if (edits.length) differ(edits); else add(got.old ? "files-changed" : "changed-unchecked", named(changed)); } else settle(got.pass ? "VERIFIED" : "REPORTED");
      if (!got.old) add("commit-only");
    } else {
      // No commit is named, so the only files that are known to be tested are all of them, as they were.
      const live = linked.filter(({ x }) => !repo.voids.has(runId(x))).sort((a, b) => inOrder(a.x, b.x)), strong = live.filter(({ x, link }) => !weak(x) && link !== "before");
      const latest = strong.filter(({ x }, i) => !strong.slice(i + 1).some(({ x: y }) => sameCheck(x, y)));
      const pass = latest.filter(({ x }) => x.result === "pass").at(-1) || null;
      const alike = (a, b) => { if (a === b) return Boolean(a); const [t, then] = [repo.tree(a), repo.tree(b)]; return Boolean(t && then) && [...t, ...then].every(([f]) => f.startsWith(repo.taskDir) || t.get(f) === then.get(f)); };
      const placeOf = (x) => [...[x.branch && `refs/heads/${x.branch}`, ...repo.trunkRef].filter((r) => r && repo.refs.has(r)).map((r) => repo.at(r)), repo.detached(x.head)].find((p) => p && alike(p.tree, x.tree));
      const about = pass || (u.done && live.findLast(({ x }) => against(x) && placeOf(x))) || null, place = about && placeOf(about.x);
      // The files that count are those of the pass. Without a pass they are the ones there now, or no failure would be left to tell.
      held = (t) => Boolean(about) && alike(t, about.x.tree);
      got = weigh(repo, linked, held, () => false, null);
      // The newest word of each check of this work counts as well, whatever files it saw.
      got.red ||= latest.filter(({ x }) => isRed(x)).at(-1) || null;
      Object.assign(got, { pass, old: pass, later: false, before: pass && live.find(({ x }) => !weak(x) && isRed(x) && x.at < pass.x.at && !alike(x.tree, pass.x.tree) && sameCheck(x, pass.x)) });
      if (got.red) states.push("FAILED");
      else if (pass) {
        const disk = place ? repo.loose(place) : {};
        basis.push([pass.x.tree]);
        doubt = disk.unread;
        if (place && !disk.off?.length) settle("VERIFIED"); else { states.push("STALE"); if (place) differ(disk.off); else add("tree-moved"); }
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
    if (!shown) for (const { x, link } of linked) if (link === "before" && x.result === "pass") add("before-only", { run: x.id });
  }
  for (const p of u.proof) {
    if (p.type === "commit" && !hit.has(p.commit)) { const at = !p.before && others(p.commit); if (at) add("commit-elsewhere", { commit: p.commit.slice(0, 10), project: at }); else if (repos.length && !p.before) add("commit-missing", { commit: p.commit.slice(0, 10) }); }
    if (p.type === "run" && repos.length && !hit.has(p.run)) add("run-missing", { run: p.run });
    if (["ci", "review", "manual", "note", "link"].includes(p.type)) add("agent-words", { note: redact(p.note || p.url) });
  }
  if (!repos.length && project.roots?.length) add("no-repository");
  const partly = why.some((w) => ["commit-missing", "commit-elsewhere"].includes(w.code));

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

  // A picture of the state before shows nothing of the work.
  const shows = artifacts.filter((a) => !a.before), seen = shows.filter((a) => a.state === "intact"), lost = shows.filter((a) => ["missing", "changed"].includes(a.state));
  let verification = states.includes("FAILED") ? "FAILED" : states.includes("STALE") ? "STALE" : unproven ? "UNVERIFIED" : states.length && states.every((s) => s === "VERIFIED") && !partly ? "VERIFIED" : u.done ? "REPORTED" : "UNVERIFIED";
  if (partly && states.length && states.every((s) => s === "VERIFIED")) add("partly");
  const settles = u.work ? WORK[u.work] : null, tested = verification === "VERIFIED";
  if (["REPORTED", "UNVERIFIED"].includes(verification) && lost.length && settles !== "test") verification = "STALE";
  if (verification === "REPORTED" && !why.length) add("reported-only");
  if (!u.done && verification === "UNVERIFIED") add("not-done");

  // A run that the work names and that is gone from a damaged record may have been a failure, and no word of the owner mends one.
  const doubted = why.some((w) => w.code === "run-missing") && repos.some((r) => r.gaps);
  // The owner's word holds for the work as it was then.
  const key = hash(basis), last = u.decisions.at(-1) || null, current = last && last.basis === key;
  let approval = !last ? "none" : !current || (last.doubt && last.verdict === "accept") ? "outdated" : last.verdict === "accept" ? "accepted" : "rejected";
  if (approval === "accepted") { add("accepted", { at: last.at.slice(0, 10) }); if ((settles === "owner" || settles === "either" || (!settles && seen.length)) && !unproven && !doubted && ["REPORTED", "UNVERIFIED"].includes(verification)) verification = "VERIFIED"; }
  if (approval === "rejected") { add("rejected", { why: redact(last.why) }); verification = "FAILED"; }
  if (approval === "outdated") add(current ? "decision-damaged" : "decision-old");
  const looks = u.done && !tested && seen.length && settles !== "test", kindAsks = u.done && ["investigation", "decision"].includes(u.work) && !tested;
  const waits = ["none", "outdated"].includes(approval) && (u.owner || looks || kindAsks);
  if (waits) { approval = approval === "outdated" ? "outdated" : "waiting"; if (u.owner) add("asked-owner"); if (looks) add("look", { paths: seen.slice(0, 3).map((a) => a.path).join(", ") }); else if (kindAsks) add("owner-settles"); }
  const status = ["FAILED", "STALE"].includes(verification) || !waits ? verification : "PENDING OWNER REVIEW";

  if (u.done && !tested && verification !== "VERIFIED" && settles !== "owner") missing.add("test");
  if (!commits.length && ["bug", "feature", "ui", "docs"].includes(u.work)) missing.add("commit");
  if (u.work === "bug" && !why.some((w) => w.code === "red-before") && !redBefore && !u.proof.some((p) => p.before && p.type !== "run")) missing.add("before");
  if (u.work === "ui" && !shows.some((a) => a.type === "screenshot")) missing.add("picture");
  if (settles === "owner" && u.done && !shows.length && !u.proof.some((p) => p.url && !p.before)) missing.add("result");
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
  return { works, notes, repos, bad: log.bad + kept.bad + repos.reduce((n, r) => n + r.gaps, 0), twice: log.twice, orphans };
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
  const at = new Date().toISOString(); // before the first look, so that nothing newer is claimed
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
  return { at, projects };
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
    const works = s.projects.flatMap((p) => p.works).filter((w) => (!o.task || w.task === o.task) && (!want || w.status === want)).sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || (b.updated || "").localeCompare(a.updated || ""));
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
