// The invented data of evidence-demo.mjs shows every status, and nothing of the computer that made it.
// Run: node --test scripts/evidence-demo.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { demo } from "./evidence-demo.mjs";
import { wordsOf } from "../skills/instinct/scripts/project/evidence-page.mjs";

test("the sample data has each status, from the real scripts, and names no real folder", () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "instinct demo test ")));
  try {
    const d = demo(path.join(tmp, "d")), file = path.join(tmp, "p.html");
    d.page(file);
    const html = fs.readFileSync(file, "utf8"), data = JSON.parse(html.match(/id="data">([\s\S]*?)<\/script>/)[1]), of = (t) => data.works.find((w) => w.task === t)?.status;
    assert.deepEqual(["fix-vat", "discount-bar", "search-case", "payment-retry", "ledger-pages", "rounding", "monthly-invoice", "free-shipping", "new-year-banner", "wish-list", "low-stock"].map(of), ["VERIFIED", "PENDING OWNER REVIEW", "STALE", "FAILED", "FAILED", "PENDING OWNER REVIEW", "UNVERIFIED", "REPORTED", "UNVERIFIED", "STALE", "STALE"]);
    const why = (t) => data.works.find((w) => w.task === t).why.map((x) => x.code);
    for (const [t, code] of [["free-shipping", "before-only"], ["new-year-banner", "nowhere"], ["wish-list", "files-type"], ["low-stock", "files-edited"]]) assert.ok(why(t).includes(code), `${t}: ${why(t)}`);
    const stores = data.works.filter((w) => w.task === "opening-hours").sort((a, b) => a.project.localeCompare(b.project));
    assert.deepEqual(stores.map((w) => [w.project, w.status, w.commits.length, w.runs.length]), [["store-north", "VERIFIED", 1, 1], ["store-south", "REPORTED", 1, 0]]);
    assert.equal(stores[0].commits[0].commit, stores[1].commits[0].commit, "one commit in two repositories");
    assert.ok(data.works.some((w) => w.status === "REPORTED"));
    assert.deepEqual(data.health.harnesses.filter((h) => h.installs.length).map((h) => [h.id, h.state]), [["claude", "whole"], ["codex", "whole"]]);
    assert.deepEqual(wordsOf(data.health).lost, []);
    const real = path.join(os.homedir(), path.sep), rest = JSON.stringify(data).replaceAll(JSON.stringify(tmp).slice(1, -1), "").replaceAll(tmp.replace(/\\/g, "/"), "");
    assert.equal(rest.includes(JSON.stringify(real).slice(1, -1)), false, "a folder of the real home");
  } finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
