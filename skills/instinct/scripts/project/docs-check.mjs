#!/usr/bin/env node
// Check what a machine can check in a project's docs, and write the task index from the task files.
// Usage: docs-check.mjs [check] [--strict] | index   (both take --dir <folder>). See references/docs-map.md.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as lib from "./lib.mjs";

const DOC_STATUS = ["draft", "proposed", "accepted", "superseded", "archived"];
const TASK_STATUS = ["open", "in progress", "blocked", "done"];
// Types whose files carry frontmatter. A guide and the architecture doc carry none.
const TYPED = ["spec", "task", "adr", "brief", "research"];
const NEEDS_SIGNOFF = ["spec", "adr"];
// A Team table row, or the one-line Team form, that rates a step M or L.
const RATED_HIGH = /^\|[^|\n]*\|\s*[ML]\s*\||^\*\*Team:?\*\*:?\s*[ML]\b/m;

// Lines under a "Decisions" heading that do not name who decided. A list item or a table row is one line.
function undecided(text) {
  const out = [];
  let inside = false, inTable = false;
  for (const raw of stripFences(text).split("\n")) {
    const line = raw.trim();
    const heading = line.match(/^#{1,6}\s+(?:\d+\.\s*)?(.+?)\s*$/);
    if (heading) { inside = /^Decisions\b/i.test(heading[1]); inTable = false; continue; }
    if (!inside) continue;
    if (/^\|/.test(line)) {
      // A table answers once, in its header row.
      if (!inTable && !/Decided by/i.test(line)) out.push(line);
      inTable = true;
      continue;
    }
    inTable = false;
    if (/^([-*]|\d+\.)\s/.test(line) && !/Decided by:/i.test(line)) out.push(line);
  }
  return out;
}
const stripFences = (text) => text.replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, "");

const posix = (p) => p.replace(/\\/g, "/");
function markdownUnder(root, place) {
  const full = path.join(root, place);
  if (!fs.existsSync(full)) return [];
  if (fs.statSync(full).isFile()) return [place];
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.md$/i.test(e.name)) out.push(posix(path.relative(root, p)));
    }
  };
  walk(full);
  return out.sort();
}
const isIndex = (file) => /(^|\/)readme\.md$/i.test(file);
const stripCode = (text) => text.replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, "").replace(/`[^`\n]*`/g, (m) => (m.includes(".scratch/") ? m : ""));

export function taskRows(root, taskDir) {
  return markdownUnder(root, taskDir).filter((f) => !isIndex(f) && path.dirname(f) === posix(taskDir)).map((file) => {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    const fm = lib.frontmatter(text) || {};
    const goal = text.match(/^\*\*Goal:?\*\*:?\s*(.+)$/m)?.[1].trim() || text.match(/^#\s+(.+)$/m)?.[1].trim() || "";
    return { file, name: path.basename(file).replace(/\.md$/i, ""), goal: goal.replace(/\|/g, "\\|"), ticket: fm.ticket || lib.NO_TICKET, status: fm.status || "unknown" };
  });
}
export function indexText(rows) {
  const order = (r) => (r.status === "done" ? 1 : 0);
  const lines = [...rows].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name)).map((r) => `| [${r.name}](${r.name}.md) | ${r.goal} | ${r.ticket} | ${r.status} |`);
  return `# Tasks\n\nWritten by \`docs-check.mjs index\` from the task files. Do not edit by hand.\n\n| Task | Goal | Ticket | Status |\n|---|---|---|---|\n${lines.join("\n")}\n`;
}

export function check(root, project, strict = false) {
  const map = lib.docsMap(project);
  const errors = [], warnings = [];
  const soft = strict ? errors : warnings;
  const tracked = new Set((lib.git(["ls-files", "--cached", "--others", "--exclude-standard"], root) || "").split("\n").filter(Boolean));
  const inGit = (f) => !tracked.size || tracked.has(f);

  for (const type of TYPED) {
    for (const file of markdownUnder(root, map[type]).filter((f) => !isIndex(f))) {
      const text = fs.readFileSync(path.join(root, file), "utf8");
      const fm = lib.frontmatter(text);
      if (!fm) { soft.push(`${file}: no frontmatter. Add "type: ${type}" and a status, per docs-map.md.`); continue; }
      if (fm.type !== type) errors.push(`${file}: type is "${fm.type ?? ""}" but the file sits in the ${type} place. Set "type: ${type}" or move the file.`);
      const allowed = type === "task" ? TASK_STATUS : DOC_STATUS;
      if (!allowed.includes(fm.status)) errors.push(`${file}: status "${fm.status ?? ""}" is not one of ${allowed.join(", ")}.`);
      if (NEEDS_SIGNOFF.includes(type) && fm.status === "accepted" && !(fm.accepted_by && fm.accepted_on)) errors.push(`${file}: status is accepted but accepted_by or accepted_on is missing. Only a person accepts a doc: record the name and the date.`);
      if (type === "task" && fm.status !== "done" && RATED_HIGH.test(text) && !/^\*\*Stop:?\*\*/m.test(text)) warnings.push(`${file}: a step is rated M or L but no line starts "**Stop:**". Name the measure and the budget, per plan-task.md.`);
      for (const line of undecided(text)) warnings.push(`${file}: a line under Decisions does not say "Decided by:" (${line.slice(0, 60)}). Name the operator, a person with their role, a run, or agent (<model>), per docs-map.md.`);
      if (fm.supersedes && !fs.existsSync(path.resolve(root, path.dirname(file), fm.supersedes)) && !fs.existsSync(path.join(root, fm.supersedes))) errors.push(`${file}: supersedes "${fm.supersedes}", which does not exist.`);
    }
  }

  const places = [...new Set([...Object.values(map), "README.md"])];
  const files = [...new Set(places.flatMap((p) => markdownUnder(root, p)))].filter(inGit);
  const docRoot = fs.existsSync(path.join(root, "docs")) ? markdownUnder(root, "docs").filter(inGit) : [];
  for (const file of [...new Set([...files, ...docRoot])]) {
    const text = stripCode(fs.readFileSync(path.join(root, file), "utf8"));
    for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const target = m[1].replace(/^<|>$/g, "").split("#")[0];
      if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || /[<>{}$*]/.test(target)) continue;
      const resolved = target.startsWith("/") ? path.join(root, target) : path.resolve(root, path.dirname(file), decodeURIComponent(target));
      if (!fs.existsSync(resolved)) errors.push(`${file}: link to "${m[1]}" does not resolve. Fix the path or remove the link.`);
    }
    for (const m of text.matchAll(/\.scratch\/[\w./-]*\.\w+/g)) errors.push(`${file}: cites "${m[0]}", which is not in git. Move that file to the research place and cite it there.`);
  }

  const rows = taskRows(root, map.task);
  const index = path.join(root, map.task, "README.md");
  if (rows.length) {
    const want = indexText(rows);
    const have = fs.existsSync(index) ? fs.readFileSync(index, "utf8").replace(/\r\n/g, "\n") : null;
    if (have !== want) soft.push(`${posix(path.join(map.task, "README.md"))}: the task index does not match the task files. Run "docs-check.mjs index".`);
  }
  return { errors, warnings };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const command = argv[0] && !argv[0].startsWith("--") ? argv.shift() : "check";
  const o = lib.parseArgs(argv);
  const cwd = path.resolve(o.dir || process.cwd());
  const { workRoot } = lib.roots(cwd);
  const project = lib.findProject(cwd);
  if (command === "index") {
    const taskDir = lib.docsMap(project).task;
    const rows = taskRows(workRoot, taskDir);
    if (!rows.length) { console.log(`no task files in ${taskDir}`); process.exit(0); }
    fs.writeFileSync(path.join(workRoot, taskDir, "README.md"), indexText(rows));
    console.log(`wrote ${posix(path.join(taskDir, "README.md"))}: ${rows.length} task${rows.length > 1 ? "s" : ""}`);
  } else if (command === "check") {
    const { errors, warnings } = check(workRoot, project, Boolean(o.strict));
    for (const w of warnings) console.log(`warning: ${w}`);
    for (const e of errors) console.log(`error: ${e}`);
    console.log(`${errors.length} error${errors.length === 1 ? "" : "s"}, ${warnings.length} warning${warnings.length === 1 ? "" : "s"}`);
    process.exit(errors.length ? 1 : 0);
  } else lib.fail("Usage: docs-check.mjs [check] [--strict] | index   (both take --dir <folder>)");
}
