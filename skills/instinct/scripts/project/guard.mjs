#!/usr/bin/env node
// Claude Code PreToolUse hook for shell commands. In a project recorded as mode auto and land never, it
// stops the commands that land work on trunk: a merge, a push to trunk, a commit made on trunk, a plain
// force-push. It reads the command text, so it is a tripwire for an honest mistake, not a sandbox.
// Silent everywhere else. Any error lets the command run.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as lib from "./lib.mjs";

const words = (s) => (s.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((w) => w.replace(/^(["'])(.*)\1$/, "$2"));
const LANDS_ON_HEAD = new Set(["merge", "cherry-pick", "commit", "am", "revert"]);
const park = (what) => `${what} This project is recorded as mode auto with land never, so this waits for the operator. Park it: questions.mjs add --blocks "<what waits>" --text "<the question>", as references/park-questions.md says, and go on with the work that does not depend on it.`;

function forgeMerge(w) {
  const [tool, a, b] = w;
  if ((tool === "gh" || tool === "origin") && a === "pr" && b === "merge") return true;
  if (tool === "glab" && a === "mr" && b === "merge") return true;
  return tool === "gh" && a === "api" && w.some((x) => /\/(pulls\/\d+\/merge|merges)\b/.test(x));
}

// The reason a command must not run, or null.
export function verdict(command, cwd, env = process.env) {
  if (!/\b(git|gh|glab|origin)\b/.test(command)) return null;
  const project = lib.findProject(cwd, env);
  if (!project || project.mode !== "auto" || project.land !== "never") return null;
  const trunk = lib.trunkOf(project.workRoot, project);
  let dir = cwd;
  const assumed = new Map(); // the branch a checkout earlier in this command moved a folder to
  for (const segment of command.split(/&&|\|\||[;\n|]/)) {
    const w = words(segment.trim()).filter((x, i, all) => !(/^\w+=/.test(x) && all.slice(0, i).every((y) => /^\w+=/.test(y))));
    if (!w.length) continue;
    if (w[0] === "cd" || w[0] === "Set-Location" || w[0] === "pushd") { if (w[1]) dir = path.resolve(dir, w[1]); continue; }
    if (forgeMerge(w)) return park(`"${w.slice(0, 3).join(" ")}" merges a pull request.`);
    if (w[0] !== "git" && w[0] !== "git.exe") continue;
    let at = dir, i = 1;
    for (; i < w.length && w[i].startsWith("-"); i++) {
      if (w[i] === "-C") at = path.resolve(at, w[++i] || ".");
      else if (w[i] === "-c" || w[i] === "--git-dir" || w[i] === "--work-tree") i++;
    }
    const sub = w[i], args = w.slice(i + 1), plain = args.filter((x) => !x.startsWith("-"));
    if (!sub || !trunk) continue;
    const branch = assumed.get(at) ?? lib.git(["symbolic-ref", "--short", "-q", "HEAD"], fs.existsSync(at) ? at : cwd);
    if (sub === "checkout" || sub === "switch") {
      const made = args.findIndex((x) => ["-b", "-B", "-c", "-C"].includes(x));
      const target = made >= 0 ? args[made + 1] : plain[0];
      if (target && !args.includes("--")) assumed.set(at, target);
    } else if (LANDS_ON_HEAD.has(sub) && branch === trunk && !args.some((x) => x === "--abort" || x === "--quit")) {
      return park(`"git ${sub}" here changes ${trunk}, the trunk.${sub === "commit" ? ` Make the commit on a work branch: git switch -c <name>.` : ""}`);
    } else if (sub === "pull" && branch === trunk && plain.length > 1 && plain[1].replace(/^refs\/heads\//, "") !== trunk) {
      return park(`"git pull ${plain.join(" ")}" merges ${plain[1]} into ${trunk}, the trunk.`);
    } else if (sub === "push") {
      const refs = plain.slice(1);
      const dst = (r) => r.replace(/^\+/, "").split(":").pop().replace(/^refs\/heads\//, "");
      if (args.some((x) => x === "--all" || x === "--mirror") || refs.some((r) => dst(r) === trunk) || (!refs.length && branch === trunk)) return park(`This push writes ${trunk}, the trunk.`);
      const forced = args.some((x) => x === "--force" || /^-[a-zA-Z]*f/.test(x)) || refs.some((r) => r.startsWith("+"));
      if (forced && !args.some((x) => x.startsWith("--force-with-lease"))) return `A plain force-push can drop commits someone else pushed. On your own work branch use --force-with-lease. A force-push to a branch other people use is a gate: park it as references/park-questions.md says.`;
    } else if ((sub === "branch" && args.some((x) => /^-[a-zA-Z]*[fMD]/.test(x) || x === "--force") && plain.includes(trunk)) || (sub === "update-ref" && plain.some((x) => x === `refs/heads/${trunk}`))) {
      return park(`"git ${sub}" here moves or removes ${trunk}, the trunk.`);
    }
  }
  return null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const input = JSON.parse(fs.readFileSync(0, "utf8"));
    const command = input.tool_input?.command;
    const reason = typeof command === "string" ? verdict(command, input.cwd || process.cwd()) : null;
    if (reason) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `instinct guard: ${reason}` } }));
  } catch (err) {
    console.log(JSON.stringify({ systemMessage: `instinct guard skipped: ${err.message}` }));
  }
}
