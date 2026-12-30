#!/usr/bin/env node
// The worklog: one short entry for each piece of work that ended, next to what git, the task files and the Orca ledger record.
// Usage: worklog.mjs add|query|last-report|report-path [flags]. See the log-work skill.
import fs from "node:fs";
import path from "node:path";
import { hash, readLines, redact, who } from "./activity.mjs";
import * as lib from "./lib.mjs";
import { worklogDir } from "./project.mjs";
import { pointer, WORK } from "./proof.mjs";
import { append } from "./run-log.mjs";

export const KINDS = ["start", "milestone", "problem", "decision", "blocked", "done", "note"];
const US = "\x1f", RS = "\x1e";

const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

// Work logged for something nobody recorded: a repository with no record yet, or work that has no repository.
// Its folder in the worklog is the only trace, so the names come from the entries.
export function loose(reg, env) {
  const root = path.join(lib.homeDir(env), "worklog");
  const known = new Set(Object.entries(reg.projects).map(([name, rec]) => lib.norm(worklogDir({ name, group: rec.group || "ungrouped" }, env))));
  const dirs = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name)) : []);
  return dirs(root).flatMap(dirs).filter((d) => !known.has(lib.norm(d))).flatMap((d) => {
    const file = fs.readdirSync(d).filter((f) => f.endsWith(".jsonl")).sort().at(-1);
    const last = file && readJsonl(path.join(d, file)).at(-1);
    return last ? [{ name: last.project, group: last.group, tracker: "none", roots: [], loose: true, ...(last.root && { root: last.root }) }] : [];
  });
}

// The project an entry belongs to. Work is never dropped because nobody recorded its project.
function ownerOf(o, cwd) {
  const here = lib.findProject(cwd);
  const name = text(o.project);
  if (!name && here) return here;
  const reg = lib.readRegistry();
  const r = lib.roots(cwd);
  if (!name && !r.common) lib.fail("Not logged: this folder is no repository and no recorded project. Pass --project <name>, with --group <group> when it belongs to one.");
  const wanted = name || path.basename(r.idRoot);
  const match = ([n]) => lib.slug(n).toLowerCase() === lib.slug(wanted).toLowerCase();
  const recorded = name && Object.entries(reg.projects).find(match);
  if (recorded) return { name: recorded[0], group: "ungrouped", ...recorded[1], roots: recorded[1].roots };
  const group = text(o.group);
  const before = loose(reg).find((p) => match([p.name]) && (!group || p.group === group));
  return { ...(before || { name: wanted, group: group || "ungrouped" }), loose: true, root: name ? null : r.idRoot.replace(/\\/g, "/") };
}

function add(o) {
  const cwd = path.resolve(o.dir || process.cwd());
  if (!o.kind) lib.misuse(`--kind is required, one of ${KINDS.join(", ")}`);
  if (typeof o.text !== "string" || !o.text.trim()) lib.misuse("--text is required: one or two plain sentences");
  // A date alone is a day of the operator's own calendar, so it must not slip to the day before.
  const at = typeof o.at === "string" ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(o.at) ? `${o.at}T12:00:00` : o.at) : new Date();
  if (Number.isNaN(at.getTime())) lib.misuse("--at is not a date");
  const project = ownerOf(o, cwd);
  const given = (o.evidence || []).filter((e) => typeof e === "string" && e.trim()), proof = given.map((e) => pointer(e, cwd));
  const entry = {
    ts: at.toISOString(),
    project: project.name,
    group: project.group,
    kind: o.kind,
    task: text(o.task),
    ticket: typeof o.ticket === "string" ? o.ticket : lib.NO_TICKET,
    text: redact(o.text.trim().replace(/\s+/g, " ")),
    evidence: given.map(redact),
    branch: text(o.project) ? null : lib.git(["rev-parse", "--abbrev-ref", "HEAD"], cwd),
    ...who(),
    ...(typeof o.session === "string" && { session: o.session }),
    ...(o.work && { work: o.work }),
    ...(o["needs-owner"] && { owner: true }),
    ...(proof.length && { proof }),
    // Where the repository stood, to read the entry later. It is no claim that this commit is the work.
    ...(!text(o.project) && { head: lib.git(["rev-parse", "--verify", "-q", "HEAD"], cwd) }),
    ...(project.root ? { root: project.root } : {}),
  };
  entry.id = `e${hash(entry.project, entry.kind, entry.task, entry.ticket, entry.text, entry.evidence, entry.work, lib.day(at))}`;
  const file = path.join(worklogDir(project), `${lib.day(at).slice(0, 7)}.jsonl`);
  // The same words on the same day are a second try of one call, not a second piece of work.
  if (readLines(file).rows.some((x) => x.id === entry.id)) return console.log(`already logged as ${entry.id}, and not logged twice: ${file}`);
  append(file, entry);
  console.log(`logged ${entry.kind} for ${project.name}: ${file}\nid: ${entry.id}`);
  hints(entry, given);
  if (project.root) console.log("This repository is not recorded yet. The entry is safe, and the setup-project skill takes it along when it records the project.");
}

// What the owner will miss, said while the agent can still add it. An entry is never refused for it.
function hints(entry, given) {
  if (entry.text.includes("[removed]") || entry.evidence.some((e) => e.includes("[removed]"))) console.log("Something that looked like a credential was taken out of the entry. Change that credential if it was real.");
  for (const [i, p] of (entry.proof || []).entries()) {
    if (p.found === false) console.log(`not found: ${given[i]} is no ${p.path ? "file" : "commit or run"} here, so it proves nothing.`);
    else if (p.outside) console.log(`outside the project: ${p.path}. The owner's page does not open it. Keep a copy in .scratch/ of the repository.`);
    else if (p.type === "note") console.log(`only words: "${p.note}" is no commit, run, file or address, so nobody can check it.`);
  }
  if (entry.kind !== "done") return;
  if (!entry.proof) console.log(`The owner sees this as reported and not as proven. Add what shows it: evidence.mjs add --for ${entry.id} --evidence <commit> --evidence <run id or file>`);
  else if (!entry.work) console.log(`Add --work ${Object.keys(WORK).join("|")} next time, so that the right evidence is asked for.`);
}

export function lastEntry(project, env) {
  const dir = worklogDir(project, env);
  const file = fs.existsSync(dir) && fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl")).sort().at(-1);
  return file ? readJsonl(path.join(dir, file)).sort((a, b) => new Date(a.ts) - new Date(b.ts)).at(-1) || null : null;
}

const readJsonl = (file) => readLines(file).rows;

// Every entry of a project, each once, with an id also for one from before entries had ids. bad counts unreadable lines.
export function entriesOf(project, env) {
  const dir = worklogDir(project, env), out = { rows: [], bad: 0, twice: 0 }, ids = new Set();
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => /^\d{4}-\d{2}\.jsonl$/.test(x)).sort() : []) {
    const { rows, bad } = readLines(path.join(dir, f));
    out.bad += bad;
    for (const e of rows) {
      if (typeof e.text !== "string" || Number.isNaN(new Date(e.ts).getTime())) { out.bad++; continue; }
      const id = typeof e.id === "string" ? e.id : `w${hash(e.ts, e.kind, e.text)}`;
      if (ids.has(id)) { out.twice++; continue; }
      ids.add(id);
      out.rows.push({ ...e, id });
    }
  }
  return out;
}

function journal(project, from, to) {
  const dir = worklogDir(project);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}\.jsonl$/.test(f)).flatMap((f) => readJsonl(path.join(dir, f)))
    .filter((e) => { const t = new Date(e.ts); return t >= from && t <= to; })
    .map((e) => ({ ...e, source: "journal" }));
}

// Events nobody wrote by hand: commits, task files opened, boxes ticked, and Orca workers started.
function derived(project, root, from, to, allAuthors) {
  if (!fs.existsSync(root) || lib.git(["rev-parse", "--git-dir"], root) === null) return [];
  const base = { project: project.name, group: project.group };
  const range = [`--since=${from.toISOString()}`, `--until=${to.toISOString()}`];
  const email = allAuthors ? null : lib.git(["config", "user.email"], root);
  const author = email ? [`--author=${email}`] : [];
  const events = [];

  const log = lib.git(["log", "--all", "--no-merges", ...range, ...author, `--format=%H${US}%aI${US}%s`], root) || "";
  for (const line of log.split("\n").filter(Boolean)) {
    const [hash, ts, subject] = line.split(US);
    events.push({ ...base, ts, source: "commit", kind: "commit", task: null, ticket: lib.ticketIn(subject, project.tracker), text: subject, evidence: [hash.slice(0, 10)] });
  }

  const taskDir = lib.docsMap(project).task;
  const patches = lib.git(["log", "--all", "--no-merges", ...range, ...author, `--format=${RS}%H${US}%aI${US}%s`, "-p", "--unified=0", "--", taskDir], root) || "";
  const seen = new Set();
  // The ticket a task file named at that commit, so a query by ticket finds its steps.
  const tickets = new Map();
  const ticketAt = (hash, file) => {
    const key = `${hash}:${file}`;
    if (!tickets.has(key)) tickets.set(key, lib.frontmatter(lib.git(["show", key], root) || "")?.ticket || null);
    return tickets.get(key);
  };
  for (const block of patches.split(RS).filter(Boolean)) {
    const [head, ...rest] = block.split("\n");
    const [hash, ts] = head.split(US);
    let file = null, isNew = false;
    for (const line of rest) {
      if (line.startsWith("--- ")) isNew = line.includes("/dev/null");
      else if (line.startsWith("+++ b/")) file = line.slice(6);
      else if (file && /\.md$/i.test(file) && !/readme\.md$/i.test(file)) {
        const task = path.basename(file).replace(/\.md$/i, "");
        const goal = line.match(/^\+\*\*Goal:?\*\*:?\s*(.+)$/);
        const tick = line.match(/^\+\s*[-*]\s*\[[xX]\]\s*(.+)$/);
        const key = `${task}|${goal ? "start" : "tick"}|${(goal || tick)?.[1]}`;
        if ((!goal && !tick) || seen.has(key)) continue;
        seen.add(key);
        if (goal && isNew) events.push({ ...base, ts, source: "task", kind: "start", task, ticket: ticketAt(hash, file), text: goal[1].trim(), evidence: [file, hash.slice(0, 10)] });
        else if (tick) events.push({ ...base, ts, source: "task", kind: "milestone", task, ticket: ticketAt(hash, file), text: tick[1].trim(), evidence: [file, hash.slice(0, 10)] });
      }
    }
  }

  const common = lib.roots(root).common;
  for (const row of common ? readJsonl(path.join(common, "instinct", "orca-ledger.jsonl")) : []) {
    const t = new Date(row.at);
    if (row.kind !== "worker" || !(t >= from && t <= to)) continue;
    events.push({ ...base, ts: row.at, source: "orca", kind: "dispatch", task: null, ticket: null, text: `${row.role}${row.level ? ` ${row.level}` : ""} sent to ${row.agent}:${row.model}${row.effort ? ` ${row.effort}` : ""}${row.started ? "" : " (not confirmed)"}`, evidence: [row.dispatch].filter(Boolean) });
  }
  return events;
}

// What a report cannot state without asking: work with no stated purpose, and blocks nobody closed.
function gaps(events) {
  const out = [];
  const byDay = new Map();
  for (const e of events) {
    const key = `${e.project}|${lib.day(new Date(e.ts))}`;
    const d = byDay.get(key) || byDay.set(key, { commits: 0, context: 0 }).get(key);
    if (e.source === "commit") d.commits++; else if (e.source !== "orca") d.context++;
  }
  for (const [key, d] of [...byDay].sort()) {
    const [project, date] = key.split("|");
    if (d.commits && !d.context) out.push(`${date} ${project}: ${d.commits} commit${d.commits > 1 ? "s" : ""} with no task step and no worklog entry. The purpose is unknown.`);
  }
  const blocked = new Map();
  for (const e of events.filter((x) => x.source === "journal")) {
    const key = `${e.project}|${e.task || e.ticket}`;
    if (e.kind === "blocked") blocked.set(key, e);
    else if (["done", "milestone"].includes(e.kind)) blocked.delete(key);
  }
  for (const e of blocked.values()) out.push(`${lib.day(new Date(e.ts))} ${e.project}: still blocked, ${e.task || e.ticket}: ${e.text}`);
  return out;
}

export function collect(o, env = process.env) {
  const to = typeof o.to === "string" ? new Date(`${o.to}T23:59:59.999`) : new Date();
  const from = typeof o.from === "string" ? new Date(`${o.from}T00:00:00`) : new Date(to.getTime() - 7 * 864e5);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) lib.misuse("--from and --to take YYYY-MM-DD");
  const reg = lib.readRegistry(env);
  const cwd = path.resolve(o.dir || process.cwd());
  const unrecorded = loose(reg, env);
  const here = !o.project && !o.group && !o.all ? lib.findProject(cwd, env) || unrecorded.find((p) => p.name === path.basename(lib.roots(cwd).idRoot)) : null;
  const projects = [...Object.entries(reg.projects).map(([name, rec]) => ({ name, group: "ungrouped", tracker: "none", ...rec })), ...unrecorded]
    .filter((p) => (here ? p.name === here.name : (!o.project || p.name === o.project) && (!o.group || p.group === o.group)));
  let events = [];
  for (const p of projects) {
    events.push(...journal(p, from, to));
    if (!o["no-derive"]) for (const root of p.roots || []) events.push(...derived(p, root, from, to, Boolean(o["all-authors"])));
  }
  if (typeof o.task === "string") events = events.filter((e) => e.task === o.task);
  if (typeof o.ticket === "string") events = events.filter((e) => e.ticket === o.ticket);
  events.sort((a, b) => new Date(a.ts) - new Date(b.ts));
  return { from: lib.day(from), to: lib.day(to), projects: projects.map((p) => p.name), events, gaps: gaps(events) };
}

function query(o) {
  const result = collect(o);
  if (o.json) return console.log(JSON.stringify(result, null, 2));
  console.log(`# Worklog ${result.from} to ${result.to}`);
  if (!result.projects.length) return console.log("\nNo recorded project matches. Run the setup-project skill, or pass --all.");
  if (!result.events.length) console.log("\nNo events in this range.");
  let head = "";
  const shown = [...result.events].sort((a, b) => `${a.group}/${a.project}`.localeCompare(`${b.group}/${b.project}`) || new Date(a.ts) - new Date(b.ts));
  for (const e of shown) {
    const d = new Date(e.ts);
    const h = `${e.group} / ${e.project}, ${lib.day(d)}`;
    if (h !== head) console.log(`\n## ${h}\n`);
    head = h;
    const where = [e.task, e.ticket && e.ticket !== lib.NO_TICKET ? e.ticket : null].filter(Boolean).join(" ");
    console.log(`- ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} [${e.source === e.kind ? e.kind : `${e.source} ${e.kind}`}]${where ? ` ${where}:` : ""} ${e.text}${e.evidence?.length ? ` (${e.evidence.join(", ")})` : ""}`);
  }
  if (result.gaps.length) console.log(`\n## Gaps\n\n${result.gaps.map((g) => `- ${g}`).join("\n")}`);
}

const reportsDir = (group, env) => path.join(lib.homeDir(env), "reports", lib.slug(group));
function groupOf(o) {
  if (typeof o.group === "string") return o.group;
  const project = lib.findProject(path.resolve(o.dir || process.cwd()));
  return project?.group || null;
}
function lastReport(o) {
  const group = groupOf(o);
  if (!group) return console.log("none: this project is not recorded");
  // One report covers a group, so what any of its projects records about the report holds for all of them.
  const own = Object.values(lib.readRegistry().projects).filter((p) => (p.group || "ungrouped") === group && p.report).map((p) => p.report);
  const skill = own.find((r) => r.skill)?.skill;
  const by = skill ? `   written by: /${skill}` : "";
  const places = [reportsDir(group), ...own.map((r) => r.dir).filter(Boolean)];
  const gone = places.slice(1).find((dir) => !fs.existsSync(dir));
  if (gone) return console.log(`unknown for group ${group}: ${gone} is not on this computer${by}`);
  // "~$" is the lock Word keeps beside an open file.
  const files = places.filter((dir) => fs.existsSync(dir)).flatMap((dir) => fs.readdirSync(dir, { recursive: true }).map(String)
    .filter((f) => /\.(md|docx)$/i.test(f) && !path.basename(f).startsWith("~$"))
    .map((f) => ({ f: path.join(dir, f), t: fs.statSync(path.join(dir, f)).mtimeMs }))).sort((a, b) => b.t - a.t);
  if (!files.length) return console.log(`none for group ${group}${by}`);
  console.log(`${files[0].f}   ${Math.floor((Date.now() - files[0].t) / 864e5)} days old${by}`);
}
function reportPath(o) {
  if (!o.name) lib.misuse("--name is required, such as 2026-W52 or 2026-12");
  const group = groupOf(o);
  if (!group) lib.fail("Pass --group <group>, or run this inside a recorded project.");
  const dir = reportsDir(group);
  fs.mkdirSync(dir, { recursive: true });
  console.log(path.join(dir, `${lib.slug(o.name)}.md`));
}

if (lib.isMain(import.meta.url)) {
  const { command, o } = lib.readArgs(process.argv.slice(2), {
    usage: `Usage:
  worklog.mjs add --kind ${KINDS.join("|")} --text <sentence> [--task <name>] [--ticket <id>] [--evidence <pointer>]... [--work ${Object.keys(WORK).join("|")}] [--needs-owner]
      a pointer is a commit, the id of a test run, a file in the project, or an address. before:<pointer> shows the state before the work
  worklog.mjs query [--project <p> | --group <g> | --all] [--task <t>] [--ticket <id>] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--json] [--no-derive] [--all-authors]
  worklog.mjs last-report [--group <g>]
  worklog.mjs report-path --name <period> [--group <g>]`,
    options: { kind: KINDS, text: "value", task: "value", ticket: "value", evidence: "many", work: Object.keys(WORK), "needs-owner": "flag", project: "value", group: "value", at: "value", session: "value", all: "flag", from: "value", to: "value", json: "flag", "no-derive": "flag", "all-authors": "flag", name: "value" },
    commands: { add: "kind text task ticket evidence work needs-owner project group at session", query: "project group all task ticket from to json no-derive all-authors", "last-report": "group", "report-path": "name group" },
  });
  ({ add, query, "last-report": lastReport, "report-path": reportPath })[command](o);
}
