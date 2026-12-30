// Nothing is called proven unless it can be shown now. Three questions, each with every way that it can go wrong:
// are the files still the tested ones, does the check speak for the work after the change, and is the run this project's own.
// Run: node --test skills/instinct/scripts/project/trust.test.mjs
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { env, git, here, HOME, lines, log, put, repo as made, run, suite, tmp } from "./testkit.mjs";

const WIN = process.platform === "win32", pass = suite("ok");
const CLEAN = { CLAUDECODE: "", CLAUDE_CODE_SESSION_ID: "", CODEX_THREAD_ID: "", CODEX_SANDBOX: "" };
const ok = (r) => { assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout; };
const repo = (name, ...more) => made(name, "--mode", "ask", ...more);
const add = (root, task, ...more) => ok(run(["add", "--kind", "done", "--task", task, "--text", task, ...more.flatMap((e) => (e.startsWith("--") ? e.split(" ") : ["--evidence", e]))], root, { script: "worklog.mjs", env: CLEAN }));
const works = (root, more = {}) => Object.fromEntries(JSON.parse(ok(run(["status", "--json"], root, { script: "evidence.mjs", env: more }))).works.map((w) => [w.task, w]));
const codes = (w) => w.why.map((x) => x.code);
const commit = (root, message = "c") => { git(root, "add", "-A"); git(root, "commit", "-q", "-m", message); return git(root, "rev-parse", "HEAD"); };
const tested = (root, ...args) => { const r = run(["run", ...args], root); return r.stdout.match(/^run id: (\w+)/m)?.[1]; };
// A run like one that this computer made in this repository, with another result, other files or another time.
let clock = 0;
const like = (root, more) => { const x = { ...lines(root).find((r) => r.result === "pass" && r.steady), exec: crypto.randomBytes(8).toString("hex"), task: undefined, ...more }, t = Date.now() + 1000 * ++clock; x.started = new Date(t).toISOString(); x.at = new Date(t + 500).toISOString(); fs.appendFileSync(log(root), `${JSON.stringify(x)}\n`); return x.exec; };
const link = (to, at) => { try { fs.symlinkSync(to, at); return true; } catch (err) { if (WIN && err.code === "EPERM") return false; throw err; } };
const swap = (at, make) => { const kept = path.join(tmp, `kept${++clock}`); fs.renameSync(at, kept); make?.(); return () => { fs.rmSync(at, { recursive: true, force: true }); fs.renameSync(kept, at); }; };

// Two pieces of work on the same files: one that names its commit, and one that names only the run.
function proven(name, files, before) {
  const r = repo(name);
  before?.(r);
  for (const [f, text] of Object.entries(files)) put(r, f, text);
  const c = commit(r), id = tested(r, "--tier", "focused", "--", pass);
  add(r, "named", c, id);
  add(r, "bare", id);
  const w = works(r);
  assert.deepEqual([w.named.status, w.bare.status], ["VERIFIED", "VERIFIED"], JSON.stringify([w.named.why, w.bare.why]));
  return r;
}
const each = (r, status, code, what, only = ["named", "bare"]) => { const w = works(r); for (const k of only) { assert.equal(w[k].status, status, `${what}, ${k}: ${JSON.stringify(w[k].why)}`); if (code) assert.ok(codes(w[k]).includes(code), `${what}, ${k}: ${codes(w[k])}`); } };

test("files 1, 6, 8: a file that became a folder, is gone, or cannot be read", () => {
  const r = proven("kinds", { "v.txt": "1\n" }), at = path.join(r, "v.txt");
  let back = swap(at, () => fs.mkdirSync(at));
  each(r, "STALE", "files-type", "an empty folder"); back();
  back = swap(at, () => { fs.mkdirSync(at); fs.writeFileSync(path.join(at, "index.js"), "1\n"); });
  each(r, "STALE", "files-type", "a folder with a file"); back();
  back = swap(at);
  each(r, "STALE", "files-gone", "gone"); back();
  each(r, "VERIFIED", null, "all is as it was");
  if (WIN) execFileSync("icacls", [at, "/deny", "*S-1-1-0:(R)"], { stdio: "pipe" }); else fs.chmodSync(at, 0);
  try { if (WIN || process.getuid() !== 0) { const w = works(r); for (const k of ["named", "bare"]) assert.notEqual(w[k].status, "VERIFIED", `unreadable, ${k}`); assert.ok(codes(w.named).some((c) => ["files-unread", "files-mode"].includes(c)), codes(w.named).join()); } } finally { if (WIN) execFileSync("icacls", [at, "/remove:d", "*S-1-1-0"], { stdio: "pipe" }); else fs.chmodSync(at, 0o644); }
  each(r, "VERIFIED", null, "readable again");
});

test("files 2, 3, 4, 5: links that come, go, turn or lead nowhere, and links that are as they were", (t) => {
  if (!link("x", path.join(tmp, "can"))) return t.skip("this account may make no links");
  const r = proven("links", { "v.txt": "1\n", "copy.txt": "1\n", "real/x.txt": "x\n" }, (r) => { git(r, "config", "core.symlinks", "true"); link("real/x.txt", path.join(r, "ln")); link("real", path.join(r, "lnd")); });
  let back = swap(path.join(r, "v.txt"), () => link("copy.txt", path.join(r, "v.txt")));
  each(r, "STALE", "files-type", "a link to a file with the same content"); back();
  back = swap(path.join(r, "v.txt"), () => link("nothing-there", path.join(r, "v.txt")));
  each(r, "STALE", "files-type", "a link that leads nowhere"); back();
  const ln = path.join(r, "ln");
  back = swap(ln, () => link("copy.txt", ln));
  each(r, "STALE", "files-edited", "another target"); back();
  back = swap(ln, () => fs.writeFileSync(ln, "real/x.txt"));
  each(r, "STALE", "files-type", "a file with the words of the target"); back();
  each(r, "VERIFIED", null, "a link is no fault by itself");
});

test("files 5: work that is a link holds only while the file behind it does", (t) => {
  if (!link("x", path.join(tmp, "can2"))) return t.skip("this account may make no links");
  const r = repo("behind"); git(r, "config", "core.symlinks", "true");
  put(r, "real/x.txt", "x\n"); commit(r);
  link("real/x.txt", path.join(r, "ln")); const c = commit(r), id = tested(r, "--tier", "focused", "--", pass);
  add(r, "named", c, id);
  each(r, "VERIFIED", null, "whole", ["named"]);
  const back = swap(path.join(r, "real/x.txt"));
  each(r, "STALE", "files-gone", "the target is gone", ["named"]); back();
  put(r, "real/x.txt", "y\n");
  each(r, "STALE", "files-edited", "the target was edited", ["named"]);
  commit(r);
  each(r, "STALE", "files-changed", "the target was changed by a commit", ["named"]);
  const lost = repo("nowhere"); git(lost, "config", "core.symlinks", "true");
  link("never-there", path.join(lost, "ln")); const d = commit(lost);
  const run1 = tested(lost, "--tier", "focused", "--", pass);
  add(lost, "named", d, run1); add(lost, "bare", run1);
  each(lost, "UNVERIFIED", "files-unread", "it leads nowhere and git knows no target");
});

test("files 7: a file that the work removed is there again", () => {
  const r = repo("removed");
  put(r, "dir/old.txt", "1\n"); put(r, "Case.txt", "1\n"); commit(r);
  fs.rmSync(path.join(r, "a.txt")); fs.rmSync(path.join(r, "dir"), { recursive: true }); put(r, "dir", "now a file\n"); git(r, "mv", "Case.txt", "case.txt");
  const c = commit(r), id = tested(r, "--tier", "focused", "--", pass);
  add(r, "named", c, id);
  each(r, "VERIFIED", null, "it is gone, and a new spelling of a name is no return", ["named"]);
  put(r, "a.txt", "1\n");
  each(r, "STALE", "files-back", "a file", ["named"]);
  fs.rmSync(path.join(r, "a.txt")); fs.mkdirSync(path.join(r, "a.txt")); put(r, "a.txt/index.js", "1\n");
  each(r, "STALE", "files-back", "a folder that git does not know", ["named"]);
  commit(r);
  each(r, "VERIFIED", null, "a folder that git holds is other work", ["named"]);
});

test("files 9, 10: a folder on the way that became a link is not followed, wherever it leads", () => {
  const r = proven("ways", { "deep/in/v.txt": "1\n", "top.txt": "1\n" }), out = path.join(tmp, "outside");
  put(out, "in/v.txt", "1\n");
  // A junction needs no rights on Windows. Elsewhere it is an ordinary link.
  let back = swap(path.join(r, "deep"), () => fs.symlinkSync(out, path.join(r, "deep"), "junction"));
  each(r, "STALE", "files-type", "the same content, and in another place");
  git(r, "update-index", "--skip-worktree", "deep/in/v.txt");
  each(r, "STALE", "files-type", "and hidden from git", ["named"]);
  git(r, "update-index", "--no-skip-worktree", "deep/in/v.txt"); back();
  back = swap(path.join(r, "deep/in/v.txt"), () => fs.symlinkSync(out, path.join(r, "deep/in/v.txt"), "junction"));
  each(r, "STALE", "files-type", "a junction in the place of a file"); back();
  back = swap(path.join(r, "deep"), () => fs.writeFileSync(path.join(r, "deep"), "a file"));
  each(r, "STALE", "files-gone", "a file in the place of a folder"); back();
  each(r, "VERIFIED", null, "all is as it was");
});

test("files 11: the right to be started counts where git and the disk know it", () => {
  const r = proven("bits", { "run.sh": "echo\n", "other.txt": "1\n" });
  if (!WIN) {
    fs.chmodSync(path.join(r, "run.sh"), 0o755);
    each(r, "STALE", "files-mode", "on the disk");
    git(r, "update-index", "--assume-unchanged", "run.sh");
    each(r, "STALE", "files-mode", "and hidden from git");
    git(r, "update-index", "--no-assume-unchanged", "run.sh");
    git(r, "config", "core.fileMode", "false");
    each(r, "VERIFIED", null, "git was told to leave it");
    git(r, "config", "core.fileMode", "true");
    fs.chmodSync(path.join(r, "run.sh"), 0o644);
  }
  git(r, "update-index", "--chmod=+x", "run.sh"); git(r, "commit", "-q", "-m", "bit");
  if (!WIN) fs.chmodSync(path.join(r, "run.sh"), 0o755);
  each(r, "STALE", "files-changed", "by a commit, with the same content", ["named"]);
});

test("files 12: a submodule and a sparse checkout keep their meaning", () => {
  const sub = made("sub-origin"), r = repo("super");
  git(r, "-c", "protocol.file.allow=always", "submodule", "add", "-q", sub.replace(/\\/g, "/"), "lib");
  const c = commit(r), id = tested(r, "--tier", "focused", "--", pass), at = path.join(r, "lib");
  add(r, "named", c, id);
  each(r, "VERIFIED", null, "as committed", ["named"]);
  put(at, "a.txt", "edit\n");
  each(r, "STALE", "files-edited", "an edit inside", ["named"]);
  git(at, "update-index", "--assume-unchanged", "a.txt");
  each(r, "STALE", "files-edited", "a hidden edit inside", ["named"]);
  git(at, "update-index", "--no-assume-unchanged", "a.txt"); git(at, "commit", "-qam", "more");
  each(r, "STALE", "files-edited", "another commit inside", ["named"]);
  git(at, "reset", "-q", "--hard", "HEAD~1");
  const back = swap(at, () => fs.writeFileSync(at, "x"));
  each(r, "STALE", "files-type", "a file in its place", ["named"]); back();
  git(r, "submodule", "--quiet", "deinit", "-f", "lib");
  each(r, "VERIFIED", null, "not fetched here is no change", ["named"]);

  const s = proven("sparse", { "in/v.txt": "1\n", "out/w.txt": "1\n" });
  git(s, "sparse-checkout", "set", "--no-cone", "/*", "!/out/");
  assert.equal(fs.existsSync(path.join(s, "out/w.txt")), false);
  each(s, "VERIFIED", null, "left out on purpose");
  fs.rmSync(path.join(s, "in/v.txt"));
  each(s, "STALE", "files-gone", "deleted, in the part that is there");
  git(s, "checkout", "-q", "--", "in/v.txt"); git(s, "sparse-checkout", "disable");
  git(s, "update-index", "--skip-worktree", "in/v.txt"); fs.rmSync(path.join(s, "in/v.txt"));
  each(s, "STALE", "files-gone", "deleted, and only the flag says it is left out");
});

test("files 13: every name that git allows is looked at", () => {
  const names = ["with space.txt", "ไทย ก็ได้.txt", "ünï.txt", "'one'.txt", "-dash.txt", ":(top)x.txt", "#a [b] {c}.txt", ...(WIN ? [] : ['"two".txt', "tab\there.txt", "line\nbreak.txt", "back\\slash.txt", "\x07bell\x1b.txt", "end\r"])].filter((n) => !(WIN && n.includes(":")));
  const r = proven("names", Object.fromEntries(names.map((n) => [n, "1\n"])));
  for (const n of names) { put(r, n, "2\n"); each(r, "STALE", "files-edited", JSON.stringify(n)); put(r, n, "1\n"); }
  each(r, "VERIFIED", null, "all is as it was");
});

test("files 14: a flag, a kept size and a kept time hide nothing", () => {
  const r = proven("flags", { "v.txt": "1\n" }), at = path.join(r, "v.txt"), s = fs.statSync(at);
  for (const [on, off] of [["--skip-worktree", "--no-skip-worktree"], ["--assume-unchanged", "--no-assume-unchanged"]]) {
    git(r, "update-index", on, "v.txt");
    fs.writeFileSync(at, "2\n"); fs.utimesSync(at, s.atime, s.mtime);
    assert.equal(git(r, "status", "--porcelain"), "");
    each(r, "STALE", "files-edited", on);
    fs.rmSync(at); fs.mkdirSync(at);
    each(r, "STALE", "files-type", `${on}, a folder`);
    fs.rmdirSync(at); fs.writeFileSync(at, "1\n");
    git(r, "update-index", off, "v.txt");
  }
  fs.writeFileSync(at, "2\n"); fs.utimesSync(at, s.atime, s.mtime);
  each(r, "STALE", "files-edited", "the same size and time");
  fs.writeFileSync(at, "1\n"); put(r, "new.txt", "1\n");
  each(r, "STALE", "files-new", "a new file, when no commit says which files are meant", ["bare"]);
  each(r, "VERIFIED", null, "a new file of somebody else", ["named"]);
});

test("files 15: git that fails, or says less than it should, proves nothing", (t) => {
  const r = proven("broken", { "v.txt": "1\n" });
  if (WIN) {
    fs.renameSync(path.join(r, ".git/index"), path.join(r, ".git/index.kept")); fs.writeFileSync(path.join(r, ".git/index"), "no index");
    each(r, "UNVERIFIED", "files-unread", "a broken index");
    return t.diagnostic("a stand-in for git needs a system that starts scripts by their name");
  }
  const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim(), bin = path.join(tmp, "bin"), PATH = `${bin}:${process.env.PATH}`;
  const fake = (when, then) => { put(bin, "git", `#!/bin/sh\ncase " $* " in ${when}) ${then};; esac\nexec "${real}" "$@"\n`); fs.chmodSync(path.join(bin, "git"), 0o755); };
  fs.utimesSync(path.join(r, "v.txt"), new Date(), new Date()); // so that nobody knows the file from before
  for (const [word, only] of [["hash-object"], ["ls-files"], ["status", ["bare"]], ["for-each-ref"], ["'worktree list'"], ["ls-tree"], ["rev-list", ["named"]], ["cat-file", ["named"]], ["log", ["named"]]])
    for (const [what, then] of [["fails", "exit 128"], ["is killed", "kill -9 $$"], ["says nothing", "exit 0"]]) {
      if (what === "says nothing" && ["ls-files", "status", "rev-list", "'worktree list'"].includes(word)) continue; // that is an answer, for an empty place
      fake(`*" ${word.replace(/'/g, "").replace(" ", '"*"')} "*`.replace(/"\*" /, '" "'), then);
      const w = works(r, { PATH });
      for (const k of only || ["named", "bare"]) assert.notEqual(w[k].status, "VERIFIED", `${word} ${what}, ${k}`);
    }
  each(r, "VERIFIED", null, "git answers again");
});

test("the folder of a commit on no branch is looked at, and work that is nowhere is not proven", () => {
  const r = repo("off"), wt = path.join(tmp, "off tree");
  git(r, "worktree", "add", "-q", "--detach", wt);
  put(wt, "v.txt", "1\n"); const c = commit(wt), id = tested(wt, "--tier", "focused", "--", pass);
  add(wt, "named", c, id); add(wt, "bare", id);
  each(r, "VERIFIED", null, "as committed");
  put(wt, "v.txt", "2\n");
  each(r, "STALE", "files-edited", "an edit there");
  put(wt, "v.txt", "1\n"); git(wt, "checkout", "-q", "--detach", "main");
  each(r, "UNVERIFIED", "nowhere", "nothing holds the commit now", ["named"]);
});

test("a line of the record that cannot be read may be a newer failure", () => {
  const r = proven("torn", { "v.txt": "1\n" }), whole = fs.readFileSync(log(r), "utf8");
  fs.appendFileSync(log(r), `${whole.trim().split("\n").at(-1).slice(0, 40)}\n`);
  each(r, "VERIFIED", null, "the start of a line that stands whole as well");
  fs.appendFileSync(log(r), '{"at":"2026-01-01","result":"fa\n');
  each(r, "UNVERIFIED", "runs-damaged", "another one");
  add(r, "named", tested(r, "--tier", "focused", "--", pass));
  each(r, "VERIFIED", null, "checked again", ["named"]);
});

test("a commit that is not here leaves a part of the work open", () => {
  const r = proven("part", { "v.txt": "1\n" });
  add(r, "named", "commit:deadbeef1234");
  each(r, "REPORTED", "partly", "one of two commits", ["named"]);
});

// The 22 cases of evidence from before and after, one task each. old: the files before the work. now: with the work.
test("before and after: only a check after the work speaks for it", () => {
  const r = repo("order", "--test", `full=${pass}`), one = "focused";
  tested(r, "--tier", one, "--", pass);
  const old = git(r, "rev-parse", "HEAD^{tree}");
  const want = {}, w = (n, status, evidence, code) => { put(r, `f${n}.txt`, "1\n"); const c = commit(r), now = git(r, "rev-parse", "HEAD^{tree}"); const run = (result, tree = now, more = {}) => like(r, { result, tree, input: tree, tier: one, ...more }); add(r, `c${n}`, ...evidence(c, run, `c${n}`)); want[`c${n}`] = [status, code]; };
  w(1, "REPORTED", (c) => [c], "commit-only");
  w(2, "REPORTED", (c, run) => [c, `before:${run("pass")}`], "before-only");
  w(3, "REPORTED", (c, run) => [c, `before:${run("fail", old)}`], "commit-only");
  w(4, "REPORTED", (c, run) => [c, `before:${run("timeout", old)}`], "commit-only");
  w(5, "VERIFIED", (c, run) => [c, run("pass")], "pass");
  w(6, "FAILED", (c, run) => [c, run("fail")], "red");
  w(7, "VERIFIED", (c, run) => [c, `before:${run("fail", old)}`, run("pass")], "red-before");
  w(8, "FAILED", (c, run) => [c, `before:${run("pass")}`, run("fail")], "red");
  w(9, "FAILED", (c, run) => [c, `before:${run("pass")}`, run("timeout")], "red");
  w(10, "REPORTED", (c, run) => [c, `before:${run("fail", old)}`, run("interrupted")], "unfinished");
  w(11, "REPORTED", (c, run) => [`before:${run("pass")}`], "before-only");
  w(13, "VERIFIED", (c, run) => [c, `before:${run("fail", old)}`, run("pass")], "red-before");
  w(14, "VERIFIED", (c, run) => [c, `before:${run("fail")}`, run("pass")], "pass");
  w(15, "REPORTED", (c, run) => { const x = run("pass"); return [c, x, `before:${x}`]; }, "before-only");
  w("15b", "REPORTED", (c, run) => { const x = run("pass"); return [c, `before:${x}`, x]; }, "before-only");
  w(16, "REPORTED", (c, run, task) => [c, `before:${run("pass", undefined, { task })}`], "before-only");
  w(18, "REPORTED", (c, run) => { const x = run("pass"); fs.appendFileSync(log(r), `${JSON.stringify({ kind: "shared", at: new Date().toISOString(), of: x, task: "c18", gave: "pass" })}\n`); return [c, `before:${x}`]; }, "before-only");
  w(19, "REPORTED", (c, run) => { const x = run("pass"); put(HOME, `activity/${new Date().toISOString().slice(0, 7)}.jsonl`, `${JSON.stringify({ at: new Date().toISOString(), kind: "policy", project: "order", decision: "reuse", run: x, task: "c19" })}\n`); return [c, `before:${x}`]; }, "before-only");
  w(20, "VERIFIED", (c, run) => [c, `before:${run("fail", old, { cmd: "something else" })}`, run("pass")], "pass");
  put(r, "shot.png", "1"); put(r, "out.csv", "1");
  w(21, "REPORTED", (c) => [c, "--work ui", "before:shot.png", "before:out.csv"], "commit-only");
  w(22, "REPORTED", (c, run) => [c, "--work bug", `before:${run("pass")}`], "before-only");
  w("3b", "FAILED", (c, run) => [c, `before:${run("fail")}`], "red"); // called "before", and yet on the files as they are now
  tested(r, "--tier", one, "--", pass);
  add(r, "c12", lines(r).filter((x) => x.result).at(-1).exec); want.c12 = ["VERIFIED", "pass"];
  const all = works(r);
  assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, all[k].status])), Object.fromEntries(Object.entries(want).map(([k, [s]]) => [k, s])));
  for (const [k, [, code]] of Object.entries(want)) assert.ok(codes(all[k]).includes(code), `${k}: ${codes(all[k])}`);
  for (const k of ["c14", "c20"]) assert.equal(codes(all[k]).includes("red-before"), false, `${k}: not a fault that the work mended`);
  assert.deepEqual([all.c21.missing.includes("picture"), all.c21.approval, all.c22.missing.includes("before")], [true, "none", true]);
  // The full test is found by its files alone. It would speak for all of the work above, so it has a repository of its own.
  const s = repo("order17", "--test", `full=${pass}`);
  const was = git(s, "rev-parse", "HEAD^{tree}"); put(s, "f.txt", "1\n"); const c = commit(s), whole = tested(s, "--tier", "full");
  fs.writeFileSync(log(s), `${JSON.stringify({ ...lines(s).find((x) => x.exec === whole), exec: "00000000000000bb", result: "fail", tree: was, input: was, at: "2026-01-01T00:00:01.000Z", started: "2026-01-01T00:00:00.000Z" })}\n${fs.readFileSync(log(s), "utf8")}`);
  add(s, "free", c); add(s, "c17", c, `before:${whole}`);
  const { free, c17 } = works(s);
  assert.equal(codes(free).includes("red-before"), false, "the full test failed before, and nothing says for whose work");
  assert.deepEqual([free.status, c17.status, codes(c17).includes("before-only")], ["VERIFIED", "REPORTED", true]);
  // What the owner says settles no work that a test has to settle.
  const accept = (w) => { const f = path.join(HOME, "evidence/g/order.jsonl"); put(path.dirname(f), "order.jsonl", `${fs.existsSync(f) ? fs.readFileSync(f, "utf8") : ""}${JSON.stringify({ id: `a${w.task}`, at: new Date().toISOString(), for: w.for, type: "approval", source: "operator", verdict: "accept", basis: w.basis })}\n`); };
  for (const k of ["c22", "c2", "c5"]) accept(all[k]);
  const then = works(r);
  assert.deepEqual(["c22", "c2", "c5"].map((k) => [then[k].status, then[k].approval]), [["REPORTED", "accepted"], ["REPORTED", "accepted"], ["VERIFIED", "accepted"]]);
  // The numbers follow the same rule.
  const m = Object.fromEntries(JSON.parse(ok(run(["--json"], r, { script: "metrics.mjs" }))).metrics.map((x) => [x.id, x])), list = Object.values(then);
  assert.equal(m.verified.num, list.filter((x) => x.verification === "VERIFIED").length);
  assert.equal(m.first.den, list.filter((x) => x.runs.some((y) => y.link !== "before" && y.link !== "same files" && y.seen && !y.before)).length);
  assert.equal(m.coverage.num, list.filter((x) => x.commits.length || x.runs.some((y) => y.seen && !y.before)).length);
});

// Which run and which commit belong to which project. The dates are fixed, so equal commits are equal on every day.
const dated = { ...env, GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z", GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z" };
const at = (cwd, more, ...args) => { const r = spawnSync("git", args, { cwd, env: { ...dated, ...more }, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const same = (name, more = {}, text = "1\n") => { const r = path.join(tmp, name); fs.mkdirSync(r); at(r, more, "init", "-q", "-b", "main"); at(r, more, "config", "core.autocrlf", "false"); put(r, "v.txt", text); at(r, more, "add", "-A"); at(r, more, "commit", "-q", "-m", "one"); ok(run(["set", "--name", name, "--group", "g", "--mode", "ask", "--trunk", "main", "--upstream", "none", "--test", `full=${pass}`], r, { script: "project.mjs" })); return [r, at(r, {}, "rev-parse", "HEAD")]; };

test("projects A, C: another repository with another commit, also when the files are the same", () => {
  const [a, ca] = same("pa"), [b, cb] = same("pb", {}, "2\n"), [c, cc] = same("pc", { GIT_AUTHOR_DATE: "2026-02-02T00:00:00Z" });
  assert.notEqual(ca, cb); assert.notEqual(ca, cc); assert.equal(git(a, "rev-parse", "HEAD^{tree}"), git(c, "rev-parse", "HEAD^{tree}"));
  const id = tested(a, "--tier", "full");
  for (const [r, own] of [[b, cb], [c, cc]]) {
    add(r, "theirs", ca); add(r, "run", own, `run:${id}`);
    const w = works(r);
    assert.deepEqual([w.theirs.status, w.theirs.why.find((x) => x.code === "commit-elsewhere")?.project], ["REPORTED", "pa"]);
    assert.deepEqual([w.run.status, codes(w.run).includes("run-missing")], ["REPORTED", true], "equal files are not enough to use the run of another project");
  }
});

test("projects B, F, G: two repositories with one commit id, one task name, one run id and one session", () => {
  const [a, ca] = same("ea"), [b, cb] = same("eb");
  assert.equal(ca, cb, "one and the same commit");
  const id = tested(a, "--tier", "full", "--task", "login");
  for (const r of [a, b]) add(r, "login", ca, `run:${id}`);
  let wa = works(a).login, wb = works(b).login;
  assert.equal(wa.status, "VERIFIED");
  assert.deepEqual([wb.status, wb.runs.length], ["REPORTED", 0], "the run of the other project is not this one's");
  assert.ok(!codes(wb).some((x) => ["commit-missing", "commit-elsewhere"].includes(x)) && codes(wb).includes("run-missing"), "the commit is here as well");
  const own = tested(b, "--tier", "full", "--task", "login");
  assert.notEqual(own, id, "nothing was shared between them");
  wb = works(b).login;
  assert.deepEqual([wb.status, wb.runs.map((x) => x.id)], ["VERIFIED", [own]], "its own run proves it");
  // The same number of a run in both, with another result in each.
  const row = lines(a).find((x) => x.exec === id);
  fs.writeFileSync(log(b), `${JSON.stringify({ ...row, result: "fail" })}\n`);
  assert.deepEqual([works(a).login.status, works(b).login.status], ["VERIFIED", "FAILED"]);
});

test("projects D, E: another worktree and another branch of one repository share its record", () => {
  const [r, c] = same("da"), wt = path.join(tmp, "da tree");
  git(r, "worktree", "add", "-q", "-b", "feat/x", wt);
  const id = tested(r, "--tier", "full");
  add(wt, "same", c, id);
  assert.equal(works(r).same.status, "VERIFIED", "the same commit in another folder");
  put(wt, "v.txt", "2\n"); const d = commit(wt);
  add(wt, "moved", d, id);
  assert.deepEqual([works(r).moved.status, codes(works(r).moved).includes("run-other-files")], ["REPORTED", true], "the run of the other branch saw other files");
  add(wt, "moved", tested(wt, "--tier", "full"));
  assert.equal(works(r).moved.status, "VERIFIED");
  put(wt, "v.txt", "3\n");
  assert.deepEqual([works(r).moved.status, works(r).same.status], ["STALE", "VERIFIED"], "an edit counts for the work of its own branch");
});

test("projects H: a clone brings no runs with it, and a run in two copied records counts once in the numbers", () => {
  const [a, ca] = same("ha"), id = tested(a, "--tier", "full"), b = path.join(tmp, "hb"), c = path.join(tmp, "hc");
  git(tmp, "clone", "-q", a.replace(/\\/g, "/"), b); fs.cpSync(a, c, { recursive: true });
  for (const [r, n] of [[a, "ha"], [b, "hb"], [c, "hc"]]) { ok(run(["set", "--name", n, "--group", "copies", "--mode", "ask", "--trunk", "main", "--upstream", "none", "--test", `full=${pass}`], r, { script: "project.mjs" })); if (r !== a) add(r, "w", ca, `run:${id}`); }
  assert.deepEqual([works(b).w.status, codes(works(b).w).includes("run-missing")], ["REPORTED", true]);
  assert.equal(works(c).w.status, "VERIFIED", "the record came with the folder, and the files are the ones it saw");
  put(c, "v.txt", "2\n");
  assert.equal(works(c).w.status, "STALE");
  const runs = (...scope) => JSON.parse(ok(run([...scope, "--json"], a, { script: "metrics.mjs" }))).metrics.find((x) => x.id === "runs").value;
  assert.deepEqual([runs("--project", "ha"), runs("--project", "hc"), runs("--group", "copies")], [1, 1, 1]);
});

test("reading writes nothing into the project", () => {
  const r = proven("quiet", { "v.txt": "1\n" }), list = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const p = path.join(e.parentPath, e.name), s = fs.statSync(p); return `${p} ${s.size} ${s.mtimeMs}`; }).sort();
  put(r, "v.txt", "2\r\n");
  fs.rmSync(path.join(r, ".git/instinct/files.json"));
  const was = list(r); works(r);
  assert.deepEqual(list(r), was);
});
