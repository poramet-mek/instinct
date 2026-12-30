#!/usr/bin/env node
// Which build of instinct each agent on this computer has, whether its files are whole, whether the agent's program is
// here, which hooks are wired, and what of all that was ever seen at work. It reads files and changes nothing.
// Each answer is yes, no or unknown, and says how it was found. Files on the disk never count as use.
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lastSeen, readActivity, userHome } from "./activity.mjs";
import * as lib from "./lib.mjs";

const RECORD = "instinct-install.json", HERE = path.dirname(fileURLToPath(import.meta.url));

// official: scripts/install.mjs writes for it. shared: it reads a folder that belongs to another one. none: neither.
// programs: names on the PATH. apps: places relative to a folder of the system, with * for one part of a name.
export const HARNESSES = [
  { id: "claude", name: "Claude Code", support: "official", roots: [".claude"], agents: ".claude/agents", programs: ["claude"], apps: [["home", ".vscode/extensions/anthropic.claude-code-*", "VS Code extension"], ["local", "Packages/Claude_*", "desktop app"], ["mac", "Claude.app", "desktop app"]], hooks: true },
  { id: "codex", name: "OpenAI Codex", support: "official", roots: [".agents"], agents: ".codex/agents", programs: ["codex"], apps: [["local", "Packages/OpenAI.Codex_*", "desktop app"], ["mac", "Codex.app", "desktop app"]], ask: ["debug", "prompt-input", "hi"] },
  { id: "antigravity", name: "Antigravity", support: "official", roots: [".gemini/config", ".agents"], agents: ".gemini/config/agents", programs: ["agy", "antigravity"], apps: [["local", "Programs/antigravity/Antigravity.exe", "desktop app"], ["mac", "Antigravity.app", "desktop app"]] },
  { id: "cursor", name: "Cursor", support: "official", roots: [".cursor"], agents: ".cursor/agents", programs: ["cursor", "cursor-agent"], apps: [["local", "Programs/cursor/Cursor.exe", "desktop app"], ["mac", "Cursor.app", "desktop app"]] },
  { id: "copilot", name: "GitHub Copilot", support: "official", roots: [".copilot", ".github"], agents: ".copilot/agents", programs: ["copilot"], apps: [["home", ".vscode/extensions/github.copilot-*", "VS Code extension"], ["local", "Programs/Microsoft VS Code/*/resources/app/extensions/copilot", "built into VS Code"]] },
  { id: "gemini", name: "Gemini CLI", support: "official", roots: [".gemini"], agents: ".gemini/agents", programs: ["gemini"], apps: [] },
  { id: "orca", name: "Orca", support: "shared", reads: [], programs: ["orca"], apps: [], profiles: true },
  { id: "grok", name: "Grok", support: "shared", reads: [".agents", ".claude"], programs: ["grok"], apps: [], ask: ["inspect", "--json"] },
  { id: "opencode", name: "OpenCode", support: "shared", reads: [".agents", ".claude"], programs: ["opencode"], apps: [] },
  ...["qwen", "aider", "amp", "goose", "droid", "kiro", "windsurf"].map((id) => ({ id, name: id, support: "none", reads: [], programs: [id], apps: [], quiet: true })),
];

// What a copy can do, by the files it needs. A copy with one skill is whole and still has no test runner.
const SCRIPTS = "instinct/scripts/project/";
export const CAPABILITIES = [
  { id: "runner", needs: [`${SCRIPTS}test-runs.mjs`, `${SCRIPTS}run-worker.mjs`], what: "safe test runs that others can reuse" },
  { id: "policy", needs: [`${SCRIPTS}policy.mjs`], what: "the decision how much to test" },
  { id: "worklog", needs: [`${SCRIPTS}worklog.mjs`, "log-work/SKILL.md"], what: "the worklog" },
  { id: "evidence", needs: [`${SCRIPTS}evidence.mjs`], what: "evidence and the owner's page" },
  { id: "projects", needs: [`${SCRIPTS}project.mjs`, "setup-project/SKILL.md"], what: "project records" },
  { id: "playbooks", needs: ["instinct/SKILL.md"], what: "the instinct playbooks" },
];

// The hooks of hooks/claude-code.json. A test compares the two, because an installed copy does not carry that file.
export const HOOKS = [
  { id: "orca-prompt", event: "UserPromptSubmit", matcher: null, script: "orca/hook.mjs", purpose: "tells the lead which Orca agent has which role", without: "the lead may give a role to the wrong agent" },
  { id: "orca-compact", event: "SessionStart", matcher: "compact", script: "orca/hook.mjs", purpose: "tells the lead the roles again after a long chat was shortened", without: "the roles are forgotten after the chat is shortened" },
  { id: "project-session", event: "SessionStart", matcher: "startup|resume|clear|compact", script: "project/hook.mjs", purpose: "gives each session the project record, the open tasks, and how to test and log work", without: "a session has to find the record and the open tasks by itself" },
  { id: "project-subagent", event: "SubagentStart", matcher: null, script: "project/hook.mjs", purpose: "tells each subagent to run tests through the test runner", without: "subagents may run tests that leave no record, and repeat each other's" },
  { id: "trunk-guard", event: "PreToolUse", matcher: "Bash|PowerShell", script: "project/guard.mjs", purpose: "stops a merge or push to the main branch without the owner's order, in unattended projects", without: "only the git hooks and the instructions protect the main branch" },
  { id: "orca-agent", event: "PreToolUse", matcher: "Agent|Task", script: "orca/hook.mjs", purpose: "stops a built-in subagent from taking the role of an Orca agent", without: "work meant for another agent may stay with a built-in subagent" },
];
const HOOK_SUPPORT = "Only Claude Code reads the hooks of instinct.";

const stat = (p) => { try { return fs.lstatSync(p); } catch { return null; } };
const there = (p) => fs.existsSync(p);
const json = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "")); } catch { return null; } };
const list = (p) => { try { return fs.readdirSync(p); } catch { return []; } };
const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };
const slash = (p) => p.replace(/\\/g, "/");
const isoOf = (ms) => new Date(ms).toISOString();
const answer = (state, how, more) => ({ state, how, ...more }); // yes, no, unknown
// Git may change the line endings of a text, and that is no edit. This is what scripts/install.mjs compares too.
export const shaOf = (data) => crypto.createHash("sha256").update(data.includes(0) ? data : Buffer.from(data.toString("latin1").replace(/\r\n/g, "\n"), "latin1")).digest("hex");

// Files under a pattern whose parts may hold a *.
function glob(base, pattern) {
  let at = [base];
  for (const part of pattern.split("/")) {
    const re = part.includes("*") && new RegExp(`^${part.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`, "i");
    at = at.flatMap((dir) => (re ? list(dir).filter((n) => re.test(n)).sort().map((n) => path.join(dir, n)) : there(path.join(dir, part)) ? [path.join(dir, part)] : []));
  }
  return at;
}

// The programs of a harness. A version is told only when a file names it, or when --probe asks the program itself.
function programsOf(h, env, probe) {
  const home = userHome(env), out = [];
  const folders = [...(env.PATH ?? env.Path ?? "").split(path.delimiter), path.join(home, ".local", "bin")].filter(Boolean);
  const endings = process.platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
  for (const name of h.programs) {
    const file = folders.flatMap((d) => endings.map((e) => path.join(d.replace(/^"|"$/g, ""), name + e))).find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } });
    if (!file) continue;
    // VS Code puts a stand-in on the PATH that offers to install the real program.
    if (/copilot-?shim|globalStorage/i.test(slash(file))) { out.push({ kind: "stand-in", path: file, version: null, note: "a stand-in of VS Code that is not the program itself" }); continue; }
    const p = { kind: "command", path: file, version: npmVersion(file, name), how: "a file names it" };
    if (probe) {
      const r = spawnSync(process.platform === "win32" && !/\.exe$/i.test(file) ? `"${file}" --version` : file, process.platform === "win32" && !/\.exe$/i.test(file) ? [] : ["--version"], { encoding: "utf8", timeout: 20000, windowsHide: true, shell: process.platform === "win32" && !/\.exe$/i.test(file), env, input: "" });
      const said = `${r.stdout || ""}`.match(/\d+\.\d+[\w.-]*/)?.[0];
      if (r.status === 0 && said) Object.assign(p, { version: said, how: "it answered --version" });
    }
    out.push(p);
  }
  const base = { home, local: env.LOCALAPPDATA, mac: process.platform === "darwin" ? "/Applications" : null };
  for (const [where, pattern, kind] of h.apps) {
    const p = base[where] && glob(base[where], pattern).at(-1);
    if (p) out.push({ kind, path: p, version: path.basename(p).match(/-(\d+\.\d+\.\d+)/)?.[1] || (kind === "built into VS Code" ? null : packaged(p)), how: "a file names it" });
  }
  return out;
}
function npmVersion(file, name) {
  const dir = path.join(path.dirname(file), "node_modules");
  for (const n of list(dir).flatMap((d) => (d[0] === "@" ? list(path.join(dir, d)).map((x) => `${d}/${x}`) : [d]))) {
    const p = n.toLowerCase().includes(name) && json(path.join(dir, n, "package.json"));
    if (p && (typeof p.bin === "string" ? n.split("/").at(-1) === name : p.bin && Object.hasOwn(p.bin, name))) return p.version || null;
  }
  return null;
}
// Windows keeps the version of a Store app in the registry, under the name of the folder that was found.
function packaged(dir) {
  if (process.platform !== "win32" || !/[\\/]Packages[\\/]/.test(dir)) return json(path.join(path.dirname(dir), "resources", "app", "package.json"))?.version || null;
  const [name] = path.basename(dir).split("_");
  try {
    const out = execFileSync("reg", ["query", "HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages"], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 16 << 20 });
    return out.split(/\r?\n/).map((l) => l.split("\\").at(-1)).filter((l) => l.startsWith(`${name}_`)).map((l) => l.split("_")[1]).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1) || null;
  } catch { return null; }
}

// The one edit that is known to be made on purpose: the line that lets a model call a skill by itself. It is that edit only
// when putting the line back, or taking it away, gives the exact file that was installed.
function isCustom(text, sha) {
  const lines = text.replace(/\r\n/g, "\n").split("\n"), end = lines.indexOf("---", 1);
  if (lines[0] !== "---" || end < 0) return false;
  const LINE = /^disable-model-invocation:/;
  if (lines.slice(1, end).some((l) => LINE.test(l))) return shaOf(Buffer.from(lines.filter((l, i) => i >= end || !LINE.test(l)).join("\n"))) === sha;
  for (let i = 1; i <= end; i++) if (shaOf(Buffer.from([...lines.slice(0, i), "disable-model-invocation: true", ...lines.slice(i)].join("\n"))) === sha) return true;
  return false;
}

// One copy that scripts/install.mjs wrote. base is the home or project folder and root the harness folder in it.
function installAt(h, base, root, scope) {
  const file = path.join(base, root, RECORD), s = stat(file), skillsDir = path.join(base, root, "skills");
  const out = { scope, path: path.join(base, root), skillsDir, recorded: Boolean(s) };
  if (!s) {
    if (!there(path.join(skillsDir, "instinct", "SKILL.md"))) return null;
    return { ...out, state: "unknown", version: null, commit: null, why: "there are skills of instinct here and no record of an install", skills: skillsIn(skillsDir).length };
  }
  const r = json(file);
  if (r?.format !== 2 || !r.installs || !r.files) return { ...out, state: "unknown", version: r?.version || null, commit: r?.commit || null, why: r ? "the record is of a format from before file hashes" : "the record cannot be read", skills: skillsIn(skillsDir).length };
  if (!r.installs[h.id]) return null;
  const slots = r.installs[h.id], under = (f) => slots.some((x) => f === x || f.startsWith(`${x}/`));
  const missing = [], modified = [], custom = [], unproven = [], print = crypto.createHash("sha256");
  let checked = 0;
  for (const [rel, sha] of Object.entries(r.files).filter(([f]) => under(f)).sort(([a], [b]) => (a < b ? -1 : 1))) {
    let data;
    try { data = fs.readFileSync(path.join(base, ...rel.split("/"))); } catch (err) { (err.code === "ENOENT" || err.code === "ENOTDIR" ? missing : unproven).push(rel); continue; }
    checked++;
    const now = shaOf(data);
    if (!rel.startsWith(h.agents)) print.update(`${rel.slice(root.length)}\0${now}\n`);
    if (sha === null) unproven.push(rel);
    else if (now !== sha) (rel.endsWith("/SKILL.md") && isCustom(data.toString("utf8"), sha) ? custom : modified).push(rel);
  }
  const names = slots.filter((x) => x.startsWith(`${root}/skills/`)).map((x) => x.split("/").at(-1));
  return {
    ...out, version: r.version || null, commit: r.commit?.replace(/\+$/, "") || null, dirtySource: Boolean(r.commit?.endsWith("+")), fingerprint: print.digest("hex").slice(0, 16),
    state: missing.length || modified.length ? "damaged" : unproven.length ? "unknown" : "whole", checked, missing, modified, custom, unproven,
    skills: names.length, names, agents: slots.filter((x) => x.startsWith(`${h.agents}/`) || /\/agents\//.test(x)).length, scripts: Object.keys(r.files).filter((f) => under(f) && /\.(mjs|js|ts|py|sh)$/.test(f) && !/\.test\./.test(f)).length,
    installedAt: isoOf(s.mtimeMs), sharedWith: Object.keys(r.installs).filter((x) => x !== h.id),
  };
}
const skillsIn = (dir) => list(dir).filter((n) => there(path.join(dir, n, "SKILL.md")));

// Every settings folder of Claude Code: its own, the one of this session, and one for each profile that Orca keeps.
export function claudeConfigs(env = process.env) {
  const home = userHome(env), base = [env.ORCA_USER_DATA_PATH, env.APPDATA && path.join(env.APPDATA, "orca"), path.join(home, ".config", "orca"), path.join(home, "Library", "Application Support", "orca")].filter(Boolean);
  const found = [[path.join(home, ".claude"), "own"], ...(env.CLAUDE_CONFIG_DIR ? [[env.CLAUDE_CONFIG_DIR, "this session"]] : []), ...base.flatMap((b) => glob(b, "claude-profiles/*/home").map((p) => [p, "Orca profile"]))];
  const by = new Map();
  for (const [dir, kind] of found) if (there(dir)) { const k = lib.norm(dir), x = by.get(k); if (x) { if (kind !== "this session") x.kind = kind; } else by.set(k, { dir: path.resolve(dir), kind }); }
  return [...by.values()].map((c) => {
    const skills = path.join(c.dir, "skills"), to = real(skills);
    return { ...c, linked: to && lib.norm(to) !== lib.norm(skills) ? to : null };
  });
}

// Copies that came as a plugin instead of through the installer: what Claude Code keeps in its cache, and which it uses.
function pluginsIn(config) {
  const on = Object.entries({ ...json(path.join(config.dir, "settings.json"))?.enabledPlugins, ...json(path.join(config.dir, "settings.local.json"))?.enabledPlugins });
  return [...glob(config.dir, "plugins/cache/*/instinct/*"), ...glob(config.dir, "plugins/marketplaces/*")].flatMap((dir) => {
    const p = json(path.join(dir, ".claude-plugin", "plugin.json"));
    if (p?.name !== "instinct") return [];
    const cache = /[\\/]cache[\\/]/.test(dir), key = `instinct@${path.basename(path.dirname(path.dirname(dir)))}`;
    return [{ path: dir, kind: cache ? "cache" : "marketplace", version: p.version || null, enabled: cache ? on.some(([k, v]) => k === key && v === true) : false }];
  });
}

// Whether a matcher of the settings lets through what the hook needs. A name that is not covered makes it partial.
function covers(matcher, wanted) {
  if (!matcher || matcher === "*") return "yes";
  if (!wanted) return "partial";
  let re;
  try { re = new RegExp(`^(?:${matcher})$`); } catch { return "no"; }
  const hit = wanted.split("|").filter((w) => re.test(w)).length;
  return hit === wanted.split("|").length ? "yes" : hit ? "partial" : "no";
}
function hooksOf(config, project, plugins, seenAt, env) {
  const files = [path.join(config.dir, "settings.json"), path.join(config.dir, "settings.local.json"), ...(project ? [path.join(project, ".claude", "settings.json"), path.join(project, ".claude", "settings.local.json")] : [])].filter(there);
  const read = files.map((f) => ({ file: f, data: json(f) })), broken = read.filter((x) => !x.data).map((x) => x.file);
  const off = read.some((x) => x.data?.disableAllHooks === true), plugin = plugins.find((p) => p.enabled);
  const skills = path.join(config.dir, "skills");
  return HOOKS.map((h) => {
    const wired = read.flatMap(({ file, data }) => (Array.isArray(data?.hooks?.[h.event]) ? data.hooks[h.event] : []).flatMap((group) => (Array.isArray(group?.hooks) ? group.hooks : []).flatMap((x) => {
      const line = slash([x.command, ...(Array.isArray(x.args) ? x.args : [])].join(" ")), at = line.match(/"([^"]*skills\/instinct\/scripts\/[^"]*)"|(\S*skills\/instinct\/scripts\/\S*)/), script = at && (at[1] || at[2]);
      return script?.endsWith(`/scripts/${h.script}`) && covers(group.matcher, h.matcher) !== "no" ? [{ file, script, fits: covers(group.matcher, h.matcher), found: /[$%~]/.test(script) ? null : there(script) }] : [];
    })));
    if (plugin) wired.push({ file: plugin.path, script: `skills/instinct/scripts/${h.script}`, fits: "yes", found: there(path.join(plugin.path, "skills/instinct/scripts", h.script)) });
    const present = there(path.join(skills, "instinct/scripts", h.script)) || Boolean(plugin), last = seenAt.filter((x) => x.hook === h.id && lib.norm(x.config) === lib.norm(config.dir)).map((x) => x.at).sort().at(-1) || null;
    const lost = wired.filter((x) => x.found === false), state = lost.length ? "broken" : wired.length > 1 ? "twice" : wired[0]?.fits === "partial" ? "partial" : wired.length ? "wired" : broken.length ? "unknown" : "not wired";
    return {
      ...h, present, configured: wired.length ? "yes" : broken.length ? "unknown" : "no", state: off && wired.length ? "switched off" : state,
      enabled: !wired.length ? answer("no", "it is in no settings file") : off ? answer("no", "disableAllHooks is on") : last ? answer("yes", "it ran") : answer("unknown", "it is in the settings, and nothing shows yet that it ran"),
      last, conflict: wired.length > 1 ? wired.map((x) => x.file) : null, lost: lost.map((x) => x.script), unreadable: broken,
    };
  });
}

// The settings with the missing hooks added, as text to compare. Nothing here writes it.
export function hookPlan(dir, env = process.env) {
  const file = path.join(dir, "settings.json"), text = there(file) ? fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "") : "{}", now = json(file) || (there(file) ? null : {});
  if (!now) return { file, error: "the settings file is not readable JSON" };
  const config = { dir, kind: "asked" }, plugins = pluginsIn(config), at = slash(real(path.join(dir, "skills")) || path.join(dir, "skills"));
  const rows = hooksOf(config, null, plugins, [], env), missing = rows.filter((h) => h.configured === "no");
  const next = structuredClone(now);
  for (const h of missing) ((next.hooks ??= {})[h.event] ??= []).push({ ...(h.matcher && { matcher: h.matcher }), hooks: [{ type: "command", command: `node "${at}/instinct/scripts/${h.script}"`, timeout: 10 }] });
  const absent = missing.filter((h) => !h.present).map((h) => h.id);
  return { file, missing: missing.map((h) => h.id), absent, before: `${JSON.stringify(now, null, 2)}\n`, after: `${JSON.stringify(next, null, 2)}\n`, reformats: JSON.stringify(now, null, 2) !== text.replace(/\r\n/g, "\n").trimEnd() };
}
// Only additions happen in a plan, so a plain walk over both texts is a true diff.
export function diff(before, after, around = 2) {
  const a = before.split("\n"), b = after.split("\n"), rows = [];
  let i = a.length - 1, j = b.length - 1;
  const n = a.length, m = b.length, w = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let x = n - 1; x >= 0; x--) for (let y = m - 1; y >= 0; y--) w[x][y] = a[x] === b[y] ? w[x + 1][y + 1] + 1 : Math.max(w[x + 1][y], w[x][y + 1]);
  for (i = 0, j = 0; i < n || j < m;) {
    if (i < n && j < m && a[i] === b[j]) { rows.push(["  ", a[i++]]); j++; } else if (j < m && (i >= n || w[i][j + 1] >= w[i + 1][j])) rows.push(["+ ", b[j++]]); else rows.push(["- ", a[i++]]);
  }
  const near = rows.map((_, k) => rows.slice(Math.max(0, k - around), k + around + 1).some(([s]) => s !== "  "));
  return rows.flatMap(([s, l], k) => (near[k] ? [`${s}${l}`] : near[k - 1] ? ["  ..."] : [])).join("\n");
}

// The commit that others are measured against, and how far a commit is from it.
function referenceAt(dir) {
  if (json(path.join(dir, ".claude-plugin", "plugin.json"))?.name !== "instinct") return null;
  const commit = lib.git(["rev-parse", "HEAD"], dir);
  return commit && { path: dir, commit, version: json(path.join(dir, ".claude-plugin", "plugin.json")).version || null, branch: lib.git(["symbolic-ref", "--short", "-q", "HEAD"], dir), skills: skillsIn(path.join(dir, "skills")).length };
}
function against(ref, commit) {
  if (!ref || !commit) return { state: "unknown", how: ref ? "the install names no commit" : "no copy of the source was given (--reference)" };
  if (ref.commit === commit) return { state: "same", how: "the same commit" };
  const n = lib.git(["rev-list", "--left-right", "--count", `${commit}...${ref.commit}`, "--"], ref.path)?.split(/\s+/).map(Number);
  if (!n) return { state: "unknown", how: "the source does not have that commit" };
  const same = lib.git(["diff", "--quiet", commit, ref.commit, "--", "skills", "docs", "agents"], ref.path) !== null;
  return { state: same ? "same files" : n[0] && n[1] ? "apart" : n[0] ? "ahead" : "behind", ahead: n[0], behind: n[1], how: `git compared the two commits: ${n[0]} only in the install, ${n[1]} only in the source` };
}

export function health(o = {}, env = process.env) {
  const home = userHome(env), now = new Date(), cwd = path.resolve(o.dir || process.cwd());
  const project = lib.roots(cwd).workRoot, inProject = lib.norm(project) !== lib.norm(home) ? project : null;
  const reference = o.reference ? referenceAt(path.resolve(o.reference)) : referenceAt(project);
  const configs = claudeConfigs(env), seenAt = lastSeen(env), activity = readActivity(env, new Date(now - 90 * 864e5));
  const lastOf = (id) => activity.rows.filter((x) => x.harness === id).at(-1) || null;
  for (const c of configs) { c.plugins = pluginsIn(c); c.hooks = hooksOf(c, inProject, c.plugins, seenAt, env); }

  const picked = HARNESSES.filter((h) => !o.harness || h.id === o.harness);
  const harnesses = picked.flatMap((h) => {
    const programs = programsOf(h, env, o.probe), real_ = programs.filter((p) => p.kind !== "stand-in");
    if (h.quiet && !programs.length && !o.harness) return [];
    const installs = (h.roots || []).flatMap((root) => [installAt(h, home, root, "user"), inProject && installAt(h, inProject, root, "project")]).filter(Boolean);
    const plugins = h.id === "claude" ? configs.flatMap((c) => c.plugins.map((p) => ({ ...p, config: c.dir }))) : [];
    for (const i of installs) {
      i.reference = against(reference, i.commit);
      i.can = CAPABILITIES.map((c) => ({ id: c.id, what: c.what, has: c.needs.every((f) => there(path.join(i.skillsDir, f))) }));
    }
    // A harness without a place of its own reads the folder of another one.
    const reads = (h.reads || []).map((root) => ({ path: path.join(home, root, "skills"), skills: skillsIn(path.join(home, root, "skills")).filter((n) => there(path.join(home, root, RECORD)) || n === "instinct").length })).filter((x) => x.skills);
    const shared = h.profiles ? configs.filter((c) => c.kind === "Orca profile").map((c) => ({ path: c.dir, to: c.linked })) : reads;
    const main = installs.find((i) => i.scope === "user") || installs[0] || null, last = lastOf(h.id);
    const copies = [...installs.map((i) => i.path), ...plugins.filter((p) => p.enabled).map((p) => p.path)];
    return [{ id: h.id, name: h.name, support: h.support, programs, installs, plugins, shared, hooks: h.hooks ? null : HOOK_SUPPORT, duplicates: copies.length > 1 ? copies : null, levels: levels({ h, main, plugins, real_, last, reads, configs, seenAt, o, env }), last: last && { at: last.at, what: last.kind, rev: last.rev } }];
  });
  // Most skills that one commit offers: what the source holds, else the fullest copy of the same commit.
  for (const h of harnesses) for (const i of h.installs) i.offered = reference && ["same", "same files"].includes(i.reference.state) ? reference.skills : Math.max(...harnesses.flatMap((x) => x.installs).filter((x) => x.commit === i.commit).map((x) => x.skills));
  for (const h of harnesses) Object.assign(h, verdict(h));
  const commits = [...new Set(harnesses.flatMap((h) => h.installs.map((i) => i.commit)).filter(Boolean))];
  return { at: now.toISOString(), how: ["read files", ...(o.probe ? ["ran the scripts with --help and asked programs for their version"] : []), ...(o.discover ? ["asked programs which skills they see"] : [])], reference, commits, harnesses, configs: configs.map(({ dir, kind, linked, hooks, plugins }) => ({ dir, kind, linked, hooks, plugins })), activity: { rows: activity.rows.length, bad: activity.bad, full: activity.full } };
}

function levels({ h, main, plugins, real_, last, reads, configs, seenAt, o, env }) {
  const any = main || plugins.find((p) => p.enabled), dir = main?.skillsDir || (plugins.find((p) => p.enabled) ? path.join(plugins.find((p) => p.enabled).path, "skills") : reads[0]?.path);
  const runner = dir && path.join(dir, SCRIPTS, "test-runs.mjs"), at = new Date().toISOString();
  const out = {
    files: any ? answer("yes", main?.recorded ? "the record of the install" : "its folder") : reads.length || (h.profiles && configs.some((c) => c.kind === "Orca profile" && c.linked)) ? answer("yes", "in the folder of another agent") : answer("no", "nothing was found in its places"),
    integrity: !main ? answer("unknown", any ? "a plugin copy keeps no hashes" : "there is no copy to check") : main.state === "whole" ? answer("yes", `${main.checked} files compared with their hashes`) : main.state === "damaged" ? answer("no", `${main.missing.length} missing, ${main.modified.length} changed`) : answer("unknown", main.why || `${main.unproven.length} files have no hash`),
    script: !runner || !there(runner) ? answer("no", "this copy has no test runner") : answer("unknown", "there, and not run (--probe runs it)"),
    program: real_.length ? answer("yes", real_.map((p) => p.kind).join(", ")) : answer("no", "not on the PATH and not in the places it is known to use"),
    discovered: answer("unknown", h.ask ? "not asked (--discover asks it)" : "this program has no free way to say which skills it sees"),
    invoked: answer("unknown", "nothing records which skill an agent opened"),
  };
  if (o.probe && runner && there(runner)) { const r = spawnSync(process.execPath, [runner, "--help"], { encoding: "utf8", timeout: 20000, windowsHide: true, env, input: "" }); out.script = r.status === 0 && /^Usage:/.test(r.stdout) ? answer("yes", "test-runs.mjs --help answered", { at }) : answer("no", "test-runs.mjs --help failed", { at }); }
  if (o.discover && h.ask && real_.some((p) => p.kind === "command")) out.discovered = discover(h, real_.find((p) => p.kind === "command").path, dir, env, at);
  // Two things prove that a program loaded a copy: its hook ran, or a script of the copy ran under its name.
  const hook = h.hooks && seenAt.filter((x) => configs.some((c) => lib.norm(c.dir) === lib.norm(x.config))).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
  const proof = [last && { at: last.at, rev: last.rev, how: "one of its scripts ran under this program" }, hook && { at: hook.at, rev: hook.rev, how: "its hook ran" }].filter(Boolean).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
  // A copy from a source without git has no commit. Its scripts then sign with the version, and a trace that is younger than
  // the install came from the files of this install.
  const current = proof && main && (main.commit ? proof.rev?.replace(/\+$/, "") === main.commit : proof.rev === `v${main.version}` && proof.at > main.installedAt);
  out.runtime = !proof ? answer("unknown", real_.length ? "nothing recorded that this program used it" : "the program was not found, so nothing could be seen") : !real_.length ? answer("unknown", "it was used before, and the program is not found now", { at: proof.at }) : current ? answer("yes", proof.how, { at: proof.at }) : answer("unknown", `${proof.how}, with another build than the one installed now`, { at: proof.at });
  if (out.discovered.state === "unknown" && current && real_.length) out.discovered = answer("yes", proof.how, { at: proof.at });
  out.lastUse = proof ? answer("yes", proof.how, { at: proof.at, rev: proof.rev }) : answer("unknown", "no trace. That does not mean that it was not used");
  out.restart = !main?.installedAt || !real_.length ? answer("unknown", "nothing to compare") : proof && proof.at > main.installedAt && current ? answer("no", "it was seen with this build") : answer("maybe", `a session opened before ${day(main.installedAt)} still holds the old text`);
  return out;
}
// Free questions only: none of these commands calls a model.
function discover(h, program, dir, env, at) {
  const cmd = process.platform === "win32" && !/\.exe$/i.test(program);
  const r = spawnSync(cmd ? `"${program}" ${h.ask.join(" ")}` : program, cmd ? [] : h.ask, { encoding: "utf8", timeout: 60000, windowsHide: true, shell: cmd, env, input: "", maxBuffer: 64 << 20 });
  if (r.status !== 0) return answer("unknown", `${h.id} ${h.ask.join(" ")} gave no answer`, { at });
  const said = slash(r.stdout).replace(/\/\//g, "/").toLowerCase(), want = dir && slash(real(dir) || dir).toLowerCase();
  return want && (said.includes(want) || said.includes(want.replace(slash(userHome(env)).toLowerCase(), "~"))) ? answer("yes", `${h.id} ${h.ask.join(" ")} names the folder`, { at }) : answer("no", `${h.id} ${h.ask.join(" ")} does not name the folder`, { at });
}

// One word for the owner, every reason behind it, and what to do.
function verdict(h) {
  const l = h.levels, i = h.installs.find((x) => x.scope === "user") || h.installs[0], why = [], todo = [];
  const plugin = h.plugins.find((p) => p.enabled), stale = i && ["behind", "apart"].includes(i.reference.state);
  let state;
  if (h.support === "none") { state = "unsupported"; why.push("instinct has no install for this program, and it is not known to read a folder of another one"); }
  else if (h.support === "shared") {
    state = l.program.state !== "yes" ? "absent" : h.shared.length ? "shared" : "program only";
    why.push(h.id === "orca" ? (h.shared.some((x) => x.to) ? `${h.shared.filter((x) => x.to).length} of its Claude profiles use the skills of ${[...new Set(h.shared.filter((x) => x.to).map((x) => x.to))].join(", ")}` : "none of its Claude profiles is linked to a copy") : h.shared.length ? `it is known to read ${h.shared.map((x) => x.path).join(" and ")}, where a copy for another agent is` : "there is no copy in the folders it is known to read");
  } else if (!i && !plugin) { state = l.program.state === "yes" ? "program only" : "absent"; if (state === "program only") todo.push(`node scripts/install.mjs ${h.id} --scope user`); }
  else if (i?.state === "damaged") { state = "damaged"; if (i.missing.length) why.push(`${i.missing.length} files are missing`); if (i.modified.length) why.push(`${i.modified.length} files were changed, and not by the known setting`); todo.push(`node scripts/install.mjs ${h.id} --scope ${i.scope} (keeps your edits, or puts them in instinct-backup)`); }
  else if (i?.state === "unknown") { state = "unknown"; why.push(i.why || "some files have no hash to compare with"); }
  else if (l.program.state !== "yes") { state = "files only"; why.push("the files are here and the program is not"); }
  else if (i && i.can.some((c) => !c.has && c.id !== "evidence")) state = "partial";
  else state = stale ? "old" : "whole";
  if (stale && ["old", "partial"].includes(state)) { why.push(`the source has ${i.reference.behind} newer commit${i.reference.behind === 1 ? "" : "s"}`); todo.push(`node scripts/install.mjs ${h.id} --scope ${i.scope}`); }
  if (i) {
    const no = i.can.filter((c) => !c.has);
    if (no.length) why.push(`this copy does not have: ${no.map((c) => c.what).join(", ")}`);
    if (i.skills < i.offered) why.push(`${i.skills} of ${i.offered} skills were chosen when it was installed, and all of those are here`.replace(i.state === "damaged" ? /, and all.*/ : /$^/, ""));
    if (i.custom?.length) why.push(`${i.custom.length} skills have your own setting for disable-model-invocation. That is no damage`);
    if (i.sharedWith?.length) why.push(`${i.sharedWith.join(", ")} uses the same folder`);
  }
  if (h.programs.some((p) => p.kind === "stand-in")) why.push("the command on the PATH is a stand-in of VS Code, not the program");
  if (h.duplicates) { why.push(`there is more than one copy: ${h.duplicates.join(", ")}`); todo.push("keep one of the copies, so that no skill is offered twice"); }
  if (l.restart.state === "maybe" && ["whole", "partial", "old"].includes(state)) todo.push(`start its open sessions again: ${l.restart.how}`);
  return { state, why, todo };
}

const day = (t) => (t ? `${lib.day(new Date(t))} ${new Date(t).toTimeString().slice(0, 5)}` : "never");
export function text(d) {
  const out = [`# Health of instinct, ${day(d.at)}`, `found by: ${d.how.join("; ")}`, d.reference ? `source: ${d.reference.commit.slice(0, 12)} ${d.reference.branch || "on no branch"} (${d.reference.path})` : "source: none given, so nothing says whether a copy is old. Pass --reference <folder of the source>"];
  for (const h of d.harnesses) {
    out.push("", `## ${h.name}: ${h.state}   (${{ official: "supported", shared: "uses the folder of another agent", none: "not supported" }[h.support]})`);
    for (const p of h.programs) out.push(`program: ${p.kind} ${p.version || "(version not read)"}  ${p.path}${p.note ? `  (${p.note})` : ""}`);
    if (!h.programs.length) out.push("program: not found");
    for (const i of h.installs) {
      out.push(`copy (${i.scope}): ${i.version || "no version"} commit ${i.commit ? i.commit.slice(0, 12) : "unknown"}${i.dirtySource ? " and changes on top" : ""}  files ${i.fingerprint || "unknown"}  ${i.path}`);
      out.push(`  ${i.skills} of ${i.offered} skills${i.agents === undefined ? "" : `, ${i.agents} agents, ${i.scripts} scripts`}. Against the source: ${i.reference.state} (${i.reference.how})`);
      for (const [k, word] of [["missing", "missing"], ["modified", "changed"], ["custom", "your own setting"]]) if (i[k]?.length) out.push(`  ${word}: ${i[k].slice(0, 6).join(", ")}${i[k].length > 6 ? ` and ${i[k].length - 6} more` : ""}`);
    }
    for (const p of h.plugins) out.push(`plugin ${p.kind}: ${p.version || "no version"} ${p.enabled ? "in use" : "not in use"}  ${p.path}`);
    for (const [k, v] of Object.entries(h.levels)) out.push(`  ${k.padEnd(10)} ${v.state.padEnd(8)} ${v.how}${v.at ? ` (${day(v.at)})` : ""}`);
    for (const w of h.why) out.push(`why: ${w}`);
    for (const t of h.todo) out.push(`next: ${t}`);
  }
  if (d.harnesses.some((h) => h.id === "claude")) for (const c of d.configs) {
    out.push("", `## Hooks in ${c.dir} (${c.kind}${c.linked ? `, skills linked to ${c.linked}` : ""}): ${c.hooks.filter((h) => h.configured === "yes").length} of ${c.hooks.length} wired`);
    for (const h of c.hooks) out.push(`  ${h.state.padEnd(12)} ${h.id.padEnd(17)} ${h.event}${h.matcher ? ` [${h.matcher}]` : ""}: ${h.purpose}. Last seen: ${day(h.last)}${h.configured === "no" ? `. Without it, ${h.without}` : ""}`);
    if (c.hooks.some((h) => h.configured === "no")) out.push(`next: node "${slash(path.join(HERE, "health.mjs"))}" hooks --config "${slash(c.dir)}" shows what to add`);
  }
  if (d.activity.bad) out.push("", `${d.activity.bad} lines of the activity record cannot be read and were left out.`);
  if (d.activity.full.length) out.push("", `The activity record of ${d.activity.full.join(", ")} is full, so later events of that month are missing.`);
  return out.join("\n");
}

if (lib.isMain(import.meta.url)) {
  const { command, o } = lib.readArgs(process.argv.slice(2), {
    usage: `Usage: health.mjs [check] [--harness <name>] [--reference <folder>] [--probe] [--discover] [--json] [--dir <folder>]
       health.mjs hooks [--config <folder>] [--json]
check reads files and changes nothing. --reference names a copy of the source of instinct to compare with.
--probe also runs the scripts with --help and asks each program for its version.
--discover also asks the programs that can say it for free which skills they see. No option calls a model.
hooks prints what to add to settings.json, and never writes it.
A harness is ${HARNESSES.map((h) => h.id).join(", ")}.`,
    options: { harness: HARNESSES.map((h) => h.id), reference: "value", probe: "flag", discover: "flag", json: "flag", config: "value" },
    commands: { check: "harness reference probe discover json", hooks: "config json" }, fallback: "check",
  });
  if (command === "hooks") {
    const dirs = o.config ? [path.resolve(o.config)] : claudeConfigs().map((c) => c.dir), plans = dirs.map((d) => hookPlan(d));
    if (o.json) console.log(JSON.stringify(plans, null, 2));
    else for (const p of plans) {
      console.log(`# ${p.file}`);
      if (p.error) { console.log(p.error); continue; }
      if (!p.missing.length) { console.log("every hook is wired"); continue; }
      console.log(`missing: ${p.missing.join(", ")}. Nothing was written. To wire them, make this change yourself${p.reformats ? " (your file has another layout, and only the lines with + are new)" : ""}:`);
      if (p.absent.length) console.log(`These scripts are not in the skills folder, so install them first: ${p.absent.join(", ")}`);
      console.log(`${diff(p.before, p.after)}\n`);
    }
  } else {
    if (o.reference && !referenceAt(path.resolve(o.reference))) lib.misuse(`--reference names no copy of the source of instinct: ${o.reference}`);
    const d = health(o);
    console.log(o.json ? JSON.stringify(d, null, 2) : text(d));
  }
}
