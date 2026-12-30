import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { collect, markdown } from "./build.mjs";

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "../.."), guide = path.join(repo, "docs/guide");
const texts = () => JSON.parse(fs.readFileSync(path.join(here, "skills.json"), "utf8"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "portal test "));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("the page in the guide is made from the guide as it is now", () => {
  const r = spawnSync(process.execPath, [path.join(here, "build.mjs"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});

test("a changed guide or a wrong option is noticed, and a check writes nothing", () => {
  for (const d of ["scripts/portal", "docs", "skills"]) fs.cpSync(path.join(repo, d), path.join(tmp, d), { recursive: true });
  const run = (...args) => spawnSync(process.execPath, [path.join(tmp, "scripts/portal/build.mjs"), ...args], { encoding: "utf8" });
  const page = path.join(tmp, "docs/guide/portal.html"), before = fs.readFileSync(page, "utf8");
  fs.appendFileSync(path.join(tmp, "docs/guide/setup.md"), "\nบรรทัดใหม่\n");
  assert.match(run("--check").stderr, /out of date/);
  assert.equal(run("--chekc").status, 1);
  assert.equal(fs.readFileSync(page, "utf8"), before);
  assert.equal(run().status, 0);
  assert.match(fs.readFileSync(page, "utf8"), /บรรทัดใหม่/);
  // Git may write the page with Windows line endings. That is not a change.
  fs.writeFileSync(page, fs.readFileSync(page, "utf8").replace(/\n/g, "\r\n"));
  assert.equal(run("--check").status, 0);
});

test("every skill has its text, and a text needs its skill", () => {
  const { skills, examples } = collect();
  assert.equal(skills.length, fs.readdirSync(path.join(repo, "skills")).filter((d) => fs.existsSync(path.join(repo, "skills", d, "SKILL.md"))).length);
  assert.deepEqual(examples.map((e) => e.id), ["general", "game", "backoffice"]);
  const change = (fn) => { const t = texts(); fn(t); return () => collect(repo, t); };
  assert.throws(change((t) => { delete t["write-spec"]; }), /write-spec is in the guide and has no text/);
  assert.throws(change((t) => { t.gone = t["write-spec"]; }), /gone has a text and is not in/);
  assert.throws(change((t) => { t["write-spec"].see.skill = "nowhere"; }), /write-spec points to a skill that is not there: nowhere/);
  assert.throws(change((t) => { t["write-spec"].get = ""; }), /write-spec has no get/);
});

test("every playbook has its text and steps, and the flow points to what is there", () => {
  const { playbooks, skills } = collect();
  assert.deepEqual(playbooks.map((p) => `${p.name}.md`).sort(), fs.readdirSync(path.join(repo, "skills/instinct/playbooks")).sort());
  for (const p of playbooks) assert.match(p.steps, /<ol><li>/, p.name);
  assert.deepEqual(playbooks.find((p) => p.name === "bug-fix").skills, ["prove-change", "explain-history", "design-code", "write-test-first", "stress-test"]);
  // A link in the steps that names a playbook or a skill has its page.
  const pages = new Set([...playbooks.map((p) => `#/p/${p.name}`), ...skills.map((s) => `#/s/${s.name}`)]);
  for (const p of playbooks) for (const [, to] of p.steps.matchAll(/href="(#\/[ps]\/.*?)"/g)) assert.ok(pages.has(to), `${p.name}: ${to}`);
  const change = (fn) => { const t = JSON.parse(fs.readFileSync(path.join(here, "playbooks.json"), "utf8")); fn(t); return () => collect(repo, texts(), t); };
  assert.throws(change((t) => { delete t.playbooks.eval; }), /playbook eval is in the guide and has no text/);
  assert.throws(change((t) => { t.playbooks.gone = t.playbooks.eval; }), /playbook gone has a text and is not in/);
  assert.throws(change((t) => { t.playbooks.eval.flow = []; }), /playbook eval has no flow/);
  assert.throws(change((t) => { t.flow.chains[0].path.push("p/nowhere"); }), /points to p\/nowhere, which is not there/);
});

test("Markdown keeps code as it is, nests lists, and escapes the rest", () => {
  const md = (s) => markdown(s, guide);
  assert.match(md("```text\n/a <b>\n\n# not a heading\n```"), /<pre>\/a &lt;b&gt;\n\n# not a heading<\/pre>/);
  assert.equal(md("1. one\n2. two\n\n   more\n\n3. three"), "<ol><li>one</li><li>two<p>more</p></li><li>three</li></ol>");
  assert.match(md("1. run\n\n   ```text\n   go\n   ```\n2. next"), /^<ol><li>run<div class="code"><pre>go<\/pre>.*<\/li><li>next<\/li><\/ol>$/);
  assert.equal(md("a <i> `**x** <y>` **b**"), "<p>a &lt;i&gt; <code>**x** &lt;y&gt;</code> <b>b</b></p>");
  assert.match(md("| a | b |\n|---|---|\n| `x\\|y` | 2 |"), /<th>b<\/th>.*<td><code>x\|y<\/code><\/td><td>2<\/td>/);
  assert.throws(() => md("```text\nopen"), /has no end/);
});

test("a link goes to the portal's own page, or to a file that is there", () => {
  const to = (s) => /href="(.*?)"/.exec(markdown(`[x](${s})`, guide))[1];
  assert.equal(to("setup.md"), "#/setup");
  assert.equal(to("./skills/03-design-and-plan.md#write-spec"), "#/s/write-spec");
  assert.equal(to("../harness/README.md"), "../harness/README.md");
  assert.equal(to("usage.md"), "#/flow");
  assert.equal(to("playbooks/README.md#กฎที่ใช้ร่วมกัน"), "#/playbooks");
  assert.equal(to("playbooks/05-ship.md#opening-a-pr-เปิด-pr"), "#/p/opening-a-pr");
  const inPlaybooks = markdown("[a](../unattended.md#x) [b](../../../skills/instinct/SKILL.md)", guide, "playbooks");
  assert.equal(inPlaybooks, '<p><a href="unattended.md#x">a</a> b</p>');
  assert.throws(() => to("nowhere.md"), /nowhere\.md, which is not there/);
});
