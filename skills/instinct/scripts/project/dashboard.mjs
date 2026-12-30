#!/usr/bin/env node
// One page for the operator: the questions that wait, the agents running now, the tasks in hand, what waits
// for a merge, what finished, who did the work, and how the tests ran. It reads the question queue, Orca's
// list of open agents, the task files on every local branch, the worklog, the Orca ledger and the test-run
// record, and writes one HTML file. With "serve" it keeps a page open on this machine instead: that page shows
// the present state on every load and saves the answer the operator types under a question.
// Usage: dashboard.mjs [--group <g> | --project <n> | --all] [--days 7] [--lang th|en] [--out <file>] [--text | --json]
//        dashboard.mjs evidence [the same scope] [--out <file> | --json]   what each piece of work has to show for itself
//        dashboard.mjs serve [--port 4747] [--open] [--hours 12] [the same scope flags]
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import * as lib from "./lib.mjs";
import { read as readBugs } from "./bugs.mjs";
import { collect as evidence, html as evidencePage } from "./evidence-page.mjs";
import { proven } from "./metrics.mjs";
import { isRed } from "./policy.mjs";
import { giveAnswer, read as readQuestions } from "./questions.mjs";
import { readLog, runsFile } from "./run-log.mjs";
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
    const { blob, at, ...task } = best;
    tasks.push({ name: path.basename(file).replace(/\.md$/i, ""), file, updated: at, landed: Boolean(onTrunk.get(file)?.has(blob)), ...task });
  }
  return tasks.sort((a, b) => new Date(b.updated) - new Date(a.updated));
}

// When a task was coded and when it was tested. Coding runs from the commit that added the task file to the
// last commit that changed anything outside the task folder. Testing is the recorded test runs of the task, or
// of its branch when a run named no task. A squash merge leaves one commit where the branch had many, so the
// window each test run noted while the branch lived stands in for it then.
export function timesOf(root, task, taskDir, trunks, runs) {
  const iso = (d) => (d || d === 0 ? new Date(d).toISOString() : null);
  const pick = (xs, f) => { const s = xs.filter(Boolean).sort(); return s.length ? f(s) : null; };
  const min = (...xs) => pick(xs, (s) => s[0]), max = (...xs) => pick(xs, (s) => s.at(-1));
  const onTrunk = task.landed || trunks.includes(task.branch);
  const tip = onTrunk ? task.commit : task.branch;
  const [first, created] = lines(lib.git(["log", "--diff-filter=A", `--format=%H${US}%aI`, tip, "--", task.file], root)).at(-1)?.split(US) || [];
  // Not what trunk holds: a branch that merged trunk in would count other people's commits as its own.
  const code = first ? lines(lib.git(["log", "--no-merges", "--format=%aI", tip, "--not", `${first}^@`, ...(onTrunk ? [] : trunks), "--", ".", `:(exclude)${taskDir}`], root)).map(iso).sort() : [];
  const mine = runs.filter((x) => (x.task ? x.task === task.name : Boolean(x.branch) && x.branch === task.branch && !trunks.includes(x.branch)));
  const noted = mine.map((x) => x.work).filter(Boolean);
  const squashed = onTrunk && code.length <= 1 && noted.length > 0;
  const coding = {
    start: min(iso(created), code[0], ...noted.flatMap((n) => [n.opened, n.first])),
    end: (squashed ? null : code.at(-1)) || max(...noted.map((n) => n.last)),
    commits: squashed || !code.length ? Math.max(0, ...noted.map((n) => n.commits || 0)) : code.length,
  };
  const list = mine.filter((x) => x.at).map((x) => {
    const seconds = typeof x.seconds === "number" ? x.seconds : null;
    return { start: iso(x.started) || iso(new Date(x.at).getTime() - (seconds || 0) * 1000), end: iso(x.at), tier: x.tier, result: x.result, seconds };
  }).sort((a, b) => a.end.localeCompare(b.end));
  const testing = list.length ? { start: min(...list.map((x) => x.start)), end: list.at(-1).end, runs: list.length, failed: list.filter(isRed).length, seconds: Math.round(list.reduce((a, x) => a + (x.seconds || 0), 0) * 10) / 10, last: list.at(-1).result, list: list.slice(-60) } : null;
  return { coding, testing, finished: task.status === "done" ? iso(task.updated) : null };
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
    const asked = readQuestions(p, env);
    const out = { name: p.name, group: p.group, mode: p.mode, land: p.land, lang: p.lang || null, root, questions: asked.filter((q) => !q.answer), answered: asked.filter((q) => q.answer && !q.answer.applied), running: [], bugs: readBugs(p, env).bugs.filter((b) => b.state !== "closed" || new Date(b.closedAt) >= since), active: [], waiting: [], times: [], team: [], tests: [], worktrees: 0 };
    out.finished = worklog({ project: p.name, from: lib.day(since), to: lib.day(now), "no-derive": true }, env).events
      .filter((e) => e.kind === "done" && new Date(e.ts) >= since).map((e) => ({ at: e.ts, task: e.task, ticket: e.ticket, text: e.text })).reverse();
    if (!root) return out;
    const r = lib.roots(root);
    out.trunk = lib.trunkOf(root, p);
    out.forge = lib.forgeOf(root, p).forge;
    const taskDir = lib.docsMap(p).task;
    const tasks = tasksOf(root, taskDir, out.trunk);
    out.active = tasks.filter((t) => ["in progress", "blocked", "open"].includes(t.status) && (t.status !== "open" || !t.landed));
    out.waiting = tasks.filter((t) => t.status === "done" && !t.landed);
    const { rows: allRuns, damage } = readLog(runsFile(r.common));
    out.lostRuns = damage.length;
    const trunks = [out.trunk, out.trunk && `origin/${out.trunk}`].filter((t) => t && lib.git(["rev-parse", "--verify", "-q", t], root) !== null);
    out.times = [...out.active, ...out.waiting, ...tasks.filter((t) => t.status === "done" && t.landed && new Date(t.updated) >= since)]
      .map((t) => ({ name: t.name, ticket: t.ticket, status: t.status, landed: t.landed, branch: t.branch, ...timesOf(root, t, taskDir, trunks, allRuns) }))
      .sort((a, b) => String(b.coding.start).localeCompare(String(a.coding.start)));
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
    const runs = allRuns.filter((x) => new Date(x.at) >= since);
    out.tests = lib.TIERS.map((tier) => {
      const mine = runs.filter((x) => x.tier === tier);
      const passes = mine.filter((x) => x.result === "pass");
      return { tier, runs: mine.length, failed: mine.filter(isRed).length, medianSeconds: median(passes.map((x) => x.seconds).filter((x) => typeof x === "number")), lastPass: passes.at(-1)?.at || null };
    }).filter((t) => t.runs);
    return out;
  });
  const lang = lib.LANGS.includes(o.lang) ? o.lang : here?.lang || projects.find((p) => p.lang)?.lang || "en";
  return { at: now.toISOString(), days, lang, orca: open === null ? "outside" : Array.isArray(open) ? "ok" : `error: ${open}`, scope: typeof o.project === "string" ? `project ${o.project}` : group ? `group ${group}` : "all projects", projects };
}

const WORDS = {
  en: { title: "instinct dashboard", evidence: "Evidence of the work, installs and numbers", last: (d) => `last ${d} days`, questions: "Waiting for your answer", running: "Running now", bugs: "Bug inbox", active: "In progress", waiting: "Waiting for a merge", finished: "Finished in this period", team: "Team", tests: "Tests", none: "Nothing here.",
    id: "Id", question: "Question", holds: "What waits", took: "What the run did instead", age: "Age", task: "Task", level: "Level", steps: "Steps", stop: "Stop line", moved: "Last change", branch: "Branch", seat: "Agent and model", jobs: "Jobs", by: "By level", notStarted: "Did not start", tier: "Tier", runs: "Runs", failed: "Failed", median: "Median pass", lastPass: "Last pass", when: "When", what: "What",
    blocked: "blocked", parked: "parked", nothing: "nothing waits", fallbacks: (n) => `Times a native subagent stood in for an Orca worker: ${n}`, mode: "mode", land: "land", ago: (n, u) => `${n} ${u} ago`, units: ["min", "h", "d"], answer: 'To answer, tell the lead in the chat, such as "Q2: half up".', made: "Made", noFolder: "folder not found",
    report: "Report", result: "State", where: "Where it went", tries: "Tries", states: { new: "new", working: "in hand" },
    agent: "Agent", doing: "Working on", state: "State", worktree: "Worktree", noOrca: "Shown only when the dashboard is made inside Orca.", orcaError: (m) => `Orca did not answer: ${m}`, snapshot: "A snapshot from the moment this page was made. Make the page again to refresh it.",
    times: "When each task was coded and tested", coding: "Coding", testing: "Testing", finishedAt: "Finished", lane: "Timeline", notDone: "not finished", noRuns: "no recorded test run", noCode: "no code commit yet", runsWord: (n) => `${n} run${n === 1 ? "" : "s"}`, failedRuns: (n) => `${n} failed`, inTests: (s) => `${s} spent in tests`, commits: (n) => `${n} commit${n === 1 ? "" : "s"}`, statuses: { "in progress": "in progress", blocked: "blocked", open: "not started" },
    lostRuns: (n) => `${n} results in the record of the tests cannot be read and are not counted.`, timesFoot: "Coding: from the commit that added the task file to the last commit that changed code. Testing: the runs made through test-runs.mjs, first start to last end. Both are clock time, breaks included. Timeline: top bar coding, bottom marks test runs (red failed).",
    answered: "Answered here, waiting for an agent to act", waitsOn: "waits for this answer", answerCol: "Answer", context: "Why it came up", recommend: "The run would pick", wentOn: "The run went on with", undo: "undo", typeAnswer: "Type your answer", save: "Save answer", copy: "Copy answer", empty: "Type an answer first.", failed2: "Not saved:",
    saved: "Saved. No agent is woken: the next session in this project acts on it, or tell the lead to go on.", copied: "Copied. Paste it in the chat with the lead.", select: "Could not copy. The line is selected: copy it and paste it in the chat with the lead.",
    answerStatic: "This page is a file and cannot save. Type the answer, press Copy, and paste it in the chat with the lead. To save from the page itself, open it with: dashboard.mjs serve", answerLive: "An answer is saved to the question queue at once and cannot be changed after. No agent is woken by it: the next session in the project reads it." },
  th: { title: "instinct dashboard", evidence: "หลักฐานของงาน การติดตั้ง และตัวเลข", last: (d) => `${d} วันล่าสุด`, questions: "รอคุณตอบ", running: "กำลังรันอยู่", bugs: "คิว bug", active: "งานที่กำลังทำ", waiting: "รอ merge", finished: "เสร็จในช่วงนี้", team: "ทีม", tests: "เทสต์", none: "ไม่มีรายการ",
    id: "รหัส", question: "คำถาม", holds: "ขวางอะไร", took: "ที่ทำไปก่อน", age: "อายุ", task: "งาน", level: "ระดับ", steps: "ขั้น", stop: "เงื่อนไขหยุด", moved: "ขยับล่าสุด", branch: "Branch", seat: "agent และโมเดล", jobs: "งาน", by: "ตามระดับ", notStarted: "เริ่มไม่สำเร็จ", tier: "ชุด", runs: "รัน", failed: "ไม่ผ่าน", median: "เวลากลางที่ผ่าน", lastPass: "ผ่านล่าสุด", when: "เมื่อ", what: "อะไร",
    blocked: "ติดขัด", parked: "จดคำถามไว้", nothing: "ไม่ขวาง", fallbacks: (n) => `จำนวนครั้งที่ subagent ในตัวทำแทน worker ของ Orca: ${n}`, mode: "mode", land: "land", ago: (n, u) => `${n} ${u}ก่อน`, units: ["นาที", "ชม.", "วัน"], answer: 'ตอบได้โดยบอก lead ในแชต เช่น "Q2: ปัดขึ้น"', made: "สร้างเมื่อ", noFolder: "หาโฟลเดอร์ไม่เจอ",
    report: "รายงาน", result: "สถานะ", where: "ผลอยู่ที่", tries: "ครั้งที่ลอง", states: { new: "ใหม่", working: "กำลังแก้" },
    agent: "Agent", doing: "กำลังทำ", state: "สถานะ", worktree: "Worktree", noOrca: "แสดงเฉพาะเมื่อสร้าง dashboard จากใน Orca", orcaError: (m) => `Orca ไม่ตอบ: ${m}`, snapshot: "เป็นภาพ ณ เวลาที่สร้างหน้านี้ สร้างหน้าใหม่เพื่อดูค่าล่าสุด",
    times: "เวลาเริ่มและจบของแต่ละงาน", coding: "Coding", testing: "Testing", finishedAt: "จบงาน", lane: "เส้นเวลา", notDone: "ยังไม่จบ", noRuns: "ยังไม่มีการรันเทสต์ที่บันทึกไว้", noCode: "ยังไม่มี commit โค้ด", runsWord: (n) => `รัน ${n} ครั้ง`, failedRuns: (n) => `ไม่ผ่าน ${n}`, inTests: (s) => `เวลารันรวม ${s}`, commits: (n) => `${n} commit`, statuses: { "in progress": "กำลังทำ", blocked: "ติดขัด", open: "ยังไม่เริ่ม" },
    lostRuns: (n) => `บันทึก test มี ${n} ผลที่อ่านไม่ได้ จึงไม่ได้นับ`, timesFoot: "Coding นับจาก commit ที่สร้างไฟล์งาน ถึง commit สุดท้ายที่แก้โค้ด Testing นับจากการรันผ่าน test-runs.mjs ตั้งแต่เริ่มรันครั้งแรกถึงจบครั้งสุดท้าย ทั้งสองเป็นเวลาตามนาฬิกา รวมช่วงพักด้วย เส้นเวลา: แถบบนคือ coding แถบล่างคือการรันเทสต์ (สีแดงคือไม่ผ่าน)",
    answered: "ตอบจากหน้านี้แล้ว รอ agent นำไปใช้", waitsOn: "รอคำตอบนี้อยู่", answerCol: "คำตอบ", context: "ที่มาของคำถาม", recommend: "ถ้าให้ agent เลือก", wentOn: "ที่ทำไปก่อน", undo: "ย้อนด้วย", typeAnswer: "พิมพ์คำตอบ", save: "บันทึกคำตอบ", copy: "คัดลอกคำตอบ", empty: "พิมพ์คำตอบก่อน", failed2: "บันทึกไม่สำเร็จ:",
    saved: "บันทึกแล้ว ยังไม่มี agent ถูกปลุก: session ถัดไปของโปรเจกต์นี้จะนำไปใช้ หรือบอก lead ให้ทำต่อ", copied: "คัดลอกแล้ว นำไปวางในแชตกับ lead", select: "คัดลอกไม่ได้ ข้อความถูกเลือกไว้แล้ว ให้คัดลอกเองแล้ววางในแชตกับ lead",
    answerStatic: "หน้านี้เป็นไฟล์ จึงบันทึกเองไม่ได้ พิมพ์คำตอบ กดคัดลอก แล้ววางในแชตกับ lead ถ้าอยากบันทึกจากหน้านี้ได้เลย ให้เปิดด้วย dashboard.mjs serve", answerLive: "คำตอบถูกบันทึกลงคิวคำถามทันทีและแก้ทีหลังไม่ได้ การตอบไม่ได้ปลุก agent: session ถัดไปของโปรเจกต์จะอ่านคำตอบนี้" },
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function age(iso, now, w) {
  const min = Math.max(0, Math.round((new Date(now) - new Date(iso)) / 60000));
  return min < 60 ? w.ago(min, w.units[0]) : min < 48 * 60 ? w.ago(Math.round(min / 60), w.units[1]) : w.ago(Math.round(min / 1440), w.units[2]);
}
const secs = (s) => (s == null ? "-" : s < 90 ? `${Math.round(s * 10) / 10}s` : `${Math.round(s / 6) / 10}m`);
const two = (n) => String(n).padStart(2, "0");
// Local time, because the operator reads it against their own clock.
const stamp = (iso) => { const d = new Date(iso); return `${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };
const fromTo = (a, b) => `${stamp(a)} → ${b ? (lib.day(new Date(a)) === lib.day(new Date(b)) ? stamp(b).slice(6) : stamp(b)) : "…"}`;
function took(a, b, w) {
  const min = Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000)), [m, h, d] = w.units;
  const pair = (a, ua, b, ub) => `${a} ${ua}${b ? ` ${b} ${ub}` : ""}`;
  return min < 60 ? `${min} ${m}` : min < 48 * 60 ? pair(Math.floor(min / 60), h, min % 60, m) : pair(Math.floor(min / 1440), d, Math.floor((min % 1440) / 60), h);
}

// Rows the text and the HTML both print, so the two never disagree.
function sections(data) {
  const w = WORDS[data.lang], many = data.projects.length > 1, tag = (p) => (many ? `${p.name} · ` : "");
  const each = (pick) => data.projects.flatMap((p) => pick(p).map((x) => [p, x]));
  return [
    { key: "questions", head: [w.id, w.question, w.holds, w.took, w.age], rows: each((p) => p.questions).map(([p, q]) => [q.id, { main: q.text, sub: `${tag(p)}${q.task || ""}${q.ticket && q.ticket !== lib.NO_TICKET ? ` · ${q.ticket}` : ""}${q.context ? ` · ${q.context}` : ""}${q.choices?.length ? ` · ${q.choices.join(" | ")}` : ""}` }, q.blocks || w.nothing, q.default ? `${q.default} (undo: ${q.undo})` : "-", age(q.at, data.at, w)]), foot: w.answer },
    { key: "answered", hideEmpty: true, head: [w.id, w.question, w.answerCol, w.age], rows: each((p) => p.answered || []).map(([p, q]) => [q.id, { main: q.text, sub: `${tag(p)}${q.task || ""}${q.blocks ? ` · ${w.holds}: ${q.blocks}` : ""}` }, q.answer.text, age(q.answer.at, data.at, w)]) },
    { key: "running", head: [w.agent, w.doing, w.worktree, w.state, w.moved], rows: each((p) => p.running || []).map(([p, a]) => [a.agent, { main: a.what, sub: `${tag(p)}${a.branch}${a.tool ? ` · ${a.tool}` : ""}`, flag: a.state === "working" ? null : a.state }, a.worktree, a.since ? `${a.state} ${age(a.since, data.at, w)}` : a.state, a.seen ? age(a.seen, data.at, w) : "-"]), foot: w.snapshot, empty: data.orca === "outside" ? w.noOrca : data.orca && data.orca !== "ok" ? w.orcaError(data.orca.replace(/^error: /, "")) : null },
    { key: "active", head: [w.task, w.level, w.steps, w.stop, w.branch, w.moved], rows: each((p) => p.active).map(([p, t]) => [{ main: t.name, sub: `${tag(p)}${t.ticket} · ${t.goal}`, flag: t.status === "blocked" ? w.blocked : t.parked.length ? `${w.parked} ${t.parked.join(", ")}` : null }, t.level || "-", { done: t.done, total: t.total }, t.stop || "-", t.branch, age(t.updated, data.at, w)]) },
    { key: "waiting", head: [w.task, w.level, w.branch, w.moved], rows: each((p) => p.waiting).map(([p, t]) => [{ main: t.name, sub: `${tag(p)}${t.ticket} · ${t.goal}` }, t.level || "-", `${t.branch} → ${p.trunk || "trunk"}`, age(t.updated, data.at, w)]) },
    { key: "times", head: [w.task, w.coding, w.testing, w.finishedAt, w.lane], foot: w.timesFoot, rows: each((p) => p.times || []).map(([p, t]) => [
      { main: t.name, sub: `${tag(p)}${t.ticket} · ${t.branch}`, flag: t.status === "done" ? null : w.statuses[t.status] || t.status },
      t.coding.start ? { main: fromTo(t.coding.start, t.coding.end), sub: t.coding.end ? `${took(t.coding.start, t.coding.end, w)} · ${w.commits(t.coding.commits)}` : w.noCode, plain: true } : "-",
      t.testing ? { main: fromTo(t.testing.start, t.testing.end), sub: `${w.runsWord(t.testing.runs)}${t.testing.failed ? ` · ${w.failedRuns(t.testing.failed)}` : ""} · ${w.inTests(secs(t.testing.seconds))}`, plain: true } : w.noRuns,
      t.finished ? stamp(t.finished) : w.notDone,
      { lane: t },
    ]) },
    { key: "bugs", head: [w.id, w.report, w.result, w.where, w.tries, w.age], rows: each((p) => p.bugs || []).map(([p, b]) => [b.id, { main: b.text, sub: `${tag(p)}${b.ticket && b.ticket !== lib.NO_TICKET ? `${b.ticket} · ` : ""}${b.source || ""}`, flag: b.state === "working" ? w.states.working : null }, b.state === "closed" ? b.result : w.states[b.state], b.pr || (b.branch ? `branch ${b.branch}` : b.question || b.note || "-"), b.tries, age(b.closedAt || b.takenAt || b.at, data.at, w)]) },
    { key: "finished", head: [w.when, w.task, w.what], rows: each((p) => p.finished).map(([p, e]) => [lib.day(new Date(e.at)), `${tag(p)}${e.task || "-"}${e.ticket && e.ticket !== lib.NO_TICKET ? ` (${e.ticket})` : ""}`, e.text]) },
    { key: "team", head: [w.seat, w.jobs, w.by, w.notStarted], rows: each((p) => p.team).map(([p, s]) => [`${tag(p)}${s.seat}`, s.jobs, ["S", "M", "L"].filter((l) => s.levels[l]).map((l) => `${l} ${s.levels[l]}`).join(", ") || "-", s.notStarted]), foot: (() => { const n = data.projects.reduce((a, p) => a + (p.fallbacks || 0), 0); return n ? w.fallbacks(n) : null; })() },
    { key: "tests", head: [w.tier, w.runs, w.failed, w.median, w.lastPass], rows: each((p) => p.tests).map(([p, t]) => [`${tag(p)}${t.tier}`, t.runs, t.failed, secs(t.medianSeconds), t.lastPass ? age(t.lastPass, data.at, w) : "-"]), foot: (() => { const n = data.projects.reduce((a, p) => a + (p.lostRuns || 0), 0); return n ? w.lostRuns(n) : null; })() },
  ];
}
const flat = (cell) => (cell && typeof cell === "object" ? ("lane" in cell ? null : "total" in cell ? `${cell.done}/${cell.total}` : `${cell.main}${cell.flag ? ` [${cell.flag}]` : ""}${cell.sub ? ` (${cell.sub})` : ""}`) : String(cell));

export function text(data) {
  const w = WORDS[data.lang];
  const out = [`${w.title}: ${data.scope}, ${w.last(data.days)}`, data.projects.map((p) => `${p.name} (${w.mode} ${p.mode}, ${w.land} ${p.land}${p.root ? "" : ", folder not found"})`).join("; ") || "no recorded project"];
  for (const s of sections(data)) {
    if (s.hideEmpty && !s.rows.length) continue;
    out.push("", `${w[s.key]}: ${s.rows.length}`);
    for (const row of s.rows) out.push(`- ${row.map(flat).filter((c) => c !== null).join(" | ")}`);
    if (s.foot && s.rows.length) out.push(s.foot);
    if (s.empty && !s.rows.length) out.push(s.empty);
  }
  return out.join("\n");
}

// One task on its own scale, from its first moment to its last: coding on top, each test run below.
function lane(t) {
  const t0 = Date.parse(t.coding.start);
  if (Number.isNaN(t0)) return "";
  const t1 = Math.max(t0 + 60000, ...[t.coding.end, t.testing?.end, t.finished].filter(Boolean).map(Date.parse));
  const at = (x) => Math.min(100, Math.max(0, Math.round(((Date.parse(x) - t0) / (t1 - t0)) * 1000) / 10));
  const bar = (cls, a, b, title) => `<i class="${cls}" style="left:${at(a)}%;width:${Math.max(0, at(b) - at(a))}%" title="${esc(title)}"></i>`;
  return `<div class="lane">${t.coding.end ? bar("c", t.coding.start, t.coding.end, `coding ${fromTo(t.coding.start, t.coding.end)}`) : ""}${(t.testing?.list || []).map((x) => bar(x.result === "pass" ? "p" : isRed(x) ? "f" : "u", x.start, x.end, `${x.tier || "test"} ${x.result} ${fromTo(x.start, x.end)}`)).join("")}</div>`;
}

// live is { token } when a server made the page, and then the page saves an answer itself.
export function html(data, live = null) {
  const w = WORDS[data.lang];
  const parts = sections(data);
  const count = (key) => parts.find((s) => s.key === key).rows.length;
  const many = data.projects.length > 1;
  const cell = (c) => {
    if (c && typeof c === "object" && "lane" in c) return `<td>${lane(c.lane)}</td>`;
    if (c && typeof c === "object" && "total" in c) return `<td class="n">${c.done} / ${c.total}<div class="bar"><i style="width:${c.total ? Math.round((c.done / c.total) * 100) : 0}%"></i></div></td>`;
    if (c && typeof c === "object") return `<td><div class="${c.plain ? "n" : "q"}">${esc(c.main)}${c.flag ? ` <span class="tag wait">${esc(c.flag)}</span>` : ""}</div><div class="sub">${esc(c.sub)}</div></td>`;
    return `<td${typeof c === "number" || /^[QB]\d+$/.test(String(c)) ? ' class="n"' : ""}>${esc(c)}</td>`;
  };
  // A question is a card with a place to answer, because a table row has no room for one.
  const card = (p, q) => `<div class="qa" data-project="${esc(p.name)}" data-id="${esc(q.id)}" data-line="${esc(`${many ? `${p.name} ` : ""}${q.id}: `)}">
<div class="q"><span class="n">${esc(q.id)}</span> ${esc(q.text)}</div>
<div class="sub">${esc([many ? p.name : null, q.task, q.ticket && q.ticket !== lib.NO_TICKET ? q.ticket : null, age(q.at, data.at, w)].filter(Boolean).join(" · "))}</div>
${q.context ? `<div class="sub">${esc(w.context)}: ${esc(q.context)}</div>` : ""}
${q.blocks ? `<div><span class="tag wait">${esc(w.waitsOn)}</span> ${esc(q.blocks)}</div>` : ""}
${q.default ? `<div>${esc(w.wentOn)}: ${esc(q.default)} <span class="sub">(${esc(w.undo)}: ${esc(q.undo)})</span></div>` : ""}
${q.recommend ? `<div class="sub">${esc(w.recommend)}: ${esc(q.recommend)}</div>` : ""}
${q.choices?.length ? `<div class="chips">${q.choices.map((c) => `<button type="button" class="chip${c === q.recommend ? " rec" : ""}" data-fill="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : ""}
<textarea rows="2" maxlength="2000" placeholder="${esc(w.typeAnswer)}" aria-label="${esc(`${w.answerCol} ${q.id}`)}"></textarea>
<div class="act"><button type="button" class="send">${esc(live ? w.save : w.copy)}</button><span class="msg sub" role="status"></span></div>
</div>`;
  const cards = data.projects.flatMap((p) => p.questions.map((q) => card(p, q)));
  const table = (s) => {
    if (s.hideEmpty && !s.rows.length) return "";
    if (s.key === "questions") return `<h2>${esc(w.questions)}</h2>${cards.length ? `${cards.join("\n")}<div class="sub foot">${esc(live ? w.answerLive : w.answerStatic)}</div>` : `<div class="sub">${esc(w.none)}</div>`}`;
    return `<h2>${esc(w[s.key])}</h2>${s.rows.length ? `<table><tr>${s.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${s.rows.map((r) => `<tr>${r.map(cell).join("")}</tr>`).join("")}</table>${s.foot ? `<div class="sub foot">${esc(s.foot)}</div>` : ""}` : `<div class="sub">${esc(s.empty || w.none)}</div>`}`;
  };
  // Inside a script element only "<" can end it early, so it is written as an escape.
  const js = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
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
.qa{border:1px solid var(--border,var(--d-line));border-radius:var(--radius,8px);padding:12px 14px;margin:0 0 10px;display:grid;gap:5px}
.qa.sent{opacity:.65}.qa .n{font-variant-numeric:tabular-nums;margin-right:4px}
.qa textarea{width:100%;box-sizing:border-box;margin-top:4px;padding:8px 10px;border:1px solid var(--input,var(--d-line));border-radius:6px;background:var(--background,var(--d-bg));color:inherit;font:inherit;resize:vertical}
.qa textarea:focus-visible,.qa button:focus-visible{outline:2px solid var(--ring,var(--d-hi));outline-offset:1px}
.chips{display:flex;flex-wrap:wrap;gap:6px}.act{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.qa button{font:inherit;border:1px solid var(--border,var(--d-line));border-radius:6px;padding:4px 10px;background:var(--secondary,var(--d-soft));color:var(--secondary-foreground,var(--d-fg));cursor:pointer}
.qa button.send{background:var(--primary,var(--d-hi));color:var(--primary-foreground,#fff);border-color:transparent;padding:6px 14px}
.qa button:disabled{opacity:.5;cursor:default}.qa .chip.rec{border-color:var(--primary,var(--d-hi))}
.lane{position:relative;height:20px;min-width:150px;background:linear-gradient(var(--border,var(--d-line)),var(--border,var(--d-line))) 0 50%/100% 1px no-repeat}
.lane i{position:absolute;height:6px;min-width:3px;border-radius:3px}.lane .c{top:1px;background:var(--chart-1,var(--d-hi))}.lane .p{top:13px;background:var(--chart-2,#16a34a)}.lane .f{top:13px;background:var(--destructive,var(--d-warn))}.lane .u{top:13px;background:var(--border,var(--d-line))}
@media (max-width:720px){.tiles{grid-template-columns:repeat(2,1fr)}body{padding:14px}}
</style></head><body><main>
<h1>${esc(w.title)}</h1>${live ? `
<div class="sub"><a href="evidence">${esc(w.evidence)}</a></div>` : ""}
<div class="sub">${esc(data.scope)} · ${esc(w.last(data.days))} · ${esc(w.made)} ${esc(`${lib.day(new Date(data.at))} ${new Date(data.at).toTimeString().slice(0, 5)}`)}</div>
<div class="sub">${data.projects.map((p) => `${esc(p.name)} <span class="tag">${esc(w.mode)} ${esc(p.mode)}</span> <span class="tag">${esc(w.land)} ${esc(p.land)}</span>${p.root ? "" : ` <span class="tag wait">${esc(w.noFolder)}</span>`}`).join(" &nbsp; ")}</div>
<div class="tiles">${(data.orca === "ok" ? ["questions", "running", "active", "waiting"] : ["questions", "active", "waiting", "finished"]).map((k, i) => `<div class="tile${i === 0 && count(k) ? " first" : ""}"><b>${count(k)}</b>${esc(w[k])}</div>`).join("")}</div>
${parts.map(table).join("\n")}
</main>${cards.length ? `<script>
(() => {
  const live = ${js(live ? { token: live.token } : null)}, W = ${js({ saved: w.saved, copied: w.copied, select: w.select, empty: w.empty, failed: w.failed2 })};
  for (const card of document.querySelectorAll(".qa")) {
    const box = card.querySelector("textarea"), msg = card.querySelector(".msg"), send = card.querySelector(".send");
    for (const chip of card.querySelectorAll(".chip")) chip.addEventListener("click", () => { box.value = chip.dataset.fill; box.focus(); });
    send.addEventListener("click", async () => {
      const text = box.value.trim();
      if (!text) { msg.textContent = W.empty; return; }
      if (!live) {
        const line = card.dataset.line + text;
        try { await navigator.clipboard.writeText(line); msg.textContent = W.copied; } catch { box.value = line; box.select(); msg.textContent = W.select; }
        return;
      }
      send.disabled = true;
      try {
        const r = await fetch("answer", { method: "POST", headers: { "content-type": "application/json", "x-instinct-token": live.token }, body: JSON.stringify({ project: card.dataset.project, id: card.dataset.id, text }) });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error);
        card.classList.add("sent"); box.readOnly = true; msg.textContent = W.saved;
        for (const b of card.querySelectorAll("button")) b.disabled = true;
      } catch (err) { send.disabled = false; msg.textContent = W.failed + " " + err.message; }
    });
  }
  // A served page shows the present state. It never reloads over an answer somebody is typing.
  if (live) setInterval(() => { if (![...document.querySelectorAll(".qa:not(.sent) textarea")].some((t) => t.value.trim() || t === document.activeElement)) location.reload(); }, 30000);
})();
</script>` : live ? "<script>setInterval(() => location.reload(), 30000);</script>" : ""}</body></html>
`;
}

const langOf = (o, env = process.env) => o.lang || lib.findProject(path.resolve(o.dir || process.cwd()), env)?.lang || Object.values(lib.readRegistry(env).projects).find((p) => p.lang)?.lang || "en";

// The page on this machine only. Another site can make a browser call a local port, so three things must hold
// before an answer is written: the Host is this machine's own name, the request carries the token only this
// page was given, and the body is JSON, which a form on another site cannot send.
export function serve(o = {}, env = process.env) {
  const token = crypto.randomBytes(18).toString("hex");
  const reply = (res, code, body, type = "application/json") => { res.writeHead(code, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" }); res.end(typeof body === "string" ? body : JSON.stringify(body)); };
  return http.createServer((req, res) => {
    const where = new URL(req.url, "http://local").pathname;
    if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(req.headers.host || "")) return reply(res, 403, { ok: false, error: "this page answers on this machine only" });
    if (req.method === "GET" && where === "/") {
      try { return reply(res, 200, html(gather(o, env), { token }), "text/html"); } catch (err) { return reply(res, 500, String(err.message), "text/plain"); }
    }
    if (req.method === "GET" && where === "/evidence") {
      try { return reply(res, 200, evidencePage(evidence({ ...o, days: undefined, ...(!o.group && !o.project && { all: true }) }, env), { lang: langOf(o, env), live: true }), "text/html"); } catch (err) { return reply(res, 500, String(err.message), "text/plain"); }
    }
    if (req.method === "GET" && where === "/favicon.ico") { res.writeHead(204); return res.end(); }
    if (req.method !== "POST" || where !== "/answer") return reply(res, 404, { ok: false, error: "not found" });
    if (req.headers["x-instinct-token"] !== token || !/^application\/json\b/i.test(req.headers["content-type"] || "")) return reply(res, 403, { ok: false, error: "open the dashboard again: this page is from an older start of it" });
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => { body += chunk; if (body.length > 65536) req.destroy(); });
    req.on("end", () => {
      try {
        const { project: name, id, text } = JSON.parse(body);
        const rec = lib.readRegistry(env).projects[name];
        if (!rec) return reply(res, 404, { ok: false, error: `no recorded project ${name}` });
        const r = giveAnswer({ name, group: "ungrouped", ...rec }, id, String(text ?? "").slice(0, 2000), { by: "operator", via: "dashboard" }, env);
        reply(res, r.error ? 409 : 200, r.error ? { ok: false, error: r.error } : { ok: true, id: r.q.id });
      } catch (err) { reply(res, 400, { ok: false, error: err.message }); }
    });
  });
}

function main() {
  const { command, o } = lib.readArgs(process.argv.slice(2), {
    usage: `Usage: dashboard.mjs [--group <g> | --project <n> | --all] [--days 7] [--lang ${lib.LANGS.join("|")}] [--out <file> | --text | --json] [--dir <folder>]
       dashboard.mjs evidence [--group <g> | --project <n> | --all] [--days 30] [--lang ${lib.LANGS.join("|")}] [--reference <folder>] [--probe] [--out <file> | --json] [--dir <folder>]
       dashboard.mjs serve [--port 4747] [--open] [--hours 12] [the same scope, days and language]
The first writes one page. evidence writes another, ~/.instinct/evidence.html: what is proven of each piece of work, the installs and the numbers. serve keeps a page open on this machine until its hours are over.`,
    options: { group: "value", project: "value", all: "flag", days: "number", lang: lib.LANGS, out: "value", text: "flag", json: "flag", port: "number", open: "flag", hours: "number", reference: "value", probe: "flag" },
    commands: { evidence: "group project all days lang out json reference probe", page: "group project all days lang out text json", serve: "group project all days lang port open hours" }, fallback: "page",
    oneOf: [["group", "project", "all"], ["out", "text", "json"]],
  });
  const port = Number(o.port ?? 4747), hours = Number(o.hours ?? 12);
  if (!Number.isInteger(port) || port > 65535) lib.misuse("--port is a number from 0 to 65535. 0 picks a free one.");
  if (!(hours > 0)) lib.misuse("--hours needs a positive number");
  if (command === "evidence") {
    if (!(Number(o.days ?? 30) > 0)) lib.misuse("--days needs a positive number");
    // The page is for the owner, who wants all projects unless one is named.
    const scope = o.group || o.project ? o : { ...o, all: true }, d = evidence(scope);
    if (o.json) { process.stdout.write(`${JSON.stringify(d, null, 2)}\n`); return; }
    const file = path.resolve(typeof o.out === "string" ? o.out : path.join(lib.homeDir(), "evidence.html"));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // The same page again, from any folder.
    const full = (p) => path.resolve(p).replace(/\\/g, "/"), given = ["group", "project", "days", "lang"].filter((k) => o[k] !== undefined).flatMap((k) => [`--${k}`, String(o[k])]);
    const again = ["node", full(process.argv[1]), "evidence", ...given, "--dir", full(o.dir || "."), ...(o.reference ? ["--reference", full(o.reference)] : []), ...(o.probe ? ["--probe"] : []), "--out", full(file)].map((a) => (/^[\w=:./-]+$/.test(a) ? a : `"${a}"`)).join(" ");
    fs.writeFileSync(`${file}.${process.pid}.tmp`, evidencePage(d, { lang: langOf(o), command: again }));
    fs.renameSync(`${file}.${process.pid}.tmp`, file);
    const done = d.works.filter((w) => w.stage === "done"), n = (s) => done.filter((w) => w.status === s).length;
    console.log(`evidence: ${file}`);
    console.log(`${done.length} reported done: ${done.filter(proven).length} proven. By status: ${n("VERIFIED")} verified, ${n("PENDING OWNER REVIEW")} waiting for you, ${n("STALE")} out of date, ${n("FAILED")} failed, ${n("REPORTED")} reported only, ${n("UNVERIFIED")} that cannot be told`);
    console.log(`checked against the files at ${new Date(d.at).toLocaleString("sv-SE")}. The page does not change by itself. To check again: ${again}`);
    return;
  }
  const data = gather(o);
  if (command === "serve") {
    const server = serve(o);
    server.on("error", (err) => lib.fail(err.code === "EADDRINUSE" ? `Port ${port} is in use: a dashboard may already be open at http://127.0.0.1:${port}/. Pass --port <n> for another one, or --port 0 for a free one.` : err.message));
    server.listen(port, "127.0.0.1", () => {
      const url = `http://127.0.0.1:${server.address().port}/`;
      console.log(`dashboard: ${url}`);
      console.log(`It shows the present state on every load and saves the answers typed on it. It stops by itself after ${hours} hours, or with Ctrl+C.`);
      if (o.open) spawn(process.platform === "win32" ? "cmd" : process.platform === "darwin" ? "open" : "xdg-open", process.platform === "win32" ? ["/c", "start", "", url] : [url], { detached: true, stdio: "ignore", windowsHide: true }).on("error", () => {}).unref();
    });
    setTimeout(() => process.exit(0), hours * 36e5).unref();
  } else if (o.json) console.log(JSON.stringify(data, null, 2));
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
if (lib.isMain(import.meta.url)) main();
