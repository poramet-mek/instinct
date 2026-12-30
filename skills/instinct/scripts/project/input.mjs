// Which files a run tests, proven by their content.
//
// "git status" says that nothing changed also when it was told not to look (skip-worktree, assume-unchanged), and when a
// file kept its size and got its old time back. So a tree counts as clean only when every file in it was compared with the
// commit by content. To keep that cheap, a file that was compared once is not read again while its size, its times, its
// number on the disk and its mode are what they were. That is no trust in the modification time, which anyone can set:
// the change time moves with every write and every change of a time, and no ordinary program can put it back.
// Nothing here writes to the index, a flag or the configuration of the user.
//
// The runner of the tests and the page about the evidence both ask here, so that they cannot disagree about one file. The
// runner waits for several questions to git at once and keeps what it compared. A reader asks one after the other, and
// writes nothing. So each step yields its questions, and whoever drives it answers them.
import { execFile, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const MAX_BYTES = 256 << 20, MAX_FILES = 5000; // of uncommitted files that are read to name them
const SETTLED = 100; // ms. The clock behind a change time is coarse, so a file that changed just now is read again next time
// The settings that make Git look less closely, or ask a helper program, count for these calls only.
export const LOOK = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.checkStat=default", "-c", "core.trustctime=true", "-c", "core.quotePath=false"];
const ask = (args, cwd, more) => ({ args, cwd, ...more });
const how = ({ cwd, env }) => ({ cwd, encoding: "utf8", windowsHide: true, maxBuffer: 1 << 30, env: { ...process.env, LC_ALL: "C", ...env } });
const git = (q) => new Promise((done) => {
  const child = execFile("git", [...LOOK, ...q.args], how(q), (err, out, said) => done(err ? { out: null, said } : { out, said }));
  child.stdin.on("error", () => {});
  child.stdin.end(q.input);
});
const gitNow = (q) => { const r = spawnSync("git", [...LOOK, ...q.args], { ...how(q), input: q.input ?? "" }); return { out: r.error || r.status !== 0 ? null : r.stdout, said: r.stderr || "" }; };
async function drive(steps) { let r = steps.next(); while (!r.done) r = steps.next(await Promise.all(r.value.map(git))); return r.value; }
function driveNow(steps) { let r = steps.next(); while (!r.done) r = steps.next(r.value.map(gitNow)); return r.value; }
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const stampOf = (s) => [s.size, s.mtimeMs, s.ctimeMs, s.ino, s.mode].join(" ");
const linePath = (p) => (/^"|[\n\r]/.test(p) ? `"${p.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r")}"` : p);
const list = (files) => `${files.slice(0, 5).join(", ")}${files.length > 5 ? ` and ${files.length - 5} more` : ""}`;

// { tree, head, commit, dirty, input, proof, why, sparse, left }
// input names the exact files: the tree when every file matches it, else a hash of what is there. null means that the
// files could not be told, and then no result is shared or used again. why says what stands in the way, in words.
// sparse names the set of files that a sparse checkout leaves out, and left counts them.
export const inputOf = (root) => drive(input(root, true));
// For a reader. Everything in this folder that is not as the commit has it: { tree, changed: [{ file, how }] } or { unread },
// with the reason why it cannot be told.
export const changesNow = (root) => driveNow(changes(root));
// For a reader. The same for some files only. entries: { file, mode, oid, tag }, where tag is the letter of "git ls-files -v".
export const compareNow = (root, gitDir, entries) => driveNow(compare(root, gitDir, entries, false));

function* state(root, keep) {
  const [names, status, index] = yield [
    ask(["rev-parse", "HEAD^{tree}", "HEAD", "--absolute-git-dir"], root),
    ask(["status", "--porcelain=v2", "-z", "--untracked-files=all", "--ignore-submodules=none", "--no-renames"], root),
    ask(["ls-files", "-s", "-v", "-z"], root),
  ];
  const [tree = null, head = "", gitDir] = names.out?.trim().split(/\r?\n/) || [];
  const base = { tree, head: head.slice(0, 10) || null, commit: head || null };
  if (!tree || status.out === null || index.out === null) return { base, unread: "Git could not read the repository" };
  const blind = status.said.match(/could not open[^\n]*/)?.[0];
  if (blind) return { base, unread: blind };
  const lines = status.out.split("\0").filter(Boolean), checked = yield* compare(root, gitDir, indexOf(index.out), keep);
  if (checked.unread) return { base, unread: checked.unread };
  // The status line of a changed file holds what the index has of it, so what is staged counts as well.
  return { base, lines, loose: lines.map((l) => (/^[?!] /.test(l) ? l.slice(2) : l.split(" ").slice(l[0] === "u" ? 10 : 8).join(" "))), checked };
}
export const indexOf = (out) => out.split("\0").filter(Boolean).map((l) => { const [meta, file] = [l.slice(0, l.indexOf("\t")), l.slice(l.indexOf("\t") + 1)], [tag, mode, oid] = meta.split(" "); return { tag, mode, oid, file }; });

function* changes(root) {
  const s = yield* state(root, false);
  if (s.unread) return { unread: s.unread };
  const told = new Set(s.checked.differ.map((d) => d.file));
  return { tree: s.base.tree, left: s.checked.left, changed: [...s.checked.differ, ...s.loose.flatMap((file, i) => (told.has(file) ? [] : [{ file, how: s.lines[i][0] === "?" ? "new" : "edit" }]))] };
}

function* input(root, keep) {
  const { base, unread, lines, loose, checked } = yield* state(root, keep);
  if (unread) return { ...base, dirty: true, input: null, why: `nothing proves which files these are: ${unread}` };
  const differ = checked.differ.map((d) => d.file);
  if (!lines.length && !differ.length) {
    const sparse = checked.left.length ? sha(checked.left.join("\0")).slice(0, 16) : null;
    return { ...base, dirty: false, input: sparse ? `${base.tree}+sparse:${sparse}` : base.tree, proof: "content", ...(sparse && { sparse, left: checked.left.length }) };
  }
  const why = lines.length ? "the tree has uncommitted changes" : `Git calls the tree clean, but ${differ.length === 1 ? "a file differs" : `${differ.length} files differ`} from the commit: ${list(differ)}`;
  const named = contentOf(root, [...new Set([...loose, ...differ])].sort());
  return { ...base, dirty: true, input: named.hash ? `dirty2:${sha([base.tree, checked.left.join("\0"), ...lines, named.hash].join("\n"))}` : null, why: named.why ? `${why}, and ${named.why}` : why, ...(!lines.length && { hidden: differ.length }) };
}

// What is at the place of a file: file, dir, link, other, gone, beyond or unread. beyond: a folder on the way is a link now,
// so whatever is found through it is not the file that git means, and may lie anywhere. A junction of Windows is a link too.
export function look(root, file, dirs = new Map()) {
  const kind = (at) => {
    try { const s = fs.lstatSync(at); return { is: s.isSymbolicLink() ? "link" : s.isDirectory() ? "dir" : s.isFile() ? "file" : "other", s }; } catch (err) { return ["ENOENT", "ENOTDIR"].includes(err.code) ? { is: "gone" } : { is: "unread", code: err.code }; }
  };
  const parts = file.split("/");
  let at = root;
  for (const part of parts.slice(0, -1)) {
    at = path.join(at, part);
    const d = dirs.get(at) || dirs.set(at, kind(at)).get(at);
    if (d.is !== "dir") return d.is === "unread" ? d : { is: d.is === "link" ? "beyond" : "gone" };
  }
  const found = kind(path.join(root, file));
  // Git allows names that are no text. Such a name cannot be asked for here.
  return found.is === "gone" && file.includes("\uFFFD") ? { is: "unread", code: "its name is no valid text" } : found;
}

// Each of these files against its own content on the disk. how a file differs: edit, mode, type or gone.
function* compare(root, gitDir, entries, keep) {
  const store = path.join(gitDir, "instinct", "files.json");
  let known = {};
  try { const x = JSON.parse(fs.readFileSync(store, "utf8")); if (x.version === 1 && x.files) known = x.files; } catch { /* none yet, or cut short: everything is read */ }
  const left = [], differ = [], todo = [], modes = [], next = {}, start = Date.now(), dirs = new Map(), off = (file, how) => differ.push({ file, how });
  let unread = null;
  for (const e of entries) {
    const { is, s, code } = look(root, e.file, dirs);
    if (is === "unread") { unread ||= `${e.file} could not be read (${code})`; continue; }
    if (e.mode === "160000") {
      // status looks into a submodule, and believes the flags in there as well.
      const at = path.join(root, e.file);
      if (is === "gone" || (is === "dir" && !fs.existsSync(path.join(at, ".git")))) { left.push(e.file); continue; }
      if (is !== "dir") { off(e.file, "type"); continue; }
      const sub = yield* input(at, keep);
      if (!sub.input) unread ||= `the submodule ${e.file}: ${sub.why}`;
      else if (sub.dirty || sub.commit !== e.oid) off(e.file, "edit");
      else if (sub.sparse) left.push(`${e.file} ${sub.sparse}`);
      continue;
    }
    if (is === "gone") { if (/s/i.test(e.tag)) left.push(e.file); else off(e.file, "gone"); continue; } // a sparse checkout leaves it out on purpose
    const link = is === "link";
    if (!link && is !== "file" || link && e.mode !== "120000") { off(e.file, "type"); continue; }
    const row = { ...e, link, stamp: stampOf(s), ctime: s.ctimeMs }, was = known[e.file];
    if (process.platform !== "win32" && /^100/.test(e.mode) && Boolean(s.mode & 0o100) !== (e.mode === "100755")) modes.push(e.file);
    if (was?.[0] === row.stamp && was[1] === e.oid && (link || e.mode !== "120000")) next[e.file] = was;
    else todo.push(row);
  }
  if (unread) return { unread };
  // Where the disk has no links, or was told so, a file with the target in it stands for one.
  const flat = todo.filter((e) => e.mode === "120000" && !e.link), setting = (name) => ask(["config", "--type=bool", "--default=true", name], root);
  const [links, bits] = flat.length || modes.length ? yield [setting("core.symlinks"), setting("core.fileMode")] : [];
  if (links && (links.out === null || bits.out === null)) return { unread: "Git could not read its settings" };
  const wrong = new Set([...(links?.out.trim() === "false" ? [] : flat.map((e) => e.file))]), bad = new Set(bits?.out.trim() === "false" ? [] : modes);
  if (todo.length) {
    const good = new Set();
    const plain = todo.filter((e) => e.mode !== "120000");
    for (const e of todo) if (e.mode === "120000") { try { if (sameBlob(e, e.link ? targetOf(path.join(root, e.file)) : fs.readFileSync(path.join(root, e.file)))) good.add(e.file); } catch { return { unread: `${e.file} could not be read` }; } }
    if (plain.length) {
      // This applies line endings and filters as "git add" would.
      const [{ out, said }] = yield [ask(["hash-object", "--stdin-paths"], root, { input: `${plain.map((e) => linePath(e.file)).join("\n")}\n` })];
      const hashes = out?.trim().split(/\r?\n/);
      if (hashes?.length !== plain.length || !hashes.every((x) => /^[0-9a-f]{40,64}$/.test(x))) return { unread: `the content of a file could not be read (${(said || "").trim().split("\n")[0].slice(0, 200) || "no reason given"})` };
      plain.forEach((e, i) => { if (hashes[i] === e.oid) good.add(e.file); });
      // Git leaves some files as they are although a rule would convert them, such as one that was committed with CRLF.
      const odd = plain.filter((e) => !good.has(e.file));
      for (const e of odd) { try { if (fs.statSync(path.join(root, e.file)).size <= MAX_BYTES && sameBlob(e, fs.readFileSync(path.join(root, e.file)))) good.add(e.file); } catch { return { unread: `${e.file} could not be read` }; } }
      const rest = odd.filter((e) => !good.has(e.file));
      if (rest.length && rest.length <= 200) for (const f of yield* cleanByGit(root, gitDir, rest, keep)) good.add(f);
    }
    for (const e of todo) {
      let now = null;
      try { now = stampOf(fs.lstatSync(path.join(root, e.file))); } catch { /* gone */ }
      if (now !== e.stamp) return { unread: `${e.file} changed while it was read` };
      if (wrong.has(e.file)) off(e.file, "type");
      else if (!good.has(e.file)) off(e.file, "edit");
      else if (e.ctime > 0 && e.ctime < start - SETTLED) next[e.file] = [e.stamp, e.oid];
    }
    if (keep) try {
      fs.mkdirSync(path.dirname(store), { recursive: true });
      const tmp = `${store}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, files: next }));
      try { fs.renameSync(tmp, store); } catch { fs.rmSync(tmp, { force: true }); } // someone reads it: read the files again next time
    } catch { /* a repository that cannot be written: only slower */ }
  }
  for (const f of bad) if (!differ.some((d) => d.file === f)) off(f, "mode");
  return { left: left.sort(), differ: differ.sort((a, b) => (a.file < b.file ? -1 : 1)) };
}
const targetOf = (at) => (process.platform === "win32" ? Buffer.from(fs.readlinkSync(at).replace(/\\/g, "/")) : fs.readlinkSync(at, { encoding: "buffer" }));
const sameBlob = (e, bytes) => crypto.createHash(e.oid.length === 64 ? "sha256" : "sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex") === e.oid;

// Git's own answer for a few files, through an index of its own that knows no times and no flags, so it has to read them.
function* cleanByGit(root, gitDir, files, keep) {
  const own = path.join(keep ? path.join(gitDir, "instinct") : os.tmpdir(), `${keep ? "" : "instinct-"}index.${process.pid}.${crypto.randomBytes(3).toString("hex")}`), env = { GIT_INDEX_FILE: own };
  try {
    fs.mkdirSync(path.dirname(own), { recursive: true });
    if ((yield [ask(["read-tree", "HEAD"], root, { env })])[0].out === null) return [];
    const [{ out }] = yield [ask(["--literal-pathspecs", "status", "--porcelain=v2", "-z", "--untracked-files=no", "--no-renames", "--", ...files.map((e) => e.file)], root, { env })];
    if (out === null) return [];
    const bad = new Set(out.split("\0").filter(Boolean).map((l) => l.split(" ").slice(l[0] === "u" ? 10 : 8).join(" ")));
    return files.map((e) => e.file).filter((f) => !bad.has(f));
  } catch { return []; } finally { for (const f of [own, `${own}.lock`]) fs.rmSync(f, { force: true }); }
}

// One hash over files that Git does not hold as they are. No hash when one of them cannot be told for certain.
function contentOf(root, files) {
  if (files.length > MAX_FILES) return { why: `${files.length} files are too many to read` };
  const all = crypto.createHash("sha256");
  let bytes = 0;
  for (const f of files) {
    const at = path.join(root, f);
    try {
      const s = fs.lstatSync(at);
      if (s.isSymbolicLink()) { all.update(`link ${f}\0${fs.readlinkSync(at)}\0`); continue; }
      if (!s.isFile()) return { why: `${f} is no plain file` }; // another repository, or a submodule with changes
      if ((bytes += s.size) > MAX_BYTES) return { why: "they are too large to read" };
      const data = fs.readFileSync(at);
      if (stampOf(fs.lstatSync(at)) !== stampOf(s)) return { why: `${f} changed while it was read` };
      all.update(`file ${s.mode} ${f}\0${sha(data)}\0`);
    } catch (err) { if (err.code !== "ENOENT") return { why: `${f} could not be read (${err.code})` }; all.update(`gone ${f}\0`); }
  }
  return { hash: all.digest("hex") };
}

// What a record keeps of it: everything that a later reader compares, and no names of files.
export const kept = ({ commit, why, ...state }) => state;
