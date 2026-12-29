#!/usr/bin/env node
// Install instinct skills, agents and harness docs into an agent harness's folders.
// Usage: node scripts/install.mjs <harness> [--scope project|user] [--dir <project>] [--skills a,b] [--uninstall] [--dry-run]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = os.homedir();

// root: folder that receives skills/ and docs/ (skills link to ../../docs).
// agents: folder for named agents; format: how an agent .md file is written there.
const layouts = {
  claude:      { project: { root: ".claude" },  user: { root: ".claude" } },
  cursor:      { project: { root: ".cursor" },  user: { root: ".cursor" } },
  antigravity: { project: { root: ".agents" },  user: { root: ".gemini/config" } },
  gemini:      { project: { root: ".gemini" },  user: { root: ".gemini" } },
  copilot:     { project: { root: ".github" },  user: { root: ".copilot" }, agentFile: (n) => `${n}.agent.md` },
  codex:       { project: { root: ".agents", agents: ".codex/agents" }, user: { root: ".agents", agents: ".codex/agents" },
                 agentFile: (n) => `${n}.toml`, convert: toCodexToml },
};

function parseArgs(argv) {
  const opts = { scope: "project", dir: process.cwd(), skills: null, uninstall: false, dryRun: false };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--scope") opts.scope = argv[++i];
    else if (a === "--dir") opts.dir = path.resolve(argv[++i]);
    else if (a === "--skills") opts.skills = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--uninstall") opts.uninstall = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "-h" || a === "--help") usage(0);
    else rest.push(a);
  }
  opts.harness = rest[0];
  if (!layouts[opts.harness] || !["project", "user"].includes(opts.scope)) usage(1);
  return opts;
}

function usage(code) {
  console.log(`Usage: node scripts/install.mjs <${Object.keys(layouts).join("|")}> [--scope project|user] [--dir <project>] [--skills a,b] [--uninstall] [--dry-run]`);
  process.exit(code);
}

function toCodexToml(name, text) {
  text = text.replace(/\r\n/g, "\n");
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const front = m ? m[1] : "";
  const body = (m ? m[2] : text).trim();
  const desc = (front.match(/^description:\s*(.*)$/m) || [, ""])[1].trim();
  const q = (s) => JSON.stringify(s);
  return `name = ${q(name)}\ndescription = ${q(desc)}\ndeveloper_instructions = ${q(body)}\n`;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  const layout = layouts[o.harness];
  const base = o.scope === "user" ? home : o.dir;
  const root = path.join(base, layout[o.scope].root);
  const agentsDir = path.join(base, layout[o.scope].agents || path.join(layout[o.scope].root, "agents"));
  const manifestPath = path.join(root, "instinct-install.json");
  const act = (msg, fn) => { console.log((o.dryRun ? "[dry-run] " : "") + msg); if (!o.dryRun) fn(); };

  const previous = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")).paths : [];
  for (const p of previous) {
    if (fs.existsSync(p)) act(`remove ${p}`, () => fs.rmSync(p, { recursive: true, force: true }));
  }
  if (o.uninstall) {
    if (!fs.existsSync(manifestPath)) { console.log(`nothing installed at ${root}`); return; }
    act(`remove ${manifestPath}`, () => fs.rmSync(manifestPath));
    // drop folders the install created and left empty
    for (const d of [path.join(root, "skills"), path.join(root, "docs"), agentsDir, root]) {
      if (!o.dryRun && fs.existsSync(d) && fs.readdirSync(d).length === 0) fs.rmdirSync(d);
    }
    return;
  }

  const allSkills = fs.readdirSync(path.join(repo, "skills"));
  const skills = o.skills || allSkills;
  const unknown = skills.filter((s) => !allSkills.includes(s));
  if (unknown.length) { console.error(`unknown skills: ${unknown.join(", ")}`); process.exit(1); }

  const written = [];
  const place = (src, dest) => {
    if (fs.existsSync(dest) && !previous.includes(dest)) {
      console.error(`refusing to overwrite ${dest}: not installed by this script`);
      process.exit(1);
    }
    act(`copy ${path.relative(repo, src)} -> ${dest}`, () => fs.cpSync(src, dest, { recursive: true }));
    written.push(dest);
  };

  for (const s of skills) place(path.join(repo, "skills", s), path.join(root, "skills", s));
  place(path.join(repo, "docs"), path.join(root, "docs", "instinct"));
  for (const f of fs.readdirSync(path.join(repo, "agents"))) {
    const name = path.basename(f, ".md");
    const dest = path.join(agentsDir, layout.agentFile ? layout.agentFile(name) : f);
    if (fs.existsSync(dest) && !previous.includes(dest)) {
      console.error(`refusing to overwrite ${dest}: not installed by this script`);
      process.exit(1);
    }
    const text = fs.readFileSync(path.join(repo, "agents", f), "utf8");
    act(`write agent ${dest}`, () => {
      fs.mkdirSync(agentsDir, { recursive: true });
      fs.writeFileSync(dest, layout.convert ? layout.convert(name, text) : text);
    });
    written.push(dest);
  }

  // Skills link to ../../docs/<x>; point those links at docs/instinct/<x>.
  act(`rewrite doc links in ${skills.length} skills`, () => {
    for (const s of skills) rewriteLinks(path.join(root, "skills", s), /((?:\.\.\/)+)docs\//g, "$1docs/instinct/");
    // docs/instinct/<x>/ is one level deeper than docs/<x>/, so links back to skills need one more ../
    rewriteLinks(path.join(root, "docs", "instinct"), /((?:\.\.\/)+)skills\//g, "$1../skills/");
  });

  act(`write ${manifestPath}`, () => {
    const version = JSON.parse(fs.readFileSync(path.join(repo, ".claude-plugin", "plugin.json"), "utf8")).version;
    fs.writeFileSync(manifestPath, JSON.stringify({ version, harness: o.harness, paths: written }, null, 2) + "\n");
  });
  console.log(`installed ${skills.length} skills for ${o.harness} (${o.scope}) at ${root}`);
  if (o.harness === "claude") reportHooks(path.join(root, "settings.json"));
}

// A copied install brings the hook scripts and wires none of them. Say which ones settings.json does not run.
function reportHooks(settings) {
  const wanted = JSON.parse(fs.readFileSync(path.join(repo, "hooks", "claude-code.json"), "utf8")).hooks;
  let have = {};
  try { have = JSON.parse(fs.readFileSync(settings, "utf8")).hooks || {}; } catch { /* no settings yet, or not readable: nothing is wired */ }
  const missing = Object.entries(wanted).flatMap(([event, list]) => list.map((e) => ({ event, matcher: e.matcher, script: e.hooks[0].args[0].split("/skills/")[1] })))
    .filter((w) => !(have[w.event] || []).some((e) => (e.matcher || "") === (w.matcher || "") && JSON.stringify(e.hooks || []).replace(/\\\\/g, "/").includes(w.script)));
  if (!missing.length) return console.log("hooks: all wired");
  console.log(`hooks: ${missing.length} not wired in ${settings}. A copy never edits that file. Install as a plugin to get them all, or add:`);
  for (const m of missing) console.log(`  ${m.event}${m.matcher ? ` (${m.matcher})` : ""}: node "${path.join(path.dirname(settings), "skills", m.script).replace(/\\/g, "/")}"`);
}

function rewriteLinks(dir, re, to) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) rewriteLinks(p, re, to);
    else if (e.name.endsWith(".md")) {
      const t = fs.readFileSync(p, "utf8");
      const n = t.replace(re, to);
      if (n !== t) fs.writeFileSync(p, n);
    }
  }
}

main();
