#!/usr/bin/env node
// The worklog: what git, the task files and the Orca ledger already record, plus short entries for what they cannot show.
// Usage: worklog.mjs add|query|last-report|report-path [flags]. See the log-work skill.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as lib from "./lib.mjs";
import { worklogDir } from "./project.mjs";

export const KINDS = ["start", "milestone", "problem", "decision", "blocked", "done", "note"];
const TICKET = /\b[A-Z][A-Z0-9]+-\d+\b/;
const US = "\x1f", RS = "\x1e";

function add(o) {
  const cwd = path.resolve(o.dir || process.cwd());
  const project = lib.findProject(cwd);
  if (!project) return console.log("skipped: this project is not recorded. Run the setup-project skill, then add the entry again.");
  if (!KINDS.includes(o.kind)) lib.fail(`--kind is one of ${KINDS.join(", ")}`);
  if (typeof o.text !== "string" || !o.text.trim()) lib.fail("--text is required: one or two plain sentences");
  const at = typeof o.at === "string" ? new Date(o.at) : new Date();
  if (Number.isNaN(at.getTime())) lib.fail("--at is not a date");
  const entry = {
    ts: at.toISOString(),
    project: project.name,
    group: project.group,
    kind: o.kind,
    task: typeof o.task === "string" ? o.task : null,
    ticket: typeof o.ticket === "string" ? o.ticket : lib.NO_TICKET,
    text: o.text.trim().replace(/\s+/g, " "),
    evidence: (o.evidence || []).filter((e) => typeof e === "string"),
    branch: lib.git(["rev-parse", "--abbrev-ref", "HEAD"], cwd),
    session: typeof o.session === "string" ? o.session : null,
  };
  const file = path.join(worklogDir(project), `${lib.day(at).slice(0, 7)}.jsonl`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(entry) + "\n");
  console.log(`logged ${entry.kind} for ${project.name}: ${file}`);
}

const readJsonl = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);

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
    events.push({ ...base, ts, source: "commit", kind: "commit", task: null, ticket: subject.match(TICKET)?.[0] || null, text: subject, evidence: [hash.slice(0, 10)] });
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
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) lib.fail("--from and --to take YYYY-MM-DD");
  const reg = lib.readRegistry(env);
  const here = !o.project && !o.group && !o.all ? lib.findProject(path.resolve(o.dir || process.cwd()), env) : null;
  const projects = Object.entries(reg.projects).map(([name, rec]) => ({ name, group: "ungrouped", tracker: "none", ...rec }))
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
  const dir = reportsDir(group);
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t) : [];
  if (!files.length) return console.log(`none for group ${group}`);
  console.log(`${path.join(dir, files[0].f)}   ${Math.floor((Date.now() - files[0].t) / 864e5)} days old`);
}
function reportPath(o) {
  const group = groupOf(o);
  if (!group) lib.fail("Pass --group <group>, or run this inside a recorded project.");
  if (typeof o.name !== "string") lib.fail("--name is required, such as 2026-W52 or 2026-12");
  const dir = reportsDir(group);
  fs.mkdirSync(dir, { recursive: true });
  console.log(path.join(dir, `${lib.slug(o.name)}.md`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = lib.parseArgs(process.argv.slice(3), ["evidence"]);
  const command = process.argv[2];
  if (command === "add") add(o);
  else if (command === "query") query(o);
  else if (command === "last-report") lastReport(o);
  else if (command === "report-path") reportPath(o);
  else lib.fail(`Usage:
  worklog.mjs add --kind ${KINDS.join("|")} --text <sentence> [--task <name>] [--ticket <id>] [--evidence <pointer>]...
  worklog.mjs query [--project <p> | --group <g> | --all] [--task <t>] [--ticket <id>] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--json] [--no-derive] [--all-authors]
  worklog.mjs last-report [--group <g>]
  worklog.mjs report-path --name <period> [--group <g>]`);
}
