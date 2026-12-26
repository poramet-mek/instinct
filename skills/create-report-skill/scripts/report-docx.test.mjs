// Run: node --test skills/create-report-skill/scripts/report-docx.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "report docx test ")); // the space is deliberate
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const HOME = path.join(tmp, "home");
const run = (...args) => spawnSync(process.execPath, [path.join(here, "report-docx.mjs"), ...args], { cwd: tmp, encoding: "utf8", env: { ...process.env, INSTINCT_HOME: HOME } });
const read = (file) => run("read", file).stdout.replace(/^<!-- read from \w+ -->\n/, "");
const draft = (name, text) => { fs.writeFileSync(path.join(tmp, name), text); return name; };

const WEEK = `| | |
|---|---|
| ชื่อพนักงาน | สมชาย ใจดี |
| ประจำวันที่ | 14 – 18 ธันวาคม 2569 |

## Project / Main Task: Shop

### Summary

- Refunds & "fees" now round <up> like charges do.

### Tasks Completed

- [PAY-12] แก้ยอดเงินคืน for the $& case
  - Old receipts keep their total.

### Issues / Blockers

## Project / Main Task: Training

### Summary

- Held two sessions.
`;

test("a draft becomes a Word file that reads back word for word, first with the default look and then in the look of the last report", () => {
  assert.equal(run("fill", draft("a.md", WEEK), "--out", "out/a.docx").status, 0);
  assert.equal(read("out/a.docx").trim(), WEEK.trim());

  // The next week, in the look of the one before: a new date, one project fewer, a section the template lacks.
  const next = WEEK.replace("14 – 18", "21 – 25").replace(/\n## Project \/ Main Task: Training[\s\S]*/, "\n### Risks\n\n- The bank changes its file format.\n");
  const r = run("fill", draft("b.md", next.replace(/\n/g, "\r\n")), "--template", "out/a.docx", "--out", "out/b.docx");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Shop: Summary 1, Tasks Completed 2, Issues \/ Blockers 0, Risks 1\nnote: "Risks" is not a section of the template/);
  const back = read("out/b.docx");
  assert.equal(back.trim(), next.trim());
  assert.ok(!/14 – 18|Training/.test(back), "nothing of the last report stays");
});

test("a report is never overwritten, and a field of the template is never left at last week's value", () => {
  assert.equal(run("fill", draft("c.md", WEEK), "--out", "c.docx").status, 0);
  const before = fs.readFileSync(path.join(tmp, "c.docx"));
  const again = run("fill", "c.md", "--out", "c.docx");
  assert.equal(again.status, 1);
  assert.match(again.stderr, /already exists\. Nothing was written/);
  assert.deepEqual(fs.readFileSync(path.join(tmp, "c.docx")), before);

  const noDate = run("fill", draft("d.md", WEEK.replace(/\| ประจำวันที่.*\n/, "")), "--template", "c.docx", "--out", "d.docx");
  assert.equal(noDate.status, 1);
  assert.match(noDate.stderr, /no value for "ประจำวันที่"/);
  const extra = run("fill", draft("e.md", WEEK.replace("| ประจำวันที่", "| Team | A |\n| ประจำวันที่")), "--template", "c.docx", "--out", "d.docx");
  assert.match(extra.stderr, /no field "Team"/);
  assert.ok(!fs.existsSync(path.join(tmp, "d.docx")));
});

test("a draft with a line nobody can place is refused with its line number", () => {
  assert.match(run("fill", draft("f.md", "## Shop\n\n### Summary\n\nLoose text\n"), "--out", "f.docx").stderr, /^draft line 5: .*Loose text/);
  assert.match(run("fill", draft("g.md", "## Shop\n- too early\n"), "--out", "g.docx").stderr, /^draft line 2: an item needs a section/);
  assert.match(run("read", "f.md").stderr, /not a \.docx file/);
});

test("period writes the dates in both calendars, and takes the month of the last day", () => {
  assert.equal(run("period", "--from", "2026-11-30", "--to", "2026-12-04").stdout, "from 2026-11-30\nto   2026-12-04\nth   30 – 04 ธันวาคม 2569\nen   30 – 04 December 2026\n");
  assert.match(run("period", "--from", "2026-12-07").stdout, /th   07 ธันวาคม 2569/);
  assert.match(run("period").stdout, /^from \d{4}-\d{2}-\d{2}\nto   \d{4}-\d{2}-\d{2}\nth /);
  assert.equal(run("period", "--from", "7 Dec").status, 1);
});

test("update writes the draft into the report itself: what did not change stays, pictures included, and the old file is kept", () => {
  // The smallest PNG header the helper reads: 40 wide, 80 tall.
  const tall = Buffer.alloc(33);
  tall.writeUInt32BE(0x89504e47, 0); tall.writeUInt32BE(40, 16); tall.writeUInt32BE(80, 20);
  fs.writeFileSync(path.join(tmp, "tall (1).png"), tall);
  const shots = (title, n) => `#### ${title}\n${"![Sign in & sale](tall (1).png)\n".repeat(n)}\n`;
  const place = "\n## Project / Main Task: Training";
  assert.equal(run("fill", draft("u.md", WEEK.replace(place, `\n${shots("Screenshots: handheld", 5)}${place}`)), "--out", "u.docx").status, 0);
  const first = run("read", "u.docx").stdout;
  assert.match(first, /### Issues \/ Blockers\n\n> Screenshots: handheld\n> \[table, 5 pictures\] Sign in & sale \|/, "pictures show, and do not pass for items");

  const file = path.join(tmp, "u.docx"), start = fs.readFileSync(file);
  assert.equal(run("update", draft("v.md", first), "--file", "u.docx").status, 0);
  assert.equal(run("read", "u.docx").stdout.split("\n").slice(1).join("\n"), first.split("\n").slice(1).join("\n"));

  const edit = run("read", "u.docx").stdout
    .replace("### Issues / Blockers\n", "### Issues / Blockers\n\n- Waiting for the bank.\n").replace("  - Old receipts keep their total.\n", "")
    .replace(place, `\n${shots("Screenshots: tablet", 1)}${place}`);
  const done = run("update", draft("w.md", edit), "--file", "u.docx");
  assert.equal(done.status, 0, done.stderr);
  const now = read("u.docx");
  assert.match(now, /- Waiting for the bank\.\n\n> Screenshots: handheld\n> \[table, 5 pictures\].*\n> Screenshots: tablet\n> \[table, 1 picture\]/);
  assert.ok(!now.includes("Old receipts"));
  const backups = fs.readdirSync(path.join(HOME, "report-backups")).sort();
  assert.equal(backups.length, 2);
  assert.deepEqual(fs.readFileSync(path.join(HOME, "report-backups", backups[0])), start);

  const stale = run("update", "w.md", "--file", "u.docx");
  assert.equal(stale.status, 1, "someone edited the report after the draft was read");
  assert.match(stale.stderr, /changed after this draft was read/);
  assert.match(run("update", draft("x.md", WEEK), "--file", "u.docx").stderr, /was not read from the report/);
  const short = draft("y.md", run("read", "u.docx").stdout.replace(/## Project \/ Main Task: Training[\s\S]*/, ""));
  assert.match(run("update", short, "--file", "u.docx").stderr, /leaves out "Project \/ Main Task: Training"/);
  assert.equal(run("update", short, "--file", "u.docx", "--remove", "Project / Main Task: Training").status, 0);
  assert.ok(!read("u.docx").includes("Training"));

  fs.writeFileSync(path.join(tmp, "~$docx"), "");
  assert.match(run("update", draft("z.md", run("read", "u.docx").stdout), "--file", "u.docx").stderr, /open in Word/);
});
