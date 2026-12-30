#!/usr/bin/env node
// Makes an invented owner with three projects in a folder of its own, and the evidence page of them. The work goes through
// the real scripts, so every status on the page is one that evidence.mjs worked out. Nothing here is about a real project.
// Usage: node scripts/evidence-demo.mjs <new folder> [--many <n>]
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const S = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../skills/instinct/scripts/project");
const DAY = 864e5, H = 36e5, ago = (ms) => new Date(Date.now() - ms).toISOString();

// A plain picture of a screen, so that the page has something to show. No picture of anybody's screen is used.
function png(w, h, at) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), e = Buffer.alloc(4); n.writeUInt32BE(data.length); e.writeUInt32BE(crc(body)); return Buffer.concat([n, body, e]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.from([0, ...Array.from({ length: w }, (_, x) => at(x, y)).flat()])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}
const screen = (wide) => png(320, 200, (x, y) => (y < 26 ? [32, 72, 92] : x > 20 && x < wide && y > 50 && y < 74 ? [212, 90, 60] : x > 20 && x < 300 && y > 90 && (y - 90) % 28 < 14 ? [214, 222, 226] : [248, 249, 250]));

export function demo(base, { many = 0 } = {}) {
  fs.mkdirSync(base, { recursive: true });
  if (fs.readdirSync(base).length) throw new Error(`${base} is not empty`);
  const home = path.join(base, "home"), store = path.join(home, ".instinct"), at = (...p) => path.join(base, ...p);
  for (const d of [store, path.join(home, "Local"), path.join(home, "Roaming")]) fs.mkdirSync(d, { recursive: true });
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ORCA|INSTINCT|NODE_|CLAUDE|CODEX|AI_AGENT|CURSOR|GEMINI|OPENCODE)/.test(k)));
  // Only node and git from this computer, so that the page shows none of its programs.
  const bin = path.join(base, "bin"), sep = path.delimiter, win = process.platform === "win32", dirOf = (n) => (process.env.PATH || "").split(sep).find((d) => fs.existsSync(path.join(d, win ? `${n}.exe` : n)));
  fs.mkdirSync(bin);
  for (const n of ["claude", "codex"]) fs.writeFileSync(path.join(bin, win ? `${n}.cmd` : n), win ? "@echo 1.0.0\r\n" : "#!/bin/sh\necho 1.0.0\n", { mode: 0o755 });
  for (const k of Object.keys(clean)) if (/^(path|programfiles.*|programw6432|programdata)$/i.test(k)) delete clean[k];
  const env = { ...clean, PATH: [bin, path.dirname(process.execPath), dirOf("git"), ...(win ? [path.join(process.env.SystemRoot, "System32"), path.join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0")] : ["/usr/bin", "/bin"])].filter(Boolean).join(sep), HOME: home, USERPROFILE: home, LOCALAPPDATA: path.join(home, "Local"), APPDATA: path.join(home, "Roaming"), INSTINCT_HOME: store, GIT_CONFIG_GLOBAL: path.join(base, "no-config"), GIT_AUTHOR_NAME: "demo", GIT_AUTHOR_EMAIL: "demo@example.com", GIT_COMMITTER_NAME: "demo", GIT_COMMITTER_EMAIL: "demo@example.com" };
  const AGENT = { claude: { CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: "demo-a" }, codex: { CODEX_THREAD_ID: "demo-b" } };
  const git = (cwd, ...a) => execFileSync("git", ["-c", "core.autocrlf=false", ...a], { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const run = (cwd, script, args, agent) => { const r = spawnSync(process.execPath, [path.join(S, script), ...args], { cwd, env: { ...env, ...AGENT[agent] }, encoding: "utf8", input: "" }); if (r.error) throw r.error; return r.stdout + r.stderr; };
  const put = (root, file, data) => { const p = path.join(root, file); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); };
  const commit = (root, message, files) => { for (const [f, t] of Object.entries(files)) put(root, f, t); git(root, "add", "-A"); git(root, "commit", "-q", "-m", message); return git(root, "rev-parse", "HEAD"); };
  const check = (root, agent, ...args) => run(root, "test-runs.mjs", ["run", "--tier", "focused", ...args], agent).match(/run id: (\w+)/)?.[1];
  const log = (root, agent, text, ...more) => run(root, "worklog.mjs", ["add", "--kind", "done", "--text", text, ...more], agent).match(/^id: (\w+)/m)?.[1];
  const project = (name, lang, files, ...more) => {
    const root = at(name);
    fs.mkdirSync(root);
    git(root, "init", "-q", "-b", "main");
    commit(root, "Start the project", { ".gitignore": ".scratch/\n", "test.mjs": 'import fs from "node:fs"; process.exit(fs.existsSync("broken") ? 1 : 0);\n', ...files });
    const said = run(root, "project.mjs", ["set", "--name", name, "--group", "demo", "--mode", "ask", "--lang", lang, "--trunk", "main", "--upstream", "none", "--full-on", "release", ...more]);
    if (!said.includes("recorded")) throw new Error(said);
    return root;
  };

  for (const a of ["claude", "codex"]) { const r = spawnSync(process.execPath, [path.join(S, "../../../../scripts/install.mjs"), a, "--scope", "user"], { cwd: home, env, encoding: "utf8", input: "" }); if (r.status) throw new Error(r.stdout + r.stderr); }

  const shop = project("shop-web", "th", { "price.mjs": "export const vat = 0.7;\n", "check-price.mjs": 'import { vat } from "./price.mjs"; process.exit(vat === 0.07 ? 0 : 1);\n' }, "--test", "full=node test.mjs");
  // Proven, with the failure before the fix.
  const red = check(shop, "claude", "--", "node check-price.mjs"), fix = commit(shop, "Fix the tax rate", { "price.mjs": "export const vat = 0.07;\n" }), green = check(shop, "claude", "--", "node check-price.mjs");
  run(shop, "worklog.mjs", ["add", "--kind", "start", "--task", "fix-vat", "--text", "แก้ยอดภาษีในใบเสร็จที่คิดเกินสิบเท่า", "--at", ago(3 * H)], "claude");
  log(shop, "claude", "ใบเสร็จคิดภาษี 7% ถูกต้องแล้ว จากเดิมคิด 70%", "--task", "fix-vat", "--work", "bug", "--evidence", fix, "--evidence", green, "--evidence", `before:${red}`);
  // A picture that only a person can judge.
  put(shop, ".scratch/before.png", screen(120)); put(shop, ".scratch/after.png", screen(290));
  const ui = commit(shop, "Show the discount bar on the basket page", { "basket.html": "<p>discount</p>\n" });
  log(shop, "codex", "หน้าตะกร้าแสดงแถบส่วนลดเต็มความกว้าง", "--task", "discount-bar", "--work", "ui", "--evidence", ui, "--evidence", ".scratch/after.png", "--evidence", "before:.scratch/before.png");
  // Proven once, and changed since.
  const search = commit(shop, "Search ignores letter case", { "search.mjs": "export const find = 1;\n" }), found = check(shop, "claude", "--", "node test.mjs -- search");
  log(shop, "claude", "ค้นหาสินค้าได้โดยไม่สนตัวพิมพ์เล็กใหญ่", "--task", "search-case", "--work", "feature", "--evidence", search, "--evidence", found);
  commit(shop, "Tidy the search file", { "search.mjs": "export const find = 2;\n" });
  // The newest check fails.
  const pay = commit(shop, "Retry a card payment once", { "pay.mjs": "export const retry = 1;\n", "check-pay.mjs": "process.exit(1);\n" });
  check(shop, "codex", "--task", "payment-retry", "--", "node check-pay.mjs");
  log(shop, "codex", "จ่ายเงินไม่ผ่านครั้งแรก ระบบลองใหม่ให้หนึ่งครั้ง", "--task", "payment-retry", "--work", "feature", "--evidence", pay);
  // A real commit and no check, and words alone.
  log(shop, "codex", "เพิ่มหน้าติดต่อเรา", "--work", "feature", "--evidence", commit(shop, "Add the contact page", { "contact.html": "<p>hi</p>\n" }));
  log(shop, "claude", "ปรับข้อความในอีเมลยืนยันคำสั่งซื้อให้อ่านง่ายขึ้น");
  log(shop, "claude", `แก้ลิงก์เสียในหน้าแรก commit ${git(shop, "rev-parse", "HEAD").slice(0, 10)}`);

  const api = project("billing-api", "en", { "app.mjs": "export const v = 1;\n", "docs/task/monthly-invoice.md": "---\ntype: task\nstatus: in progress\nticket: PAY-7\n---\n\n# Monthly invoice\n\n**Goal:** a customer gets one invoice for each month, also after a plan change.\n\n- [x] Read the plan history\n- [ ] Write the invoice\n" }, "--test", "full=node test.mjs", "--timeout", "focused=1");
  run(api, "worklog.mjs", ["add", "--kind", "milestone", "--task", "monthly-invoice", "--text", "The plan history is read for a whole month. The invoice is not written yet."], "claude");
  const slow = commit(api, "Read the ledger in pages", { "ledger.mjs": "export const page = 100;\n" });
  run(api, "test-runs.mjs", ["run", "--tier", "focused", "--task", "ledger-pages", "--timeout", "0.02", "--", 'node -e "setInterval(Date,99)"'], "codex");
  log(api, "codex", "The ledger is read in pages of 100 rows", "--task", "ledger-pages", "--work", "feature", "--evidence", slow);
  const round = commit(api, "Round half a cent up", { "round.mjs": "export const up = true;\n" });
  run(api, "test-runs.mjs", ["run", "--tier", "full"], "claude");
  run(api, "test-runs.mjs", ["policy", "--event", "explicit-request", "--scope", "full"], "codex");
  log(api, "claude", "Invoices round half a cent up, as the bank does", "--task", "rounding", "--work", "bug", "--evidence", round, "--needs-owner");
  log(api, "codex", "Keep invoices for ten years, because the tax office may ask for them", "--work", "decision");
  log(api, "codex", "The slow export came from one missing index", "--work", "investigation", "--evidence", "ci:the report is in the wiki", "--evidence", "deadbeef00");
  run(api, "worklog.mjs", ["add", "--kind", "blocked", "--task", "bank-import", "--text", "The bank has not sent the test account yet"], "claude");

  const book = project("handbook", "th", { "README.md": "# คู่มือ\n" });
  put(book, ".scratch/plan.txt", "1");
  log(book, "claude", `จัดหมวดคู่มือพนักงานใหม่ทั้งเล่ม ${"พร้อมย้ายหัวข้อที่ซ้ำกันมาไว้ที่เดียว ".repeat(8)}`, "--work", "docs", "--evidence", commit(book, "Sort the handbook", { "book.md": "# เล่มใหม่\n" }));
  log(book, "codex", "เทียบราคาผู้ให้บริการส่งของสามราย", "--work", "investigation", "--evidence", ".scratch/plan.txt");
  fs.rmSync(path.join(book, ".scratch/plan.txt"));
  // The owner's word. A person gives it in a terminal, and the demo has none, so it is written here.
  const works = JSON.parse(run(api, "evidence.mjs", ["status", "--json"])).works, ten = works.find((w) => w.work === "decision");
  put(store, "evidence/demo/billing-api.jsonl", `${JSON.stringify({ id: "ademo", at: ago(H / 2), for: ten.for, type: "approval", source: "operator", verdict: "accept", basis: ten.basis })}\n`);
  // Older work and runs, for the numbers. A line that was cut short, as after a power failure.
  const month = (d) => `worklog/demo/billing-api/${d.slice(0, 7)}.jsonl`, add = (file, row) => { put(store, file, (fs.existsSync(path.join(store, file)) ? fs.readFileSync(path.join(store, file), "utf8") : "") + row); };
  for (let i = 0; i < 24; i++) {
    const end = ago((i + 1) * DAY), task = `past-${String(i + 1).padStart(2, "0")}`, base = { project: "billing-api", group: "demo", task, ticket: "NO-TICKET", evidence: [], branch: "main", session: null, harness: i % 3 ? "claude" : "codex" };
    for (const [kind, t] of [["start", ago((i + 1) * DAY + (30 + ((i * 37) % 90)) * 60000)], ["done", end]]) add(month(t), `${JSON.stringify({ ts: t, ...base, kind, text: `Example of older work ${i + 1}`, work: i % 2 ? "feature" : "bug", ...(kind === "done" && i % 4 && { proof: [{ type: "commit", commit: round }], evidence: [round] }) })}\n`);
  }
  add(month(new Date().toISOString()), '{"ts":"2026-01-01T00:00:00.000Z","text":"cut sho');
  const runs = path.join(api, ".git/instinct/test-runs.jsonl"), like = fs.readFileSync(runs, "utf8").trim().split("\n").map((l) => JSON.parse(l)).find((x) => x.tier === "full");
  let lines = "";
  for (let i = 0; i < 40; i++) {
    const t = Date.now() - (i + 1) * 15 * H, exec = crypto.createHash("sha256").update(`demo ${i}`).digest("hex").slice(0, 16), seconds = 40 + ((i * 13) % 50);
    lines += `${JSON.stringify({ ...like, exec, tree: "0".repeat(64), input: `demo${i >> 1}`, head: "0000000000", started: new Date(t).toISOString(), at: new Date(t + seconds * 1000).toISOString(), seconds, over: 0.4 + (i % 4) / 10, result: i % 9 === 4 ? "fail" : i === 20 ? "cancelled" : "pass", ...(i % 5 === 0 && { queued: 6 + i }) })}\n`;
    if (i % 6 === 0) lines += `${JSON.stringify({ at: new Date(t + 9000).toISOString(), kind: "shared", of: exec, gave: "pass", waited: 20, spared: seconds, session: `s${i}` })}\n`;
    if (i === 20) lines += `${JSON.stringify({ at: new Date(t + 9000).toISOString(), kind: "cleanup", of: exec, state: "done", stopped: 3, left: 0, unsure: 0, took: 0.6 })}\n`;
  }
  fs.appendFileSync(runs, lines);
  if (many) {
    const root = project("big-archive", "en", { "a.txt": "1\n" });
    let text = "";
    for (let i = 0; i < many; i++) text += `${JSON.stringify({ ts: ago(i * 600000), project: "big-archive", group: "demo", kind: "done", task: null, ticket: `ARC-${i}`, text: `Archived item number ${i}`, evidence: [], branch: "main", session: null })}\n`;
    put(store, "worklog/demo/big-archive/2026-01.jsonl", text);
    if (!root) throw new Error("no archive");
  }
  return { base, home, store, env, page: (out, ...more) => { const said = run(api, "dashboard.mjs", ["evidence", "--out", out, ...more]); if (!fs.existsSync(out)) throw new Error(said); return said; } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [to, flag, n] = process.argv.slice(2);
  if (!to || to.startsWith("-") || (flag && (flag !== "--many" || !/^\d+$/.test(n || "")))) { console.error("Usage: node scripts/evidence-demo.mjs <new folder> [--many <n>]"); process.exit(2); }
  const d = demo(path.resolve(to), { many: Number(n || 0) });
  console.log(d.page(path.join(d.base, "evidence.html"), "--lang", "th"));
}
