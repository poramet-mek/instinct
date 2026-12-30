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
  assert.throws(() => to("nowhere.md"), /nowhere\.md, which is not there/);
});
