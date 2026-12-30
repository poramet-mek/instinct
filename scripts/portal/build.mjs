#!/usr/bin/env node
// Build docs/guide/portal.html, one offline page in Thai, from the guide and the short texts in skills.json and playbooks.json.
// Usage: node scripts/portal/build.mjs [--check]
// --check writes nothing and exits 1 when the page is older than what it is made from.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const read = (...p) => fs.readFileSync(path.join(...p), "utf8").replace(/\r\n/g, "\n");
const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const plain = (s) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/`|\*\*/g, "").trim();

export const sections = {
  "01": "เริ่มใช้และตั้งค่า", "02": "ทำความเข้าใจ", "03": "ออกแบบและวางแผน", "04": "สร้างและตรวจงาน",
  "05": "เขียนและบันทึก", "06": "เรียนรู้จากงาน", "07": "กฎประจำทีม",
};
const pages = { "quick-start.md": ["start", "เริ่มต้นใช้งาน"], "setup.md": ["setup", "ติดตั้งและตั้งค่า"] };
const cases = [["general", "ระบบทั่วไป"], ["game", "เกม"], ["backoffice", "ระบบหลังบ้าน"]];

// A link of a guide page, as the portal has to write it: to its own page, or to the file beside it.
// `from` is the folder of that page in the guide.
function href(target, guide, from) {
  if (/^https?:/.test(target)) return target;
  const [to, anchor] = target.split("#"), file = to && path.posix.join(from, to);
  if (pages[file]) return `#/${pages[file][0]}`;
  if (file === "usage.md" && !anchor) return "#/flow";
  if (file === "playbooks/README.md") return "#/playbooks";
  if (/^skills\/0\d.*\.md$/.test(file) && anchor) return `#/s/${anchor}`;
  // The heading of a playbook is its name and a Thai title, so its anchor starts with the name.
  if (/^playbooks\/0\d.*\.md$/.test(file) && /^[a-z]/.test(anchor || "")) return `#/p/${/^[a-z-]*[a-z]/.exec(anchor)[0]}`;
  if (!file || !fs.existsSync(path.join(guide, file))) throw new Error(`the guide links to ${target}, which is not there`);
  // An installed copy has docs/ in another place than skills/, so a link out of docs/ would be broken there.
  return file.startsWith("../../") ? "" : file + (anchor ? `#${anchor}` : "");
}

function inline(text, guide, from) {
  return text.split(/(`[^`]+`)/).map((part) => /^`.+`$/.test(part) ? `<code>${escape(part.slice(1, -1))}</code>`
    : escape(part).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")).join("")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, target) => { const to = href(target, guide, from); return to ? `<a href="${to}">${label}</a>` : label; });
}

// The Markdown that the guide pages use: headings, paragraphs, tables, code, and lists with blocks inside their items.
export function markdown(source, guide, from = "") {
  const lines = source.replace(/\r\n/g, "\n").split("\n"), out = [], text = (s) => inline(s, guide, from);
  const indent = (l) => /^ */.exec(l)[0].length;
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    let m;
    if (!line.trim()) i++;
    else if (line.startsWith("```")) {
      const end = lines.indexOf("```", i + 1);
      if (end < 0) throw new Error(`a code block has no end: ${lines[i + 1]}`);
      out.push(`<div class="code"><pre>${escape(lines.slice(i + 1, end).join("\n"))}</pre><button class="copy" data-copy>คัดลอก</button></div>`);
      i = end + 1;
    } else if ((m = /^(#{1,4}) (.*)/.exec(line))) { out.push(`<h${m[1].length}>${text(m[2])}</h${m[1].length}>`); i++; }
    else if (line.startsWith("|")) {
      const rows = [];
      for (; lines[i]?.startsWith("|"); i++) rows.push(lines[i].trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => text(c.replace(/\\\|/g, "|").trim())));
      const cells = (tag, row) => `<tr>${row.map((c) => `<${tag}>${c}</${tag}>`).join("")}</tr>`;
      out.push(`<div class="table"><table>${cells("th", rows[0])}${rows.slice(2).map((r) => cells("td", r)).join("")}</table></div>`);
    } else if ((m = /^(\d+\.|-) /.exec(line))) {
      const tag = m[1] === "-" ? "ul" : "ol", marker = tag === "ul" ? /^- / : /^\d+\. /, items = [];
      while (i < lines.length && marker.test(lines[i])) {
        const width = marker.exec(lines[i])[0].length, first = lines[i++].slice(width), rest = [];
        // What belongs to the item is indented. A blank line belongs to it only when more of the item follows.
        while (i < lines.length && (indent(lines[i]) >= 2 || (!lines[i].trim() && indent(lines[i + 1] || "") >= 2))) rest.push(lines[i++].slice(Math.min(width, 3)));
        items.push(`<li>${text(first)}${rest.length ? markdown(rest.join("\n"), guide, from) : ""}</li>`);
        if (!lines[i]?.trim() && marker.test(lines[i + 1] || "")) i++;
      }
      out.push(`<${tag}>${items.join("")}</${tag}>`);
    } else {
      const words = [];
      while (i < lines.length && lines[i].trim() && !/^(```|#{1,4} |\||- |\d+\. )/.test(lines[i])) words.push(lines[i++]);
      out.push(`<p>${text(words.join(" "))}</p>`);
    }
  }
  return out.join("\n");
}

// Every skill of the guide's skill pages, with the fields the portal shows from there.
function guideSkills(guide) {
  const found = [];
  for (const file of fs.readdirSync(path.join(guide, "skills")).filter((f) => /^0\d-.*\.md$/.test(f)).sort()) {
    for (const part of read(guide, "skills", file).split(/^(?=#{2,3} )/m)) {
      const name = /^#{2,3} \/([\w-]+)\s*$/m.exec(part)?.[1];
      if (!name) continue;
      const field = (label) => new RegExp(`^- \\*\\*${label}:\\*\\*[ \\t]*(.*(?:\\n {2,}.*)*)`, "m").exec(part)?.[1] || "";
      const steps = field("ทำอะไร").split("\n").map((l) => plain(l.replace(/^\s*(\d+\.|-) /, ""))).filter(Boolean);
      found.push({ name, section: file.slice(0, 2), steps, when: plain(field("ใช้เมื่อ")), say: plain(field("พิมพ์กลางงาน")) });
    }
  }
  return found;
}

// Every playbook of the guide, with its full steps and the skills it calls.
function guidePlaybooks(guide) {
  const found = [];
  for (const file of fs.readdirSync(path.join(guide, "playbooks")).filter((f) => /^0\d-.*\.md$/.test(f)).sort()) {
    for (const part of read(guide, "playbooks", file).split(/^(?=## )/m)) {
      const name = /^## ([a-z-]+) \(/.exec(part)?.[1];
      if (!name) continue;
      const [, steps, calls] = /^\*\*ขั้นตอนโดยย่อ:\*\*\n([\s\S]*?)^\*\*skill ที่เรียกใช้:\*\*(.*)/m.exec(part) || [];
      if (!steps) throw new Error(`${name} in docs/guide/playbooks/${file} has no steps or no line of skills`);
      found.push({ name, group: file.slice(0, 2), steps: markdown(steps, guide, "playbooks"), calls: [...calls.matchAll(/`([\w-]+)`/g)].map((m) => m[1]) });
    }
  }
  return found;
}

function collectPlaybooks(root, texts, skills, wrong) {
  const isSkill = new Set(skills.filter((s) => s && s.section !== "07").map((s) => s.name));
  const playbooks = guidePlaybooks(path.join(root, "docs/guide")).map(({ calls, ...found }) => {
    const own = texts.playbooks[found.name];
    if (!own) wrong.push(`playbook ${found.name} is in the guide and has no text in scripts/portal/playbooks.json`);
    for (const key of ["title", "summary", "when", "flow", "get", "prompt", "search"]) if (own && !own[key]?.length) wrong.push(`playbook ${found.name} has no ${key}`);
    return { ...found, ...own, skills: [...new Set(calls)].filter((n) => isSkill.has(n)) };
  });
  const listed = new Set(playbooks.map((p) => p.name));
  for (const name of Object.keys(texts.playbooks)) if (!listed.has(name)) wrong.push(`playbook ${name} has a text and is not in docs/guide/playbooks`);
  for (const file of fs.readdirSync(path.join(root, "skills/instinct/playbooks"))) if (!listed.has(file.replace(/\.md$/, ""))) wrong.push(`skills/instinct/playbooks/${file} is not in docs/guide/playbooks`);
  for (const p of playbooks) if (!texts.groups[p.group]) wrong.push(`playbook group ${p.group} has no name`);
  for (const chain of texts.flow.chains) for (const step of [...chain.path, ...chain.then]) {
    const [kind, name] = step.split("/");
    if (!(kind === "p" ? listed : isSkill).has(name)) wrong.push(`"${chain.title}" points to ${step}, which is not there`);
  }
  return playbooks;
}

export function collect(root = repo, texts = JSON.parse(read(here, "skills.json")), work = JSON.parse(read(here, "playbooks.json"))) {
  const guide = path.join(root, "docs/guide"), wrong = [];
  const skills = guideSkills(guide).map(({ name, section, steps, when, say }) => {
    const own = texts[name], rule = name.startsWith("principle-");
    if (!own) { wrong.push(`${name} is in the guide and has no text in scripts/portal/skills.json`); return null; }
    const skill = { name, section, ...own, when: own.when || when, prompt: own.prompt || say, steps };
    for (const key of rule ? ["title", "summary", "when", "prompt"] : ["title", "summary", "when", "get", "prompt", "search"]) if (!skill[key]) wrong.push(`${name} has no ${key}`);
    if (!rule && !texts[own.see?.skill]) wrong.push(`${name} points to a skill that is not there: ${own.see?.skill}`);
    return skill;
  });
  const listed = new Set(skills.filter(Boolean).map((s) => s.name));
  for (const name of Object.keys(texts)) if (!listed.has(name)) wrong.push(`${name} has a text and is not in docs/guide/skills`);
  for (const dir of fs.readdirSync(path.join(root, "skills"))) if (fs.existsSync(path.join(root, "skills", dir, "SKILL.md")) && !listed.has(dir)) wrong.push(`skills/${dir} is not in docs/guide/skills`);
  const playbooks = collectPlaybooks(root, work, skills, wrong);
  if (wrong.length) throw new Error(wrong.join("\n"));

  const examples = cases.map(([id, label]) => {
    const source = read(guide, `case-${id}.md`);
    const title = /^# .*? · (.*)$/m.exec(source)?.[1], prompt = /^## ข้อความสำหรับเริ่มงาน\n+```\w*\n([\s\S]*?)\n```/m.exec(source)?.[1];
    if (!title || !prompt) throw new Error(`case-${id}.md has no title or no starting prompt`);
    return { id, label, title, prompt, file: `case-${id}.md` };
  });
  // The title is on the page already, and the line of links under it is the portal's own menu.
  const articles = Object.fromEntries(Object.entries(pages).map(([file, [id, title]]) => [id, { title, html: markdown(read(guide, file).replace(/^# .*\n+(\[.*\n)?/, ""), guide) }]));
  return { sections, skills, examples, articles, flow: work.flow, groups: work.groups, playbooks };
}

export function build(data = collect()) {
  const fill = { fonts: read(here, "fonts.css").trim(), data: JSON.stringify(data).replace(/</g, "\\u003c") };
  return read(here, "template.html").replace(/\/\*(fonts|data)\*\//g, (_, key) => fill[key]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), file = path.join(repo, "docs/guide/portal.html");
  try {
    if (args.some((a) => a !== "--check")) throw new Error("usage: node scripts/portal/build.mjs [--check]");
    const html = build();
    if (!args.length) { fs.writeFileSync(file, html); console.log(`wrote docs/guide/portal.html, ${Math.round(Buffer.byteLength(html) / 1024)} KB`); }
    else if (!fs.existsSync(file) || read(file) !== html) throw new Error("docs/guide/portal.html is out of date. Run: node scripts/portal/build.mjs");
    else console.log("docs/guide/portal.html is up to date");
  } catch (err) { console.error(err.message); process.exitCode = 1; }
}
