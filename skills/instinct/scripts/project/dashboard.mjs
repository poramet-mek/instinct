#!/usr/bin/env node
// One page for the operator: the questions that wait, the agents running now, the tasks in hand, what waits
// for a merge, what finished, who did the work, and how the tests ran. It reads the question queue, Orca's
// list of open agents, the task files on every local branch, the worklog, the Orca ledger and the test-run
// record, and writes one HTML file.
// Usage: dashboard.mjs [--group <g> | --project <n> | --all] [--days 7] [--lang th|en] [--out <file>] [--text | --json]
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as lib from "./lib.mjs";
import { read as readBugs } from "./bugs.mjs";
import { read as readQuestions } from "./questions.mjs";
import { collect as worklog } from "./worklog.mjs";

const US = "\x1f";
const MAX_BRANCHES = 40;
const readJsonl = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);
const lines = (s) => (s || "").split("\n").filter(Boolean);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

function parseTask(text) {
  const fm = lib.frontmatter(text) || {};
  const done = (text.match(/^\s*[-*]\s*\[[xX]\]/gm) || []).length;
  const todo = (text.match(/^\s*[-*]\s*\[ \]/gm) || []).length;
  const levels = [...text.matchAll(/^\|[^|\n]*\|\s*([SML])\s*\|/gm)].map((m) => m[1]).concat(text.match(/^\*\*Team:?\*\*:?\s*([SML])\b/m)?.[1] || []);
  return {
    status: fm.status || "unknown", ticket: fm.ticket || lib.NO_TICKET,
    goal: text.match(/^\*\*Goal:?\*\*:?\s*(.+)$/m)?.[1].trim() || text.match(/^#\s+(.+)$/m)?.[1].trim() || "",
    done, total: done + todo,
    level: ["L", "M", "S"].find((l) => levels.includes(l)) || null,
    stop: text.match(/^\*\*Stop:?\*\*:?\s*(.+)$/m)?.[1].trim() || null,
    parked: [...new Set([...text.matchAll(/parked:\s*(Q\d+)/gi)].map((m) => m[1].toUpperCase()))],
  };
}

// Two branches can hold two versions of one task file. A version built on the other one wins. When neither
// is built on the other, a branch that only touched the file in passing still shows the old status, so the
// version further along wins, and the newer one after that.
const RANK = ["open", "in progress", "blocked", "done"];
function newer(a, b, root) {
  if (lib.git(["merge-base", "--is-ancestor", b.commit, a.commit], root) !== null) return a;
  if (lib.git(["merge-base", "--is-ancestor", a.commit, b.commit], root) !== null) return b;
  const rank = RANK.indexOf(a.status) - RANK.indexOf(b.status);
  return rank > 0 || (rank === 0 && new Date(a.at) >= new Date(b.at)) ? a : b;
}

// Each task once. landed says trunk holds the version shown.
export function tasksOf(root, taskDir, trunk) {
  const heads = lines(lib.git(["for-each-ref", "--sort=-committerdate", "--format=%(refname:short)", "refs/heads"], root));
  // A merge on the forge reaches origin's trunk first. Until the local trunk is pulled, that is where the work landed.
  const remote = trunk && lib.git(["rev-parse", "--verify", "-q", `refs/remotes/origin/${trunk}`], root) !== null ? `origin/${trunk}` : null;
  const merged = new Set([trunk, remote].filter(Boolean).flatMap((t) => lines(lib.git(["branch", "--merged", t, "--format=%(refname:short)"], root))));
  const trunks = [...(trunk && heads.includes(trunk) ? [trunk] : []), ...(remote ? [remote] : [])];
  const branches = [...trunks, ...heads.filter((b) => b !== trunk && !merged.has(b)).slice(0, MAX_BRANCHES)];
  const versions = new Map(); // file -> blob -> first branch that holds it
  const onTrunk = new Map(); // file -> the blobs trunk holds, here and on origin
  for (const branch of branches) {
    // -z, because git quotes a file name outside ASCII, such as a Thai one, on a plain listing.
    for (const row of (lib.git(["ls-tree", "-r", "-z", branch, "--", taskDir], root) || "").split("\0").filter(Boolean)) {
      const [meta, file] = row.split("\t");
      if (!/\.md$/i.test(file) || /readme\.md$/i.test(file) || path.posix.dirname(file) !== taskDir.replace(/\\/g, "/").replace(/\/+$/, "")) continue;
      const blob = meta.split(" ")[2];
      if (trunks.includes(branch)) (onTrunk.get(file) || onTrunk.set(file, new Set()).get(file)).add(blob);
      const seen = versions.get(file) || versions.set(file, new Map()).get(file);
      if (!seen.has(blob)) seen.set(blob, branch);
    }
  }
  const tasks = [];
  for (const [file, seen] of versions) {
    let best = null;
    for (const [blob, branch] of seen) {
      const [commit, at] = (lib.git(["log", "-1", `--format=%H${US}%cI`, branch, "--", file], root) || "").split(US);
      if (!commit) continue;
      const version = { blob, branch, commit, at, ...parseTask(lib.git(["cat-file", "-p", blob], root) || "") };
      best = best ? newer(version, best, root) : version;
    }
    if (!best) continue;
    const { blob, commit, at, ...task } = best;
    tasks.push({ name: path.basename(file).replace(/\.md$/i, ""), file, updated: at, landed: Boolean(onTrunk.get(file)?.has(blob)), ...task });
  }
  return tasks.sort((a, b) => new Date(b.updated) - new Date(a.updated));
}

// The agents Orca has open and not finished, by worktree folder. null outside Orca; a string when Orca did not answer.
function openAgents(env) {
  if (!(env.ORCA_CLI_COMMAND || env.ORCA_TERMINAL_HANDLE)) return null;
  const args = ["worktree", "ps", "--limit", "200", "--json"];
  // INSTINCT_ORCA_STUB lets the tests stand in for the Orca CLI.
  const r = env.INSTINCT_ORCA_STUB ? spawnSync(process.execPath, [env.INSTINCT_ORCA_STUB, ...args], { env, encoding: "utf8" }) : spawnSync(env.ORCA_CLI_COMMAND || "orca", args, { env, encoding: "utf8", timeout: 30000, windowsHide: true, maxBuffer: 32 << 20 });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* reported below */ }
  if (!json?.ok) return json?.error?.message || (r.stderr || "").trim().split("\n")[0] || "Orca did not answer";
  const at = (ms) => (typeof ms === "number" ? new Date(ms).toISOString() : null);
  return (json.result?.worktrees || []).flatMap((w) => (w.agents || []).filter((a) => a.state && a.state !== "done").map((a) => ({
    dir: w.path, worktree: w.displayName || path.basename(w.path || ""), branch: (w.branch || "").replace(/^refs\/heads\//, "") || "-",
    agent: a.agentType || "agent", state: a.state, what: a.taskTitle || a.conversationName || a.displayName || "-", tool: a.toolName || null, since: at(a.stateStartedAt), seen: at(a.updatedAt) || at(w.lastActivityAt),
  })));
}
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

function seat(row) {
  if (row.kind === "worker") return `${row.agent} · ${row.model}${row.effort ? ` ${row.effort}` : ""}`;
  if (row.kind === "native") return `this harness · ${row.model}${row.effort ? ` ${row.effort}` : ""}`;
  return null;
}

export function gather(o = {}, env = process.env) {
  const days = Number(o.days ?? 7);
  if (!(days > 0)) lib.fail("--days needs a positive number");
  const now = o.now ? new Date(o.now) : new Date();
  const since = new Date(now.getTime() - days * 864e5);
  const reg = lib.readRegistry(env);
  const all = Object.entries(reg.projects).map(([name, rec]) => ({ name, group: "ungrouped", tracker: "none", mode: "ask", land: "never", ...rec }));
  const here = lib.findProject(path.resolve(o.dir || process.cwd()), env);
  const group = typeof o.group === "string" ? o.group : !o.all && typeof o.project !== "string" ? here?.group : null;
  const picked = all.filter((p) => (typeof o.project === "string" ? p.name === o.project : !group || p.group === group));
  const open = openAgents(env);
  const projects = picked.map((p) => {
    const root = (p.roots || []).find((r) => fs.existsSync(r) && lib.git(["rev-parse", "--git-dir"], r) !== null) || null;
    const out = { name: p.name, group: p.group, mode: p.mode, land: p.land, lang: p.lang || null, root, questions: readQuestions(p, env).filter((q) => !q.answer), running: [], bugs: readBugs(p, env).bugs.filter((b) => b.state !== "closed" || new Date(b.closedAt) >= since), active: [], waiting: [], team: [], tests: [], worktrees: 0 };
    out.finished = worklog({ project: p.name, from: lib.day(since), to: lib.day(now), "no-derive": true }, env).events
      .filter((e) => e.kind === "done" && new Date(e.ts) >= since).map((e) => ({ at: e.ts, task: e.task, ticket: e.ticket, text: e.text })).reverse();
    if (!root) return out;
    const r = lib.roots(root);
    out.trunk = lib.trunkOf(root, p);
    out.forge = lib.forgeOf(root, p).forge;
    const tasks = tasksOf(root, lib.docsMap(p).task, out.trunk);
    out.active = tasks.filter((t) => ["in progress", "blocked", "open"].includes(t.status) && (t.status !== "open" || !t.landed));
    out.waiting = tasks.filter((t) => t.status === "done" && !t.landed);
    const trees = lines(lib.git(["worktree", "list", "--porcelain"], root)).filter((l) => l.startsWith("worktree ")).map((l) => l.slice(9));
    out.worktrees = Math.max(0, trees.length - 1);
    if (Array.isArray(open)) out.running = open.filter((a) => a.dir && trees.some((t) => samePath(t, a.dir))).map(({ dir, ...a }) => a).sort((a, b) => String(b.since).localeCompare(String(a.since)));
    const seats = new Map();
    let fallbacks = 0;
    for (const row of readJsonl(path.join(r.common, "instinct", "orca-ledger.jsonl"))) {
      if (!(new Date(row.at) >= since)) continue;
      if (row.kind === "fallback") { fallbacks++; continue; }
      const name = seat(row);
      if (!name) continue;
      const s = seats.get(name) || seats.set(name, { seat: name, jobs: 0, levels: { S: 0, M: 0, L: 0 }, notStarted: 0 }).get(name);
      s.jobs++;
      if (row.level in s.levels) s.levels[row.level]++;
      if (row.kind === "worker" && !row.started) s.notStarted++;
    }
    out.team = [...seats.values()].sort((a, b) => b.jobs - a.jobs);
    out.fallbacks = fallbacks;
    const runs = readJsonl(path.join(r.common, "instinct", "test-runs.jsonl")).filter((x) => new Date(x.at) >= since);
    out.tests = lib.TIERS.map((tier) => {
      const mine = runs.filter((x) => x.tier === tier);
      const passes = mine.filter((x) => x.result === "pass");
      return { tier, runs: mine.length, failed: mine.length - passes.length, medianSeconds: median(passes.map((x) => x.seconds).filter((x) => typeof x === "number")), lastPass: passes.at(-1)?.at || null };
    }).filter((t) => t.runs);
    return out;
  });
  const lang = lib.LANGS.includes(o.lang) ? o.lang : here?.lang || projects.find((p) => p.lang)?.lang || "en";
  return { at: now.toISOString(), days, lang, orca: open === null ? "outside" : Array.isArray(open) ? "ok" : `error: ${open}`, scope: typeof o.project === "string" ? `project ${o.project}` : group ? `group ${group}` : "all projects", projects };
}

const WORDS = {
  en: { title: "instinct dashboard", last: (d) => `last ${d} days`, questions: "Waiting for your answer", running: "Running now", bugs: "Bug inbox", active: "In progress", waiting: "Waiting for a merge", finished: "Finished in this period", team: "Team", tests: "Tests", none: "Nothing here.",
    id: "Id", question: "Question", holds: "What waits", took: "What the run did instead", age: "Age", task: "Task", level: "Level", steps: "Steps", stop: "Stop line", moved: "Last change", branch: "Branch", seat: "Agent and model", jobs: "Jobs", by: "By level", notStarted: "Did not start", tier: "Tier", runs: "Runs", failed: "Failed", median: "Median pass", lastPass: "Last pass", when: "When", what: "What",
    blocked: "blocked", parked: "parked", nothing: "nothing waits", fallbacks: (n) => `Times a native subagent stood in for an Orca worker: ${n}`, mode: "mode", land: "land", ago: (n, u) => `${n} ${u} ago`, units: ["min", "h", "d"], answer: 'To answer, tell the lead in the chat, such as "Q2: half up".', made: "Made", noFolder: "folder not found",
    report: "Report", result: "State", where: "Where it went", tries: "Tries", states: { new: "new", working: "in hand" },
    agent: "Agent", doing: "Working on", state: "State", worktree: "Worktree", noOrca: "Shown only when the dashboard is made inside Orca.", orcaError: (m) => `Orca did not answer: ${m}`, snapshot: "A snapshot from the moment this page was made. Make the page again to refresh it." },
  th: { title: "instinct dashboard", last: (d) => `${d} วันล่าสุด`, questions: "รอคุณตอบ", running: "กำลังรันอยู่", bugs: "คิว bug", active: "งานที่กำลังทำ", waiting: "รอ merge", finished: "เสร็จในช่วงนี้", team: "ทีม", tests: "เทสต์", none: "ไม่มีรายการ",
    id: "รหัส", question: "คำถาม", holds: "ขวางอะไร", took: "ที่ทำไปก่อน", age: "อายุ", task: "งาน", level: "ระดับ", steps: "ขั้น", stop: "เงื่อนไขหยุด", moved: "ขยับล่าสุด", branch: "Branch", seat: "agent และโมเดล", jobs: "งาน", by: "ตามระดับ", notStarted: "เริ่มไม่สำเร็จ", tier: "ชุด", runs: "รัน", failed: "ไม่ผ่าน", median: "เวลากลางที่ผ่าน", lastPass: "ผ่านล่าสุด", when: "เมื่อ", what: "อะไร",
    blocked: "ติดขัด", parked: "จดคำถามไว้", nothing: "ไม่ขวาง", fallbacks: (n) => `จำนวนครั้งที่ subagent ในตัวทำแทน worker ของ Orca: ${n}`, mode: "mode", land: "land", ago: (n, u) => `${n} ${u}ก่อน`, units: ["นาที", "ชม.", "วัน"], answer: 'ตอบได้โดยบอก lead ในแชต เช่น "Q2: ปัดขึ้น"', made: "สร้างเมื่อ", noFolder: "หาโฟลเดอร์ไม่เจอ",
    report: "รายงาน", result: "สถานะ", where: "ผลอยู่ที่", tries: "ครั้งที่ลอง", states: { new: "ใหม่", working: "กำลังแก้" },
    agent: "Agent", doing: "กำลังทำ", state: "สถานะ", worktree: "Worktree", noOrca: "แสดงเฉพาะเมื่อสร้าง dashboard จากใน Orca", orcaError: (m) => `Orca ไม่ตอบ: ${m}`, snapshot: "เป็นภาพ ณ เวลาที่สร้างหน้านี้ สร้างหน้าใหม่เพื่อดูค่าล่าสุด" },
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function age(iso, now, w) {
  const min = Math.max(0, Math.round((new Date(now) - new Date(iso)) / 60000));
  return min < 60 ? w.ago(min, w.units[0]) : min < 48 * 60 ? w.ago(Math.round(min / 60), w.units[1]) : w.ago(Math.round(min / 1440), w.units[2]);
}
const secs = (s) => (s == null ? "-" : s < 90 ? `${Math.round(s * 10) / 10}s` : `${Math.round(s / 6) / 10}m`);

// Rows the text and the HTML both print, so the two never disagree.
function sections(data) {
  const w = WORDS[data.lang], many = data.projects.length > 1, tag = (p) => (many ? `${p.name} · ` : "");
  const each = (pick) => data.projects.flatMap((p) => pick(p).map((x) => [p, x]));
  return [
    { key: "questions", head: [w.id, w.question, w.holds, w.took, w.age], rows: each((p) => p.questions).map(([p, q]) => [q.id, { main: q.text, sub: `${tag(p)}${q.task || ""}${q.ticket && q.ticket !== lib.NO_TICKET ? ` · ${q.ticket}` : ""}${q.context ? ` · ${q.context}` : ""}${q.choices?.length ? ` · ${q.choices.join(" | ")}` : ""}` }, q.blocks || w.nothing, q.default ? `${q.default} (undo: ${q.undo})` : "-", age(q.at, data.at, w)]), foot: w.answer },
    { key: "running", head: [w.agent, w.doing, w.worktree, w.state, w.moved], rows: each((p) => p.running || []).map(([p, a]) => [a.agent, { main: a.what, sub: `${tag(p)}${a.branch}${a.tool ? ` · ${a.tool}` : ""}`, flag: a.state === "working" ? null : a.state }, a.worktree, a.since ? `${a.state} ${age(a.since, data.at, w)}` : a.state, a.seen ? age(a.seen, data.at, w) : "-"]), foot: w.snapshot, empty: data.orca === "outside" ? w.noOrca : data.orca && data.orca !== "ok" ? w.orcaError(data.orca.replace(/^error: /, "")) : null },
    { key: "active", head: [w.task, w.level, w.steps, w.stop, w.branch, w.moved], rows: each((p) => p.active).map(([p, t]) => [{ main: t.name, sub: `${tag(p)}${t.ticket} · ${t.goal}`, flag: t.status === "blocked" ? w.blocked : t.parked.length ? `${w.parked} ${t.parked.join(", ")}` : null }, t.level || "-", { done: t.done, total: t.total }, t.stop || "-", t.branch, age(t.updated, data.at, w)]) },
    { key: "waiting", head: [w.task, w.level, w.branch, w.moved], rows: each((p) => p.waiting).map(([p, t]) => [{ main: t.name, sub: `${tag(p)}${t.ticket} · ${t.goal}` }, t.level || "-", `${t.branch} → ${p.trunk || "trunk"}`, age(t.updated, data.at, w)]) },
    { key: "bugs", head: [w.id, w.report, w.result, w.where, w.tries, w.age], rows: each((p) => p.bugs || []).map(([p, b]) => [b.id, { main: b.text, sub: `${tag(p)}${b.ticket && b.ticket !== lib.NO_TICKET ? `${b.ticket} · ` : ""}${b.source || ""}`, flag: b.state === "working" ? w.states.working : null }, b.state === "closed" ? b.result : w.states[b.state], b.pr || (b.branch ? `branch ${b.branch}` : b.question || b.note || "-"), b.tries, age(b.closedAt || b.takenAt || b.at, data.at, w)]) },
    { key: "finished", head: [w.when, w.task, w.what], rows: each((p) => p.finished).map(([p, e]) => [lib.day(new Date(e.at)), `${tag(p)}${e.task || "-"}${e.ticket && e.ticket !== lib.NO_TICKET ? ` (${e.ticket})` : ""}`, e.text]) },
    { key: "team", head: [w.seat, w.jobs, w.by, w.notStarted], rows: each((p) => p.team).map(([p, s]) => [`${tag(p)}${s.seat}`, s.jobs, ["S", "M", "L"].filter((l) => s.levels[l]).map((l) => `${l} ${s.levels[l]}`).join(", ") || "-", s.notStarted]), foot: (() => { const n = data.projects.reduce((a, p) => a + (p.fallbacks || 0), 0); return n ? w.fallbacks(n) : null; })() },
    { key: "tests", head: [w.tier, w.runs, w.failed, w.median, w.lastPass], rows: each((p) => p.tests).map(([p, t]) => [`${tag(p)}${t.tier}`, t.runs, t.failed, secs(t.medianSeconds), t.lastPass ? age(t.lastPass, data.at, w) : "-"]) },
  ];
}
const flat = (cell) => (cell && typeof cell === "object" ? ("total" in cell ? `${cell.done}/${cell.total}` : `${cell.main}${cell.flag ? ` [${cell.flag}]` : ""}${cell.sub ? ` (${cell.sub})` : ""}`) : String(cell));

export function text(data) {
  const w = WORDS[data.lang];
  const out = [`${w.title}: ${data.scope}, ${w.last(data.days)}`, data.projects.map((p) => `${p.name} (${w.mode} ${p.mode}, ${w.land} ${p.land}${p.root ? "" : ", folder not found"})`).join("; ") || "no recorded project"];
  for (const s of sections(data)) {
    out.push("", `${w[s.key]}: ${s.rows.length}`);
    for (const row of s.rows) out.push(`- ${row.map(flat).join(" | ")}`);
    if (s.foot && s.rows.length) out.push(s.foot);
    if (s.empty && !s.rows.length) out.push(s.empty);
  }
  return out.join("\n");
}

export function html(data) {
  const w = WORDS[data.lang];
  const parts = sections(data);
  const count = (key) => parts.find((s) => s.key === key).rows.length;
  const cell = (c) => {
    if (c && typeof c === "object" && "total" in c) return `<td class="n">${c.done} / ${c.total}<div class="bar"><i style="width:${c.total ? Math.round((c.done / c.total) * 100) : 0}%"></i></div></td>`;
    if (c && typeof c === "object") return `<td><div class="q">${esc(c.main)}${c.flag ? ` <span class="tag wait">${esc(c.flag)}</span>` : ""}</div><div class="sub">${esc(c.sub)}</div></td>`;
    return `<td${typeof c === "number" || /^[QB]\d+$/.test(String(c)) ? ' class="n"' : ""}>${esc(c)}</td>`;
  };
  const table = (s) => `<h2>${esc(w[s.key])}</h2>${s.rows.length ? `<table><tr>${s.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${s.rows.map((r) => `<tr>${r.map(cell).join("")}</tr>`).join("")}</table>${s.foot ? `<div class="sub foot">${esc(s.foot)}</div>` : ""}` : `<div class="sub">${esc(s.empty || w.none)}</div>`}`;
  return `<!doctype html>
<html lang="${data.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(w.title)}</title>
<style>
:root{color-scheme:light dark;--d-bg:#fff;--d-fg:#171717;--d-dim:#6b7280;--d-line:#e5e7eb;--d-soft:#f3f4f6;--d-hi:#2563eb;--d-warn:#dc2626}
@media (prefers-color-scheme:dark){:root{--d-bg:#16181d;--d-fg:#e8e8e8;--d-dim:#9aa1ad;--d-line:#2c3038;--d-soft:#23262d;--d-hi:#7aa7ff;--d-warn:#ff7b72}}
body{margin:0;padding:24px;background:var(--background,var(--d-bg));color:var(--foreground,var(--d-fg));font-family:var(--font-sans,system-ui,"Segoe UI","Leelawadee UI",sans-serif);font-size:14px;line-height:1.5}
main{max-width:1100px;margin:0 auto}
h1{font-size:18px;margin:0 0 2px}h2{font-size:14px;margin:26px 0 8px;font-weight:600}
.sub{color:var(--muted-foreground,var(--d-dim));font-size:12.5px}.foot{margin-top:6px}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:14px}
.tile{border:1px solid var(--border,var(--d-line));border-radius:var(--radius,8px);padding:12px 14px}
.tile b{display:block;font-size:24px;font-weight:600;line-height:1.2}.tile.first{border-color:var(--primary,var(--d-hi))}
table{width:100%;border-collapse:collapse}
th{text-align:left;font-weight:500;color:var(--muted-foreground,var(--d-dim));font-size:12px;padding:6px 10px 6px 0;border-bottom:1px solid var(--border,var(--d-line))}
td{padding:9px 10px 9px 0;border-bottom:1px solid var(--border,var(--d-line));vertical-align:top;overflow-wrap:anywhere}
td.n{font-variant-numeric:tabular-nums;white-space:nowrap}.q{font-weight:500}
.tag{display:inline-block;border:1px solid var(--border,var(--d-line));border-radius:999px;padding:0 8px;font-size:11.5px;font-weight:400;white-space:nowrap}
.tag.wait{border-color:var(--destructive,var(--d-warn));color:var(--destructive,var(--d-warn))}
.bar{height:6px;border-radius:3px;background:var(--muted,var(--d-soft));overflow:hidden;min-width:90px;margin-top:6px}.bar i{display:block;height:100%;background:var(--primary,var(--d-hi))}
@media (max-width:720px){.tiles{grid-template-columns:repeat(2,1fr)}body{padding:14px}}
</style></head><body><main>
<h1>${esc(w.title)}</h1>
<div class="sub">${esc(data.scope)} · ${esc(w.last(data.days))} · ${esc(w.made)} ${esc(`${lib.day(new Date(data.at))} ${new Date(data.at).toTimeString().slice(0, 5)}`)}</div>
<div class="sub">${data.projects.map((p) => `${esc(p.name)} <span class="tag">${esc(w.mode)} ${esc(p.mode)}</span> <span class="tag">${esc(w.land)} ${esc(p.land)}</span>${p.root ? "" : ` <span class="tag wait">${esc(w.noFolder)}</span>`}`).join(" &nbsp; ")}</div>
<div class="tiles">${(data.orca === "ok" ? ["questions", "running", "active", "waiting"] : ["questions", "active", "waiting", "finished"]).map((k, i) => `<div class="tile${i === 0 && count(k) ? " first" : ""}"><b>${count(k)}</b>${esc(w[k])}</div>`).join("")}</div>
${parts.map(table).join("\n")}
</main></body></html>
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = lib.parseArgs(process.argv.slice(2));
  const data = gather(o);
  if (o.json) console.log(JSON.stringify(data, null, 2));
  else if (o.text) console.log(text(data));
  else {
    const file = path.resolve(typeof o.out === "string" ? o.out : path.join(lib.homeDir(), "dashboard.html"));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html(data));
    const n = (k) => data.projects.reduce((a, p) => a + p[k].length, 0);
    console.log(`dashboard: ${file}`);
    console.log(`${n("questions")} waiting for an answer, ${data.orca === "ok" ? `${n("running")} agents running now, ` : ""}${n("active")} in progress, ${n("waiting")} waiting for a merge, ${n("finished")} finished in ${data.days} days`);
  }
}
