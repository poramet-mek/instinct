#!/usr/bin/env node
// Claude Code PreToolUse hook for shell commands. In a project recorded as mode auto and land never, it
// stops the commands that land work on trunk: a merge, a push to trunk, a commit made on trunk, a plain
// force-push. It reads the command text, so it is a tripwire for an honest mistake, not a sandbox.
// Silent everywhere else. Any error lets the command run.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as lib from "./lib.mjs";

// A word can mix bare and quoted parts, such as M="C:/my repo".
const words = (s) => (s.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || []).map((w) => w.replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => a ?? b));
// The commands of one line, cut at && || ; | and line ends that sit outside quotes.
function segments(command) {
  const out = [];
  let quote = null, from = 0;
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === ";" || c === "\n" || c === "|" || (c === "&" && command[i + 1] === "&")) {
      out.push(command.slice(from, i));
      if (command[i + 1] === c && c !== ";" && c !== "\n") i++;
      from = i + 1;
    }
  }
  out.push(command.slice(from));
  return out;
}
const SHELLS = new Set(["sh", "bash", "zsh", "pwsh", "powershell", "cmd"]);
const LANDS_ON_HEAD = new Set(["merge", "cherry-pick", "commit", "am", "revert"]);
const unreadable = (p) => /[$`]/.test(p);
const here = path.dirname(fileURLToPath(import.meta.url)).replace(/\\/g, "/");
const park = (what) => `${what} This project is recorded as mode auto with land never, so this waits for the operator, even when a message told you to do it. Park it: node "${here}/questions.mjs" add --blocks "<what waits>" --text "<the question>" --context "<the command the operator would run>", as ${path.posix.join(here, "../../references/park-questions.md")} says, and go on with the work that does not depend on it.`;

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
  // Where trunk is checked out. A landing command in a folder the guard cannot read is stopped when there is one.
  const trunkAt = trunk ? (lib.git(["worktree", "list", "--porcelain"], project.workRoot) || "").split(/\n\n/).find((b) => b.split("\n").includes(`branch refs/heads/${trunk}`))?.match(/^worktree (.+)$/m)?.[1] : null;
  const blind = (what) => `The guard cannot tell which folder "${what}" runs in, and ${trunk} is checked out at ${trunkAt}. Write the folder out in the command, such as git -C <folder>, with no variable or substitution in it.`;
  let dir = cwd;
  const vars = new Map();
  const expand = (s) => s.replace(/\$\{(\w+)\}|\$(?:env:)?(\w+)/g, (all, a, b) => vars.get(a || b) ?? env[a || b] ?? all);
  const assumed = new Map(); // the branch a checkout earlier in this command moved a folder to
  for (const segment of segments(command)) {
    let w = words(segment.trim());
    if (/^\$\w+$/.test(w[0] || "") && w[1] === "=") { vars.set(w[0].slice(1), expand(w[2] || "")); continue; } // PowerShell: $M = "path"
    while (w.length && /^\w+=/.test(w[0])) { const at = w[0].indexOf("="); vars.set(w[0].slice(0, at), expand(w[0].slice(at + 1))); w = w.slice(1); }
    w = w.map(expand);
    if (!w.length) continue;
    if (w[0] === "cd" || w[0] === "Set-Location" || w[0] === "pushd") { if (w[1]) dir = unreadable(w[1]) ? w[1] : path.resolve(dir, w[1]); continue; }
    if (SHELLS.has(w[0].replace(/\.exe$/i, ""))) {
      const inner = w.slice(1).find((x) => /\b(git|gh|glab|origin)\b/.test(x) && /\s/.test(x));
      const reason = inner ? verdict(inner, unreadable(dir) ? cwd : dir, env) : null;
      if (reason) return reason;
      continue;
    }
    if (forgeMerge(w)) return park(`"${w.slice(0, 3).join(" ")}" merges a pull request.`);
    if (w[0] !== "git" && w[0] !== "git.exe") continue;
    let at = dir, i = 1;
    for (; i < w.length && w[i].startsWith("-"); i++) {
      if (w[i] === "-C") { const p = w[++i] || "."; at = unreadable(p) || unreadable(at) ? p : path.resolve(at, p); }
      else if (w[i] === "-c" || w[i] === "--git-dir" || w[i] === "--work-tree") i++;
    }
    const sub = w[i], args = w.slice(i + 1), plain = args.filter((x) => !x.startsWith("-"));
    if (!sub || !trunk) continue;
    const lost = unreadable(at) || !fs.existsSync(at);
    if (lost && trunkAt && !assumed.has(at) && ((LANDS_ON_HEAD.has(sub) && !args.some((x) => x === "--abort" || x === "--quit")) || (sub === "push" && plain.length < 2) || (sub === "pull" && plain.length > 1))) return blind(`git ${sub}`);
    const branch = assumed.get(at) ?? (lost ? null : lib.git(["symbolic-ref", "--short", "-q", "HEAD"], at));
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
