// The owner's page: what is in the file, what it may do in a browser, and that it says the same as the commands.
// (n) in the name of a test is the case of the acceptance list in docs/task/evidence-observability.md.
// Run: node --test skills/instinct/scripts/project/evidence-page.test.mjs
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { serve } from "./dashboard.mjs";
import { collect, wordsOf } from "./evidence-page.mjs";
import { git, HOME, put, repo as made, run, start, suite, tmp } from "./testkit.mjs";

const repo = (name, ...more) => made(name, "--mode", "ask", ...more), pass = suite("page ok");
const ok = (r) => { assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout; };
const add = (root, text, ...more) => ok(run(["add", "--kind", "done", "--text", text, ...more], root, { script: "worklog.mjs" }));
const commit = (root, file, text) => { put(root, file, text); git(root, "add", "-A"); git(root, "commit", "-q", "-m", file); return git(root, "rev-parse", "HEAD"); };
let n = 0;
const page = (cwd, ...args) => { const file = path.join(tmp, `page ${++n}.html`); ok(run(["evidence", "--out", file, ...args], cwd, { script: "dashboard.mjs" })); const html = fs.readFileSync(file, "utf8"); return { html, data: JSON.parse(html.match(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/)[1]) }; };
const env = (home) => ({ ...process.env, INSTINCT_HOME: home });

test("(18) a home with nothing in it makes a page and says so", () => {
  const home = path.join(tmp, "empty home"), out = path.join(tmp, "empty.html");
  ok(run(["evidence", "--out", out], tmp, { script: "dashboard.mjs", env: { INSTINCT_HOME: home } }));
  assert.match(fs.readFileSync(out, "utf8"), /"projects":\[\],"works":\[\]/);
  assert.equal(fs.existsSync(home), false, "looking made nothing");
});

test("nothing in a record can become part of the page, and the page may load, send and run nothing else", () => {
  const evil = '</script><script>alert(1)</script><img src=x onerror=alert(2)> \u2028 "\'', r = repo("evil");
  add(r, evil, "--task", "evil");
  const { html, data } = page(r, "--project", "evil");
  assert.equal(data.works[0].title.includes("<img"), true, "it is there as text");
  assert.equal(html.match(/<script/g).length, 2);
  assert.equal(html.includes("<img src=x"), false);
  const rule = html.match(/Content-Security-Policy" content="([^"]+)"/)[1], hash = (s) => `'sha256-${crypto.createHash("sha256").update(s).digest("base64")}'`;
  assert.ok(rule.startsWith("default-src 'none'; img-src data:;") && !/unsafe|https?:|\*/.test(rule));
  assert.ok(rule.includes(`script-src ${hash(html.match(/<script>([\s\S]*?)<\/script>/)[1])}`));
  assert.ok(rule.includes(`style-src ${hash(html.match(/<style>([\s\S]*?)<\/style>/)[1])}`));
  const js = fs.readFileSync(new URL("./evidence-page.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\b|new Function|fetch\(|XMLHttpRequest|WebSocket|sendBeacon|window\.open/);
});

test("only a small picture that is the recorded one, and is a picture, goes into the page", () => {
  const r = repo("shots"), png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(50)]);
  for (const [file, data] of [["good.png", png], ["changed.png", png], ["fake.png", "<svg onload=alert(1)>"], ["big.png", Buffer.concat([png, Buffer.alloc(600 << 10)])]]) { fs.mkdirSync(path.join(r, ".scratch"), { recursive: true }); fs.writeFileSync(path.join(r, ".scratch", file), data); }
  add(r, "shots", "--work", "ui", "--task", "s", ...["good", "changed", "fake", "big"].flatMap((f) => ["--evidence", `.scratch/${f}.png`]));
  fs.appendFileSync(path.join(r, ".scratch/changed.png"), "x");
  const { data } = page(r, "--project", "shots"), w = data.works[0];
  assert.deepEqual(w.artifacts.map((a) => a.state), ["intact", "changed", "intact", "intact"]);
  assert.deepEqual(Object.keys(data.images[w.id]), ["0"]);
  assert.ok(data.images[w.id][0].startsWith("data:image/png;base64,"));
});

test("(35) the commands, their JSON and the page say the same", () => {
  const r = repo("same", "--test", `full=${pass}`), c = commit(r, "a.txt", "1"), id = ok(run(["run", "--tier", "focused", "--", pass], r)).match(/^run id: (\w+)/m)[1];
  add(r, "proven", "--work", "bug", "--evidence", c, "--evidence", id);
  add(r, "proven and asked", "--work", "bug", "--task", "asked", "--evidence", c, "--evidence", id, "--needs-owner");
  add(r, "words");
  const { data } = page(r, "--project", "same"), said = ok(run(["status", "--project", "same"], r, { script: "evidence.mjs" })), told = JSON.parse(ok(run(["status", "--project", "same", "--json"], r, { script: "evidence.mjs" })));
  const brief = (works) => works.map((w) => [w.id, w.status, w.stage, w.approval, w.verification]).sort();
  assert.deepEqual(brief(data.works), brief(told.works));
  assert.deepEqual(data.works.map((w) => w.status).sort(), ["PENDING OWNER REVIEW", "REPORTED", "VERIFIED"]);
  for (const s of ["VERIFIED", "REPORTED", "PENDING OWNER REVIEW"]) assert.match(said, new RegExp(`^${s}\\s+same`, "m"));
  const numbers = JSON.parse(ok(run(["--project", "same", "--json"], r, { script: "metrics.mjs" }))), pick = (d) => d.metrics.map((m) => [m.id, m.value, m.num, m.den]);
  assert.deepEqual(pick(data.metrics), pick(numbers));
  assert.deepEqual(numbers.metrics.filter((m) => ["verified", "bare"].includes(m.id)).map((m) => [m.num, m.den]), [[2, 3], [1, 3]]);
  const line = ok(run(["evidence", "--project", "same", "--out", path.join(tmp, "line.html")], r, { script: "dashboard.mjs" }));
  assert.match(line, /3 reported done: 2 proven\. By status: 1 verified, 1 waiting for you, 0 out of date, 0 failed, 1 reported only/);
  assert.deepEqual(brief(JSON.parse(ok(run(["evidence", "--project", "same", "--json"], r, { script: "dashboard.mjs" }))).works), brief(told.works));
});

test("a page says when it was checked, that it stays as it is, and how to make it again", () => {
  const r = repo("again", "--test", `full=${pass}`), c = commit(r, "a.txt", "1"), id = ok(run(["run", "--tier", "focused", "--", pass], r)).match(/^run id: (\w+)/m)[1], out = path.join(tmp, "again page.html");
  add(r, "w", "--evidence", c, "--evidence", id);
  const make = (cwd, ...args) => ok(run(["evidence", ...args], cwd, { script: "dashboard.mjs" })), data = () => JSON.parse(fs.readFileSync(out, "utf8").match(/id="data">([\s\S]*?)<\/script>/)[1]);
  const said = make(tmp, "--project", "again", "--out", "again page.html", "--lang", "th"), first = data();
  assert.deepEqual([first.live, first.works[0].status, first.at <= first.made], [false, "VERIFIED", true]);
  assert.ok(said.includes(first.command) && first.command.includes(out.replace(/\\/g, "/")), "the whole place of the page, so that the line works from any folder");
  put(r, "a.txt", "2");
  assert.equal(data().works[0].status, "VERIFIED", "the file is a snapshot");
  const line = first.command.match(/"[^"]*"|\S+/g).map((x) => x.replace(/^"|"$/g, ""));
  assert.equal(line[0], "node");
  ok(run(line.slice(2), r, { script: "dashboard.mjs" }));
  assert.deepEqual([data().works[0].status, data().lang, data().at > first.at], ["STALE", "th", true]);
  assert.equal(data().command, first.command);
  const js = fs.readFileSync(new URL("./evidence-page.js", import.meta.url), "utf8");
  assert.match(js, /D\.live \? "fresh" : "still"/);
  assert.match(js, /D\.live \? h\("button"[^\n]*location\.reload/, "only a page that a server makes anew has the button");
});

test("(19)(38) a damaged line costs only itself, and the page says that it is missing", () => {
  const r = repo("damaged");
  add(r, "before");
  const dir = path.join(HOME, "worklog/g/damaged"), file = path.join(dir, fs.readdirSync(dir)[0]);
  fs.appendFileSync(file, '{"ts":"2026-01-01T00:00');
  add(r, "after");
  const { data } = page(r, "--project", "damaged");
  assert.deepEqual(data.works.map((w) => w.title).sort(), ["after", "before"]);
  assert.equal(data.projects[0].bad, 1);
});

test("(34) work that is logged while the page is made leaves a whole page", async () => {
  const r = repo("busy");
  add(r, "first");
  const writers = Array.from({ length: 6 }, (_, i) => start(["add", "--kind", "done", "--text", `during ${i}`], r, { script: "worklog.mjs" }));
  const pages = [page(r, "--project", "busy"), page(r, "--project", "busy")];
  await Promise.all(writers.map((w) => w.done));
  for (const p of pages) { assert.equal(p.data.projects[0].bad, 0); assert.ok(p.data.works.length >= 1 && p.data.works.length <= 7); }
  assert.equal(page(r, "--project", "busy").data.works.length, 7);
});

test("(36) five thousand entries make a page in seconds", () => {
  const r = repo("many"), rows = Array.from({ length: 5000 }, (_, i) => JSON.stringify({ ts: new Date(Date.now() - i * 60000).toISOString(), project: "many", group: "g", kind: "done", task: null, ticket: "NO-TICKET", text: `entry ${i}`, evidence: [], branch: "main", session: null }));
  put(path.join(HOME, "worklog/g/many"), "2026-01.jsonl", `${rows.join("\n")}\n`);
  const t = performance.now(), { html, data } = page(r, "--project", "many"), ms = performance.now() - t;
  assert.equal(data.works.length, 5000);
  assert.ok(ms < 20000, `${Math.round(ms)} ms`);
  assert.ok(html.length < 12 << 20, `${html.length} bytes`);
});

test("the open dashboard gives the page at /evidence, to this computer only", async () => {
  const server = serve({ dir: tmp }, env(HOME));
  await new Promise((go) => server.listen(0, "127.0.0.1", go));
  const at = `http://127.0.0.1:${server.address().port}`;
  try {
    const r = await fetch(`${at}/evidence`), text = await r.text();
    assert.equal(r.status, 200);
    assert.match(text, /"live":true/);
    assert.match(await (await fetch(at)).text(), /href="evidence"/);
    assert.equal((await fetch(`${at}/evidence`, { method: "POST" })).status, 404);
  } finally { server.close(); server.closeAllConnections?.(); }
});

test("(33) making the page changes nothing in the home folder or the project", () => {
  const r = repo("still"), tree = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const p = path.join(e.parentPath, e.name), s = fs.statSync(p); return `${p} ${s.size} ${s.mtimeMs}`; }).sort();
  add(r, "x", "--evidence", commit(r, "x.txt", "1"));
  const before = [tree(HOME), tree(r)];
  page(r, "--all");
  assert.deepEqual([tree(HOME), tree(r)], before);
});

test("every sentence about the installs of this computer has its Thai form", () => {
  const d = collect({ all: true, dir: tmp }, env(HOME));
  assert.deepEqual(wordsOf(d.health).lost, []);
});
