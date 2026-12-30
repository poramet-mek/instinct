#!/usr/bin/env node
// The trunk guard. In a project recorded as mode auto and land never, nothing lands on trunk unless the
// operator's order is on record (project.mjs order). It runs in two places:
// - a Claude Code PreToolUse hook that reads the shell command's text and says no early, with the way out;
// - git hooks (reference-transaction, pre-push) that "guard.mjs install" puts in the repository, which hold
//   for every agent and every harness, because git itself refuses the change.
// A tripwire for an honest mistake, not a sandbox. Silent everywhere else. Any error lets the command run.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as lib from "./lib.mjs";

import os from "node:os";

// A word can mix bare and quoted parts, such as M="C:/my repo".
const words = (s) => (s.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || []).map((w) => w.replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => a ?? b));

// The commands of one line. It cuts at && || ; | & and line ends, and at the ( ) of a subshell, all outside
// quotes. It drops a # comment and keeps $( ... ) and ${ ... } whole.
function segments(command) {
  const out = [];
  let quote = null, from = 0, depth = 0;
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === "$" && (command[i + 1] === "(" || command[i + 1] === "{")) { depth++; i++; continue; }
    if (depth) { if (c === "(" || c === "{") depth++; else if (c === ")" || c === "}") depth--; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === "#" && (i === 0 || /\s/.test(command[i - 1]))) {
      out.push(command.slice(from, i));
      const end = command.indexOf("\n", i);
      i = end < 0 ? command.length : end;
      from = i + 1;
    } else if (c === ";" || c === "\n" || c === "(" || c === ")") {
      out.push(command.slice(from, i));
      from = i + 1;
    } else if (c === "&" && (command[i - 1] === ">" || command[i + 1] === ">")) {
      continue; // 2>&1 and &>file are redirections, not the end of a command
    } else if (c === "&" || c === "|") {
      out.push(command.slice(from, i));
      if (command[i + 1] === c) i++;
      from = i + 1;
    }
  }
  out.push(command.slice(from));
  return out;
}

const SHELLS = new Set(["sh", "bash", "zsh", "pwsh", "powershell", "cmd"]);
// Words that come before the command they run.
const WRAPPERS = new Set(["then", "do", "else", "elif", "if", "while", "until", "!", "{", "}", "time", "sudo", "command", "builtin", "exec", "nohup", "nice"]);
const LANDS_ON_HEAD = new Set(["merge", "cherry-pick", "commit", "am", "revert", "rebase"]);
// What is stopped when the guard cannot read the folder. A commit or a push there is far more often ordinary work.
const STOPPED_BLIND = new Set(["merge", "cherry-pick", "am", "rebase"]);
const bare = (w) => (w || "").replace(/\.exe$/i, "");
// Git Bash writes C:\Users as /c/Users. Any other path from the root, such as /tmp, has no Windows folder the guard can find.
const win = process.platform === "win32";
const unreadable = (p) => /[$`]/.test(p) || (win && /^\/(?![a-zA-Z](\/|$))/.test(p));
const native = (p) => (p === "~" || p.startsWith("~/") ? os.homedir() + p.slice(1) : win ? p.replace(/^\/([a-zA-Z])(\/|$)/, "$1:/") : p);
const step = (base, p) => (unreadable(p) ? p : path.isAbsolute(native(p)) ? path.resolve(native(p)) : unreadable(base) ? base : path.resolve(base, native(p)));
const here = path.dirname(fileURLToPath(import.meta.url)).replace(/\\/g, "/");
const park = (what) => `${what} This project is recorded as mode auto with land never, so a run does not land on trunk by itself. When the operator's own message in this chat ordered it, record that first: node "${here}/project.mjs" order --what "<what they ordered>" --quote "<their words>", then run the command again. Otherwise park it: node "${here}/questions.mjs" add --blocks "<what waits>" --text "<the question>" --context "<the command the operator would run>", as ${path.posix.join(here, "../../references/park-questions.md")} says, and go on with the work that does not depend on it.`;
const held = (project, env) => project && project.mode === "auto" && project.land === "never" && !lib.liveOrder(project, env);

function forgeMerge(w) {
  const at = [];
  for (let i = 1; i < w.length; i++) {
    if (w[i] === "-R" || w[i] === "--repo") i++;
    else if (!w[i].startsWith("-")) at.push(w[i]);
  }
  if ((w[0] === "gh" || w[0] === "origin") && at[0] === "pr" && at[1] === "merge") return true;
  if (w[0] === "glab" && at[0] === "mr" && at[1] === "merge") return true;
  return w[0] === "gh" && at[0] === "api" && w.some((x) => /\/(pulls\/\d+\/merge|merges)\b/.test(x));
}

// The reason a command must not run, or null. Each git command is judged by the project of the folder it runs in.
export function verdict(command, cwd, env = process.env) {
  if (!/\b(git|gh|glab|origin)\b/.test(command)) return null;
  const found = new Map();
  const projectAt = (folder) => { const key = lib.norm(folder); if (!found.has(key)) found.set(key, lib.findProject(folder, env)); return found.get(key); };
  const readable = (folder) => !unreadable(folder) && fs.existsSync(folder);
  let dir = cwd;
  const vars = new Map();
  const expand = (s) => s.replace(/\$\{(\w+)\}|\$(?:env:)?(\w+)/g, (all, a, b) => vars.get(a || b) ?? env[a || b] ?? all);
  const assumed = new Map(); // the branch a checkout earlier in this command moved a folder to
  for (const segment of segments(command)) {
    let w = words(segment.trim());
    if (/^\$\w+$/.test(w[0] || "") && w[1] === "=") { vars.set(w[0].slice(1), expand(w[2] || "")); continue; } // PowerShell: $M = "path"
    for (;;) {
      const head = bare(w[0]);
      if (/^\w+=/.test(head)) { const at = w[0].indexOf("="); vars.set(w[0].slice(0, at), expand(w[0].slice(at + 1))); w = w.slice(1); }
      else if (WRAPPERS.has(head)) w = w.slice(1);
      else if (head === "env") { w = w.slice(1); while (w.length && w[0].startsWith("-")) w = w.slice(1); }
      else if (head === "timeout") { w = w.slice(1); while (w.length && w[0].startsWith("-")) w = w.slice(1); w = w.slice(1); }
      else break;
    }
    // A redirection is not an argument: "git push origin 2>&1" names no refspec.
    const kept = [];
    for (let k = 0; k < w.length; k++) {
      if (/^\d*(>>?|<)(&\d+)?$/.test(w[k])) { if (!/&\d+$/.test(w[k])) k++; continue; }
      if (/^(\d*(>>?|<)|&>)\S/.test(w[k])) continue;
      kept.push(w[k]);
    }
    w = kept.map(expand);
    if (!w.length) continue;
    w[0] = bare(w[0]);
    if (w[0] === "cd" || w[0] === "Set-Location" || w[0] === "pushd") { if (w[1]) dir = step(dir, w[1]); continue; }
    if (SHELLS.has(w[0])) {
      const inner = w.slice(1).find((x) => /\b(git|gh|glab|origin)\b/.test(x) && /\s/.test(x));
      const reason = inner ? verdict(inner, readable(dir) ? dir : cwd, env) : null;
      if (reason) return reason;
      continue;
    }
    if (w[0] === "gh" || w[0] === "glab" || w[0] === "origin") {
      if (forgeMerge(w) && held(projectAt(readable(dir) ? dir : cwd), env)) return park(`"${w[0]}" here merges a pull request.`);
      continue;
    }
    if (w[0] !== "git") continue;
    let at = dir, i = 1;
    for (; i < w.length && w[i].startsWith("-"); i++) {
      if (w[i] === "-C") at = step(at, w[++i] || ".");
      else if (w[i] === "-c" || w[i] === "--git-dir" || w[i] === "--work-tree") i++;
    }
    const sub = w[i], args = w.slice(i + 1), plain = args.filter((x) => !x.startsWith("-"));
    const quits = args.some((x) => x === "--abort" || x === "--quit" || x === "--skip");
    if (!sub) continue;
    if (!readable(at)) {
      const project = projectAt(cwd);
      const trunk = held(project, env) ? lib.trunkOf(project.workRoot, project) : null;
      const trunkAt = trunk ? (lib.git(["worktree", "list", "--porcelain"], project.workRoot) || "").split(/\n\n/).find((b) => b.split("\n").includes(`branch refs/heads/${trunk}`))?.match(/^worktree (.+)$/m)?.[1] : null;
      if (trunkAt && !quits && (STOPPED_BLIND.has(sub) || (sub === "pull" && plain.length > 1))) return `The guard cannot tell which folder "git ${sub}" runs in, and ${trunk} is checked out at ${trunkAt}. Write the folder out in the command, such as git -C <folder>, with no variable or substitution in it.`;
      continue;
    }
    const project = projectAt(at);
    if (!held(project, env)) continue;
    const trunk = lib.trunkOf(project.workRoot, project);
    if (!trunk) continue;
    // One worktree has one branch, whichever of its folders the command stands in.
    const key = lib.norm(lib.git(["rev-parse", "--show-toplevel"], at) || at);
    const fromOrigin = plain.length > 0 && plain.every((r) => r === `origin/${trunk}` || r === `refs/remotes/origin/${trunk}`);
    const branch = assumed.get(key) ?? lib.git(["symbolic-ref", "--short", "-q", "HEAD"], at);
    const short = (r) => r.replace(/^\+/, "").replace(/^refs\/heads\//, "");
    const flag = (letters, long) => args.some((x) => x === long || (new RegExp(`^-[a-zA-Z]*[${letters}]`).test(x) && !x.startsWith("--")));
    if (sub === "checkout" || sub === "switch") {
      const made = args.findIndex((x) => ["-b", "-B", "-c", "-C"].includes(x));
      const target = made >= 0 ? args[made + 1] : plain[0];
      const known = target && (made >= 0 || lib.git(["rev-parse", "--verify", "-q", `refs/heads/${target}`], at) !== null);
      if (known && !args.includes("--")) assumed.set(key, target); // a file name is not a branch
    } else if ((sub === "merge" || sub === "rebase") && branch === trunk && fromOrigin) {
      continue; // taking what origin's trunk already has is a pull, not a landing
    } else if (LANDS_ON_HEAD.has(sub) && !quits && (branch === trunk || (sub === "rebase" && plain[1] === trunk))) {
      return park(`"git ${sub}" here changes ${trunk}, the trunk.${sub === "commit" ? ` Make the commit on a work branch: git switch -c <name>.` : ""}`);
    } else if (sub === "reset" && branch === trunk && plain[0] && !args.includes("--")) {
      const to = lib.git(["rev-parse", "--verify", "-q", `${plain[0]}^{commit}`], at);
      if (to && to !== lib.git(["rev-parse", "HEAD"], at)) return park(`"git reset ${plain[0]}" here moves ${trunk}, the trunk.`);
    } else if (sub === "pull" && branch === trunk && plain.length > 1 && short(plain[1]) !== trunk) {
      return park(`"git pull ${plain.join(" ")}" merges ${plain[1]} into ${trunk}, the trunk.`);
    } else if (sub === "fetch") {
      const lands = plain.slice(1).some((r) => { const [src, dst] = r.split(":"); return dst && short(dst) === trunk && (plain[0] === "." || short(src) !== trunk); });
      if (lands) return park(`This fetch writes ${trunk}, the trunk.`);
    } else if (sub === "push") {
      const refs = plain.slice(1);
      const dst = (r) => { const d = short(r.split(":").pop()); return d === "HEAD" || d === "@" ? branch : d; };
      if (args.some((x) => x === "--all" || x === "--mirror") || refs.some((r) => dst(r) === trunk) || (!refs.length && branch === trunk)) return park(`This push writes ${trunk}, the trunk.`);
      const forced = flag("f", "--force") || refs.some((r) => r.startsWith("+"));
      if (forced && !args.some((x) => x.startsWith("--force-with-lease"))) return `A plain force-push can drop commits someone else pushed. On your own work branch use --force-with-lease. A force-push to a branch other people use is a gate: park it as references/park-questions.md says.`;
    } else if (sub === "branch") {
      const moved = (flag("f", "--force") && plain[0] === trunk) || ((flag("dD", "--delete") || flag("mM", "--move")) && plain.includes(trunk));
      if (moved) return park(`"git branch" here moves or removes ${trunk}, the trunk.`);
    } else if (sub === "update-ref" && plain.includes(`refs/heads/${trunk}`)) {
      return park(`"git update-ref" here moves ${trunk}, the trunk.`);
    }
  }
  return null;
}

// What git is about to do to refs, as a reference-transaction hook reads it: "<old> <new> <ref>" per line.
// Returns the reason to refuse, or null. Moving trunk to where origin's trunk already is, is a pull, not a landing.
export function refVerdict(lines, cwd, env = process.env) {
  const project = lib.findProject(cwd, env);
  if (!held(project, env)) return null;
  const trunk = lib.trunkOf(project.workRoot, project);
  if (!trunk) return null;
  for (const line of lines) {
    const [, next, ref] = line.trim().split(/\s+/);
    if (ref !== `refs/heads/${trunk}` || !next) continue;
    // The old value on the line is all zeros whenever the caller named none, as `git update-ref <ref> <new>` does, so it cannot tell a move from a creation. The ref itself can: in the prepared state it still holds its old value.
    const now = lib.git(["rev-parse", "--verify", "-q", ref], cwd);
    if (!now || now === next) continue;
    if (/^0+$/.test(next)) return `this deletes ${trunk}, the trunk`;
    if (next === lib.git(["rev-parse", "--verify", "-q", `refs/remotes/origin/${trunk}`], cwd)) continue;
    return `this moves ${trunk}, the trunk, to ${next.slice(0, 10)}`;
  }
  return null;
}

// A pre-push hook's lines: "<local ref> <local sha> <remote ref> <remote sha>".
export function pushVerdict(lines, cwd, env = process.env) {
  const project = lib.findProject(cwd, env);
  if (!held(project, env)) return null;
  const trunk = lib.trunkOf(project.workRoot, project);
  return trunk && lines.some((l) => l.trim().split(/\s+/)[2] === `refs/heads/${trunk}`) ? `this pushes to ${trunk}, the trunk` : null;
}

const WHY = "instinct trunk guard: %s. This project is recorded as mode auto with land never, so nothing lands on trunk without the operator's order. If the operator's own message ordered this, the lead records it with: project.mjs order --what \"<what>\" --quote \"<their words>\" and runs the command again. A worker reports it to the lead and does not land it.";
const MARK = "# instinct trunk guard";
const STUBS = {
  "reference-transaction": `#!/bin/sh
${MARK} (reference-transaction). Written by guard.mjs install. Take it out with guard.mjs remove.
[ "$1" = "prepared" ] || exit 0
in=$(cat)
case "$in" in *" refs/heads/"*) ;; *) exit 0 ;; esac
d=$(git rev-parse --git-common-dir 2>/dev/null) || exit 0
[ -f "$d/instinct/guard/guard.mjs" ] || exit 0
command -v node >/dev/null 2>&1 || exit 0
printf '%s\\n' "$in" | node "$d/instinct/guard/guard.mjs" git-ref
`,
  "pre-push": `#!/bin/sh
${MARK} (pre-push). Written by guard.mjs install. Take it out with guard.mjs remove.
d=$(git rev-parse --git-common-dir 2>/dev/null) || exit 0
[ -f "$d/instinct/guard/guard.mjs" ] || exit 0
command -v node >/dev/null 2>&1 || exit 0
node "$d/instinct/guard/guard.mjs" git-push
`,
};

// Puts the guard into the repository, so git refuses for every agent. The scripts are copied into the git
// folder, because the plugin's own folder moves with every update.
function install(cwd, remove) {
  const { common } = lib.roots(cwd);
  if (!common) lib.fail("guard.mjs install needs a git repository.");
  const hooks = path.resolve(cwd, lib.git(["rev-parse", "--git-path", "hooks"], cwd) || path.join(common, "hooks"));
  if (!lib.norm(hooks).startsWith(lib.norm(common))) lib.fail(`This repository keeps its hooks at ${hooks}, outside the git folder (core.hooksPath). Add the two hooks there by hand: run this script with "git-ref" from reference-transaction and "git-push" from pre-push.`);
  const store = path.join(common, "instinct", "guard");
  const foreign = Object.keys(STUBS).filter((name) => { const p = path.join(hooks, name); return fs.existsSync(p) && !fs.readFileSync(p, "utf8").includes(MARK); });
  if (remove) {
    for (const name of Object.keys(STUBS)) if (!foreign.includes(name)) fs.rmSync(path.join(hooks, name), { force: true });
    fs.rmSync(store, { recursive: true, force: true });
    return console.log(`trunk guard removed from ${common}`);
  }
  if (foreign.length) lib.fail(`${foreign.map((n) => path.join(hooks, n)).join(" and ")} already exist and are not instinct's. Call instinct's guard from them by hand, or move them away first.`);
  fs.mkdirSync(store, { recursive: true });
  fs.mkdirSync(hooks, { recursive: true });
  for (const name of ["guard.mjs", "lib.mjs"]) fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), name), path.join(store, name));
  for (const [name, text] of Object.entries(STUBS)) fs.writeFileSync(path.join(hooks, name), text, { mode: 0o755 });
  const project = lib.findProject(cwd);
  console.log(`trunk guard installed in ${common}: every worktree and every agent of this repository goes through it.`);
  console.log(project ? `It holds while the record says mode auto and land never. Now: mode ${project.mode}, land ${project.land}.` : "This project is not recorded yet, so the guard stays silent. Run the setup-project skill.");
}

function gitHook(kind) {
  try {
    const lines = fs.readFileSync(0, "utf8").split("\n").filter(Boolean);
    const reason = kind === "git-ref" ? refVerdict(lines, process.cwd()) : pushVerdict(lines, process.cwd());
    // Git refuses the ref, but a fast-forward merge has already written the files by then.
    if (reason) { console.error(WHY.replace("%s", reason) + (kind === "git-ref" ? " If the refused command left changed files in the working tree, `git merge --abort` or `git reset --hard HEAD` puts them back." : "")); process.exit(1); }
  } catch (err) {
    console.error(`instinct trunk guard skipped: ${err.message}`);
  }
}

if (lib.isMain(import.meta.url) && process.argv[2]) {
  // Git calls these two, and adds words of its own to some hooks.
  if (["git-ref", "git-push"].includes(process.argv[2])) { gitHook(process.argv[2]); process.exit(); }
  const { command, o } = lib.readArgs(process.argv.slice(2), {
    usage: "Usage: guard.mjs install | remove | status   [--dir <folder>]\nWith no command it reads a Claude Code PreToolUse payload from stdin.",
    options: {}, commands: { install: "", remove: "", status: "" },
  });
  const cwd = path.resolve(o.dir || process.cwd());
  if (command === "install" || command === "remove") install(cwd, command === "remove");
  else {
    const { common } = lib.roots(cwd);
    const hooks = common ? path.resolve(cwd, lib.git(["rev-parse", "--git-path", "hooks"], cwd) || path.join(common, "hooks")) : null;
    const on = hooks && Object.keys(STUBS).every((name) => fs.existsSync(path.join(hooks, name)) && fs.readFileSync(path.join(hooks, name), "utf8").includes(MARK));
    const project = lib.findProject(cwd);
    console.log(`git hooks: ${on ? "installed" : "not installed"}. ${project ? `mode ${project.mode}, land ${project.land}${lib.liveOrder(project) ? ", an operator's order is live" : ""}` : "project not recorded"}.`);
  }
} else if (lib.isMain(import.meta.url)) {
  try {
    const input = JSON.parse(fs.readFileSync(0, "utf8"));
    // Not at the top: "install" copies this file and lib.mjs alone into a repository, for the hooks of git.
    (await import("./activity.mjs")).seen("trunk-guard");
    const command = input.tool_input?.command;
    const reason = typeof command === "string" ? verdict(command, input.cwd || process.cwd()) : null;
    if (reason) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `instinct guard: ${reason}` } }));
  } catch (err) {
    console.log(JSON.stringify({ systemMessage: `instinct guard skipped: ${err.message}` }));
  }
}
