// Shared by project.mjs, worklog.mjs, docs-check.mjs and test-runs.mjs. No dependencies.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Default place of each doc type, as references/docs-map.md lists them.
export const DOC_TYPES = {
  brief: "docs/brief.md",
  spec: "docs/specs",
  task: "docs/task",
  adr: "docs/adr",
  architecture: "docs/architecture.md",
  guide: "docs/guide",
  research: "docs/research",
  reference: "docs/reference",
  report: "docs/reports",
};
export const TIERS = ["focused", "affected", "full"];
export const TRACKERS = ["jira", "lark", "github", "none"];
export const FORGES = ["github", "gitlab", "bitbucket", "other", "none"];
// pr: how this project opens pull requests. none means it does not use them.
export const PR_POLICIES = ["ready", "draft", "none"];
export const MERGE_METHODS = ["squash", "merge", "rebase"];
export const LANGS = ["th", "en"];
export const NO_TICKET = "NO-TICKET";
// mode: whether the lead stops to ask, or parks the question and goes on. land: whether a run may merge to trunk.
export const MODES = ["ask", "auto"];
export const LANDS = ["never", "verified"];

export const homeDir = (env = process.env) => env.INSTINCT_HOME || path.join(os.homedir(), ".instinct");
export const registryPath = (env) => path.join(homeDir(env), "projects.json");

export function git(args, cwd = process.cwd()) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 << 20 }).replace(/\r?\n$/, "");
  } catch {
    return null;
  }
}

// Paths compare with forward slashes, no trailing slash, and no case on Windows.
export function norm(p) {
  const s = path.resolve(p).replace(/\\/g, "/").replace(/\/+$/, "");
  return process.platform === "win32" ? s.toLowerCase() : s;
}

// idRoot names the project: every worktree of one repository shares it. workRoot holds the files in front of you.
export function roots(cwd = process.cwd()) {
  const common = git(["rev-parse", "--path-format=absolute", "--git-common-dir"], cwd);
  const top = git(["rev-parse", "--show-toplevel"], cwd);
  if (!common) return { idRoot: path.resolve(cwd), workRoot: path.resolve(cwd), common: null };
  const idRoot = path.basename(common) === ".git" ? path.dirname(common) : common;
  return { idRoot: path.resolve(idRoot), workRoot: path.resolve(top || cwd), common: path.resolve(common) };
}

export function readRegistry(env = process.env) {
  const file = registryPath(env);
  if (!fs.existsSync(file)) return { version: 1, projects: {} };
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  return { version: 1, projects: {}, ...data };
}
export function writeRegistry(reg, env = process.env) {
  const file = registryPath(env);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`); // the state before this write, to go back to
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(reg, null, 2) + "\n");
  fs.renameSync(tmp, file);
}

// The project that owns cwd, or null. A folder outside git matches a root that contains it.
export function findProject(cwd = process.cwd(), env = process.env) {
  const r = roots(cwd);
  const id = norm(r.idRoot);
  const reg = readRegistry(env);
  for (const [name, rec] of Object.entries(reg.projects)) {
    const hit = (rec.roots || []).some((root) => {
      const n = norm(root);
      return n === id || (!r.common && id.startsWith(n + "/"));
    });
    if (hit) return { name, group: "ungrouped", tracker: "none", mode: "ask", land: "never", ...rec, ...r };
  }
  return null;
}
// Where the repository is hosted. The recorded forge wins, because a company host such as git.example.com
// says nothing about what runs there. Otherwise it is read from the origin remote.
export function forgeOf(root, project) {
  const url = git(["remote", "get-url", "origin"], root);
  if (project?.forge) return { forge: project.forge, host: url ? hostOf(url) : null };
  if (!url) return { forge: "none", host: null };
  const host = hostOf(url);
  if (!host) return { forge: "other", host: null }; // a folder path, such as C:/repos/x.git
  const forge = host === "github.com" || host.startsWith("github.") ? "github" : host.includes("gitlab") ? "gitlab" : host.includes("bitbucket") ? "bitbucket" : "other";
  return { forge, host };
}

function hostOf(url) {
  const host = (url.match(/^[a-z+]+:\/\/(?:[^@/]+@)?([^/:]+)/i) || url.match(/^(?:[^@/]+@)?([^/:]+):/))?.[1]?.toLowerCase() || null;
  return !host || /^[a-z]$/.test(host) ? null : host;
}

// The operator's order to land something, recorded by the lead when the operator's own message gives it.
// It lets the trunk guard through for a short while, and it is the trace of who allowed the merge.
const readRows = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);
export const ordersFile = (project, env) => path.join(homeDir(env), "orders", slug(project.group), `${slug(project.name)}.jsonl`);
export function liveOrder(project, env = process.env, now = Date.now()) {
  const last = readRows(ordersFile(project, env)).at(-1);
  return last && !last.cleared && Date.parse(last.until) > now ? last : null;
}
export function recordOrder(project, row, env = process.env) {
  const file = ordersFile(project, env);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(row) + "\n");
}

// How this project opens a pull request: the recorded policy, else a draft while nobody is watching, else ready.
// An unattended run that may not land opens drafts. One that lands what it verified needs them ready.
export const prPolicy = (project) => project?.pr || (project?.mode === "auto" && project?.land !== "verified" ? "draft" : "ready");

// The ticket a line of text names, or null. A Jira or Lark key anywhere. A GitHub issue only in a project that
// tracks its work there, and never the "(#12)" a squash merge appends, which is the pull request's own number.
const NOT_A_TICKET = /^(UTF|ISO|SHA|MD|AES|RSA|TLS|SSL|HTTP|UTC|GMT|RFC|ES|IPV|X)-/;
export function ticketIn(text, tracker) {
  const issue = tracker === "github" ? text.match(/(?<![\w(])[\w.-]+\/[\w.-]+#\d+\b/)?.[0] || text.match(/(?<![\w(/])#\d+\b/)?.[0] : null;
  return issue || [...text.matchAll(/\b[A-Z][A-Z0-9]+-\d+\b/g)].map((m) => m[0]).find((k) => !NOT_A_TICKET.test(k)) || null;
}

// The branch work lands on: the recorded one, else what origin calls its default, else main or master when one exists.
export function trunkOf(root, project) {
  if (project?.trunk) return project.trunk;
  const head = git(["symbolic-ref", "--short", "-q", "refs/remotes/origin/HEAD"], root);
  if (head) return head.replace(/^origin\//, "");
  for (const name of ["main", "master"]) if (git(["rev-parse", "--verify", "-q", `refs/heads/${name}`], root) !== null) return name;
  return null;
}

const SHARED = /^(main|master|dev|develop|trunk)$/;

// The long-lived branches, for the operator to pick from. A task branch such as feat/x is not one.
export function longBranches(root) {
  const names = (git(["for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes/origin"], root) || "").split("\n")
    .map((ref) => ref.replace(/^refs\/(heads|remotes\/origin)\//, ""));
  return [...new Set(names)].filter((name) => SHARED.test(name) || /^(dev|develop|main|staging|release)[-_][^/]+$/.test(name) || name === "staging").sort();
}

export const docsMap = (project) => ({ ...DOC_TYPES, ...(project?.docs || {}) });

// Letters and marks of every script stay, so two Thai names do not land on one file.
export const slug = (s) => String(s).trim().normalize("NFC").replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, "-").replace(/^-+|-+$/g, "") || "unnamed";

// Reads a command line, and stops with exit code 2 at the first thing in it that the script does not know, before the
// caller does anything. --help before a "--" prints the usage and ends, whatever else is on the line.
// A word that looks like an option is never the value of the option before it: --who -h asks for help, and --who=-h
// names someone "-h". Text such as "- one", a number such as -5, and a lone "-" are values.
// options: name -> "flag", "value", "number", "many" (may repeat), or the list of words it takes. A "?" at the end means
// that it may stand without a value, and is then true.
// commands: name -> the options it takes, a <word> for each word it needs, and "--" when a command may follow a "--".
// fallback: the command when none is named. oneOf: options that exclude each other.
const OPTION = /^-(-|(?!\.?\d)[!-~]\S*\s*$)/;
export function readArgs(argv, { usage, options, commands, fallback, oneOf = [] }) {
  const o = { _: [], rest: [] }, wrong = [], given = (key) => Object.hasOwn(o, key);
  options = { dir: "value", ...options };
  let command = null, cut = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { cut = true; o.rest = argv.slice(i + 1); break; }
    if (a === "--help" || a === "-h") { console.log(usage); process.exit(0); }
    if (!a.startsWith("-")) {
      if (command === null && Object.hasOwn(commands, a)) command = a; else o._.push(a);
      continue;
    }
    const [, name, inline] = a.match(/^([^=]*)(?:=([\s\S]*))?$/), key = name.slice(2);
    if (!name.startsWith("--") || !Object.hasOwn(options, key)) { wrong.push(`Unknown option ${name}.`); continue; }
    const kind = options[key], is = (k) => typeof kind === "string" && kind.replace("?", "") === k;
    let value = inline;
    if (is("flag")) {
      if (inline !== undefined) wrong.push(`${name} takes no value.`);
      value = true;
    } else if (value === undefined) {
      const next = argv[i + 1];
      if (next !== undefined && !OPTION.test(next)) value = argv[++i];
      else if (kind.at(-1) === "?") value = true;
      else { wrong.push(`${name} needs a value${next && next !== "--" ? `, and ${next.trim()} looks like an option. If it is the value, write ${name}=${next.trim()}.` : `. Write ${name}=<value> for one that is empty or starts with "-".`}`); continue; }
    }
    if (Array.isArray(kind) && !kind.includes(value)) wrong.push(`${name} is one of ${kind.join(", ")}.`);
    if (is("number") && !/^\d+(\.\d+)?$/.test(value)) wrong.push(`${name} takes a number.`);
    if (is("many")) (o[key] ||= []).push(value);
    else if (given(key)) wrong.push(`${name} is given twice, and takes one value.`);
    else o[key] = value;
  }
  command ??= o._.length ? null : fallback;
  if (!command) fail(`${wrong[0] || (o._.length ? `Unknown command "${o._[0]}".` : "Name a command.")} Nothing was done.\n${usage}`, 2);
  const takes = commands[command].split(" ").filter(Boolean), words = takes.filter((t) => t[0] === "<"), label = command === fallback ? "This" : command;
  for (const key of Object.keys(o)) if (Object.hasOwn(options, key) && key !== "dir" && !takes.includes(key)) wrong.push(`${label} does not take --${key}.`);
  if (o._.length > words.length) wrong.push(`Unexpected word "${o._[words.length]}". ${takes.includes("--") ? "The command to run goes after --." : "A value with a space in it needs quotes."}`);
  if (o._.length < words.length) wrong.push(`${command} needs ${words[o._.length]}.`);
  if (cut && !takes.includes("--")) wrong.push(`${label} takes nothing after --.`);
  else if (cut && !o.rest.join("").trim()) wrong.push("There is no command after --.");
  for (const group of oneOf) { const both = group.filter(given); if (both.length > 1) wrong.push(`Give only one of ${both.map((k) => `--${k}`).join(" and ")}.`); }
  if (typeof o.dir === "string" && !fs.existsSync(o.dir)) wrong.push(`--dir names no folder that exists: ${o.dir}`);
  const list = [...words, ...takes.filter((t) => !/^(<|--$)/.test(t)).map((t) => `--${t}`), "--dir"];
  if (wrong.length) misuse(`${wrong[0]} Nothing was done.\n${label === "This" ? "It" : label} takes ${list.join(", ")}${takes.includes("--") ? ", and -- <command>" : ""}. --help explains them.`);
  return { command, o };
}

// The "key: value" lines between the two "---" lines at the top of a file. Returns null with no block.
export function frontmatter(text) {
  const m = text.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\s*(\r?\n|$)/);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const at = line.indexOf(":");
    if (at < 1 || /^\s*#/.test(line)) continue;
    out[line.slice(0, at).trim()] = line.slice(at + 1).trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

export const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Whether node was started with this module. Node resolves links in import.meta.url but not in argv[1], so a
// script named through a linked skills folder matches only when both sides are resolved.
export function isMain(url) {
  try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(url)); } catch { return false; }
}

export function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}
// The command line itself is wrong. 2, so that nobody reads it as an answer, such as the 1 of a check that missed.
export const misuse = (message) => fail(message, 2);
