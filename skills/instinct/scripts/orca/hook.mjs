#!/usr/bin/env node
// Claude Code hook. Tells the captain who plays each role, and stops a native subagent
// from taking a role that belongs to an Orca agent. Any error lets the call through.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { seen } from "../project/activity.mjs";
import * as lib from "./lib.mjs";

const GUARDED = new Set(["", "general-purpose", "claude", "poteto-agent", "instinct:poteto-agent"]);
// The names of these hooks in health.mjs.
const SEEN = { UserPromptSubmit: "orca-prompt", SessionStart: "orca-compact", PreToolUse: "orca-agent" };
const WORKER_PROMPT = /^\s*You are working inside Orca\b[\s\S]{0,400}?\btask_[0-9a-z]+/i;

const field = (text, name) => text.match(new RegExp(`^${name}:[ \\t]*(\\S.*)$`, "im"))?.[1].trim();
const startCommand = (role, level) => `node "${lib.TEAM_CLI}" start --role "${role}"${level ? ` --level ${level}` : ""} --brief <file>`;

function roster(roles) {
  return [
    "instinct team roster (this session runs inside Orca). A value written <agent>:<model> belongs to that Orca agent, not to your own subagents:",
    ...[...roles].map(([role, seats]) => `- ${role}: ${seats.map((s) => s.raw).join(", ")}`),
    `A line such as "bug-fix S" is that role at level S of the task file's Team table; a role with no line for a level keeps its model at one effort step lower for S and higher for L.`,
    `Give such work to its owner with: ${startCommand("<role>")} (add --level <S|M|L> for a rated step, and --base <branch> to check someone's branch). The brief file needs the lines Goal, Task, May edit, May merge, Done when, Report. Then end your turn; Orca wakes you.`,
    'Start every native subagent prompt that does team work with the line "Role: <role>", then "Level: <S|M|L>" for a rated step. Use "Role: none" for research and other work outside the roles.',
    `In the final report, include the output of: node "${lib.TEAM_CLI}" report`,
  ].join("\n");
}

function guard(input, roles) {
  const prompt = String(input.tool_input?.prompt || "");
  const role = field(prompt, "Role");
  if (!role) {
    if (!GUARDED.has(input.tool_input?.subagent_type || "")) return null;
    return { deny: `Name the role first: add the line "Role: <role>" to the prompt, with one of: ${[...roles.keys()].join(", ")}. Use "Role: none" for research or other work outside the roles.` };
  }
  if (/^none\b/i.test(role)) return null;
  if (!lib.isKnownRole(roles, role)) return { deny: `Unknown role "${role}". Use one of: ${[...roles.keys()].join(", ")}, or none.` };
  const level = lib.parseLevel(field(prompt, "Level")?.split(/[\s,]/)[0]);
  const seats = lib.findRole(roles, role, level)?.seats || [];
  const theirs = seats.filter((s) => s.agent).map((s) => s.raw).join(", ");
  const native = { role, level, model: input.tool_input?.model || "inherit", effort: input.tool_input?.effort || null };
  if (!theirs) return { native };
  if (seats.some((s) => !s.agent)) return { native, context: `Role "${role}" also has Orca seats (${theirs}). Start them too: ${startCommand(role, level)}` };
  const reason = field(prompt, "Fallback");
  if (reason) return { fallback: { role, level, reason } };
  return { deny: `Role "${role}"${level ? ` at level ${level}` : ""} belongs to ${theirs}, not to a native subagent. Write the brief to a file and run: ${startCommand(role, level)}\nOnly if that start failed, or the user asked for your own model, repeat this call with the line "Fallback: <reason>"; it goes in the report.` };
}

async function main() {
  const input = JSON.parse(fs.readFileSync(0, "utf8"));
  const event = input.hook_event_name;
  if (SEEN[event]) seen(SEEN[event]);
  const { roles } = lib.loadConfig(undefined, process.env, undefined, input.cwd);
  if (!lib.hasOrcaSeats(roles) || input.agent_id) return;
  const out = (fields, extra = {}) => console.log(JSON.stringify({ ...extra, hookSpecificOutput: { hookEventName: event, ...fields } }));

  const dir = path.join(os.tmpdir(), "instinct-orca-sessions");
  const mark = path.join(dir, String(input.session_id || "unknown").replace(/[^\w-]/g, "_"));
  const state = fs.existsSync(mark) ? fs.readFileSync(mark, "utf8") : "";
  const remember = (value) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(mark, value); };

  if (event === "UserPromptSubmit" && lib.inOrca() && WORKER_PROMPT.test(input.prompt || "")) return remember("worker");
  if (state === "worker") return;

  if (event === "UserPromptSubmit") {
    if (state) return;
    remember("told");
    if (lib.inOrca()) return out({ additionalContext: roster(roles) });
    const note = "instinct: this session is not inside Orca, so roles set to other agents run on this harness's own models.";
    return out({ additionalContext: `${note} Do not try to start Orca workers.` }, { systemMessage: note });
  }
  if (!lib.inOrca()) return;
  if (event === "SessionStart") return out({ additionalContext: roster(roles) }); // after compaction only, see hooks.json
  if (event === "PreToolUse") {
    const verdict = guard(input, roles);
    if (verdict?.deny) return out({ permissionDecision: "deny", permissionDecisionReason: verdict.deny });
    if (verdict?.fallback) await lib.appendLedger({ kind: "fallback", session: input.session_id || null, ...verdict.fallback }, input.cwd);
    if (verdict?.native) await lib.appendLedger({ kind: "native", session: input.session_id || null, ...verdict.native }, input.cwd);
    if (verdict?.context) return out({ additionalContext: verdict.context });
  }
}

main().catch((err) => console.log(JSON.stringify({ systemMessage: `instinct Orca hook skipped: ${err.message}` })));
