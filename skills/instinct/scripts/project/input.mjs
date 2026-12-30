// Which files a run tests, proven by their content.
//
// "git status" says that nothing changed also when it was told not to look (skip-worktree, assume-unchanged), and when a
// file kept its size and got its old time back. So a tree counts as clean only when every file in it was compared with the
// commit by content. To keep that cheap, a file that was compared once is not read again while its size, its times, its
// number on the disk and its mode are what they were. That is no trust in the modification time, which anyone can set:
// the change time moves with every write and every change of a time, and no ordinary program can put it back.
// Nothing here writes to the index, a flag or the configuration of the user.
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const MAX_BYTES = 256 << 20, MAX_FILES = 5000; // of uncommitted files that are read to name them
const SETTLED = 100; // ms. The clock behind a change time is coarse, so a file that changed just now is read again next time
// The settings that make Git look less closely, or ask a helper program, count for these calls only.
const LOOK = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.checkStat=default", "-c", "core.trustctime=true", "-c", "core.quotePath=false"];
const git = (args, cwd, { input, env } = {}) => new Promise((done) => {
  const child = execFile("git", [...LOOK, ...args], { cwd, encoding: "utf8", windowsHide: true, maxBuffer: 1 << 30, env: { ...process.env, LC_ALL: "C", ...env } }, (err, out, said) => done(err ? { out: null, said } : { out, said }));
  child.stdin.on("error", () => {});
  child.stdin.end(input);
});
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const stampOf = (s) => [s.size, s.mtimeMs, s.ctimeMs, s.ino, s.mode].join(" ");
const linePath = (p) => (/^"|[\n\r]/.test(p) ? `"${p.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r")}"` : p);
const list = (files) => `${files.slice(0, 5).join(", ")}${files.length > 5 ? ` and ${files.length - 5} more` : ""}`;

// { tree, head, commit, dirty, input, proof, why, sparse, left }
// input names the exact files: the tree when every file matches it, else a hash of what is there. null means that the
// files could not be told, and then no result is shared or used again. why says what stands in the way, in words.
// sparse names the set of files that a sparse checkout leaves out, and left counts them.
export async function inputOf(root) {
  const [names, status, index] = await Promise.all([
    git(["rev-parse", "HEAD^{tree}", "HEAD", "--absolute-git-dir"], root),
    git(["status", "--porcelain=v2", "-z", "--untracked-files=all", "--ignore-submodules=none", "--no-renames"], root),
    git(["ls-files", "-s", "-v", "-z"], root),
  ]);
  const [tree = null, head = "", gitDir] = names.out?.trim().split(/\r?\n/) || [];
  const base = { tree, head: head.slice(0, 10) || null, commit: head || null };
  const unproven = (why) => ({ ...base, dirty: true, input: null, why: `nothing proves which files these are: ${why}` });
  if (!tree || status.out === null || index.out === null) return unproven("Git could not read the repository");
  const blind = status.said.match(/could not open[^\n]*/)?.[0];
  if (blind) return unproven(blind);

  const entries = index.out.split("\0").filter(Boolean).map((l) => { const [meta, file] = [l.slice(0, l.indexOf("\t")), l.slice(l.indexOf("\t") + 1)], [tag, mode, oid] = meta.split(" "); return { tag, mode, oid, file }; });
  const changes = status.out.split("\0").filter(Boolean);
  const checked = await compare(root, gitDir, entries);
  if (checked.unread) return unproven(checked.unread);
  if (!changes.length && !checked.differ.length) {
    const sparse = checked.left.length ? sha(checked.left.join("\0")).slice(0, 16) : null;
    return { ...base, dirty: false, input: sparse ? `${tree}+sparse:${sparse}` : tree, proof: "content", ...(sparse && { sparse, left: checked.left.length }) };
  }
  // The status line of a changed file holds what the index has of it, so what is staged counts as well.
  const loose = changes.map((l) => (/^[?!] /.test(l) ? l.slice(2) : l.split(" ").slice(l[0] === "u" ? 10 : 8).join(" ")));
  const why = changes.length ? "the tree has uncommitted changes" : `Git calls the tree clean, but ${checked.differ.length === 1 ? "a file differs" : `${checked.differ.length} files differ`} from the commit: ${list(checked.differ)}`;
  const named = contentOf(root, [...new Set([...loose, ...checked.differ])].sort());
  return { ...base, dirty: true, input: named.hash ? `dirty2:${sha([tree, checked.left.join("\0"), ...changes, named.hash].join("\n"))}` : null, why: named.why ? `${why}, and ${named.why}` : why, ...(!changes.length && { hidden: checked.differ.length }) };
}

// Every file in the index against its own content on the disk.
async function compare(root, gitDir, entries) {
  const store = path.join(gitDir, "instinct", "files.json");
  let known = {};
  try { const x = JSON.parse(fs.readFileSync(store, "utf8")); if (x.version === 1 && x.files) known = x.files; } catch { /* none yet, or cut short: everything is read */ }
  const left = [], differ = [], todo = [], next = {}, start = Date.now();
  let unread = null;
  for (const e of entries) {
    if (e.mode === "160000") {
      // status looks into a submodule, and believes the flags in there as well.
      const at = path.join(root, e.file);
      if (!fs.existsSync(path.join(at, ".git"))) { left.push(e.file); continue; }
      const sub = await inputOf(at);
      if (!sub.input) unread ||= `the submodule ${e.file}: ${sub.why}`;
      else if (sub.dirty || sub.commit !== e.oid) differ.push(e.file);
      else if (sub.sparse) left.push(`${e.file} ${sub.sparse}`);
      continue;
    }
    let s;
    try { s = fs.lstatSync(path.join(root, e.file)); } catch (err) {
      if (err.code !== "ENOENT" && err.code !== "ENOTDIR") unread ||= `${e.file} could not be read (${err.code})`;
      else if (/s/i.test(e.tag)) left.push(e.file); // a sparse checkout leaves it out on purpose
      else differ.push(e.file);
      continue;
    }
    const stamp = stampOf(s), was = known[e.file];
    if (was?.[0] === stamp && was[1] === e.oid) next[e.file] = was;
    else todo.push({ ...e, stamp, link: s.isSymbolicLink(), ctime: s.ctimeMs, exec: Boolean(s.mode & 0o100), file: e.file });
  }
  if (unread) return { unread };
  if (todo.length) {
    const good = new Set();
    const plain = todo.filter((e) => e.mode !== "120000" && !e.link);
    for (const e of todo) if (e.mode === "120000") { try { if (sameBlob(e, e.link ? Buffer.from(fs.readlinkSync(path.join(root, e.file)).replace(/\\/g, process.platform === "win32" ? "/" : "\\")) : fs.readFileSync(path.join(root, e.file)))) good.add(e.file); } catch { return { unread: `${e.file} could not be read` }; } }
    if (plain.length) {
      // This applies line endings and filters as "git add" would.
      const { out, said } = await git(["hash-object", "--stdin-paths"], root, { input: `${plain.map((e) => linePath(e.file)).join("\n")}\n` });
      const hashes = out?.trim().split(/\r?\n/);
      if (hashes?.length !== plain.length) return { unread: `the content of a file could not be read (${(said || "").trim().split("\n")[0].slice(0, 200) || "no reason given"})` };
      plain.forEach((e, i) => { if (hashes[i] === e.oid) good.add(e.file); });
      // Git leaves some files as they are although a rule would convert them, such as one that was committed with CRLF.
      const odd = plain.filter((e) => !good.has(e.file));
      for (const e of odd) { try { if (fs.statSync(path.join(root, e.file)).size <= MAX_BYTES && sameBlob(e, fs.readFileSync(path.join(root, e.file)))) good.add(e.file); } catch { return { unread: `${e.file} could not be read` }; } }
      const rest = odd.filter((e) => !good.has(e.file));
      if (rest.length && rest.length <= 200) for (const f of await cleanByGit(root, gitDir, rest)) good.add(f);
    }
    // Only for flagged files: status compares the mode of every other one.
    const flagged = process.platform === "win32" ? [] : todo.filter((e) => /[a-zS]/.test(e.tag) && /^100/.test(e.mode) && e.exec !== (e.mode === "100755"));
    if (flagged.length && (await git(["config", "--type=bool", "--default=true", "core.fileMode"], root)).out?.trim() !== "false") for (const e of flagged) good.delete(e.file);
    for (const e of todo) {
      let now = null;
      try { now = stampOf(fs.lstatSync(path.join(root, e.file))); } catch { /* gone */ }
      if (now !== e.stamp) return { unread: `${e.file} changed while it was read` };
      if (!good.has(e.file)) differ.push(e.file);
      else if (e.ctime > 0 && e.ctime < start - SETTLED) next[e.file] = [e.stamp, e.oid];
    }
    try {
      fs.mkdirSync(path.dirname(store), { recursive: true });
      const tmp = `${store}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, files: next }));
      try { fs.renameSync(tmp, store); } catch { fs.rmSync(tmp, { force: true }); } // someone reads it: read the files again next time
    } catch { /* a repository that cannot be written: only slower */ }
  }
  return { left: left.sort(), differ: differ.sort() };
}
const sameBlob = (e, bytes) => crypto.createHash(e.oid.length === 64 ? "sha256" : "sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex") === e.oid;

// Git's own answer for a few files, through an index of its own that knows no times and no flags, so it has to read them.
async function cleanByGit(root, gitDir, files) {
  const own = path.join(gitDir, "instinct", `index.${process.pid}.${crypto.randomBytes(3).toString("hex")}`), env = { GIT_INDEX_FILE: own };
  try {
    fs.mkdirSync(path.dirname(own), { recursive: true });
    if ((await git(["read-tree", "HEAD"], root, { env })).out === null) return [];
    const { out } = await git(["--literal-pathspecs", "status", "--porcelain=v2", "-z", "--untracked-files=no", "--no-renames", "--", ...files.map((e) => e.file)], root, { env });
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
