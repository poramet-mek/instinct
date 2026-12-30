#!/usr/bin/env node
// The question queue: what a run could not decide and did not stop for. One file per project under the
// instinct home, append-only, written by the lead, and by the dashboard when the operator answers there.
// Usage: questions.mjs add|list|answer|applied [flags].
// See references/park-questions.md.
import fs from "node:fs";
import path from "node:path";
import * as lib from "./lib.mjs";

export const questionsFile = (project, env) => path.join(lib.homeDir(env), "questions", lib.slug(project.group), `${lib.slug(project.name)}.jsonl`);

const readJsonl = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);
const one = (v) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ") : null);

// Every question of one project, oldest first, each with its answer or null. An answer typed on the dashboard
// reached no agent, so it stays not applied until a run says it acted on it. One the lead recorded from the
// chat is applied in the same turn.
export function read(project, env = process.env) {
  const byId = new Map();
  for (const row of readJsonl(questionsFile(project, env))) {
    if (row.kind === "ask") byId.set(row.id, { ...row, project: project.name, group: project.group, answer: null });
    else if (row.kind === "answer" && byId.has(row.id)) byId.get(row.id).answer = { at: row.at, text: row.text, by: row.by, via: row.via || "chat", applied: row.via === "dashboard" ? null : row.at };
    else if (row.kind === "applied" && byId.get(row.id)?.answer) byId.get(row.id).answer.applied = row.at;
  }
  return [...byId.values()].map(({ kind, ...q }) => q);
}

function projectsIn(o, env) {
  const reg = lib.readRegistry(env);
  const all = Object.entries(reg.projects).map(([name, rec]) => ({ name, group: "ungrouped", ...rec }));
  if (o.all) return all;
  if (typeof o.group === "string") return all.filter((p) => p.group === o.group);
  if (typeof o.project === "string") return all.filter((p) => p.name === o.project);
  const here = lib.findProject(path.resolve(o.dir || process.cwd()), env);
  return here ? [here] : [];
}

// state is open, answered, unapplied, or all.
export function collect(o = {}, env = process.env) {
  const projects = projectsIn(o, env);
  const state = o.state || "open";
  const questions = projects.flatMap((p) => read(p, env))
    .filter((q) => state === "all" || (state === "unapplied" ? Boolean(q.answer && !q.answer.applied) : (state === "open") === !q.answer))
    .filter((q) => typeof o.task !== "string" || q.task === o.task)
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  return { projects: projects.map((p) => p.name), questions };
}

// Two leads in two worktrees of one project can park at the same moment, and both would take the same number.
function locked(file, fn) {
  const lock = `${file}.lock`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let i = 0; ; i++) {
    try { fs.closeSync(fs.openSync(lock, "wx")); break; } catch (err) {
      if (err.code !== "EEXIST") throw err;
      if (Date.now() - fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs > 10_000) fs.rmSync(lock, { force: true });
      else if (i > 100) throw new Error(`${lock} is held by another run. Remove it when no run is writing.`);
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    }
  }
  try { return fn(); } finally { fs.rmSync(lock, { force: true }); }
}

function add(o) {
  const text = one(o.text), blocks = one(o.blocks), taken = one(o.default), undo = one(o.undo);
  if (!text) lib.misuse("--text is required: the question in one or two plain sentences, readable without the chat");
  if (!blocks && !taken) lib.misuse("Say what the question costs: --blocks <what waits for the answer>, or --default <what you did instead> with --undo <how to take it back>.");
  if (taken && !undo) lib.misuse("--default needs --undo <how to take it back>. A choice with no way back is not a default: park it with --blocks.");
  const cwd = path.resolve(o.dir || process.cwd());
  const project = lib.findProject(cwd);
  if (!project) return console.log("skipped: this project is not recorded, so it has no queue. Put the question in your reply.");
  const file = questionsFile(project);
  const id = locked(file, () => {
    const id = `Q${readJsonl(file).filter((r) => r.kind === "ask").length + 1}`;
    fs.appendFileSync(file, JSON.stringify({
      id, kind: "ask", at: new Date().toISOString(),
      task: one(o.task), ticket: one(o.ticket) || lib.NO_TICKET,
      text, blocks, default: taken, undo, recommend: one(o.recommend),
      choices: (o.choice || []).map(one).filter(Boolean), context: one(o.context),
      branch: lib.git(["rev-parse", "--abbrev-ref", "HEAD"], cwd),
      session: one(o.session) || process.env.CLAUDE_CODE_SESSION_ID || null,
    }) + "\n");
    return id;
  });
  console.log(`${id} parked for ${project.name}: ${text}`);
  console.log(blocks ? `waits: ${blocks}` : `took: ${taken}`);
}

const stamp = (iso) => `${lib.day(new Date(iso))} ${new Date(iso).toTimeString().slice(0, 5)}`;
function print(q, many) {
  console.log(`${q.id} [${q.answer ? "answered" : "open"}]${many ? ` ${q.project}` : ""}${q.task ? `  task ${q.task}` : ""}${q.ticket && q.ticket !== lib.NO_TICKET ? ` (${q.ticket})` : ""}  ${stamp(q.at)}`);
  console.log(`  ${q.text}`);
  if (q.context) console.log(`  why it came up: ${q.context}`);
  if (q.choices?.length) console.log(`  choices: ${q.choices.join(" | ")}`);
  if (q.recommend) console.log(`  the run would pick: ${q.recommend}`);
  if (q.blocks) console.log(`  waits for the answer: ${q.blocks}`);
  if (q.default) console.log(`  the run went on with: ${q.default}   undo: ${q.undo}`);
  if (q.answer) console.log(`  answer (${q.answer.by}, ${stamp(q.answer.at)}): ${q.answer.text}${q.answer.applied ? "" : "   NOT APPLIED YET: given on the dashboard, no run has acted on it"}`);
}

function list(o) {
  const state = o.unapplied ? "unapplied" : o.answered ? "answered" : o.every ? "all" : "open";
  const { projects, questions } = collect({ ...o, state });
  if (o.json) return console.log(JSON.stringify({ projects, questions }, null, 2));
  if (!projects.length) return console.log("no recorded project here. Pass --project <name>, --group <group>, or --all.");
  if (!questions.length) return console.log(`no ${state === "all" ? "" : `${state} `}questions for ${projects.join(", ")}`);
  for (const q of questions) print(q, projects.length > 1);
  if (state === "unapplied") console.log(`\nAct on each answer, then say so: node questions.mjs applied <id>${projects.length > 1 ? " --project <name>" : ""}`);
  else if (state !== "answered") console.log(`\nTo record an answer: node questions.mjs answer <id> --text "<the answer>"${projects.length > 1 ? " --project <name>" : ""}`);
}

// One answer per question. The check and the write share the lock, so two answers sent at once cannot both land.
// Returns { q, by } or { error }, and never exits: the dashboard calls it from a server that must stay up.
export function giveAnswer(project, id, text, { by, via } = {}, env = process.env) {
  id = String(id || "").toUpperCase();
  text = one(text);
  if (!/^Q\d+$/.test(id)) return { error: "the question id looks like Q3" };
  if (!text) return { error: "the answer is empty" };
  by = one(by) || "operator";
  const file = questionsFile(project, env);
  return locked(file, () => {
    const q = read(project, env).find((x) => x.id === id);
    if (!q) return { error: `${project.name} has no question ${id}` };
    if (q.answer) return { error: `${id} already has an answer from ${q.answer.by}: ${q.answer.text}\nPark a new question when that answer needs to change.` };
    fs.appendFileSync(file, JSON.stringify({ id, kind: "answer", at: new Date().toISOString(), text, by, ...(via === "dashboard" ? { via } : {}) }) + "\n");
    return { q, by, text };
  });
}

const whatNext = (q, by) => [
  q.blocks ? `It was waiting: ${q.blocks}${q.task ? ` (task ${q.task}${q.branch ? `, branch ${q.branch}` : ""})` : ""}. Continue that work with this answer.` : null,
  q.default ? `The run went on with: ${q.default}. If the answer differs, take it back: ${q.undo}` : null,
  `Record it in the task file under Decisions as "Decided by: ${by}".`,
].filter(Boolean);

function oneProject(o) {
  const projects = projectsIn(o, process.env);
  if (projects.length !== 1) lib.fail(projects.length ? "More than one project matches. Pass --project <name>." : "No recorded project here. Pass --project <name>.");
  return projects[0];
}

function answer(o) {
  if (!/^Q\d+$/i.test(String(o._[0] || "")) || !one(o.text)) lib.misuse('Usage: questions.mjs answer <id> --text "<the answer>" [--by <who>] [--project <name>]');
  const r = giveAnswer(oneProject(o), o._[0], o.text, { by: o.by });
  if (r.error) lib.fail(r.error);
  console.log(`${r.q.id} answered by ${r.by}: ${r.text}`);
  for (const line of whatNext(r.q, r.by)) console.log(line);
}

// The run that acted on a dashboard answer says so, and the answer stops showing as waiting for an agent.
function applied(o) {
  const id = String(o._[0] || "").toUpperCase();
  if (!/^Q\d+$/.test(id)) lib.misuse("Usage: questions.mjs applied <id> [--note <what the run did with the answer>] [--project <name>]");
  const project = oneProject(o);
  const file = questionsFile(project);
  const r = locked(file, () => {
    const q = read(project).find((x) => x.id === id);
    if (!q) return { error: `${project.name} has no question ${id}` };
    if (!q.answer) return { error: `${id} has no answer yet, so there is nothing to apply` };
    if (q.answer.applied) return { done: true };
    fs.appendFileSync(file, JSON.stringify({ id, kind: "applied", at: new Date().toISOString(), note: one(o.note), session: process.env.CLAUDE_CODE_SESSION_ID || null }) + "\n");
    return {};
  });
  if (r.error) lib.fail(r.error);
  console.log(r.done ? `${id} was already applied` : `${id} marked as applied`);
}

if (lib.isMain(import.meta.url)) {
  const { command, o } = lib.readArgs(process.argv.slice(2), {
    usage: 'Usage: questions.mjs add --text <question> (--blocks <what waits> | --default <what you did> --undo <how>) [--task <name>] [--ticket <id>] [--choice <option>]... [--recommend <option>] [--context <why>]\n       questions.mjs list [--answered | --unapplied | --every] [--project <name> | --group <group> | --all] [--task <name>] [--json]\n       questions.mjs answer <id> --text <answer> [--by <who>] [--project <name>]\n       questions.mjs applied <id> [--note <what the run did>] [--project <name>]   (all take --dir <folder>)',
    options: { text: "value", blocks: "value", default: "value", undo: "value", task: "value", ticket: "value", choice: "many", recommend: "value", context: "value", session: "value", answered: "flag", unapplied: "flag", every: "flag", project: "value", group: "value", all: "flag", json: "flag", by: "value", note: "value" },
    commands: { add: "text blocks default undo task ticket choice recommend context session", list: "answered unapplied every project group all task json", answer: "<id> text by project group all", applied: "<id> note project group all" },
    oneOf: [["answered", "unapplied", "every"], ["project", "group", "all"]],
  });
  try { ({ add, list, answer, applied })[command](o); } catch (err) { lib.fail(err.message); }
}
