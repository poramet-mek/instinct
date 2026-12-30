#!/usr/bin/env node
// Claude Code SessionStart and SubagentStart hook. Gives a session that starts, resumes, clears, or compacts the
// project record and the tasks still open, so it knows where to read without running a step.
// Silent for a project nobody recorded. Any error lets the session start.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { note, seen, who } from "./activity.mjs";
import * as lib from "./lib.mjs";
import { summary, TEST_RUNS } from "./policy.mjs";
import { taskRows } from "./docs-check.mjs";
import { read as readQuestions } from "./questions.mjs";
import { detect } from "./project.mjs";
import { lastEntry } from "./worklog.mjs";

const OPEN = ["in progress", "blocked"];
const MAX_TASKS = 8;
const MAX_GOAL = 140;
// The full path, because a session can load this plugin from a folder other than the installed one.
const here = path.dirname(fileURLToPath(import.meta.url)).replace(/\\/g, "/");
const tool = (name) => `node "${here}/${name}"`;

export function brief(cwd, env = process.env) {
  const project = lib.findProject(cwd, env);
  if (!project) return null;
  const root = project.workRoot;
  const map = lib.docsMap(project);
  const place = ([type, where]) => `${type} ${where}${fs.existsSync(path.join(root, where)) ? "" : " (none yet)"}`;
  const lines = [
    `instinct project record: ${project.name} (group ${project.group}, tickets ${project.tracker}, report language ${project.lang || "not set"})`,
    `docs: ${Object.entries(map).map(place).join(", ")}. Working files go in .scratch/<task>/.`,
  ];
  const trunk = lib.trunkOf(root, project);
  lines.push(project.mode === "auto"
    ? `mode: auto. Do not stop to ask: park each question with ${tool("questions.mjs")} add, and go on, as ${path.posix.join(here, "../../references/park-questions.md")} says. land: ${project.land}${project.land === "never" ? `. Never merge into ${trunk || "trunk"} or push to it on your own: leave the branch ready and park the merge. Only an order in the operator's own message opens that gate, and then record it first with ${tool("project.mjs")} order` : ""}.`
    : `mode: ask (the operator answers in the chat). land: ${project.land}. trunk: ${trunk || "not found"}.`);
  lines.push(`verification: before you start, finish, land, open a pull request for, release or deploy work, run ${tool("test-runs.mjs")} policy --event <event>, and do what it prints. It decides how much to test. No skill, level or file type does.`);
  if (project.profiles?.length) lines.push("Project profiles: " + project.profiles.join(", ") + ". Select the applicable profiles and game activities in the workflow plan.");
  lines.push(`workflow: before implementation the lead plans acceptance cases with ${tool("project.mjs")} workflow --plan <file> per ${path.posix.join(here, "../../references/workflow.md")}. Use the suggested skills and check one report before handoff.`);
  lines.push(...summary(root, project));
  const forge = lib.forgeOf(root, project);
  const pr = lib.prPolicy(project);
  const found = detect(root);
  lines.push(forge.forge === "none"
    ? "forge: none, so open no pull request: leave the branch and name it in the reply."
    : `forge: ${forge.forge}${forge.host ? ` (${forge.host})` : ""}. pull requests: ${pr === "none" ? "this project does not use them" : `open as ${pr}, merge by ${project.mergeMethod || "squash"}${project.reviewers?.length ? `, request review from ${project.reviewers.join(", ")}` : ""}`}.${found.prTemplate ? ` Fill in the template at ${found.prTemplate}.` : ""}${found.codeowners ? ` Owners: ${found.codeowners}.` : ""}`);
  const asked = readQuestions(project, env);
  const waiting = asked.filter((q) => !q.answer);
  // An answer typed on the dashboard reached no agent. This session is the first to hear of it.
  const unapplied = asked.filter((q) => q.answer && !q.answer.applied);
  if (unapplied.length) lines.push(`${unapplied.length} answer${unapplied.length > 1 ? "s" : ""} the operator gave on the dashboard ${unapplied.length > 1 ? "wait" : "waits"} for a run to act on ${unapplied.length > 1 ? "them" : "it"}: ${unapplied.slice(0, 6).map((q) => `${q.id}${q.task ? ` (task ${q.task})` : ""} "${q.answer.text.length > 160 ? `${q.answer.text.slice(0, 160)}...` : q.answer.text}"`).join("; ")}${unapplied.length > 6 ? "; ..." : ""}. Read each with \`${tool("questions.mjs")} list --unapplied\`, act on it as ${path.posix.join(here, "../../references/park-questions.md")} says under "When the operator answers", then run \`${tool("questions.mjs")} applied <id>\`.`);
  if (waiting.length) lines.push(`${waiting.length} parked question${waiting.length > 1 ? "s wait" : " waits"} for the operator (${waiting.slice(0, 6).map((q) => q.id).join(", ")}${waiting.length > 6 ? ", ..." : ""}). Show them with \`${tool("questions.mjs")} list\` when the operator is in the chat.`);
  if (project.read?.length) lines.push(`also read: ${project.read.map((r) => `${r.path} (${r.what})`).join(", ")}`);
  lines.push(`tests: ${lib.TIERS.map((tier) => `${tier} = ${project.tests?.[tier] || "not recorded"}`).join(", ")}. Run every one through ${TEST_RUNS} run --tier <tier>, which runs the recorded command, or add -- "<command>" for another. It keeps the result, so nobody repeats it, and waits when the same test or too many heavy ones already run. Run one that takes minutes as a background command. Give an agent you start that line, not the bare command.`);
  const last = lastEntry(project, env);
  lines.push(`worklog: before the reply that ends a piece of work, add one entry for it with ${tool("worklog.mjs")} add --kind done --text "<what changed for the user, and how far it got>" --work <bug|feature|ui|docs|investigation|decision|other> --evidence <commit> --evidence <run id or file> [--task <task file name>], as ${path.posix.join(here, "../../../log-work/SKILL.md")} says. The operator's reports are written from these entries, not from commits. Without --evidence the owner sees the work as reported and not as proven: name the commit, and the id that test-runs.mjs run printed. A worker leaves this to its lead. Last entry: ${last ? lib.day(new Date(last.ts)) : "none yet"}.`);
  const open = taskRows(root, map.task).filter((t) => OPEN.includes(t.status));
  if (open.length) {
    lines.push("open tasks:");
    for (const t of open.slice(0, MAX_TASKS)) lines.push(`- ${t.file} [${t.status}, ${t.ticket}] ${t.goal.length > MAX_GOAL ? `${t.goal.slice(0, MAX_GOAL)}...` : t.goal}`);
    if (open.length > MAX_TASKS) lines.push(`- and ${open.length - MAX_TASKS} more in ${map.task}/README.md`);
    lines.push("Read an open task's file before you continue its work.");
  }
  lines.push("This is what `project.mjs show` prints, so do not run that step again this session.");
  return lines.join("\n");
}

// A subagent gets no session start, so this is the one line it needs: how to run a test that leaves a record.
const READERS = ["Explore", "Plan", "statusline-setup", "claude-code-guide"];
export function subagentBrief(cwd, type, env = process.env) {
  if (READERS.includes(type) || !lib.findProject(cwd, env)) return null;
  return `instinct: when you run tests here, run them through ${TEST_RUNS} run --tier <focused|affected> -- "<command>", from the folder the command needs. It runs the command unchanged and records the result. SHARED is an answer like your own, BUSY means it never ran, and after a TIMEOUT find the cause before you run it again. When the command has quotes of its own, leave out the outer ones. Your brief says which tests to run. This line asks for none, and never for the full suite.`;
}

if (lib.isMain(import.meta.url)) {
  try {
    const input = JSON.parse(fs.readFileSync(0, "utf8"));
    const cwd = input.cwd || process.cwd();
    const text = input.hook_event_name === "SubagentStart" ? subagentBrief(cwd, input.agent_type) : input.agent_id ? null : brief(cwd);
    const sub = input.hook_event_name === "SubagentStart";
    seen(sub ? "project-subagent" : "project-session");
    if (text) {
      const { name, group } = lib.findProject(cwd);
      note({ kind: sub ? "subagent" : "session", project: name, group, ...who(), harness: "claude", session: input.session_id || null, ...(sub && { agent: input.agent_type || null }) });
    }
    if (text) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name || "SessionStart", additionalContext: text } }));
  } catch (err) {
    console.log(JSON.stringify({ systemMessage: `instinct project hook skipped: ${err.message}` }));
  }
}
