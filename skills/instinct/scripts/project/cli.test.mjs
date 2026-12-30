// A mistyped command line does nothing: no test, no server, no hook, no file. Each case compares every file before and
// after, and the stand-ins for real work leave a marker when they run.
// Run: node --test skills/instinct/scripts/project/cli.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), plugin = path.resolve(here, "../../../..");
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "instinct cli test ")));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const HOME = path.join(tmp, "home"), MARK = path.join(tmp, "marker");
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ORCA/.test(k))), INSTINCT_HOME: HOME, MARK, INSTINCT_GH_STUB: path.join(tmp, "mark.mjs"), GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
// A dashboard that starts by mistake would never end, so every run has a limit.
const run = (script, args, cwd = root, more = {}) => spawnSync(process.execPath, [path.join(here, script), ...args], { cwd, env: { ...env, ...more }, encoding: "utf8", input: "", timeout: 20000 });
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const tree = (dir) => (fs.existsSync(dir) ? Object.fromEntries(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).map((e) => { const p = path.join(e.parentPath, e.name); return [path.relative(dir, p), e.isFile() ? fs.readFileSync(p, "latin1") : "folder"]; })) : {});
const ran = () => { const yes = fs.existsSync(MARK); fs.rmSync(MARK, { force: true }); return yes; };

// Says that it ran, and with which words.
put(path.join(tmp, "mark.mjs"), `import fs from "node:fs"; fs.appendFileSync(process.env.MARK, JSON.stringify(process.argv.slice(2)) + "\\n"); console.log(JSON.stringify(process.argv.slice(2))); process.exit(Number(process.env.CODE || 0));`);
const suite = `node "${path.join(tmp, "mark.mjs").replace(/\\/g, "/")}"`;
const root = path.join(tmp, "งาน one");
put(path.join(root, "docs/task/a.md"), "---\ntype: task\nstatus: open\n---\n\n# A\n\n**Goal:** a.\n");
put(path.join(root, "test.mjs"), fs.readFileSync(path.join(tmp, "mark.mjs")));
git(root, "init", "-q", "-b", "main");
git(root, "add", "-A");
git(root, "commit", "-q", "-m", "init");
const bare = path.join(tmp, "no repository");
fs.mkdirSync(bare);
{
  const r = run("project.mjs", ["set", "--name", "app", "--group", "shop", "--trunk", "main", "--test", `full=${suite} full`, "--test", `affected=${suite} affected`, "--test-env", `${suite} probe`]);
  assert.equal(r.status, 0, r.stderr);
  for (const a of [["bugs.mjs", "add", "--text", "one"], ["questions.mjs", "add", "--text", "one?", "--blocks", "step 1"], ["worklog.mjs", "add", "--kind", "note", "--text", "one"]]) assert.equal(run(a[0], a.slice(1)).status, 0);
  ran();
}

// Runs one command line and requires that nothing at all changed and nothing ran.
function still(script, args, { status, says, cwd = root, env: more } = {}) {
  const why = `${script} ${args.join(" ")}`, before = tree(tmp);
  const r = run(script, args, cwd, more);
  assert.equal(r.error, undefined, `${why}: it did not end`);
  assert.equal(ran(), false, `${why}: something ran`);
  assert.deepEqual(tree(tmp), before, `${why}: files changed`);
  assert.equal(r.status, status, `${why}\n${r.stdout}${r.stderr}`);
  if (says) assert.match(r.stdout + r.stderr, says, why);
  return r;
}
const COMMANDS = {
  "test-runs.mjs": ["policy", "run", "record", "void", "check", "since", "stats"], "project.mjs": ["workflow", "show", "detect", "set", "machine", "list", "audit", "order"],
  "guard.mjs": ["install", "remove", "status"], "bugs.mjs": ["add", "pull", "next", "done", "release", "list", "limits"], "questions.mjs": ["add", "list", "answer", "applied"],
  "worklog.mjs": ["add", "query", "last-report", "report-path"], "dashboard.mjs": [null, "serve", "evidence"], "docs-check.mjs": [null, "check", "index"],
  "health.mjs": [null, "check", "hooks"], "evidence.mjs": [null, "status", "audit", "add", "accept", "reject"], "metrics.mjs": [null, "show"],
};
const every = Object.entries(COMMANDS).flatMap(([script, list]) => list.map((c) => [script, c ? [c] : []]));

test("help says how to use a script and does nothing else, in any folder and with no record", () => {
  for (const [script, command] of every) still(script, [...command, "--help"], { status: 0, says: /^Usage:/ });
  for (const script of Object.keys(COMMANDS)) {
    still(script, ["--help"], { status: 0, says: /^Usage:/ });
    still(script, ["-h"], { status: 0, says: /^Usage:/, cwd: bare, env: { INSTINCT_HOME: path.join(tmp, "no home") } });
  }
  for (const args of [["run", "-h"], ["run", "--tier", "full", "--help"], ["run", "--help", "--tier", "full", "--", "node", "test.mjs"]]) still("test-runs.mjs", args, { status: 0, says: /^Usage:/ });
  // A record nobody can read is no reason to refuse the usage.
  const broken = path.join(tmp, "broken home");
  put(path.join(broken, "projects.json"), "{");
  still("test-runs.mjs", ["run", "--help"], { status: 0, env: { INSTINCT_HOME: broken } });
});

test("an option a command does not know stops it before it does anything", () => {
  for (const [script, command] of every) {
    still(script, [...command, "--unknown"], { status: 2, says: /--unknown/ });
    still(script, [...command, "--dryrun=yes"], { status: 2, says: /--dryrun/ });
    still(script, [...command, "-x"], { status: 2, says: /-x/ });
    // evidence.mjs audit never writes, and takes the word for callers that want to be sure.
    if (command[0] !== "run" && !(script === "evidence.mjs" && command[0] === "audit")) still(script, [...command, "--dry-run"], { status: 2, says: /--dry-run/ });
  }
  // After good options too, in commands that write.
  still("test-runs.mjs", ["run", "--tier", "full", "--dryrun"], { status: 2, says: /--dryrun[\s\S]*--dry-run/ });
  still("test-runs.mjs", ["record", "--tier", "full", "--cmd", "x", "--result", "pass", "--unknown"], { status: 2 });
  still("project.mjs", ["set", "--name", "app", "--mode", "auto", "--modee", "auto"], { status: 2 });
  still("bugs.mjs", ["add", "--text", "two", "--tickets", "A-1"], { status: 2 });
  still("bugs.mjs", ["next", "--jsn"], { status: 2 });
  still("questions.mjs", ["add", "--text", "x?", "--blocks", "y", "--project", "app"], { status: 2, says: /--project/ });
  still("questions.mjs", ["answer", "Q1", "--text", "yes", "--bye", "x"], { status: 2 });
  still("worklog.mjs", ["add", "--kind", "done", "--text", "x", "--evidense", "y"], { status: 2 });
  still("worklog.mjs", ["report-path", "--name", "2026-W01", "--groupe", "new"], { status: 2 });
  still("dashboard.mjs", ["serve", "--prot", "0"], { status: 2 });
  still("dashboard.mjs", ["--port", "0"], { status: 2, says: /--port/ });
  for (const key of ["__proto__", "constructor", "_", "rest"]) still("test-runs.mjs", ["run", "--tier", "full", `--${key}`, "x"], { status: 2 });
});

test("a missing value, a wrong value, a second value or a stray word stops the command", () => {
  const cases = [
    ["test-runs.mjs", ["run"], /--tier/], ["test-runs.mjs", ["run", "--tier"], /--tier needs a value/], ["test-runs.mjs", ["run", "--tier", "--who", "x"], /--tier needs a value/],
    ["test-runs.mjs", ["run", "--tier", "invalid"], /focused, affected, full/], ["test-runs.mjs", ["run", "--tier="], /focused, affected, full/],
    ["test-runs.mjs", ["run", "--tier", "full", "--tier", "affected"], /--tier[\s\S]*twice|twice[\s\S]*--tier/], ["test-runs.mjs", ["run", "--tier", "full", "--dry-run=no"], /--dry-run takes no value/],
    ["test-runs.mjs", ["run", "--tier", "full", "node", "test.mjs"], /after --/], ["test-runs.mjs", ["run", "--tier", "full", "--"], /after --/], ["test-runs.mjs", ["run", "--tier", "full", "--", ""], /after --/],
    ["test-runs.mjs", ["run", "--again", "x", "--tier", "full"], /--again/], ["test-runs.mjs", ["run", "--again", "x", "--", "node", "test.mjs"], /--again/],
    ["test-runs.mjs", ["check", "--tier", "full", "--", "x"], /after --/], ["test-runs.mjs", ["rnu", "--tier", "full"], /rnu/], ["test-runs.mjs", [], /Usage/],
    ["test-runs.mjs", ["record", "--tier", "full", "--cmd", "x", "--result", "pass", "--seconds", "soon"], /--seconds/], ["test-runs.mjs", ["record", "--tier", "full", "--result", "pass"], /--cmd/],
    ["test-runs.mjs", ["run", "--tier", "full", "--dir", path.join(tmp, "nowhere")], /--dir/], ["test-runs.mjs", ["void", "--run", "x"], /--why/], ["test-runs.mjs", ["since", "--every", "0"], /--every/],
    ["project.mjs", ["set", "--name", "app", "--mode", "yolo"], /ask, auto/], ["project.mjs", ["set", "--docs", "adr"], /key.*value/], ["project.mjs", ["set", "--test", "fast=x"], /focused/],
    ["project.mjs", ["set", "--name", "app", "--name", "other"], /twice/], ["project.mjs", ["order", "--clear", "--what", "x"], /--clear/], ["project.mjs", ["order", "--what", "x", "--quote", "y", "--minutes", "999"], /--minutes/], ["project.mjs", ["show", "app"], /app/],
    ["bugs.mjs", ["done", "B1", "B2", "--result", "duplicate", "--note", "x"], /B2/], ["bugs.mjs", ["limits", "--daily", "many"], /--daily/], ["bugs.mjs", ["pull", "--limit", "all"], /--limit/], ["bugs.mjs", ["release", "--note", "x"], /<id>/],
    ["questions.mjs", ["list", "--answered", "--every"], /--answered/], ["questions.mjs", ["applied"], /<id>/], ["worklog.mjs", ["query", "--from", "soon"], /YYYY-MM-DD/], ["worklog.mjs", ["add", "--kind", "loud", "--text", "x"], /milestone/],
    ["evidence.mjs", ["add", "--for", "x"], /--evidence/], ["evidence.mjs", ["add", "--evidence", "x"], /--for/], ["evidence.mjs", ["reject", "--for", "x"], /--why/], ["evidence.mjs", ["status", "--status", "good"], /verified/], ["evidence.mjs", ["status", "--all", "--project", "app"], /only one/], ["health.mjs", ["--harness", "vim"], /claude, codex/], ["worklog.mjs", ["add", "--kind", "done", "--text", "x", "--work", "play"], /bug, feature/],
    ["dashboard.mjs", ["srve"], /srve/], ["dashboard.mjs", ["serve", "--port", "http"], /--port/], ["dashboard.mjs", ["serve", "--hours", "0"], /--hours/], ["dashboard.mjs", ["--days", "week"], /--days/], ["docs-check.mjs", ["indx"], /indx/], ["guard.mjs", ["instal"], /instal/],
  ];
  for (const [script, args, says] of cases) still(script, args, { status: 2, says });
});

test("a short option after an option that takes a value is not that value", () => {
  const R = "test-runs.mjs", at = ["run", "--tier", "full"];
  for (const key of ["--who", "--task"]) {
    for (const word of ["-h", "--help"]) {
      still(R, [...at, key, word], { status: 0, says: /^Usage:/ });
      still(R, [...at, key, word], { status: 0, says: /^Usage:/, cwd: bare });
    }
    for (const word of ["-x", "-x=1", "-help", "-?", "-x "]) still(R, [...at, key, word], { status: 2, says: new RegExp(`${key}=-`) });
    still(R, [...at, key], { status: 2, says: new RegExp(`${key} needs a value`) });
    for (const word of ["-h", "-x", "--help"]) still(R, [...at, `${key}=${word}`, "--dry-run"], { status: 0, says: /^DRY RUN/ });
    // These start with a dash and are no option: text, a number, and the lone dash.
    for (const word of ["- one", "-h is in this text", "see -h", "-5", "-.5", "-", "-ไม่ปัด"]) still(R, [...at, key, word, "--dry-run"], { status: 0, says: /^DRY RUN/ });
  }
  assert.match(still(R, [...at, "--dry-run", "--", "node", "test.mjs", "-h"], { status: 0 }).stdout, /node test\.mjs -h/);
  // Every option of every command, whatever it takes and whatever the command would do.
  let tried = 0;
  for (const [script, command] of every) {
    const takes = run(script, [...command, "--unknown"]).stderr.match(/ takes (.*)\. --help/)[1].match(/--[a-z][a-z-]*/g);
    for (const key of takes) {
      still(script, [...command, key, "-h"], { status: 0, says: /^Usage:/ });
      still(script, [...command, key, "-x"], { status: 2, says: /-x/ });
      tried++;
    }
  }
  assert.ok(tried > 90, `${tried} options tried`);
  // What the = form gives arrives as it was written.
  assert.equal(run("worklog.mjs", ["add", "--kind", "note", "--text=-h", "--evidence=-x", "--evidence", "-1"]).status, 0);
  const last = JSON.parse(run("worklog.mjs", ["query", "--no-derive", "--json"]).stdout).events.at(-1);
  assert.deepEqual([last.text, last.evidence], ["-h", ["-x", "-1"]]);
});

test("a dry run names the command, and runs neither it nor the project's probes", () => {
  still("test-runs.mjs", ["run", "--tier", "affected", "--dry-run"], { status: 0, says: /mark\.mjs" affected/ });
  still("test-runs.mjs", ["run", "--tier", "full", "--dry-run"], { status: 0, says: /mark\.mjs" full\ntier: +full/ });
  const r = still("test-runs.mjs", ["run", "--dry-run", "--tier", "affected", "--", "node", "test.mjs", "--help"], { status: 0, says: /node test\.mjs --help/ });
  assert.match(r.stdout, /not (run|checked)[\s\S]*mark\.mjs" probe/i, "it says that the environment was not read");
  still("test-runs.mjs", ["run", "--tier", "focused", "--dry-run"], { status: 1, says: /No focused command is recorded/ });
  const sub = path.join(root, "docs");
  assert.ok(still("test-runs.mjs", ["run", "--tier", "focused", "--dry-run", "--", "x"], { status: 0, cwd: sub }).stdout.includes(sub));
  assert.ok(!still("test-runs.mjs", ["run", "--tier", "full", "--dry-run"], { status: 0, cwd: sub }).stdout.includes(sub), "the recorded command runs at the top");
});

test("everything after -- belongs to the command, and its exit code comes back", () => {
  const args = (...a) => { const r = run("test-runs.mjs", ["run", "--tier", "affected", "--", ...a]); return [r.status, fs.existsSync(MARK) ? fs.readFileSync(MARK, "utf8").trim().split("\n").filter((l) => !l.includes("probe")).map((l) => JSON.parse(l)) : [], ran()]; };
  for (const words of [["--help"], ["-h"], ["--dry-run"], ["--tier", "full", "--tier"], ["--unknown=1"], ["a b", "ไทย ๆ", "--name=x y"], ["C:\\a b\\c", "/tmp/x"], ["--", "x"]]) assert.deepEqual(args("node", "test.mjs", ...words).slice(0, 2), [0, [words]], words.join(" "));
  assert.deepEqual(args(`node test.mjs "a b" --help`).slice(0, 2), [0, [["a b", "--help"]]], "one argument is a whole command line");
  assert.equal(run("test-runs.mjs", ["run", "--tier", "affected", "--", "node", "test.mjs"], root, { CODE: "7" }).status, 7);
  const failed = JSON.parse(run("test-runs.mjs", ["policy", "--event", "task-complete", "--cmd", "node test.mjs", "--json"]).stdout).failures;
  assert.equal(failed.length, 1);
  assert.equal(run("test-runs.mjs", ["run", `--again=${failed[0].id}`]).status, 0);
  ran();
});

test("a right command line means what it meant, in both spellings", () => {
  const set = (...args) => { const r = run("project.mjs", ["set", ...args]); assert.equal(r.status, 0, r.stderr); return JSON.parse(fs.readFileSync(path.join(HOME, "projects.json"), "utf8")).projects.app; };
  const rec = set("--docs", "adr=docs/a", "--docs=confirmed=docs/ข้อ ตกลง", "--test=focused=node test.mjs --only=a", "--test", "full=npm test", "--read", "docs/a=why", "--read", "docs/b=what = this", "--test-env", "node -v", "--test-env=git --version", "--reviewers", "@nok,lek", "--upstream=none");
  assert.deepEqual([rec.docs, rec.tests.focused, rec.tests.full, rec.read.map((r) => r.what), rec.testEnv, rec.reviewers, rec.upstream], [{ adr: "docs/a", confirmed: "docs/ข้อ ตกลง" }, "node test.mjs --only=a", "npm test", ["why", "what = this"], ["node -v", "git --version"], ["nok", "lek"], null]);
  // PowerShell 5 drops an empty argument, and these two forget their answer without a value.
  const less = set("--reviewers", "--test-env", "--trunk=");
  assert.deepEqual([less.reviewers, less.testEnv, less.trunk], [undefined, undefined, undefined]);
  const q = run("questions.mjs", ["add", "--text", "- ปัดขึ้นไหม?", "--blocks=--", "--choice", "ใช่", "--choice", "ไม่"]);
  assert.equal(q.status, 0, q.stderr);
  const asked = JSON.parse(run("questions.mjs", ["list", "--json"]).stdout).questions.at(-1);
  assert.deepEqual([asked.text, asked.blocks, asked.choices], ["- ปัดขึ้นไหม?", "--", ["ใช่", "ไม่"]]);
  const w = run("worklog.mjs", ["add", "--kind=done", "--text", "-5 baht is right now", "--evidence", "a", "--evidence", "b c"]);
  assert.equal(w.status, 0, w.stderr);
  assert.deepEqual(JSON.parse(run("worklog.mjs", ["query", "--no-derive", "--json"]).stdout).events.at(-1).evidence, ["a", "b c"]);
  const out = path.join(tmp, "a page.html");
  assert.equal(run("dashboard.mjs", ["--out", out, "--days", "3"], bare).status, 0);
  assert.ok(fs.existsSync(out));
  assert.match(run("docs-check.mjs", ["--dir", root, "index"], bare).stdout, /wrote docs\/task\/README\.md/, "a command after an option is not ignored");
});

test("a value that is refused late leaves the files of the project where they were", () => {
  still("project.mjs", ["set", "--group", "moved", "--trunk", "nowhere"], { status: 1, says: /no branch nowhere/ });
  put(path.join(HOME, "worklog/taken/app/x.jsonl"), "{}\n");
  still("project.mjs", ["set", "--group", "taken"], { status: 1, says: /already exists/ });
  assert.equal(run("bugs.mjs", ["list"]).stdout.includes("one"), true);
});

test("the commands in the docs, skills and hooks are ones the scripts take", () => {
  const files = ["README.md", "docs", "skills", "hooks"].flatMap((p) => (p.endsWith(".md") ? [p] : fs.readdirSync(path.join(plugin, p), { recursive: true }).map((f) => path.join(p, f)))).filter((f) => /\.(md|json)$/.test(f) && !/node_modules|proposals|[\\/]task[\\/]/.test(f));
  const names = Object.keys(COMMANDS).map((s) => s.replace(".mjs", "")).join("|"), seen = [];
  for (const f of files) {
    const text = fs.readFileSync(path.join(plugin, f), "utf8").replace(/\\\r?\n\s*/g, " ");
    // One command ends with its line, its code mark, or the comment or pipe after it.
    for (const [, script, tail] of text.matchAll(new RegExp(`(?<![\\w-])(${names})\\.mjs"?((?: +(?:"[^"\\n]*"|\\[[^\\]\\n]*\\]\\.*|<[^>\\n]*>\\S*|[^\\s\`"#|)]+\\)?))+)`, "g"))) {
      const words = (tail.replace(/[[\]]|\.\.\./g, " ").match(/(?:[^\s"]+|"[^"]*")+/g) || []).map((w) => w.replace(/"/g, ""));
      const cut = words.indexOf("--"), mine = cut < 0 ? words : words.slice(0, cut);
      if (!COMMANDS[`${script}.mjs`].includes(mine[0]) && !mine[0]?.startsWith("--")) continue; // the name in a sentence
      const options = [...new Set(mine.filter((w) => w.startsWith("--")).map((w) => w.replace(/[=.,].*/, "")))];
      seen.push(`${script} ${mine[0]?.startsWith("--") ? "" : mine[0]} ${options.join(" ")}`);
    }
  }
  const unique = [...new Set(seen)];
  assert.ok(unique.length > 40, `${unique.length} different commands found`);
  for (const line of unique) {
    const [script, command, ...options] = line.split(" ");
    for (const option of options.filter(Boolean)) {
      // The unknown word at the end stops it, so only the complaint about this option matters.
      const r = run(`${script}.mjs`, [command, `${option}`, "--stop-here"].filter(Boolean));
      assert.equal(r.status, 2, line);
      assert.ok(!new RegExp(`(Unknown option|does not take) ${option}\\b(?!-)`).test(r.stderr), `${line}: ${r.stderr}`);
    }
  }
  ran();
});
