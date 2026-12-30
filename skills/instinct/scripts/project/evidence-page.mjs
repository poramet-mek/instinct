// The owner's page: what each piece of work has to show for itself, the installs, and the numbers. One file with everything
// in it. It loads nothing, sends nothing and runs nothing. evidence-page.js draws it from the JSON in it.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readActivity } from "./activity.mjs";
import { MISSING, STATUSES, survey, WHY } from "./evidence.mjs";
import { health } from "./health.mjs";
import * as lib from "./lib.mjs";
import { measure, seen } from "./metrics.mjs";
import { isRed } from "./policy.mjs";
import { read as readQuestions } from "./questions.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), part = (name) => fs.readFileSync(path.join(HERE, name), "utf8").replace(/\r\n/g, "\n");
const MAX_IMAGE = 512 << 10, MAX_IMAGES = 8 << 20; // of one picture, and of all in one page

// health.mjs speaks English. These are its sentences for the owner, and a test looks for one that is not here.
const THAI = [
  [/^the record of the install$/, "จากบันทึกการติดตั้ง"], [/^its folder$/, "จากโฟลเดอร์ของมัน"], [/^in the folder of another agent$/, "อยู่ในโฟลเดอร์ของ agent อื่น"], [/^nothing was found in its places$/, "ไม่พบในที่ที่ควรอยู่"],
  [/^a plugin copy keeps no hashes$/, "ชุดแบบ plugin ไม่มีแฮชให้เทียบ"], [/^there is no copy to check$/, "ไม่มีชุดให้ตรวจ"], [/^(\d+) files compared with their hashes$/, "เทียบแฮชแล้ว $1 ไฟล์"], [/^(\d+) missing, (\d+) changed$/, "หาย $1 ไฟล์ ถูกแก้ $2 ไฟล์"], [/^(\d+) files have no hash$/, "มี $1 ไฟล์ที่ไม่มีแฮช"],
  [/^there are skills of instinct here and no record of an install$/, "มี skill ของ instinct แต่ไม่มีบันทึกการติดตั้ง"], [/^the record is of a format from before file hashes$/, "บันทึกการติดตั้งเป็นแบบเก่าที่ยังไม่มีแฮช"], [/^the record cannot be read$/, "อ่านบันทึกการติดตั้งไม่ได้"], [/^some files have no hash to compare with$/, "บางไฟล์ไม่มีแฮชให้เทียบ"],
  [/^this copy has no test runner$/, "ชุดนี้ไม่มีตัวรัน test"], [/^there, and not run \(--probe runs it\)$/, "มีอยู่ แต่ยังไม่ได้ลองรัน (ใช้ --probe)"], [/^test-runs\.mjs --help answered$/, "ลองรัน test-runs.mjs --help แล้วตอบ"], [/^test-runs\.mjs --help failed$/, "ลองรัน test-runs.mjs --help แล้วไม่ผ่าน"],
  [/^not on the PATH and not in the places it is known to use$/, "ไม่พบใน PATH และที่ติดตั้งที่รู้จัก"], [/^not asked \(--discover asks it\)$/, "ยังไม่ได้ถามโปรแกรม (ใช้ --discover)"], [/^this program has no free way to say which skills it sees$/, "โปรแกรมนี้ไม่มีคำสั่งฟรีที่บอกว่าเห็น skill ไหน"], [/^nothing records which skill an agent opened$/, "ไม่มีบันทึกว่า agent เปิด skill ไหน"],
  [/^(.+) gave no answer$/, "$1 ไม่ตอบ"], [/^(.+) names the folder$/, "$1 บอกว่าเห็นโฟลเดอร์นี้"], [/^(.+) does not name the folder$/, "$1 ไม่พบโฟลเดอร์นี้"],
  [/^one of its scripts ran under this program$/, "มี script ของชุดนี้รันใต้โปรแกรมนี้"], [/^its hook ran$/, "hook ของมันทำงาน"], [/^one of its scripts ran under this program, with another build than the one installed now$/, "มี script รันใต้โปรแกรมนี้ แต่เป็นคนละรุ่นกับที่ติดตั้งตอนนี้"], [/^its hook ran, with another build than the one installed now$/, "hook ทำงาน แต่เป็นคนละรุ่นกับที่ติดตั้งตอนนี้"],
  [/^nothing recorded that this program used it$/, "ไม่มีบันทึกว่าโปรแกรมนี้เคยใช้"], [/^the program was not found, so nothing could be seen$/, "ไม่พบโปรแกรม จึงไม่มีอะไรให้เห็น"], [/^it was used before, and the program is not found now$/, "เคยใช้ แต่ตอนนี้ไม่พบโปรแกรม"], [/^no trace\. That does not mean that it was not used$/, "ไม่มีร่องรอย ซึ่งไม่ได้แปลว่าไม่ได้ใช้"],
  [/^nothing to compare$/, "ไม่มีอะไรให้เทียบ"], [/^it was seen with this build$/, "เห็นใช้งานกับรุ่นนี้แล้ว"], [/^a session opened before (.+) still holds the old text$/, "session ที่เปิดก่อน $1 ยังใช้ข้อความรุ่นเก่า"], [/^start its open sessions again: a session opened before (.+) still holds the old text$/, "เปิด session ใหม่ เพราะ session ที่เปิดก่อน $1 ยังใช้ข้อความรุ่นเก่า"],
  [/^instinct has no install for this program, and it is not known to read a folder of another one$/, "instinct ไม่มีชุดติดตั้งให้โปรแกรมนี้ และไม่พบว่ามันอ่านโฟลเดอร์ของตัวอื่น"], [/^(\d+) of its Claude profiles use the skills of (.+)$/, "Claude profile ของมัน $1 ชุดใช้ skill จาก $2"], [/^none of its Claude profiles is linked to a copy$/, "ไม่มี Claude profile ที่เชื่อมกับชุดติดตั้ง"], [/^it is known to read (.+), where a copy for another agent is$/, (_, x) => `โปรแกรมนี้อ่าน ${x.replaceAll(" and ", " และ ")} ซึ่งมีชุดของ agent อื่นอยู่`], [/^there is no copy in the folders it is known to read$/, "ไม่มีชุดติดตั้งในโฟลเดอร์ที่โปรแกรมนี้อ่าน"],
  [/^(\d+) files are missing$/, "ไฟล์หายไป $1 ไฟล์"], [/^(\d+) files were changed, and not by the known setting$/, "ไฟล์ถูกแก้ $1 ไฟล์ และไม่ใช่การตั้งค่าที่รู้จัก"], [/^the files are here and the program is not$/, "มีไฟล์ แต่ไม่พบโปรแกรม"], [/^the source has (\d+) newer commits?$/, "source มี commit ใหม่กว่า $1 รายการ"], [/^this copy does not have: (.+)$/, (_, x) => `ชุดนี้ไม่มี: ${x.split(", ").map((y) => thai(y)).join(", ")}`],
  [/^(\d+) of (\d+) skills were chosen when it was installed, and all of those are here$/, "ตอนติดตั้งเลือกไว้ $1 จาก $2 skill และมีครบตามที่เลือก"], [/^(\d+) of (\d+) skills were chosen when it was installed$/, "ตอนติดตั้งเลือกไว้ $1 จาก $2 skill"], [/^(\d+) skills have your own setting for disable-model-invocation\. That is no damage$/, "มี $1 skill ที่คุณตั้ง disable-model-invocation เอง ไม่ใช่ความเสียหาย"], [/^(.+) uses the same folder$/, "$1 ใช้โฟลเดอร์เดียวกัน"], [/^the command on the PATH is a stand-in of VS Code, not the program$/, "คำสั่งใน PATH เป็นตัวแทนของ VS Code ไม่ใช่โปรแกรมจริง"], [/^there is more than one copy: (.+)$/, "มีมากกว่าหนึ่งชุด: $1"], [/^keep one of the copies, so that no skill is offered twice$/, "เก็บไว้ชุดเดียว เพื่อไม่ให้ skill ซ้ำ"], [/^(node .+) \(keeps your edits, or puts them in instinct-backup\)$/, "$1 (เก็บส่วนที่คุณแก้ไว้ หรือย้ายไป instinct-backup)"], [/^(node .+)$/, "$1"],
  [/^safe test runs that others can reuse$/, "รัน test อย่างปลอดภัยและใช้ผลร่วมกัน"], [/^the decision how much to test$/, "ตัดสินว่าต้อง test แค่ไหน"], [/^the worklog$/, "worklog"], [/^evidence and the owner's page$/, "หลักฐานและหน้านี้"], [/^project records$/, "บันทึกโปรเจกต์"], [/^the instinct playbooks$/, "playbook ของ instinct"],
  [/^command$/, "คำสั่ง"], [/^VS Code extension$/, "ส่วนขยาย VS Code"], [/^desktop app$/, "แอป"], [/^built into VS Code$/, "มากับ VS Code"], [/^stand-in$/, "ตัวแทน"],
  [/^tells the lead which Orca agent has which role$/, "บอก lead ว่า agent ตัวไหนใน Orca รับหน้าที่อะไร"], [/^the lead may give a role to the wrong agent$/, "ถ้าไม่มี lead อาจมอบงานผิดตัว"], [/^tells the lead the roles again after a long chat was shortened$/, "บอกหน้าที่อีกครั้งหลังแชตยาวถูกย่อ"], [/^the roles are forgotten after the chat is shortened$/, "ถ้าไม่มี lead จะลืมหน้าที่หลังแชตถูกย่อ"],
  [/^gives each session the project record, the open tasks, and how to test and log work$/, "ให้ทุก session รู้ข้อมูลโปรเจกต์ งานที่ค้าง วิธี test และวิธีจดงาน"], [/^a session has to find the record and the open tasks by itself$/, "ถ้าไม่มี session ต้องหาข้อมูลเอง"], [/^tells each subagent to run tests through the test runner$/, "บอก subagent ให้รัน test ผ่านตัวรัน"], [/^subagents may run tests that leave no record, and repeat each other's$/, "ถ้าไม่มี subagent อาจรัน test ซ้ำกันและไม่เหลือบันทึก"],
  [/^stops a merge or push to the main branch without the owner's order, in unattended projects$/, "กัน merge หรือ push เข้า branch หลักโดยไม่มีคำสั่งเจ้าของ ในโปรเจกต์ที่ทำงานเอง"], [/^only the git hooks and the instructions protect the main branch$/, "ถ้าไม่มี จะเหลือแค่ git hook และคำแนะนำที่ป้องกัน branch หลัก"], [/^stops a built-in subagent from taking the role of an Orca agent$/, "กัน subagent ในตัวไม่ให้ทำหน้าที่ของ agent ใน Orca"], [/^work meant for another agent may stay with a built-in subagent$/, "ถ้าไม่มี งานของ agent อื่นอาจถูก subagent ในตัวทำแทน"],
];
function thai(text) {
  const [re, to] = THAI.find(([re]) => re.test(text)) || [];
  if (re) return text.replace(re, to);
  const parts = text.split(", "); // the kinds of a program that is here more than once
  return parts.length > 1 && parts.every((p) => THAI.some(([re]) => re.test(p))) ? parts.map(thai).join(", ") : null;
}
// Every sentence of a health report with its Thai form, and those that have none.
export function wordsOf(d) {
  const all = new Set([...d.harnesses.flatMap((h) => [...h.why, ...h.todo, ...h.programs.map((p) => p.kind), ...Object.values(h.levels).map((l) => l.how), ...h.installs.flatMap((i) => i.can.map((c) => c.what))]), ...d.configs.flatMap((c) => c.hooks.flatMap((k) => [k.purpose, k.without]))].filter(Boolean));
  const words = {}, lost = [];
  for (const s of all) { const th = thai(s); words[s] = [s, th ?? s]; if (th === null) lost.push(s); }
  return { words, lost };
}

// A picture that is the recorded one, small, and by its first bytes what its name says.
const KINDS = [["image/png", /^\x89PNG/], ["image/jpeg", /^\xff\xd8\xff/], ["image/gif", /^GIF8/], ["image/webp", /^RIFF[\s\S]{4}WEBP/]];
function pictures(works) {
  const out = {};
  let room = MAX_IMAGES;
  for (const w of [...works].sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status))) w.artifacts.forEach((a, i) => {
    if (a.type !== "screenshot" || a.state !== "intact" || a.size > MAX_IMAGE || a.size > room) return;
    let data;
    try { data = fs.readFileSync(a.file); } catch { return; }
    if (crypto.createHash("sha256").update(data).digest("hex") !== a.sha256) return;
    const [type] = KINDS.find(([, re]) => re.test(data.toString("latin1", 0, 16))) || [];
    if (!type) return;
    room -= data.length;
    (out[w.id] ??= {})[i] = `data:${type};base64,${data.toString("base64")}`;
  });
  return out;
}

const slash = (p) => p.replace(/\\/g, "/");
// One reading of everything. at is when the evidence was checked against the files, made is when all of it was there. The page, its --json and its --text are made of this.
export function collect(o = {}, env = process.env) {
  const s = survey(o, env), now = new Date(), days = Number(o.days ?? 30), activity = readActivity(env, new Date(now - Math.max(days, 90) * 864e5));
  const works = s.projects.flatMap((p) => p.works), me = `node "${slash(path.join(HERE, "evidence.mjs"))}"`;
  const projects = s.projects.map((p) => {
    const repo = p.repos[0], w = repo?.worktrees[0], runs = p.repos.flatMap((r) => r.runs), ran = activity.rows.filter((x) => x.project === p.name && x.harness).at(-1), told = p.works.flatMap((x) => x.entries).filter((e) => e.harness).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
    const last = [ran, told].filter(Boolean).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
    return {
      name: p.name, group: p.group, mode: p.mode, hasFolder: p.hasFolder, found: p.found, branch: w?.ref?.replace("refs/heads/", "") || null, commit: (w?.ref && repo.refs.get(w.ref)) || null, agent: last ? { harness: last.harness, at: last.at } : null,
      last: [...p.works.flatMap((x) => x.entries), ...p.notes].map((e) => e.at).sort().at(-1) || null, tests: { n: runs.length, p: runs.filter((x) => x.result === "pass").length, f: runs.filter(isRed).length, o: runs.filter((x) => ["cancelled", "interrupted", "error"].includes(x.result)).length },
      questions: readQuestions(p, env).filter((q) => !q.answer).length, notes: p.notes.length, bad: p.bad, twice: p.twice, orphans: p.orphans,
    };
  });
  for (const w of works) w.shown = seen(w);
  const rootOf = new Map(s.projects.map((p) => [p.name, p.repos[0]?.root]));
  for (const w of works) w.decide = rootOf.get(w.project) ? ["accept", "reject"].map((what) => ({ what, line: `${me} ${what} --for "${w.task ? `task:${w.task}` : w.for}" --dir "${slash(rootOf.get(w.project))}"${what === "reject" ? ' --why "..."' : ""}` })) : [];
  const state = health({ dir: o.dir, reference: o.reference, probe: o.probe }, env);
  for (const c of state.configs) c.fix = `node "${slash(path.join(HERE, "health.mjs"))}" hooks --config "${slash(c.dir)}"`;
  return { at: s.at, made: new Date().toISOString(), projects, works, health: state, metrics: measure(s, activity, { days, now }), activity: { bad: activity.bad, full: activity.full } };
}

const inScript = (x) => JSON.stringify(x).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const sha = (text) => `'sha256-${crypto.createHash("sha256").update(text).digest("base64")}'`;
export function html(d, { lang = "en", live = false, command = "" } = {}) {
  const css = part("evidence-page.css"), js = part("evidence-page.js"), { words } = wordsOf(d.health);
  const data = { ...d, lang, live, command, words, images: pictures(d.works), why: WHY, missing: MISSING, statuses: STATUSES };
  // Only this style and this script may run, and nothing may be loaded or sent, whatever a record holds.
  const rule = `default-src 'none'; img-src data:; style-src ${sha(css)}; script-src ${sha(js)}; base-uri 'none'; form-action 'none'`;
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${rule}"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>instinct</title><style>${css}</style></head>
<body><div id="app"><noscript>This page needs JavaScript. evidence.mjs status prints the same in a terminal. หน้านี้ต้องใช้ JavaScript</noscript></div><script type="application/json" id="data">${inScript(data)}</script><script>${js}</script></body></html>
`;
}
