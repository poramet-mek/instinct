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
  if (argv.some((a) => a === "-h" || a === "--help")) usage(0);
  // A word that looks like an option is never a value. A folder whose name starts with a dash is given as ./-name.
  const value = (i) => { if (argv[i + 1] === undefined || /^-(-|(?!\.?\d)[!-~]\S*\s*$)/.test(argv[i + 1])) usage(1, `${argv[i]} needs a value${argv[i + 1] ? `, and ${argv[i + 1]} looks like an option` : ""}`); return argv[i + 1]; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--scope") opts.scope = value(i++);
    else if (a === "--dir") opts.dir = path.resolve(value(i++));
    else if (a === "--skills") opts.skills = [...new Set(value(i++).split(",").map((s) => s.trim()).filter(Boolean))];
    else if (a === "--uninstall") opts.uninstall = true;
    else if (a === "--dry-run") opts.dryRun = true;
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
  // Everything in a slot. A link or another special thing is named and not entered. Neither is node_modules: this script
  // never writes one, and nothing in it, the mark of skills/instinct/scripts/bootstrap.ts included, tells whose a file is.
  const scan = (rel, out = { files: [], other: [], packages: [] }) => {
    const s = lstat(at(rel));
    if (!s) return out;
    if (s.isFile()) out.files.push(rel);
    else if (!s.isDirectory()) out.other.push(rel);
    else if (rel.endsWith("/node_modules")) out.packages.push(rel);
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
  // was: the hash of what is there, when it is provably ours. Anything else that turns up there goes to the backup.
  const step = (rel, now, file, save) => p.steps.push({ rel, had: Boolean(now), was: now && !save ? now : null, put: file?.sha ?? null, data: file?.data, mode: file?.mode, save: Boolean(save) });

  for (const [slot, list] of want) {
    t.noLink(slot);
    const there = t.scan(slot);
    if (!known.includes(slot) && there.files.length + there.other.length + there.packages.length) { blocked.push(slot); continue; }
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
    if (gone.includes(slot)) p.slots.remove.push(slot);
    for (const rel of there.packages) if (gone.includes(slot)) step(rel, true, null, true); else p.left.push(rel); // moved whole, never entered
    const theirs = [...there.files, ...there.other].filter((rel) => !going.has(rel) && !Object.hasOwn(files, rel) && !p.left.includes(rel));
    for (const rel of theirs) if (gone.includes(slot) && there.files.includes(rel)) step(rel, true, null, true); else p.left.push(rel);
  }

  const installs = { ...record.installs, [harness]: [...want.keys()] };
  if (uninstall) delete installs[harness];
  const at = `${t.root}/${RECORD}`, exists = record.sha !== null;
  if (Object.keys(installs).length) {
    const from = uninstall ? { version: record.version, commit: record.commit } : { version: JSON.parse(fs.readFileSync(path.join(repo, ".claude-plugin", "plugin.json"), "utf8")).version, commit: commitOf() };
    const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
    const data = Buffer.from(JSON.stringify({ format: FORMAT, ...from, installs: sorted(installs), files: sorted(files) }, null, 2) + "\n");
    if (record.sha !== shaOf(data)) p.record = { rel: at, had: exists, was: record.sha, put: shaOf(data), data, mode: 0o644 };
  } else if (exists) p.record = { rel: at, had: true, was: record.sha, put: null };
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
const pruneGone = (t, steps) => prune(t, [...new Set(steps.filter((s) => !s.put).flatMap((s) => parents(s.rel)))].sort((a, b) => b.length - a.length));

// Puts a file where nothing is, and fails when something is there, also when it came a moment ago. A rename would write
// over it. A file keeps its identity, so what an editor still writes to it goes along.
function place(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (!lstat(from).isFile()) {
    if (lstat(to)) throw Object.assign(new Error(`EEXIST: ${to}`), { code: "EEXIST" });
    return fs.renameSync(from, to);
  }
  try { fs.linkSync(from, to); } catch (error) {
    if (!["EPERM", "ENOSYS", "ENOTSUP", "EOPNOTSUPP", "EISDIR"].includes(error.code)) throw error;
    fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL); // a disk without hard links
  }
  fs.rmSync(from);
}
const isFile = (p) => Boolean(lstat(p)?.isFile());
const recordSha = (t) => { const f = t.at(`${t.root}/${RECORD}`); return isFile(f) ? shaAt(f) : null; };
const recordChanged = (t) => new Stop(`${t.at(`${t.root}/${RECORD}`)} changed while this ran, so the plan is out of date. Run this again.`);

// The work folder: new/ holds the files to put in place, old/ the ones taken away, aside/ what an undo took away, and
// journal.json what the run does with them. The journal is there before any of them. It is done.json from the moment that
// the run counts as finished, and it goes last. So a file here is ours when the journal knows its place and its hash, and
// never because of where it lies.
const workOf = (t) => t.at(`${t.root}/${WORK}`);
const PARTS = ["new", "old", "aside"];
const JOURNAL = '{"instinctJournal":1,';

// A folder below instinct-backup/ that is made with its first file. Nothing in it is ever written over.
const plain = (rel) => rel.replace(/^\./, ""); // without the dot of .claude, no harness takes the copy for a skills folder
function newBackup(t, not) {
  const name = new Date().toISOString().replace(/[:.]/g, "-");
  for (let i = 0; ; i++) { const rel = `${t.root}/${BACKUP}/${name}${i ? `-${i}` : ""}`; if (rel !== not && !lstat(t.at(rel))) return rel; }
}
function keeper(t, not) {
  const kept = [];
  return { kept, keep(file, rel) {
    kept.folder ||= newBackup(t, not);
    for (let i = 0; ; i++) {
      const to = path.join(t.at(kept.folder), ...plain(rel).split("/")) + (i ? `.${i}` : "");
      if (lstat(to)) continue;
      place(file, to);
      return kept.push(to);
    }
  } };
}

function apply(t, p, known) {
  const work = workOf(t), backup = newBackup(t);
  const dirs = [...new Set(p.steps.filter((s) => s.put).flatMap((s) => parents(s.rel)))].filter((d) => !lstat(t.at(d))).sort((a, b) => b.length - a.length);
  fs.mkdirSync(t.at(t.root), { recursive: true });
  fs.mkdirSync(work); // fails when another run made it a moment ago, and then it is not ours to undo
  const changed = [];
  let late;
  try {
    fs.writeFileSync(path.join(work, "lock"), String(process.pid));
    if (recordSha(t) !== known) throw recordChanged(t); // another run ended after this one read the record
    const draft = path.join(work, "journal.part");
    fs.writeFileSync(draft, JOURNAL + JSON.stringify({ steps: p.steps.map(({ rel, had, was, put }) => ({ rel, had, was, put })), dirs, backup }).slice(1), { flush: true });
    fs.renameSync(draft, path.join(work, "journal.json"));
    for (const s of p.steps) if (s.put) {
      const f = path.join(work, "new", s.rel);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, s.data, { mode: s.mode });
    }
    for (const s of p.steps) {
      const here = t.at(s.rel), old = path.join(work, "old", s.rel);
      if (s.had) {
        fs.mkdirSync(path.dirname(old), { recursive: true });
        try { fs.renameSync(here, old); } catch (error) { throw error.code === "ENOENT" ? new Error(`${here} was taken away while this ran. Run this again.`) : error; }
        // The plan saw this file some time ago. What counts is what was taken away, and nobody can save to it by its name now.
        if (!(isFile(old) && s.was && shaAt(old) === s.was)) {
          if (s === p.record) throw recordChanged(t);
          place(old, path.join(t.at(backup), ...plain(s.rel).split("/")));
          if (!s.save) changed.push(here);
        }
      }
      if (s.put) try { place(path.join(work, "new", s.rel), here); } catch (error) { throw error.code === "EEXIST" ? new Error(`${here} was written while this ran. Run this again.`) : error; }
    }
    fs.renameSync(path.join(work, "journal.json"), path.join(work, "done.json"));
  } catch (error) {
    const kept = goBack(t, error);
    prune(t, [`${t.root}/${BACKUP}`, ...dirs]);
    throw new Stop(error.message, kept.length ? `Everything else is as it was. What was written while this ran is in ${t.at(kept.folder)}.` : "Everything is as it was.");
  }
  pruneGone(t, p.steps);
  try { late = discard(t, { ...p, backup }); } catch (error) { console.log(`note: ${work} could not be removed (${error.message}). The next run removes it.`); }
  return { folders: [backup, late?.folder].filter((d) => d && lstat(t.at(d))), changed, stays: [...p.steps.filter((s) => !s.put).map((s) => s.rel), ...p.slots.remove].filter((rel) => lstat(t.at(rel)) && !p.left.some((f) => under(f, rel))) };
}

// Removes the work folder of a run that is over. Each file is looked at again before it goes, and one that is not
// provably ours goes to a backup. Folders go only when they are empty.
function discard(t, { steps, backup }) {
  const work = workOf(t), by = new Map(steps.map((s) => [s.rel, s])), { kept, keep } = keeper(t, backup);
  const walk = (part, rel) => {
    const file = path.join(work, part, ...rel.split("/")), s = by.get(part === "aside" ? rel.slice(rel.indexOf("/") + 1) : rel);
    if (lstat(file).isDirectory()) {
      if (part !== "new" && s) return keep(file, s.rel); // node_modules, whole
      for (const name of fs.readdirSync(file)) walk(part, rel ? `${rel}/${name}` : name);
      return fs.rmdirSync(file);
    }
    const sha = part === "old" ? s?.was : s?.put;
    if (sha && isFile(file) && shaAt(file) === sha) fs.rmSync(file); else keep(file, s?.rel || `${WORK}/${part}/${rel}`);
  };
  for (const part of PARTS) if (lstat(path.join(work, part))) walk(part, "");
  // The journal goes last. Without it nobody could say whose the files were.
  for (const name of ["lock", "journal.part", "journal.json", "done.json"]) fs.rmSync(path.join(work, name), { force: true });
  fs.rmdirSync(work);
  prune(t, [t.root]);
  return kept;
}

// Walks the journal backwards. Each step is judged by where its files are now, so an undo that was cut short can start again.
function undo(t) {
  const work = workOf(t), journal = path.join(work, "journal.json");
  const { steps, dirs, backup } = lstat(journal) ? readJournal(t, journal) : { steps: [], dirs: [], backup: null };
  const equal = (a, b) => isFile(a) && isFile(b) && shaAt(a) === shaAt(b);
  let n = 0;
  const aside = (rel) => { while (lstat(path.join(work, "aside", String(n)))) n++; const to = path.join(work, "aside", String(n), rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(t.at(rel), to); };
  for (const { rel, had, put } of [...steps].reverse()) {
    const here = t.at(rel), fresh = path.join(work, "new", rel);
    const old = [path.join(work, "old", rel), backup && path.join(t.at(backup), ...plain(rel).split("/"))].find((f) => f && lstat(f));
    if (had && !old) continue; // never taken away, or put back already
    if (old && equal(old, here)) { fs.rmSync(old); continue; } // cut short between the two halves of place()
    // What is here is the new file, or something the user saved since. It goes aside, and discard() tells which.
    if (!had && put && lstat(here) && (!lstat(fresh) || equal(fresh, here))) aside(rel);
    if (old) for (let i = 0; ; i++) {
      if (lstat(here)) aside(rel);
      try { place(old, here); break; } catch (error) { if (error.code !== "EEXIST" || i > 20) throw error; }
    }
  }
  if (backup) sweep(t.at(backup));
  const kept = discard(t, { steps, backup });
  prune(t, [...dirs, `${t.root}/${BACKUP}`, t.root]);
  return kept;
}
// Takes away the empty folders of a folder.
const sweep = (dir) => { if (!lstat(dir)?.isDirectory()) return; for (const name of fs.readdirSync(dir)) sweep(path.join(dir, name)); try { fs.rmdirSync(dir); } catch { /* not empty */ } };

function goBack(t, reason) {
  try { return undo(t); } catch (error) {
    if (error instanceof Stop) throw error;
    throw new Stop(`${reason ? `${reason.message}\n` : ""}Not everything could be put back: ${error.message}`, `The files that are still missing are in ${workOf(t)} or in the newest folder of ${t.at(`${t.root}/${BACKUP}`)}. Do not delete them. Run this again, and it puts them back first.`);
  }
}

const moveAway = (t) => `Move ${workOf(t)} to a place outside ${t.at(t.root)}, look through it for files you need, and run this again.`;

function readJournal(t, file) {
  const ours = Object.keys(layouts).map((h) => placesOf(h, t.root)).filter(Boolean);
  const mayTouch = (rel) => clean(rel) && (rel === `${t.root}/${RECORD}` || ours.some((o) => under(rel, o.docs) || [o.skills, o.agents].some((d) => rel.startsWith(`${d}/`))));
  const sha = (x) => x === null || (typeof x === "string" && SHA.test(x));
  const good = (s) => mayTouch(s?.rel) && typeof s.had === "boolean" && sha(s.was) && sha(s.put);
  const inBackup = (d) => clean(d) && path.posix.dirname(d) === `${t.root}/${BACKUP}`;
  let j = null;
  try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* said below */ }
  if (j?.instinctJournal !== 1 || !Array.isArray(j.steps) || !Array.isArray(j.dirs) || !inBackup(j.backup) || !j.steps.every(good) || !j.dirs.every((d) => clean(d) && j.steps.some((s) => under(s.rel, d)))) {
    throw new Stop(`${file} is not a whole journal of this script, so nothing says whose the files beside it are. ${moveAway(t)}`);
  }
  t.noLink(j.backup);
  for (const s of j.steps) { t.noLink(s.rel); for (const d of [...["new", "old"].map((x) => `${t.root}/${WORK}/${x}/${s.rel}`), `${j.backup}/${plain(s.rel)}`]) t.noLink(parents(d)[0]); }
  return j;
}

// A work folder that is there belongs to a run that is going on, or to one that was cut short, or to somebody else.
function finishEarlier(t, dryRun) {
  const work = workOf(t), file = (name) => path.join(work, name);
  t.noLink(`${t.root}/${WORK}`);
  if (!lstat(work)) return;
  if (!lstat(work).isDirectory()) throw new Stop(`${work} is not a folder of this script. ${moveAway(t)}`);
  const names = fs.readdirSync(work), text = (name) => fs.readFileSync(file(name), "utf8");
  const strange = names.filter((n) => (PARTS.includes(n) ? !lstat(file(n)).isDirectory() : !["lock", "journal.part", "journal.json", "done.json"].includes(n) || !isFile(file(n))));
  if (names.includes("lock") && isFile(file("lock")) && !/^\d*$/.test(text("lock"))) strange.push("lock");
  if (names.includes("journal.part") && isFile(file("journal.part")) && !text("journal.part").startsWith(JOURNAL) && !JOURNAL.startsWith(text("journal.part"))) strange.push("journal.part");
  if (strange.length) throw new Stop(`${work} holds files this script did not write: ${strange.join(", ")}. ${moveAway(t)}`);
  const pid = names.includes("lock") ? Number(text("lock")) : 0;
  if (pid && alive(pid)) throw new Stop(`Another run of this script (process ${pid}) is at work in ${t.at(t.root)}. Wait for it. If that process is something else, delete ${file("lock")} and run this again.`);
  const journal = ["done.json", "journal.json"].find((n) => names.includes(n));
  const j = journal && readJournal(t, file(journal));
  // A run writes its journal before it puts anything here, so these files are from somewhere else, or the journal was lost.
  if (!j && names.some((n) => PARTS.includes(n))) throw new Stop(`${work} holds files, and no journal that says whose they are. If a run was cut short there, some of them can be files it took away from ${t.at(t.root)}. ${moveAway(t)}`);
  if (dryRun) throw new Stop(`An earlier run did not finish at ${t.at(t.root)}. A run without --dry-run ${journal === "done.json" ? "cleans up" : "puts the files back"} first.`);
  const cleanUp = () => {
    pruneGone(t, j.steps);
    try { return discard(t, j); } catch (error) { throw new Stop(`${work} could not be removed: ${error.message}`, "What is installed is whole. Only the clean-up of an earlier run is left. Run this again."); }
  };
  const kept = journal === "done.json" ? cleanUp() : goBack(t);
  console.log(`An earlier run did not finish. ${journal === "done.json" ? "It had only its clean-up left, and that is done." : "Its changes are undone."}${kept.length ? ` What this script did not write is in ${t.at(kept.folder)}.` : ""}`);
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
  const sha = recordSha(t), record = { ...readRecord(t), sha };
  if (o.uninstall && !record.installs[o.harness]) {
    const here = Object.keys(record.installs);
    console.log(`${o.harness} is not installed at ${root}${here.length ? `. Installed here: ${here.join(", ")}` : ""}`);
    return;
  }
  const skills = o.uninstall ? [] : o.skills || allSkills();
  const p = plan(t, record, o.harness, skills, o.uninstall);

  for (const [what, slots] of Object.entries(p.slots)) for (const s of slots) say(`${what} ${t.at(s)}`);
  for (const f of p.kept) say(`keep your edit of ${t.at(f)}: this version did not change that file`);
  for (const s of p.steps.filter((x) => x.save)) say(`back up ${t.at(s.rel)}: ${s.rel.endsWith("/node_modules") ? "nothing tells which files in it are yours. If none are, you can delete the copy" : record.old ? "the old record cannot tell whether it is yours" : "it is yours, or you changed it"}`);
  for (const f of p.left) say(`leave ${t.at(f)}: this script did not write it, or you changed it`);
  const done = p.steps.length && !o.dryRun ? apply(t, p, record.sha) : { folders: [], changed: [], stays: [] };
  for (const f of done.changed) console.log(`back up ${f}: it changed while this ran`);
  for (const f of done.stays) console.log(`leave ${t.at(f)}: something was written there while this ran`);
  if (done.folders.length) console.log(`Your copies are in ${done.folders.map((d) => t.at(d)).join(" and ")}`);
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
