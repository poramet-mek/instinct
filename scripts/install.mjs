#!/usr/bin/env node
// Install instinct skills, agents and harness docs into an agent harness's folders.
// Usage: node scripts/install.mjs <harness> [--scope project|user] [--dir <project>] [--skills a,b] [--uninstall] [--dry-run]
//
// It plans the whole run and checks it before the first change. The record beside the skills, instinct-install.json, says
// which harness has which places and what this script wrote there, by paths from the project folder, so a copy of a
// project never points back at the original. A file it cannot prove to be its own is kept or backed up, never lost.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = os.homedir();

// root: folder that receives skills/ and docs/ (skills link to ../../docs).
// agents: folder for named agents; format: how an agent .md file is written there.
const layouts = {
  claude:      { project: { root: ".claude" },  user: { root: ".claude" } },
  cursor:      { project: { root: ".cursor" },  user: { root: ".cursor" } },
  antigravity: { project: { root: ".agents" },  user: { root: ".gemini/config" } },
  gemini:      { project: { root: ".gemini" },  user: { root: ".gemini" } },
  copilot:     { project: { root: ".github" },  user: { root: ".copilot" }, agentFile: (n) => `${n}.agent.md` },
  codex:       { project: { root: ".agents", agents: ".codex/agents" }, user: { root: ".agents", agents: ".codex/agents" },
                 agentFile: (n) => `${n}.toml`, convert: toCodexToml },
};

// A reason to stop. after says how the files are now, when that is anything but untouched.
class Stop extends Error { constructor(why, after = "Nothing was changed.") { super(why); this.after = after; } }

function parseArgs(argv) {
  const opts = { scope: "project", dir: process.cwd(), skills: null, uninstall: false, dryRun: false };
  const rest = [];
  const value = (i) => { if (argv[i + 1] === undefined || argv[i + 1].startsWith("--")) usage(1, `${argv[i]} needs a value`); return argv[i + 1]; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--scope") opts.scope = value(i++);
    else if (a === "--dir") opts.dir = path.resolve(value(i++));
    else if (a === "--skills") opts.skills = [...new Set(value(i++).split(",").map((s) => s.trim()).filter(Boolean))];
    else if (a === "--uninstall") opts.uninstall = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "-h" || a === "--help") usage(0);
    else if (a.startsWith("-")) usage(1, `unknown option ${a}`);
    else rest.push(a);
  }
  opts.harness = rest[0];
  if (rest.length > 1) usage(1, `one harness at a time, not ${rest.join(" ")}`);
  if (!Object.hasOwn(layouts, opts.harness ?? "") || !["project", "user"].includes(opts.scope)) usage(1);
  if (opts.skills && !opts.skills.length) usage(1, "--skills names no skill");
  return opts;
}

function usage(code, why) {
  if (why) console.error(why);
  console.log(`Usage: node scripts/install.mjs <${Object.keys(layouts).join("|")}> [--scope project|user] [--dir <project>] [--skills a,b] [--uninstall] [--dry-run]`);
  process.exit(code);
}

function toCodexToml(name, text) {
  text = text.replace(/\r\n/g, "\n");
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const front = m ? m[1] : "";
  const body = (m ? m[2] : text).trim();
  const desc = (front.match(/^description:\s*(.*)$/m) || [, ""])[1].trim();
  const q = (s) => JSON.stringify(s);
  return `name = ${q(name)}\ndescription = ${q(desc)}\ndeveloper_instructions = ${q(body)}\n`;
}

// Every path in a plan, a record or a journal is relative to the project or home folder, with "/" between the parts.
const FORMAT = 2;
const RECORD = "instinct-install.json", WORK = "instinct-install.work", BACKUP = "instinct-backup";
const SHA = /^[0-9a-f]{64}$/;
// A part Windows would read as another name, such as ".. ", is refused on every system.
const clean = (rel) => typeof rel === "string" && rel.split("/").every((s) => s && !/[\\:]|[. ]$/.test(s));
const lstat = (p) => fs.lstatSync(p, { throwIfNoEntry: false });
const under = (rel, slot) => rel === slot || rel.startsWith(`${slot}/`);

// Git may change the line endings of a text, and that is no edit.
function shaOf(data) {
  const text = data.includes(0) ? data : Buffer.from(data.toString("latin1").replace(/\r\n/g, "\n"), "latin1");
  return crypto.createHash("sha256").update(text).digest("hex");
}
const shaAt = (p) => shaOf(fs.readFileSync(p));

// Where a harness keeps its files when its skills are under root, or null when it never uses that root.
function placesOf(harness, root) {
  if (!Object.hasOwn(layouts, harness)) return null;
  const l = Object.values({ project: layouts[harness].project, user: layouts[harness].user }).find((x) => x.root === root);
  return l ? { skills: `${root}/skills`, docs: `${root}/docs/instinct`, agents: l.agents || `${root}/agents` } : null;
}
// A slot is one thing this script puts in place: a skill folder, the docs folder or an agent file.
const isSlot = (places, rel) => clean(rel) && (rel === places.docs || [places.skills, places.agents].includes(rel.slice(0, rel.lastIndexOf("/"))));

// What the source would write for a harness: slot -> { file -> { data, mode } }.
function contents(harness, places, skills) {
  const slots = new Map();
  const folder = (src, slot, re, to) => {
    const files = new Map();
    const walk = (dir, rel) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (["node_modules", "__pycache__"].includes(e.name)) continue;
        if (e.isDirectory()) { walk(p, `${rel}/${e.name}`); continue; }
        if (!e.isFile()) throw new Stop(`${p} in the source is not a plain file.`);
        let data = fs.readFileSync(p);
        if (e.name.endsWith(".md")) { const t = data.toString("utf8"), n = t.replace(re, to); if (n !== t) data = Buffer.from(n); }
        files.set(`${rel}/${e.name}`, { data, sha: shaOf(data), mode: fs.statSync(p).mode & 0o777 });
      }
    };
    walk(src, slot);
    slots.set(slot, files);
  };
  // Skills link to ../../docs/<x>; point those links at docs/instinct/<x>.
  for (const s of skills) folder(path.join(repo, "skills", s), `${places.skills}/${s}`, /((?:\.\.\/)+)docs\//g, "$1docs/instinct/");
  // docs/instinct/<x>/ is one level deeper than docs/<x>/, so links back to skills need one more ../
  folder(path.join(repo, "docs"), places.docs, /((?:\.\.\/)+)skills\//g, "$1../skills/");
  const layout = layouts[harness];
  for (const f of fs.readdirSync(path.join(repo, "agents"))) {
    const name = path.basename(f, ".md"), slot = `${places.agents}/${layout.agentFile ? layout.agentFile(name) : f}`;
    const raw = fs.readFileSync(path.join(repo, "agents", f));
    const data = layout.convert ? Buffer.from(layout.convert(name, raw.toString("utf8"))) : raw;
    slots.set(slot, new Map([[slot, { data, sha: shaOf(data), mode: 0o644 }]]));
  }
  return slots;
}

// One project or home folder. Nothing here follows a link: a link below it leads to files nobody recorded.
function target(base, root) {
  const at = (rel) => path.join(base, ...rel.split("/"));
  const seen = new Set();
  const noLink = (rel) => {
    const parts = rel.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const part = parts.slice(0, i).join("/");
      if (seen.has(part)) continue;
      const s = lstat(at(part));
      if (!s) return;
      if (s.isSymbolicLink()) throw new Stop(`${at(part)} is a link to ${fs.readlinkSync(at(part))}, and this script does not write or delete through a link. Put a real folder there, or keep that place by hand.`);
      if (i < parts.length && !s.isDirectory()) throw new Stop(`${at(part)} is a file where a folder has to be, and it was not installed by this script. Move it away first.`);
      seen.add(part);
    }
  };
  // Everything in a slot. A link or another special thing is named and not entered.
  const scan = (rel, out = { files: [], other: [], made: [] }) => {
    const s = lstat(at(rel));
    if (!s) return out;
    if (s.isFile()) out.files.push(rel);
    else if (!s.isDirectory()) out.other.push(rel);
    // Bun put this one there for the installed scripts (skills/instinct/scripts/bootstrap.ts), and left its mark.
    else if (rel.endsWith("/node_modules") && lstat(at(`${rel}/.poteto-mode-tools-install-key`))?.isFile()) out.made.push(rel);
    else for (const name of fs.readdirSync(at(rel))) scan(`${rel}/${name}`, out);
    return out;
  };
  return { base, root, at, noLink, scan };
}

// The record as { version, commit, installs: { harness: [slot] }, files: { file: sha } }. A sha of null means that nobody
// knows what was written, as in a record from before format 2. A record that cannot be trusted stops the run.
function readRecord(t) {
  const rel = `${t.root}/${RECORD}`, file = t.at(rel);
  t.noLink(rel);
  if (!lstat(file)) return { installs: {}, files: {} };
  const bad = (why) => new Stop(`${file} ${why}, so it cannot say what this script installed. Correct or remove it by hand.`);
  let r;
  try { r = JSON.parse(fs.readFileSync(file, "utf8")); } catch { throw bad("is not readable JSON"); }
  if (r?.format === undefined) return readOldRecord(t, r, bad);
  if (r.format !== FORMAT) throw bad(`has format ${JSON.stringify(r.format)}, which this version does not know`);
  const plain = (o) => o && typeof o === "object" && !Array.isArray(o);
  if (!plain(r.installs) || !plain(r.files)) throw bad("has no lists of what was installed");
  for (const [h, slots] of Object.entries(r.installs)) {
    const places = placesOf(h, t.root);
    if (!places || !Array.isArray(slots)) throw bad(`names ${JSON.stringify(h)}, which does not install here`);
    for (const s of slots) if (!isSlot(places, s)) throw bad(`names ${JSON.stringify(s)}, where this script never writes`);
  }
  const all = Object.values(r.installs).flat();
  for (const [f, sha] of Object.entries(r.files)) {
    if (!clean(f) || !all.some((s) => under(f, s))) throw bad(`names ${JSON.stringify(f)}, which is in none of its places`);
    if (sha !== null && !SHA.test(sha)) throw bad(`has no hash for ${JSON.stringify(f)}`);
  }
  return r;
}

// Before format 2 the record held full paths. In a copied or moved project they name the original, so only the part from
// the harness folder on is used, and only inside this project.
function readOldRecord(t, r, bad) {
  const places = placesOf(r?.harness, t.root);
  if (!places || !Array.isArray(r.paths)) throw bad("names no harness that installs here, or no paths");
  const slots = [], homes = new Set();
  for (const given of r.paths) {
    const p = String(given).replace(/\\/g, "/");
    const found = [places.docs, `${places.skills}/`, `${places.agents}/`].map((x) => p.lastIndexOf(`/${x}`)).filter((i) => i >= 0).map((i) => [p.slice(0, i), p.slice(i + 1)]).find(([, s]) => isSlot(places, s));
    if (!found) throw bad(`names ${JSON.stringify(given)}, where this script never writes`);
    homes.add(/^[a-z]:/i.test(found[0]) ? found[0].toLowerCase() : found[0]);
    slots.push(found[1]);
  }
  if (homes.size > 1) throw bad(`names more than one project: ${[...homes].join(", ")}`);
  const files = {};
  for (const s of slots) { t.noLink(s); for (const f of t.scan(s).files) files[f] = null; }
  return { version: r.version, old: true, installs: { [r.harness]: [...new Set(slots)] }, files };
}

// Every change of one run, decided before the first of them. steps: put a file (sha), or take one away (sha null).
function plan(t, record, harness, skills, uninstall) {
  const places = placesOf(harness, t.root), mine = record.installs[harness] || [];
  const others = Object.entries(record.installs).filter(([h]) => h !== harness).flatMap(([, s]) => s);
  const known = [...mine, ...others];
  const want = uninstall ? new Map() : contents(harness, places, skills);
  const p = { steps: [], kept: [], left: [], slots: { add: [], update: [], remove: [] }, record: null };
  const files = { ...record.files };
  const blocked = [];
  const step = (rel, now, file, save) => p.steps.push({ rel, had: Boolean(now), put: file?.sha ?? null, data: file?.data, mode: file?.mode, save: Boolean(save) });

  for (const [slot, list] of want) {
    t.noLink(slot);
    const there = t.scan(slot);
    if (!known.includes(slot) && there.files.length + there.other.length + there.made.length) { blocked.push(slot); continue; }
    const before = p.steps.length;
    for (const [rel, file] of list) {
      t.noLink(rel);
      const s = lstat(t.at(rel));
      if (s && !s.isFile()) { blocked.push(rel); continue; }
      const now = s && shaAt(t.at(rel)), was = files[rel];
      if (now && was && now !== was && file.sha === was) { p.kept.push(rel); continue; } // edited here, and the same in the source as ever
      if (now !== file.sha) step(rel, now, file, now && now !== was);
      files[rel] = file.sha;
    }
    if (p.steps.length > before) p.slots[known.includes(slot) ? "update" : "add"].push(slot);
  }
  if (blocked.length) throw new Stop(`${blocked.map((b) => `${t.at(b)} is in the way: not installed by this script.`).join("\n")}\nMove it away first.`);

  // Files the record has and nobody wants any more. For an old record, what the source would write is the only proof.
  const gone = mine.filter((s) => !want.has(s) && !others.includes(s));
  const unsure = gone.some((s) => Object.keys(files).some((f) => files[f] === null && under(f, s)));
  const source = unsure ? contents(harness, places, allSkills().filter((s) => gone.includes(`${places.skills}/${s}`))) : new Map();
  for (const rel of Object.keys(files)) {
    const slot = [...want.keys(), ...gone].find((s) => under(rel, s));
    if (!slot || want.get(slot)?.has(rel)) continue;
    const was = files[rel];
    delete files[rel];
    t.noLink(rel);
    const s = lstat(t.at(rel));
    if (!s) continue;
    const now = s.isFile() && shaAt(t.at(rel));
    const ours = now && now === (was ?? source.get(slot)?.get(rel)?.sha);
    if (ours || (now && !want.has(slot))) step(rel, now, null, !ours);
    else p.left.push(rel);
  }
  const going = new Set(p.steps.map((s) => s.rel));
  for (const slot of [...want.keys(), ...gone]) {
    t.noLink(slot);
    const there = t.scan(slot);
    if (gone.includes(slot)) { for (const rel of there.made) p.steps.push({ rel, had: true, put: null }); p.slots.remove.push(slot); }
    const theirs = [...there.files, ...there.other].filter((rel) => !going.has(rel) && !Object.hasOwn(files, rel) && !p.left.includes(rel));
    for (const rel of theirs) if (gone.includes(slot) && there.files.includes(rel)) step(rel, true, null, true); else p.left.push(rel);
  }

  const installs = { ...record.installs, [harness]: [...want.keys()] };
  if (uninstall) delete installs[harness];
  const at = `${t.root}/${RECORD}`, exists = Boolean(lstat(t.at(at)));
  if (Object.keys(installs).length) {
    const from = uninstall ? { version: record.version, commit: record.commit } : { version: JSON.parse(fs.readFileSync(path.join(repo, ".claude-plugin", "plugin.json"), "utf8")).version, commit: commitOf() };
    const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
    const data = Buffer.from(JSON.stringify({ format: FORMAT, ...from, installs: sorted(installs), files: sorted(files) }, null, 2) + "\n");
    if (!exists || shaAt(t.at(at)) !== shaOf(data)) p.record = { rel: at, had: exists, put: shaOf(data), data, mode: 0o644 };
  } else if (exists) p.record = { rel: at, had: true, put: null };
  // The record goes last. Until it is in place, the journal knows the way back.
  if (p.record) p.steps.push(p.record);
  return p;
}

// The commit the files came from, or null when nothing shows it. "+" means that the source had changes on top of it.
function commitOf() {
  const git = (...a) => execFileSync("git", a, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    if (fs.realpathSync(git("rev-parse", "--show-toplevel")) !== fs.realpathSync(repo)) return null;
    return git("rev-parse", "HEAD") + (git("status", "--porcelain", "--", "skills", "docs", "agents") ? "+" : "");
  } catch { return null; }
}

const allSkills = () => fs.readdirSync(path.join(repo, "skills"), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
const parents = (rel) => rel.split("/").slice(1).map((_, i, a) => rel.split("/").slice(0, a.length - i).join("/")); // nearest first
const prune = (t, list) => { for (const d of list) { if (lstat(t.at(d))?.isDirectory()) try { fs.rmdirSync(t.at(d)); } catch { /* not empty, or gone already */ } } };
const move = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); };

// The work folder: new/ holds the files to put in place, old/ the ones taken away, and journal.json what the run does with
// them. The journal is there from just before the first change until just after the last one, and never otherwise.
const workOf = (t) => t.at(`${t.root}/${WORK}`);

function apply(t, p) {
  const work = workOf(t);
  const dirs = [...new Set(p.steps.filter((s) => s.put).flatMap((s) => parents(s.rel)))].filter((d) => !lstat(t.at(d))).sort((a, b) => b.length - a.length);
  fs.mkdirSync(t.at(t.root), { recursive: true });
  let saved = null;
  fs.mkdirSync(work); // fails when another run made it a moment ago, and then it is not ours to undo
  try {
    fs.writeFileSync(path.join(work, "lock"), String(process.pid));
    for (const s of p.steps) if (s.put) {
      const f = path.join(work, "new", s.rel);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, s.data, { mode: s.mode });
    }
    const draft = path.join(work, "journal.part");
    fs.writeFileSync(draft, JSON.stringify({ steps: p.steps.map(({ rel, had, put }) => ({ rel, had, put })), dirs }), { flush: true });
    fs.renameSync(draft, path.join(work, "journal.json"));
    for (const s of p.steps) {
      if (s.had) move(t.at(s.rel), path.join(work, "old", s.rel));
      if (s.put) move(path.join(work, "new", s.rel), t.at(s.rel));
    }
    const save = p.steps.filter((s) => s.save);
    if (save.length) { saved = backupFolder(t); for (const s of save) keepCopy(saved, path.join(work, "old", s.rel), s.rel); }
    fs.rmSync(path.join(work, "journal.json"));
  } catch (error) {
    goBack(t, error);
    if (saved) fs.rmSync(saved, { recursive: true, force: true });
    prune(t, [`${t.root}/${BACKUP}`, ...dirs]);
    throw new Stop(error.message, "Everything is as it was.");
  }
  prune(t, [...new Set(p.steps.filter((s) => !s.put).flatMap((s) => parents(s.rel)))].sort((a, b) => b.length - a.length));
  try { fs.rmSync(work, { recursive: true, force: true }); prune(t, [t.root]); } catch (error) { console.log(`note: ${work} could not be removed (${error.message}). The next run removes it.`); }
  return saved;
}

function backupFolder(t) {
  const name = new Date().toISOString().replace(/[:.]/g, "-");
  for (let i = 0; ; i++) { const d = t.at(`${t.root}/${BACKUP}/${name}${i ? `-${i}` : ""}`); if (!lstat(d)) { fs.mkdirSync(d, { recursive: true }); return d; } }
}
// Without the dot of .claude, no harness takes the copy for a skills folder.
function keepCopy(folder, file, rel) {
  const to = path.join(folder, rel.replace(/^\./, ""));
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(file, to, fs.constants.COPYFILE_EXCL);
}

// Walks the journal backwards. Each move is seen from where the file is now, so an undo that was cut short can start again.
function undo(t) {
  const work = workOf(t), journal = path.join(work, "journal.json");
  let saved = null;
  if (lstat(journal)) {
    const { steps, dirs } = readJournal(t, journal);
    for (const { rel, had, put } of steps.reverse()) {
      const here = t.at(rel), fresh = path.join(work, "new", rel), old = path.join(work, "old", rel);
      const placed = put && !lstat(fresh), taken = had && lstat(old);
      if ((placed || taken) && lstat(here)) {
        // Somebody wrote here after the run was cut short.
        if (!placed || !lstat(here).isFile() || shaAt(here) !== put) { saved ||= backupFolder(t); move(here, path.join(saved, rel.replace(/^\./, ""))); } else move(here, fresh);
      }
      if (taken) move(old, here);
    }
    prune(t, dirs);
    fs.rmSync(journal);
  }
  fs.rmSync(work, { recursive: true, force: true });
  prune(t, [t.root]);
  return saved;
}

function goBack(t, reason) {
  try { return undo(t); } catch (error) {
    if (error instanceof Stop) throw error;
    throw new Stop(`${reason ? `${reason.message}\n` : ""}Not everything could be put back: ${error.message}`, `The files that are still missing are in ${workOf(t)}. Do not delete it. Run this again, and it puts them back first.`);
  }
}

function readJournal(t, file) {
  const ours = Object.keys(layouts).map((h) => placesOf(h, t.root)).filter(Boolean);
  const mayTouch = (rel) => clean(rel) && (rel === `${t.root}/${RECORD}` || ours.some((o) => under(rel, o.docs) || [o.skills, o.agents].some((d) => rel.startsWith(`${d}/`))));
  let j = null;
  try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* said below */ }
  if (!Array.isArray(j?.steps) || !Array.isArray(j.dirs) || !j.steps.every((s) => mayTouch(s?.rel) && typeof s.had === "boolean" && (s.put === null || SHA.test(s.put))) || !j.dirs.every((d) => clean(d) && j.steps.some((s) => under(s.rel, d)))) {
    throw new Stop(`${file} is not a journal this script wrote. Look at ${path.dirname(file)} and move it away by hand.`);
  }
  for (const s of j.steps) t.noLink(s.rel);
  return j;
}

// A work folder that is there belongs to a run that is going on, or to one that was cut short.
function finishEarlier(t, dryRun) {
  const work = workOf(t);
  t.noLink(`${t.root}/${WORK}`);
  if (!lstat(work)) return;
  const names = fs.readdirSync(work);
  if (names.some((n) => !["lock", "new", "old", "journal.part", "journal.json"].includes(n))) throw new Stop(`${work} holds files this script did not write. Move it away first.`);
  const pid = names.includes("lock") ? Number(fs.readFileSync(path.join(work, "lock"), "utf8")) : 0;
  if (pid && alive(pid)) throw new Stop(`Another run of this script (process ${pid}) is at work in ${t.at(t.root)}. Wait for it. If that process is something else, delete ${path.join(work, "lock")} and run this again.`);
  if (names.includes("journal.json")) readJournal(t, path.join(work, "journal.json"));
  if (dryRun) throw new Stop(`An earlier run did not finish at ${t.at(t.root)}. A run without --dry-run puts the files back first.`);
  const saved = goBack(t);
  console.log(`An earlier run did not finish. Its changes are undone.${saved ? ` What was written since is in ${saved}.` : ""}`);
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === "EPERM"; } };

function main() {
  const o = parseArgs(process.argv.slice(2));
  const base = o.scope === "user" ? home : o.dir, t = target(base, layouts[o.harness][o.scope].root), root = t.at(t.root);
  const unknown = (o.skills || []).filter((s) => !allSkills().includes(s));
  if (unknown.length) throw new Stop(`unknown skills: ${unknown.join(", ")}`);
  const say = (msg) => console.log((o.dryRun ? "[dry-run] " : "") + msg);

  t.noLink(`${t.root}/${BACKUP}`);
  finishEarlier(t, o.dryRun);
  const record = readRecord(t);
  if (o.uninstall && !record.installs[o.harness]) {
    const here = Object.keys(record.installs);
    console.log(`${o.harness} is not installed at ${root}${here.length ? `. Installed here: ${here.join(", ")}` : ""}`);
    return;
  }
  const skills = o.uninstall ? [] : o.skills || allSkills();
  const p = plan(t, record, o.harness, skills, o.uninstall);

  for (const [what, slots] of Object.entries(p.slots)) for (const s of slots) say(`${what} ${t.at(s)}`);
  for (const f of p.kept) say(`keep your edit of ${t.at(f)}: this version did not change that file`);
  for (const s of p.steps.filter((x) => x.save)) say(`back up ${t.at(s.rel)}: ${record.old ? "the old record cannot tell whether it is yours" : "it is yours, or you changed it"}`);
  for (const f of p.left) say(`leave ${t.at(f)}: this script did not write it, or you changed it`);
  const saved = p.steps.length && !o.dryRun ? apply(t, p) : null;
  if (saved) console.log(`Your copies are in ${saved}`);
  const where = `${o.harness} (${o.scope}) at ${root}`;
  if (o.uninstall) return say(`uninstalled ${where}`);
  say(p.steps.length ? `installed ${skills.length} skills for ${where}` : `already up to date: ${skills.length} skills for ${where}`);
  const shared = Object.keys(record.installs).filter((h) => h !== o.harness);
  if (shared.length) say(`${shared.join(", ")} shares this folder. Run the install for it too, so that all of its files are from this version.`);
  if (o.harness === "claude") reportHooks(path.join(root, "settings.json"));
}

// A copied install brings the hook scripts and wires none of them. Say which ones settings.json does not run.
function reportHooks(settings) {
  const wanted = JSON.parse(fs.readFileSync(path.join(repo, "hooks", "claude-code.json"), "utf8")).hooks;
  let have = {};
  try { have = JSON.parse(fs.readFileSync(settings, "utf8")).hooks || {}; } catch { /* no settings yet, or not readable: nothing is wired */ }
  const missing = Object.entries(wanted).flatMap(([event, list]) => list.map((e) => ({ event, matcher: e.matcher, script: e.hooks[0].args[0].split("/skills/")[1] })))
    .filter((w) => !(have[w.event] || []).some((e) => (e.matcher || "") === (w.matcher || "") && JSON.stringify(e.hooks || []).replace(/\\\\/g, "/").includes(w.script)));
  if (!missing.length) return console.log("hooks: all wired");
  console.log(`hooks: ${missing.length} not wired in ${settings}. A copy never edits that file. Install as a plugin to get them all, or add:`);
  for (const m of missing) console.log(`  ${m.event}${m.matcher ? ` (${m.matcher})` : ""}: node "${path.join(path.dirname(settings), "skills", m.script).replace(/\\/g, "/")}"`);
}

try {
  main();
} catch (error) {
  if (!(error instanceof Stop) && !error.code) throw error;
  console.error(`${error.message}\n${error.after || "Nothing was changed."}`);
  process.exit(1);
}
