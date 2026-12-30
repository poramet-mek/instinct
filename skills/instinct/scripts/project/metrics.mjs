#!/usr/bin/env node
// Numbers about the work and its tests, each with what it means, what it is made of, and what it cannot say.
// measured: a clock or a count of records. estimated: rests on an assumption, which its text names. A number that cannot
// be known is null and never 0. Time of the machine is not called time of a person anywhere.
import path from "node:path";
import { readActivity } from "./activity.mjs";
import { survey } from "./evidence.mjs";
import * as lib from "./lib.mjs";
import { isRed, sameCheck } from "./policy.mjs";

export const MIN_MEDIAN = 3, MIN_P90 = 10, MIN_WEEK = 5;
// For each group of an experiment, to see 30% with 80% power at the 5% level, when the times of like tasks spread by 0.6
// on the scale of logarithms: 2 * (1.96 + 0.84)^2 * 0.6^2 / ln(0.7)^2 = 44.4.
export const NEED = 45;
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
export const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
// The smallest value that nine of ten are not above.
export const p90 = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.ceil(s.length * 0.9) - 1] : null; };
// Time during which at least one was running, so that two at once are not counted twice.
export function union(spans) {
  let sum = 0, end = -Infinity;
  for (const [a, b] of spans.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0])) { if (a > end) { sum += b - a; end = b; } else if (b > end) { sum += b - end; end = b; } }
  return sum;
}

const RUNS = ["the record of the tests", "บันทึกการรัน test"], LOG = ["the worklog", "worklog"], JUDGED = ["the worklog, git and the record of the tests, judged when this was made", "worklog, git และบันทึก test ตัดสินตอนสร้างหน้านี้"], ACT = ["the activity record", "บันทึก activity"];
// id -> group, unit, how it is known, name, definition, limit, source. Thai stands second in every pair.
export const METRICS = {
  duration: ["task", "min", "measured", ["Task time, middle", "เวลาต่องาน ค่ากลาง"], ["From the entry that says start to the last one that says done. The middle of all tasks that have both.", "จากรายการที่บอกว่าเริ่ม ถึงรายการสุดท้ายที่บอกว่าเสร็จ ค่ากลางของงานที่มีครบทั้งสอง"], ["Time on the clock, breaks and nights included.", "เป็นเวลาตามนาฬิกา รวมช่วงพักและกลางคืน"], LOG],
  duration90: ["task", "min", "measured", ["Task time, 9 of 10 within", "เวลาต่องาน 9 ใน 10 ไม่เกิน"], ["The same times. Nine of ten tasks took no longer.", "เวลาชุดเดียวกัน งาน 9 ใน 10 ใช้ไม่เกินนี้"], [`Shown from ${MIN_P90} tasks on.`, `แสดงเมื่อมีตั้งแต่ ${MIN_P90} งาน`], LOG],
  agent: ["task", "min", "measured", ["Time an agent worked", "เวลาที่ agent ทำงานจริง"], ["How long agents were busy.", "เวลาที่ agent ทำงานจริง"], ["Nothing records when an agent works and when it waits.", "ไม่มีบันทึกว่า agent ทำงานหรือรออยู่ช่วงไหน"], LOG],
  reopened: ["task", "", "measured", ["Tasks opened again", "งานที่ถูกเปิดใหม่"], ["Tasks with an entry that says start after one that says done.", "งานที่มีรายการเริ่มหลังจากรายการเสร็จ"], ["Only when the agent logs both.", "เห็นเฉพาะเมื่อ agent จดทั้งสองครั้ง"], LOG],
  rework: ["task", "min", "measured", ["Time spent on doing it again", "เวลาที่ใช้แก้ซ้ำ"], ["Time spent on tasks after they were called done.", "เวลาที่ใช้กับงานหลังจากบอกว่าเสร็จแล้ว"], ["Nothing records which time went into work that was done before.", "ไม่มีบันทึกว่าเวลาช่วงไหนเป็นการทำซ้ำ"], LOG],
  regressions: ["task", "", "measured", ["Checks that broke again", "การตรวจที่กลับมาล้ม"], ["Times a check that had passed failed later on other files.", "จำนวนครั้งที่การตรวจซึ่งเคยผ่าน กลับมาล้มบนไฟล์ชุดใหม่"], ["Includes failures that were meant, such as a test written first.", "รวมการล้มที่ตั้งใจ เช่น เขียน test ก่อนแก้"], RUNS],
  retries: ["task", "", "measured", ["Same check again on the same files", "ตรวจเรื่องเดิมซ้ำบนไฟล์เดิม"], ["Runs of a check that had already ended on exactly these files, in this environment.", "การรันที่การตรวจเดียวกันเคยจบแล้วบนไฟล์ชุดเดิมและ environment เดิม"], ["Some are wanted, such as after a failure from outside.", "บางครั้งจำเป็น เช่น หลังล้มจากเหตุภายนอก"], RUNS],
  machine: ["task", "s", "measured", ["Test time of the machine", "เวลา test ของเครื่อง"], ["The seconds of all runs added up, also when two ran at once.", "รวมวินาทีของทุกการรัน แม้รันพร้อมกัน"], ["This is not how long anybody waited.", "ไม่ใช่เวลาที่คนรอ"], RUNS],
  clock: ["task", "s", "measured", ["Time with a test running", "เวลาที่มี test รันอยู่"], ["Time on the clock during which at least one test ran. Two at once count once.", "เวลาตามนาฬิกาที่มี test รันอย่างน้อยหนึ่งตัว รันพร้อมกันนับครั้งเดียว"], ["It does not say that somebody waited for it.", "ไม่ได้บอกว่ามีคนรออยู่"], RUNS],
  waiting: ["task", "s", "measured", ["Time a person waited", "เวลาที่คนรอ"], ["How long a person waited for an answer.", "เวลาที่คนรอคำตอบ"], ["Nothing records when a person waits.", "ไม่มีบันทึกว่าคนรอเมื่อไร"], RUNS],
  runs: ["runner", "", "measured", ["Tests that really ran", "test ที่รันจริง"], ["Runs that test-runs.mjs started, whatever came out.", "การรันที่ test-runs.mjs เริ่ม ไม่ว่าผลเป็นอะไร"], ["A test started straight from a shell is not here.", "ไม่รวม test ที่เรียกตรงจาก shell"], RUNS],
  reused: ["runner", "", "measured", ["Earlier results used again", "ใช้ผลเดิมซ้ำ"], ["Times that policy or check answered with an earlier pass. The same pass counts once for each session, or each day when no session is known.", "จำนวนครั้งที่ policy หรือ check ตอบด้วยผลผ่านเดิม ผลเดียวกันนับหนึ่งครั้งต่อ session หรือต่อวันเมื่อไม่รู้ session"], ["That an answer was given does not prove that the agent followed it.", "การตอบว่าใช้ผลเดิมได้ ไม่ได้พิสูจน์ว่า agent ทำตาม"], ACT],
  shared: ["runner", "", "measured", ["Results shared with a waiting run", "ใช้ผลร่วมกับตัวที่รออยู่"], ["Runs that waited for the same test on the same files, took its result, and started nothing.", "การรันที่รอ test เดียวกันบนไฟล์เดียวกัน แล้วใช้ผลนั้นโดยไม่เริ่มรันเอง"], ["Committed files only.", "เฉพาะไฟล์ที่ commit แล้ว"], RUNS],
  prevented: ["runner", "", "estimated", ["Runs that were not repeated", "การรันซ้ำที่ไม่ต้องเกิด"], ["Shared results, and reused ones that no shared result already counts.", "ผลที่ใช้ร่วม บวกผลเดิมที่ใช้ซ้ำซึ่งยังไม่ถูกนับในผลที่ใช้ร่วม"], ["Assumes that each would have run otherwise.", "สมมติว่าถ้าไม่มีระบบนี้จะรันทุกครั้ง"], RUNS],
  queue: ["runner", "s", "measured", ["Wait before a start, middle", "เวลารอคิวก่อนเริ่ม ค่ากลาง"], ["The middle of the runs that had to wait.", "ค่ากลางของการรันที่ต้องรอ"], ["Runs that started at once are left out. The denominator shows how many runs there were.", "ไม่รวมตัวที่เริ่มได้ทันที ตัวหารบอกจำนวนการรันทั้งหมด"], RUNS],
  timeouts: ["runner", "", "measured", ["Stopped at the time limit", "ถูกหยุดเพราะหมดเวลา"], ["Runs that reached their time limit.", "การรันที่ถึงเวลาสูงสุด"], ["It is no pass, and says nothing about why.", "ไม่นับว่าผ่าน และไม่บอกสาเหตุ"], RUNS],
  cancelled: ["runner", "", "measured", ["Cancelled", "ถูกยกเลิก"], ["Runs that somebody stopped.", "การรันที่มีคนสั่งหยุด"], ["Not a pass and not a failure.", "ไม่ใช่ผ่านและไม่ใช่ไม่ผ่าน"], RUNS],
  interrupted: ["runner", "", "measured", ["Broken off", "ถูกตัดจบ"], ["Runs whose caller or runner went away.", "การรันที่ตัวเรียกหรือตัวรันหายไป"], ["Not a pass and not a failure.", "ไม่ใช่ผ่านและไม่ใช่ไม่ผ่าน"], RUNS],
  cleaned: ["runner", "%", "measured", ["Stopped runs that left nothing behind", "การหยุดที่เก็บกวาดครบ"], ["Of the runs that the runner stopped, those after which it found no other process of the run.", "ในการรันที่ถูกหยุด มีกี่ครั้งที่ไม่พบ process ค้างเลย"], ["The others are partial, or could not be told.", "ที่เหลือคือเก็บได้บางส่วนหรือบอกไม่ได้"], RUNS],
  overhead: ["runner", "s", "measured", ["Time the runner adds to a run, middle", "เวลาที่ตัวรันเพิ่มต่อครั้ง ค่ากลาง"], ["Time of the runner before the result was written, without the test and without waiting for others.", "เวลาของตัวรันก่อนบันทึกผล ไม่รวมตัว test และไม่รวมเวลารอคิว"], ["Leaves out about a tenth of a second for its start, and the look for leftover processes at the end.", "ไม่รวมช่วงเริ่มโปรแกรมราวหนึ่งในสิบวินาที และการตรวจ process ค้างตอนจบ"], RUNS],
  saved: ["runner", "s", "estimated", ["Machine time not spent", "เวลาเครื่องที่ไม่ต้องใช้"], ["The seconds that the runs took whose results were shared or reused, less what the runner added to all runs.", "วินาทีของการรันที่ผลถูกใช้ร่วมหรือใช้ซ้ำ หักเวลาที่ตัวรันเพิ่มให้ทุกการรัน"], ["Assumes that each would have run otherwise, and as long. It is time of the machine, not of a person.", "สมมติว่าถ้าไม่มีระบบนี้จะรันทุกครั้งและนานเท่ากัน เป็นเวลาของเครื่อง ไม่ใช่ของคน"], RUNS],
  person: ["runner", "s", "estimated", ["Time saved for a person", "เวลาที่ประหยัดให้คน"], ["How much sooner a person had an answer.", "คนได้คำตอบเร็วขึ้นเท่าไร"], ["Needs a comparison of like tasks with and without instinct. None was made yet.", "ต้องเทียบงานแบบเดียวกันที่ใช้และไม่ใช้ instinct ซึ่งยังไม่ได้ทำ"], RUNS],
  coverage: ["quality", "%", "measured", ["Finished work with evidence", "งานเสร็จที่มีหลักฐาน"], ["Of the work reported as done, what has a real commit, a run seen here, an unchanged file, or the owner's word.", "ในงานที่รายงานว่าเสร็จ มีกี่งานที่มี commit จริง การรันที่เครื่องเห็น ไฟล์ที่ไม่เปลี่ยน หรือคำตัดสินของเจ้าของ"], ["Evidence is not proof. See the next number.", "มีหลักฐานยังไม่เท่ากับพิสูจน์แล้ว ดูตัวเลขถัดไป"], JUDGED],
  verified: ["quality", "%", "measured", ["Finished work that is proven", "งานเสร็จที่พิสูจน์แล้ว"], ["Of the work reported as done, what a check proves for the files as they are now, or what the owner accepted because no test can check it.", "ในงานที่รายงานว่าเสร็จ มีกี่งานที่การตรวจพิสูจน์แล้วบนไฟล์ปัจจุบัน หรือเจ้าของรับแล้วเพราะเป็นงานที่ไม่มี test"], ["Says what the check shows, and not that the check was wide enough.", "บอกตามผลการตรวจ ไม่ได้บอกว่าการตรวจครอบคลุมพอ"], JUDGED],
  bare: ["quality", "", "measured", ["Finished work without any evidence", "งานเสร็จที่ไม่มีหลักฐานเลย"], ["Work reported as done with nothing to check.", "งานที่รายงานว่าเสร็จแต่ไม่มีอะไรให้ตรวจ"], ["Does not mean that the work was not done.", "ไม่ได้แปลว่าไม่ได้ทำงาน"], JUDGED],
  first: ["quality", "%", "measured", ["Passed at the first check", "ตรวจครั้งแรกแล้วผ่าน"], ["Of the work with its own checks, what passed the first one. Checks made to show the fault are left out.", "ในงานที่มีการตรวจของตัวเอง มีกี่งานที่ครั้งแรกผ่าน ไม่รวมการตรวจเพื่อแสดงอาการก่อนแก้"], ["Only checks that were linked to the work. One check that several pieces of work name counts for each of them.", "เฉพาะการตรวจที่เชื่อมกับงาน การตรวจเดียวที่หลายงานอ้างนับให้ทุกงาน"], JUDGED],
  failed: ["quality", "%", "measured", ["Work whose newest check fails", "งานที่ผลล่าสุดไม่ผ่าน"], ["Of the work that was checked, what fails now.", "ในงานที่เคยตรวจ มีกี่งานที่ตอนนี้ไม่ผ่าน"], ["Work that the owner turned down without a failing check is not counted.", "ไม่นับงานที่เจ้าของไม่รับโดยไม่มีการตรวจที่ล้ม"], JUDGED],
  stale: ["quality", "%", "measured", ["Proof that is out of date", "หลักฐานที่หมดอายุ"], ["Of the work that was proven once, what changed since.", "ในงานที่เคยพิสูจน์แล้ว มีกี่งานที่เปลี่ยนไปหลังจากนั้น"], ["A later change to the same file by other work counts too. Work whose files cannot be read is in neither number.", "งานอื่นที่แก้ไฟล์เดียวกันภายหลังก็นับด้วย งานที่อ่านไฟล์ไม่ได้ไม่อยู่ในทั้งสองตัวเลข"], JUDGED],
  redo: ["quality", "%", "measured", ["Tasks done again", "อัตรางานที่ต้องทำซ้ำ"], ["Of the named tasks that were done, those that were started again.", "ในงานที่มีชื่อและเคยเสร็จ มีกี่งานที่เริ่มใหม่"], ["Only when the agent logs both.", "เห็นเฉพาะเมื่อ agent จดทั้งสองครั้ง"], LOG],
  caught: ["quality", "", "measured", ["Faults found before the work was called done", "ข้อผิดพลาดที่เจอก่อนบอกว่าเสร็จ"], ["Checks linked to a work that failed before its done entry and passed later.", "การตรวจของงานที่ล้มก่อนรายการเสร็จ และผ่านในภายหลัง"], ["Failures made on purpose, to show the fault first, are left out only when they were named so.", "ตัดการล้มที่ตั้งใจออกได้เฉพาะเมื่อระบุไว้"], JUDGED],
  owner: ["quality", "", "measured", ["Work that waits for you", "งานที่รอคุณตัดสิน"], ["Work that asks for the owner's decision now.", "งานที่ขอการตัดสินของเจ้าของตอนนี้"], ["", ""], JUDGED],
};
// Something this computer can check itself: a commit in git, a run it saw, a file that did not change, the owner's word.
// What shows the state before the work is no evidence of the work.
const after = (r) => r.seen && !r.before && r.link !== "before";
export const seen = (w) => Boolean(w.commits.length || w.runs.some(after) || w.artifacts.some((a) => a.state === "intact" && !a.before) || w.approval === "accepted");
export const proven = (w) => w.verification === "VERIFIED";
const week = (t) => { const d = new Date(t); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return lib.day(d); };

export function measure(s, activity, { days = 30, now = new Date() } = {}) {
  const since = new Date(now.getTime() - days * 864e5), recent = (t) => t && new Date(t) >= since && new Date(t) <= now;
  const names = new Set(s.projects.map((p) => p.name)), repos = s.projects.flatMap((p) => p.repos);
  const works = s.projects.flatMap((p) => p.works).filter((w) => recent(w.ended || w.updated)), done = works.filter((w) => w.stage === "done");
  const all = repos.map((r) => r.runs.filter((x) => x.exec).sort((a, b) => String(a.at).localeCompare(b.at)));
  // A folder that was copied whole brings its record with it, and the same line is still one run. Lines that only share a
  // number are two.
  const told = new Set(), first = (x) => { const k = JSON.stringify(x); return !told.has(k) && Boolean(told.add(k)); };
  const fresh = new Set(all.flat().filter((x) => recent(x.at) && first(x))), runs = [...fresh];
  const shared = s.projects.flatMap((p) => p.repos.flatMap((r) => r.shared).filter((x) => recent(x.at) && first(x)).map((x) => ({ ...x, project: p.name }))), swept = repos.flatMap((r) => r.cleanups).filter((x) => recent(x.at) && first(x));
  const values = {}, put = (id, value, n, more = {}) => { values[id] = { value: value === null || n === 0 ? null : round(value, more.digits ?? 1), n, ...more }; };
  const count = (id, xs, of) => put(id, xs.length, of, { num: xs.length, den: of, digits: 0 });
  const share = (id, xs, of) => put(id, of.length ? (100 * xs.length) / of.length : null, of.length, { num: xs.length, den: of.length });
  const middle = (id, xs, den = xs.length) => put(id, xs.length >= MIN_MEDIAN ? median(xs) : null, xs.length, { num: xs.length, den, need: MIN_MEDIAN });

  const took = done.map((w) => w.minutes).filter((x) => typeof x === "number");
  middle("duration", took, done.length);
  put("duration90", took.length >= MIN_P90 ? p90(took) : null, took.length, { num: took.length, den: done.length, need: MIN_P90 });
  for (const id of ["agent", "rework", "waiting", "person"]) put(id, null, 0, { never: true });
  const tasks = works.filter((w) => w.task && w.entries.length);
  count("reopened", tasks.filter((w) => w.reopened), tasks.length);
  const ended = runs.filter((x) => typeof x.seconds === "number");
  put("machine", ended.reduce((a, x) => a + x.seconds, 0), ended.length, { num: ended.length, den: runs.length });
  put("clock", union(ended.filter((x) => x.started).map((x) => [Date.parse(x.started), Date.parse(x.started) + x.seconds * 1000])) / 1000, ended.length, { num: ended.length, den: runs.length });
  let broke = 0, again = 0;
  for (const list of all) list.forEach((x, i) => {
    if (!fresh.has(x)) return;
    const past = list.slice(0, i).filter((y) => sameCheck(x, y) && ["pass", "fail", "timeout"].includes(y.result));
    if (isRed(x) && past.length && past.at(-1).result === "pass" && past.at(-1).input !== x.input) broke++;
    if (x.input && past.some((y) => y.input === x.input && JSON.stringify(y.env) === JSON.stringify(x.env))) again++;
  });
  put("regressions", broke, runs.length, { num: broke, den: runs.length, digits: 0 });
  put("retries", again, runs.length, { num: again, den: runs.length, digits: 0 });

  put("runs", runs.length, runs.length, { num: runs.length, den: runs.length, digits: 0 });
  const day = (t) => lib.day(new Date(t)), key = (run, x) => `${x.project} ${run} ${x.session || day(x.at)}`;
  const by = new Map(activity.rows.filter((x) => x.decision === "reuse" && x.run && names.has(x.project) && recent(x.at)).map((x) => [key(x.run, x), x])), taken = new Set(shared.map((x) => key(x.of, x)));
  const answers = runs.length + shared.length + by.size, extra = [...by].filter(([k]) => !taken.has(k)).map(([, x]) => x);
  // The answers of policy are known only when a build that records them was at work in this time.
  const heard = activity.rows.some((x) => x.kind === "policy" && recent(x.at) && names.has(x.project));
  put("reused", heard || by.size ? by.size : null, answers, { num: by.size, den: answers, digits: 0 });
  put("shared", shared.length, answers, { num: shared.length, den: answers, digits: 0 });
  put("prevented", heard || shared.length + extra.length ? shared.length + extra.length : null, answers, { num: shared.length + extra.length, den: answers, digits: 0 });
  middle("queue", runs.map((x) => x.queued).filter((x) => x > 0), runs.length);
  for (const [id, result] of [["timeouts", "timeout"], ["cancelled", "cancelled"], ["interrupted", "interrupted"]]) count(id, runs.filter((x) => x.result === result), runs.length);
  share("cleaned", swept.filter((x) => x.state === "done"), swept);
  Object.assign(values.cleaned, { parts: Object.fromEntries(["done", "partial", "unknown"].map((k) => [k, swept.filter((x) => x.state === k).length])) });
  const over = runs.map((x) => x.over).filter((x) => typeof x === "number");
  middle("overhead", over, runs.length);
  const known = [...shared, ...extra].filter((x) => typeof x.spared === "number"), gross = known.reduce((a, x) => a + x.spared, 0), cost = over.reduce((a, x) => a + x, 0);
  put("saved", known.length ? gross - cost : null, known.length, { num: round(gross), den: round(cost) });

  const own = (w) => w.runs.filter((r) => after(r) && r.link !== "same files"), checked = works.filter((w) => w.runs.some(after));
  share("coverage", done.filter(seen), done);
  share("verified", done.filter(proven), done);
  count("bare", done.filter((w) => !seen(w)), done.length);
  const mine = works.filter((w) => own(w).length);
  share("first", mine.filter((w) => own(w)[0].result === "pass"), mine);
  share("failed", checked.filter((w) => w.verification === "FAILED" && (w.approval !== "rejected" || w.why?.some((x) => x.code === "red"))), checked);
  const once = works.filter((w) => ["VERIFIED", "STALE"].includes(w.verification));
  share("stale", once.filter((w) => w.verification === "STALE"), once);
  const finished = tasks.filter((w) => w.stage === "done" || w.reopened);
  share("redo", finished.filter((w) => w.reopened), finished);
  const found = mine.reduce((n, w) => n + own(w).filter((r) => ["fail", "timeout"].includes(r.result) && w.ended && r.at < w.ended && own(w).some((p) => p.result === "pass" && p.cmd === r.cmd && p.at > r.at)).length, 0);
  put("caught", found, mine.length, { num: found, den: mine.length, digits: 0 });
  count("owner", works.filter((w) => w.status === "PENDING OWNER REVIEW" || w.approval === "waiting"), works.length);

  // A line over time needs two weeks that each hold enough.
  const weekly = (rows, at, value) => { const m = new Map(); for (const x of rows) { const k = week(at(x)); m.set(k, [...(m.get(k) || []), x]); } const out = [...m].sort().filter(([, xs]) => xs.length >= MIN_WEEK).map(([k, xs]) => ({ week: k, n: xs.length, value: round(value(xs)) })); return out.length > 1 ? out : null; };
  const trends = {
    verified: weekly(done, (w) => w.ended || w.updated, (xs) => (100 * xs.filter((w) => w.verification === "VERIFIED").length) / xs.length),
    coverage: weekly(done, (w) => w.ended || w.updated, (xs) => (100 * xs.filter(seen).length) / xs.length),
    runs: weekly(runs, (x) => x.at, (xs) => xs.length), machine: weekly(ended, (x) => x.at, (xs) => xs.reduce((a, x) => a + x.seconds, 0)),
  };
  const kinds = {};
  for (const w of done) if (typeof w.minutes === "number") kinds[w.work || "not said"] = (kinds[w.work || "not said"] || 0) + 1;
  return {
    from: since.toISOString(), to: now.toISOString(), days, damaged: repos.reduce((n, r) => n + (r.gaps || 0), 0),
    metrics: Object.entries(METRICS).map(([id, [group, unit, how, name, means, limit, source]]) => ({ id, group, unit, how, name, means, limit, source, ...values[id], trend: trends[id] || null })),
    // Whether there is anything to compare a later month with. The target of 30% stays a guess until both groups are full.
    target: { goal: 30, need: NEED, have: took.length, kinds, ready: Object.values(kinds).some((n) => n >= NEED), proven: null },
  };
}

export const shown = (m) => (m.value === null ? (m.never ? "N/A" : "insufficient data") : `${m.how === "estimated" ? "about " : ""}${m.value}${m.unit ? ` ${m.unit}` : ""}`);
export function text(d) {
  const out = [`# Numbers from ${d.from.slice(0, 10)} to ${d.to.slice(0, 10)}`];
  for (const [g, name] of [["task", "Tasks"], ["runner", "Test runner"], ["quality", "Quality"]]) {
    out.push("", `## ${name}`);
    for (const m of d.metrics.filter((x) => x.group === g)) out.push(`${m.name[0].padEnd(44)} ${shown(m).padEnd(20)} ${m.how}, ${m.never ? m.limit[0] : m.id === "saved" && m.value !== null ? `${m.num}s not repeated less ${m.den}s added, ${m.n} results` : `${m.num ?? 0} of ${m.den ?? 0}`}`);
  }
  if (d.damaged) out.push("", `${d.damaged} results in the record of the tests cannot be read. They are in no number, so each count of runs is the least there was.`);
  out.push("", `The target of ${d.target.goal}% less time is a guess and not proven. It needs ${d.target.need} timed tasks of one kind on each side, and there are ${d.target.have} in all.`);
  return out.join("\n");
}

if (lib.isMain(import.meta.url)) {
  const { o } = lib.readArgs(process.argv.slice(2), {
    usage: `Usage: metrics.mjs [--project <p> | --group <g> | --all] [--days 30] [--json]
Numbers about tasks, the test runner and the evidence. It reads and writes nothing. --json also holds what each number means.`,
    options: { project: "value", group: "value", all: "flag", days: "number", json: "flag" }, commands: { show: "project group all days json" }, fallback: "show", oneOf: [["project", "group", "all"]],
  });
  const days = Number(o.days ?? 30);
  if (!(days > 0)) lib.misuse("--days needs a positive number");
  const d = measure(survey({ ...o, dir: path.resolve(o.dir || process.cwd()) }), readActivity(process.env, new Date(Date.now() - days * 864e5)), { days });
  console.log(o.json ? JSON.stringify(d, null, 2) : text(d));
}
