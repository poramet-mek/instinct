// Every test works in its own throwaway folder, with a throwaway home. No real installation is read or changed.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "install test ")));
const home = path.join(tmp, "home");
fs.mkdirSync(home);
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
const has = (...p) => fs.existsSync(path.join(...p));

// A small source, so that a test can change what the next version holds.
function source(name, files = {}) {
  const src = path.join(tmp, name);
  const all = {
    "skills/one/SKILL.md": "one, see [docs](../../docs/guide.md)\n", "skills/one/run.sh": "echo 1\n", "skills/two/SKILL.md": "two\n",
    "docs/guide.md": "guide, see [one](../skills/one/SKILL.md)\n", "agents/helper.md": "---\ndescription: helps\n---\nHelp.\n",
    ".claude-plugin/plugin.json": '{"version":"1.0.0"}\n', "hooks/claude-code.json": '{"hooks":{}}\n', ...files,
  };
  for (const [f, text] of Object.entries(all)) if (text !== null) put(path.join(src, f), text);
  fs.mkdirSync(path.join(src, "scripts"), { recursive: true });
  fs.copyFileSync(path.join(repo, "scripts/install.mjs"), path.join(src, "scripts/install.mjs"));
  return src;
}
const src = source("source");
const next = source("next", { "skills/one/SKILL.md": "one, second version\n", "skills/one/run.sh": null, "skills/one/new.md": "new\n", ".claude-plugin/plugin.json": '{"version":"2.0.0"}\n' });

function run(from, args, { dir, node = [], env = {} } = {}) {
  const r = spawnSync(process.execPath, [...node, path.join(from, "scripts/install.mjs"), ...args, ...(dir ? ["--dir", dir] : [])], { cwd: tmp, encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home, ...env } });
  return { code: r.status, out: r.stdout + r.stderr };
}
const ok = (...a) => { const r = run(...a); assert.equal(r.code, 0, r.out); return r.out; };
const stops = (...a) => { const r = run(...a); assert.equal(r.code, 1, r.out); assert.doesNotMatch(r.out, /\n\s+at .*install\.mjs/, "a message, not a crash"); return r.out; };
const place = (name) => path.join(tmp, name);

// Every file, folder and link below a folder, so that "nothing changed" means all of it.
function tree(dir) {
  const out = {};
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name), r = rel + e.name;
      if (e.isSymbolicLink()) out[r] = "link";
      else if (e.isDirectory()) { out[`${r}/`] = "folder"; walk(p, `${r}/`); } else out[r] = fs.readFileSync(p, "latin1");
    }
  };
  if (fs.existsSync(dir)) walk(dir, "");
  return out;
}
const untouched = (dir, fn) => { const before = tree(dir); const r = fn(); assert.deepEqual(tree(dir), before); return r; };
const backups = (dir) => Object.keys(tree(dir)).filter((f) => f.includes("instinct-backup/") && !f.endsWith("/")).map((f) => f.replace(/^.*instinct-backup\/[^/]+\//, ""));
// A record as install.mjs wrote it before format 2: full paths, no hash, one harness.
const oldRecord = (dir, harness, paths, root = harness === "codex" || harness === "antigravity" ? ".agents" : `.${harness}`) => put(path.join(dir, root, "instinct-install.json"), JSON.stringify({ version: "0.21.0", harness, paths }, null, 2) + "\n");
const makeOld = (dir, harness = "claude", root = ".claude") => {
  ok(src, [harness], { dir });
  const slots = ["skills/one", "skills/two", "docs/instinct"].map((s) => path.join(dir, root, s));
  oldRecord(dir, harness, [...slots, path.join(dir, harness === "codex" ? ".codex/agents/helper.toml" : `${root}/agents/helper.md`)]);
};

test("install, install again and uninstall leave a project as it was", () => {
  for (const [harness, root, agent] of [["claude", ".claude", ".claude/agents/helper.md"], ["cursor", ".cursor", ".cursor/agents/helper.md"], ["antigravity", ".agents", ".agents/agents/helper.md"], ["gemini", ".gemini", ".gemini/agents/helper.md"], ["copilot", ".github", ".github/agents/helper.agent.md"], ["codex", ".agents", ".codex/agents/helper.toml"]]) {
    const dir = place(`plain ${harness}`);
    put(path.join(dir, "mine.txt"), "mine");
    put(path.join(dir, root, "settings.json"), "{}");
    const before = tree(dir);
    assert.match(ok(src, [harness], { dir }), /installed 2 skills/);
    assert.equal(read(dir, root, "skills/one/SKILL.md"), "one, see [docs](../../docs/instinct/guide.md)\n");
    assert.equal(read(dir, root, "docs/instinct/guide.md"), "guide, see [one](../../skills/one/SKILL.md)\n");
    assert.match(read(dir, agent), /[Hh]elp/);
    const record = JSON.parse(read(dir, root, "instinct-install.json"));
    assert.ok(!JSON.stringify(record).includes(path.basename(tmp)), "no full path in the record");
    untouched(dir, () => assert.match(ok(src, [harness], { dir }), /already up to date/));
    ok(src, [harness, "--uninstall"], { dir });
    assert.deepEqual(tree(dir), before, harness);
    untouched(dir, () => assert.match(ok(src, [harness, "--uninstall"], { dir }), /not installed/));
  }
});

test("user scope goes to the home folder and nowhere else", () => {
  ok(src, ["claude", "--scope", "user"]);
  assert.ok(has(home, ".claude/skills/one/SKILL.md"));
  ok(src, ["claude", "--scope", "user", "--uninstall"]);
  assert.deepEqual(tree(home), {});
});

test("an update brings the new version, drops what it no longer has, and works from another copy of the source", () => {
  const dir = place("update");
  ok(src, ["claude"], { dir });
  ok(next, ["claude"], { dir });
  assert.equal(read(dir, ".claude/skills/one/SKILL.md"), "one, second version\n");
  assert.ok(has(dir, ".claude/skills/one/new.md") && !has(dir, ".claude/skills/one/run.sh"));
  assert.equal(JSON.parse(read(dir, ".claude/instinct-install.json")).version, "2.0.0");
  ok(src, ["claude", "--skills", "two"], { dir });
  assert.ok(!has(dir, ".claude/skills/one") && has(dir, ".claude/skills/two"));
  assert.deepEqual(backups(dir), [], "nothing of the user's was in the way");
});

test("a copied or moved project works on its own files and never on the original", () => {
  for (const [label, make] of [["new record", (d) => ok(src, ["claude"], { dir: d })], ["old record", (d) => makeOld(d)]]) {
    const dir = place(`original ${label}`), copy = place(`copy ${label}`), other = place(`second copy ${label}`), moved = place(`moved ${label}`);
    make(dir);
    fs.cpSync(dir, copy, { recursive: true });
    fs.cpSync(dir, other, { recursive: true });
    untouched(dir, () => { ok(src, ["claude", "--uninstall"], { dir: copy }); ok(next, ["claude"], { dir: other }); });
    assert.ok(!has(copy, ".claude"), label);
    assert.equal(read(other, ".claude/skills/one/SKILL.md"), "one, second version\n");
    fs.renameSync(dir, moved);
    ok(next, ["claude"], { dir: moved });
    ok(next, ["claude", "--uninstall"], { dir: moved });
    assert.ok(!has(moved, ".claude/skills/one/SKILL.md") && !has(moved, ".claude/instinct-install.json"), label);
  }
  // The same record, written on the other system.
  const dir = place("other system");
  makeOld(dir);
  oldRecord(dir, "claude", ["one", "two"].map((s) => (process.platform === "win32" ? `/home/ann/p/.claude/skills/${s}` : `C:\\work\\p\\.claude\\skills\\${s}`)));
  ok(src, ["claude", "--uninstall"], { dir });
  assert.ok(!has(dir, ".claude/skills"));
});

test("a record that names a place this script never writes stops everything before the first change", () => {
  const out = place("outside");
  put(path.join(out, "thesis.txt"), "x");
  const cases = {
    "a folder outside": (d) => oldRecord(d, "claude", [out]),
    "the project itself": (d) => oldRecord(d, "claude", [d]),
    "all skills": (d) => oldRecord(d, "claude", [path.join(d, ".claude/skills")]),
    "a step up": (d) => oldRecord(d, "claude", [`${d}/.claude/skills/..`]),
    "two projects": (d) => oldRecord(d, "claude", [path.join(d, ".claude/skills/one"), path.join(out, ".claude/skills/two")]),
    "another harness's folder": (d) => oldRecord(d, "cursor", [path.join(d, ".cursor/skills/one")], ".claude"),
    "no list": (d) => put(path.join(d, ".claude/instinct-install.json"), '{"version":"1","harness":"claude"}'),
    "broken text": (d) => put(path.join(d, ".claude/instinct-install.json"), '{"version":'),
    "a newer format": (d) => put(path.join(d, ".claude/instinct-install.json"), '{"format":3,"installs":{},"files":{}}'),
  };
  const two = (installs, files) => (d) => put(path.join(d, ".claude/instinct-install.json"), JSON.stringify({ format: 2, version: "1", installs, files }));
  const sha = "0".repeat(64);
  Object.assign(cases, {
    "2: a place outside": two({ claude: ["../outside"] }, {}),
    "2: a file outside its places": two({ claude: [".claude/skills/one"] }, { ".claude/settings.json": sha }),
    "2: a step up in a file": two({ claude: [".claude/skills/one"] }, { ".claude/skills/one/../../../mine.txt": sha }),
    "2: a step up that only Windows sees": two({ claude: [".claude/skills/one"] }, { ".claude/skills/one/.. /x": sha }),
    "2: a backslash": two({ claude: [".claude/skills/one"] }, { ".claude/skills/one/..\\..\\x": sha }),
    "2: a full path": two({ claude: [path.join(out, "thesis.txt")] }, {}),
    "2: an unknown harness": two({ constructor: [".claude/skills/one"] }, {}),
    "2: no hash": two({ claude: [".claude/skills/one"] }, { ".claude/skills/one/SKILL.md": 5 }),
  });
  for (const [label, make] of Object.entries(cases)) {
    const dir = place(`record ${label.replace(/[^\w]+/g, " ")}`);
    put(path.join(dir, "mine.txt"), "mine");
    put(path.join(dir, ".claude/skills/one/SKILL.md"), "one\n");
    make(dir);
    untouched(tmp, () => { for (const args of [["claude"], ["claude", "--uninstall"], ["claude", "--dry-run"]]) assert.match(stops(src, args, { dir }), /instinct-install\.json[\s\S]*nothing was changed/i, label); });
  }
});

test("a wrong command line changes nothing", () => {
  const dir = place("command line");
  ok(src, ["claude"], { dir });
  untouched(tmp, () => {
    for (const args of [["claude", "--skills", "two,nope"], ["claude", "--skills", ""], ["claude", "--skills"], ["claude", "--dryrun"], ["claude", "--unistall"], ["claude", "cursor"], ["constructor"], ["claude", "--scope", "all"], ["claude", "--scope", "constructor"]]) stops(src, args, { dir });
    stops(src, ["claude", "--dir"]);
    stops(src, ["claude", "--dir", "--uninstall"]);
  });
});

test("a file that is in the way stops the install, and what was there still works", () => {
  for (const [label, file] of [["skill", ".claude/skills/two/SKILL.md"], ["docs", ".claude/docs/instinct/mine.md"], ["agent", ".claude/agents/helper.md"]]) {
    const dir = place(`in the way ${label}`);
    put(path.join(dir, file), "two\n"); // the same text proves nothing about who made it
    untouched(dir, () => assert.match(stops(src, ["claude"], { dir }), /not installed by this script/));
  }
  const dir = place("in the way of an update");
  ok(src, ["claude", "--skills", "one"], { dir });
  put(path.join(dir, ".claude/skills/two/SKILL.md"), "my own");
  put(path.join(dir, ".claude/skills/one/new.md/a folder.txt"), "x");
  untouched(dir, () => {
    assert.match(stops(src, ["claude"], { dir }), /skills.two/);
    assert.match(stops(next, ["claude", "--skills", "one"], { dir }), /new\.md/);
  });
});

test("what the user changed or added is never lost", () => {
  const dir = place("edits"), one = path.join(dir, ".claude/skills/one");
  ok(src, ["claude"], { dir });
  fs.appendFileSync(path.join(one, "SKILL.md"), "mine\n");
  put(path.join(one, "notes.md"), "notes");
  fs.appendFileSync(path.join(one, "run.sh"), "mine\n");
  fs.rmSync(path.join(dir, ".claude/skills/two/SKILL.md"));
  // This version did not change those files, so the edits stay where they are. A file that is gone comes back.
  assert.match(ok(src, ["claude"], { dir }), /your edit[\s\S]*SKILL\.md/);
  assert.match(read(one, "SKILL.md"), /mine\n$/);
  assert.equal(read(one, "notes.md"), "notes");
  assert.equal(read(dir, ".claude/skills/two/SKILL.md"), "two\n");
  untouched(dir, () => ok(src, ["claude"], { dir }));
  // The next version changed SKILL.md, so the edit goes to the backup. It dropped run.sh, so the edited one stays.
  put(path.join(one, "new.md"), "my new");
  const out = ok(next, ["claude"], { dir });
  assert.equal(read(one, "SKILL.md"), "one, second version\n");
  assert.equal(read(one, "new.md"), "new\n");
  assert.deepEqual(backups(dir).sort(), ["claude/skills/one/SKILL.md", "claude/skills/one/new.md"]);
  assert.match(out, /instinct-backup/);
  assert.match(read(one, "run.sh"), /mine/);
  assert.equal(read(one, "notes.md"), "notes");
  // Uninstall takes everything away, and keeps a copy of what the user made. So a new install finds nothing in its way.
  put(path.join(one, "SKILL.md"), "mine again");
  const last = ok(next, ["claude", "--uninstall"], { dir });
  assert.deepEqual(fs.readdirSync(path.join(dir, ".claude")), ["instinct-backup"]);
  assert.deepEqual(backups(dir).sort(), ["SKILL.md", "SKILL.md", "new.md", "notes.md", "run.sh"].map((f) => `claude/skills/one/${f}`));
  for (const f of ["SKILL.md", "notes.md", "run.sh"]) assert.ok(last.includes(f), f);
  const files = Object.values(tree(dir)).join("|");
  for (const mine of ["mine again", "my new", "notes", "echo 1\nmine"]) assert.ok(files.includes(mine), mine);
  ok(next, ["claude"], { dir });
});

test("line endings that git changed are not an edit", () => {
  const dir = place("line endings"), f = path.join(dir, ".claude/skills/one/SKILL.md");
  ok(src, ["claude"], { dir });
  fs.writeFileSync(f, read(f).replace(/\n/g, "\r\n"));
  ok(next, ["claude"], { dir });
  assert.deepEqual(backups(dir), []);
  assert.equal(read(f), "one, second version\n");
});

test("codex and antigravity share a folder, and each one takes only its own away", () => {
  const dir = place("shared"), all = (...f) => f.map((x) => has(dir, x));
  const [skill, two, toml, md] = [".agents/skills/one/SKILL.md", ".agents/skills/two/SKILL.md", ".codex/agents/helper.toml", ".agents/agents/helper.md"];
  ok(src, ["codex"], { dir });
  untouched(dir, () => assert.match(ok(src, ["antigravity", "--uninstall"], { dir }), /not installed/));
  ok(src, ["antigravity", "--skills", "one"], { dir });
  assert.deepEqual(all(skill, two, toml, md), [true, true, true, true]);
  ok(next, ["antigravity", "--skills", "one"], { dir });
  assert.equal(read(dir, skill), "one, second version\n");
  ok(next, ["codex", "--uninstall"], { dir });
  assert.deepEqual(all(skill, two, toml, md), [true, false, false, true]);
  assert.deepEqual(backups(dir), []);
  ok(next, ["antigravity", "--uninstall"], { dir });
  assert.deepEqual(tree(dir), {});
  // The same from a record of the old kind, which knew one harness.
  makeOld(dir, "codex", ".agents");
  ok(src, ["antigravity"], { dir });
  assert.deepEqual(all(skill, two, toml, md), [true, true, true, true]);
  ok(src, ["antigravity", "--uninstall"], { dir });
  assert.deepEqual(all(skill, two, toml, md), [true, true, true, false]);
});

test("an old record is read, and a file nobody can vouch for goes to the backup", () => {
  const dir = place("old record");
  makeOld(dir);
  assert.match(ok(src, ["claude"], { dir }), /installed|up to date/);
  assert.equal(JSON.parse(read(dir, ".claude/instinct-install.json")).format, 2);
  assert.deepEqual(backups(dir), [], "the files are what this version writes");
  for (const args of [["claude"], ["claude", "--uninstall"]]) {
    const d = place(`old record ${args.length}`);
    makeOld(d);
    fs.appendFileSync(path.join(d, ".claude/skills/one/SKILL.md"), "mine\n");
    ok(src, args, { dir: d });
    assert.deepEqual(backups(d), ["claude/skills/one/SKILL.md"]);
    assert.ok(Object.values(tree(d)).some((t) => t.endsWith("mine\n")));
    assert.equal(has(d, ".claude/skills/two"), args.length === 1);
  }
});

test("a link below the project stops the run, and nothing behind it changes", () => {
  const link = (to, at) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(to, at, "junction"); };
  for (const [label, at, args] of [["the root", ".claude", []], ["skills", ".claude/skills", []], ["one skill", ".claude/skills/one", []], ["docs", ".claude/docs", []], ["codex agents", ".codex", ["codex"]], ["work folder", ".claude/instinct-install.work", []]]) {
    const dir = place(`link ${label}`), behind = place(`behind ${label}`);
    put(path.join(behind, "thesis.txt"), "x");
    link(behind, path.join(dir, at));
    untouched(tmp, () => assert.match(stops(src, args.length ? args : ["claude"], { dir }), /is a link/, label));
  }
  // A skill moved out and linked back after the install.
  const dir = place("linked later"), behind = place("behind later");
  ok(src, ["claude"], { dir });
  fs.renameSync(path.join(dir, ".claude/skills/one"), behind);
  link(behind, path.join(dir, ".claude/skills/one"));
  untouched(tmp, () => { stops(next, ["claude"], { dir }); stops(src, ["claude", "--uninstall"], { dir }); });
  // A link the user put inside a skill stays, and is not followed.
  const inside = place("link inside"), kept = place("behind inside");
  ok(src, ["claude"], { dir: inside });
  put(path.join(kept, "SKILL.md"), "x");
  link(kept, path.join(inside, ".claude/skills/one/more"));
  untouched(kept, () => { ok(next, ["claude"], { dir: inside }); ok(next, ["claude", "--uninstall"], { dir: inside }); });
  assert.ok(fs.lstatSync(path.join(inside, ".claude/skills/one/more")).isSymbolicLink());
  // The project folder itself may be reached through a link.
  const real = place("real project"), door = place("door");
  fs.mkdirSync(real);
  link(real, door);
  ok(src, ["claude"], { dir: door });
  ok(src, ["claude", "--uninstall"], { dir: door });
  assert.deepEqual(tree(real), {});
});

test("a dry run says what would happen and changes nothing", () => {
  const dir = place("dry");
  untouched(tmp, () => assert.match(ok(src, ["claude", "--dry-run"], { dir }), /\[dry-run\] add .*skills.one/));
  ok(src, ["claude"], { dir });
  fs.appendFileSync(path.join(dir, ".claude/skills/one/SKILL.md"), "mine\n");
  untouched(tmp, () => {
    assert.match(ok(next, ["claude", "--dry-run"], { dir }), /\[dry-run\] .*back up[\s\S]*SKILL\.md/);
    assert.match(ok(src, ["claude", "--uninstall", "--dry-run"], { dir }), /\[dry-run\] remove/);
  });
});

// Breaks the run at one rename, by an error or by killing the process, and leaves every other rename alone.
const breaker = path.join(tmp, "breaker.cjs");
fs.writeFileSync(breaker, `const fs = require("node:fs"); const real = fs.renameSync; let n = 0;
fs.renameSync = (...a) => { n += 1; if (n === Number(process.env.BREAK_AT) || (process.env.BREAK_HOW === "stay" && n > Number(process.env.BREAK_AT))) { if (process.env.BREAK_HOW === "kill") process.kill(process.pid, "SIGKILL"); throw Object.assign(new Error("EPERM: broken for the test"), { code: "EPERM" }); }
  const r = real(...a); if (process.env.BREAK_COUNT) fs.writeFileSync(process.env.BREAK_COUNT, String(n)); return r; };`);
const node = ["--require", breaker];

test("a failure at any step puts everything back, and a killed run is undone by the next one", () => {
  const start = place("break start"), one = ".claude/skills/one";
  ok(src, ["claude"], { dir: start });
  fs.appendFileSync(path.join(start, one, "SKILL.md"), "mine\n");
  put(path.join(start, one, "notes.md"), "notes");
  const before = tree(start), count = path.join(tmp, "count");
  for (const [label, from, args] of [["update", next, ["claude"]], ["uninstall", src, ["claude", "--uninstall"]]]) {
    const whole = place(`break ${label}`);
    fs.cpSync(start, whole, { recursive: true });
    ok(from, args, { dir: whole, node, env: { BREAK_COUNT: count } });
    const steps = Number(fs.readFileSync(count, "utf8")), done = tree(whole);
    assert.ok(steps >= 5, `${label}: ${steps}`);
    const shape = (t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k.replace(/instinct-backup\/[^/]+/, "instinct-backup/x"), v]));
    for (let at = 1; at <= steps; at++) {
      const dir = place(`break ${label} ${at}`);
      fs.cpSync(start, dir, { recursive: true });
      assert.match(stops(from, args, { dir, node, env: { BREAK_AT: at } }), /EPERM[\s\S]*as it was/, `${label} ${at}`);
      assert.deepEqual(tree(dir), before, `${label}, error at ${at}`);
      assert.notEqual(run(from, args, { dir, node, env: { BREAK_AT: at, BREAK_HOW: "kill" } }).code, 0);
      const half = tree(dir);
      assert.match(stops(from, [...args, "--dry-run"], { dir }), /did not finish/);
      assert.deepEqual(tree(dir), half, "a dry run repairs nothing");
      assert.match(ok(from, args, { dir }), /did not finish/, `${label} ${at}`);
      assert.deepEqual(shape(tree(dir)), shape(done), `${label}, killed at ${at} and run again`);
    }
  }
  // Killed, then edited by hand, then killed again while it was being undone.
  const dir = place("break twice");
  fs.cpSync(start, dir, { recursive: true });
  run(next, ["claude"], { dir, node, env: { BREAK_AT: 7, BREAK_HOW: "kill" } });
  const placed = Object.entries(tree(dir)).find(([f, text]) => /^\.claude\/(skills|docs|agents)\/.*\.md$/.test(f) && before[f] !== text)?.[0];
  assert.ok(placed, "one new file is in place");
  fs.appendFileSync(path.join(dir, placed), "typed after the crash\n");
  run(next, ["claude"], { dir, node, env: { BREAK_AT: 2, BREAK_HOW: "kill" } });
  ok(next, ["claude"], { dir });
  assert.ok(Object.values(tree(dir)).some((t) => t.endsWith("typed after the crash\n")));
  assert.ok(Object.values(tree(dir)).some((t) => t.endsWith("mine\n")));
  assert.ok(!has(dir, ".claude/instinct-install.work"));
});

test("a way back that fails too is told as it is, and the next run finishes it", () => {
  const dir = place("no way back");
  ok(src, ["claude"], { dir });
  const before = tree(dir);
  const out = stops(next, ["claude"], { dir, node, env: { BREAK_AT: 7, BREAK_HOW: "stay" } });
  assert.match(out, /not everything could be put back[\s\S]*run this again/i);
  assert.doesNotMatch(out, /nothing was changed|as it was/i);
  ok(src, ["claude"], { dir });
  assert.deepEqual(tree(dir), before);
});

test("a run that starts in the same moment is not undone", () => {
  const dir = place("same moment"), other = path.join(tmp, "other.cjs"), work = path.join(dir, ".claude/instinct-install.work");
  ok(src, ["claude"], { dir });
  const before = tree(dir);
  fs.writeFileSync(other, `const fs = require("node:fs"), path = require("node:path"); const real = fs.mkdirSync;
fs.mkdirSync = (p, ...a) => { if (p === process.env.WORK && !fs.existsSync(p)) { real(p); fs.writeFileSync(path.join(p, "lock"), "1"); } return real(p, ...a); };`);
  stops(next, ["claude"], { dir, node: ["--require", other], env: { WORK: work } });
  assert.equal(read(work, "lock"), "1", "the other run keeps its folder");
  fs.rmSync(work, { recursive: true });
  assert.deepEqual(tree(dir), before);
});

test("a second run waits for the first, and a work folder that is not ours is left alone", () => {
  const dir = place("two at once"), work = path.join(dir, ".claude/instinct-install.work");
  ok(src, ["claude"], { dir });
  put(path.join(work, "lock"), String(process.pid));
  untouched(dir, () => assert.match(stops(next, ["claude"], { dir }), /another/i));
  fs.rmSync(work, { recursive: true });
  put(path.join(work, "thesis.txt"), "x");
  untouched(dir, () => assert.match(stops(next, ["claude"], { dir }), /instinct-install\.work/));
  // A journal is a record too, and names only places this script writes.
  fs.rmSync(work, { recursive: true });
  put(path.join(work, "journal.json"), JSON.stringify({ steps: [{ rel: "../two at once victim", had: true, put: null }], dirs: [] }));
  put(path.join(work, "old/x"), "x");
  untouched(tmp, () => assert.match(stops(next, ["claude"], { dir }), /journal/));
  fs.mkdirSync(path.join(dir, "my empty folder"));
  put(path.join(work, "journal.json"), JSON.stringify({ steps: [], dirs: ["my empty folder"] }));
  untouched(tmp, () => assert.match(stops(next, ["claude"], { dir }), /journal/));
});

test("packages that the installed scripts fetched for themselves go with them", () => {
  const dir = place("packages"), s = path.join(dir, ".claude/skills/one/node_modules");
  ok(src, ["claude"], { dir });
  put(path.join(s, ".poteto-mode-tools-install-key"), "k");
  put(path.join(s, "commander/index.js"), "x");
  ok(next, ["claude"], { dir });
  assert.ok(has(s, "commander/index.js"), "an update leaves them");
  ok(next, ["claude", "--uninstall"], { dir });
  assert.ok(!has(dir, ".claude"));
});
