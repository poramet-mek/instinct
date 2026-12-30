// Runs one test command for test-runs.mjs, and owns everything about it that has to outlive the caller: the time limit,
// the end of its processes and the record. It is a process of its own, because on Windows a stopped caller leaves the test
// running, and nothing could then stop or record it. The caller holds one end of a channel. When that breaks, the
// caller is gone, and this one stops the test. There is no service: it ends with its run.
import { startStudio, studioEngine } from "./studio.mjs";
import { spawn } from "node:child_process";
import path from "node:path";
import { who } from "./activity.mjs";
import { inputOf, kept } from "./input.mjs";
import * as lib from "./lib.mjs";
import { leave, mark, sweep, ticketsIn } from "./line.mjs";
import { folderOf } from "./policy.mjs";
import { cleanup, clock, leftovers, meter, rootOf, self } from "./proc.mjs";
import { adopt, append, context, lengthOf, publish, recover, reserve, runningDir, runsFile } from "./run-log.mjs";
import { sayShared, turn } from "./turn.mjs";

// What the caller gets back. 124, 125, 130 and 137 are what timeout(1) and a shell use. A test may end with the same
// numbers by itself, so nothing reads the result from them: the record and the printed word say which it was.
export const EXITS = { busy: 75, timeout: 124, error: 125, cancelled: 130, interrupted: 137 };
const LEAVE_CHECK = 5000; // ms. Looking for leftovers costs a third of a second on Windows, so a short run is not looked at

const say = (text) => console.log(text);
const tell = (message) => { try { if (process.connected) process.send(message, () => {}); } catch { /* the caller is gone */ } };
const quit = (code) => { tell({ done: code }); process.stdout.write("", () => process.exit(code)); };
const people = (list) => `${list.slice(0, 5).map((p) => `${p.name} (${p.pid})`).join(", ")}${list.length > 5 ? ` and ${list.length - 5} more` : ""}`;

// The first reason to stop wins and is never replaced. A second one only says that nobody wants to wait.
const halt = { reason: null, hurry: false, wake: null };
halt.asked = new Promise((done) => { halt.wake = done; });
function stop(reason) {
  if (halt.reason) { halt.hurry = true; return; }
  halt.reason = reason;
  halt.wake();
}

// A run whose worker and caller both died. What it started and still can be proven is stopped, since nobody waits for it, and
// then its record is closed. In this order, so that whoever stops half way leaves the ticket for the next one.
async function closeDead(file, t) {
  if (t.started) {
    // Linux knows the shell by its exact start, and everything of the run by its name. Elsewhere the shell was started right
    // after "from" by that worker, and both numbers together were never given out twice in two seconds.
    const linux = process.platform === "linux", known = t.shell && (!linux || t.id);
    const swept = await cleanup({ exec: t.exec, root: known && { pid: t.shell, id: t.id, from: t.from, until: linux ? t.from : t.from + 2000 }, worker: { pid: t.pid, until: 0 } });
    const unsure = swept.state === "unknown" || (!known && !linux);
    if (swept.stopped || swept.left.length || unsure) say(`An earlier run was broken off with its test runner: ${t.row?.cmd}. Of its processes, ${swept.stopped} were still there and are stopped now${swept.left.length ? `. These would not stop: ${people(swept.left)}` : ""}${unsure ? ". Whether others of it are left could not be told" : ""}.`);
  }
  recover(file, t);
}

async function main(job) {
  const { exec, common, where, at, cmd, tier, limit } = job;
  const file = runsFile(common), running = runningDir(common), me = await self();
  const owner = { ...me, exec, who: job.who };
  await sweep(running, (dead) => closeDead(file, dead));
  await adopt(file, new Set(ticketsIn(running).map((t) => t.exec)));
  const got = await turn(job, lib.findProject(job.cwd), { file, running, owner, exec, halt, say, meter, closeDead: (dead) => closeDead(file, dead) });
  if (got.shared) { sayShared(say, got.shared, got.waited); return quit(got.shared.result === "pass" ? 0 : got.shared.result === "timeout" ? EXITS.timeout : got.shared.exit || 1); }
  if (got.stopped) {
    say(got.stopped === "busy" ? `\nBUSY: it did not start, because ${got.why}. That is no result: nothing ran and nothing was recorded.` : `\nCANCELLED before it started${got.waited ? `, after ${got.waited}s of waiting. What it waited for goes on` : ""}. Nothing ran, and nothing was recorded.`);
    return quit(EXITS[got.stopped]);
  }
  const { state: before, env, ticket, slot, queue, waited } = got.start;

  // From here on there is something to record, whatever happens.
  const from = Date.now(), begun = performance.now(), ran = meter();
  const row = { started: new Date(from).toISOString(), tier, cmd, cwd: folderOf(at), ...kept(before), who: job.who, ...who(), env, exec, limit, weight: job.weight, ...(queue !== "light" && { queue }), ...(waited && { queued: waited }), log: lengthOf(file) };
  try { reserve(file, { ...me, exec }, row.tree); }
  catch (err) {
    leave(ticket);
    leave(slot);
    say(`NOT STARTED: cannot reserve a test result beside ${file} (${err.message}). Restore write access and run again.`);
    return quit(EXITS.error);
  }
  if (ticket) mark(ticket, { started: row.started, row });
  const early = clock();
  const options = { cwd: at, shell: true, stdio: "inherit", windowsHide: !job.shares, env: { ...process.env, INSTINCT_RUN: exec, INSTINCT_RUNS: [...job.inside, exec].join(" ") } };
  const engine = studioEngine(cmd);
  const adapter = engine && startStudio(engine, limit, options);
  const child = adapter ? adapter.child : spawn(cmd, options);
  const root = child.pid && rootOf(child.pid, early);
  const ended = new Promise((done) => { child.on(adapter ? "close" : "exit", (code, signal) => done({ code, signal })); child.on("error", (err) => done({ err })); });
  if (root) tell({ root });
  if (ticket && root) mark(ticket, { shell: root.pid, id: root.id, from: root.from });
  const beat = setInterval(() => tell({ alive: true }), 1000);
  Object.assign(row, context(job.cwd, job.task));
  if (ticket) mark(ticket, { row });

  let timer;
  const expired = new Promise((done) => {
    if (limit === null) return;
    const tick = () => { const rest = limit * 1000 - ran(); if (rest <= 0) done(); else timer = setTimeout(tick, Math.min(rest, 1000)); };
    tick();
  });
  const first = await Promise.race([ended.then((x) => ({ ended: x })), expired.then(() => ({ result: "timeout" })), halt.asked.then(() => ({ result: halt.reason }))]);
  clearTimeout(timer);
  const seconds = Math.round((performance.now() - begun) / 100) / 10, until = clock();
  // Only what this script did itself is a timeout or a stop. Whatever else ends the command is a failure of the command.
  let result = first.result || (first.ended.err ? "error" : first.ended.code === 0 ? "pass" : "fail");
  if (adapter && result === "pass") {
    const checked = adapter.inspect();
    row.studio = checked.studio;
    result = checked.result;
    say("Studio " + engine + ": " + (row.studio.reason || row.studio.passed + " tests passed"));
    if (result !== "pass") first.ended.code = EXITS[result] || 1;
  }
  let steady = false, after = null;
  if (["pass", "fail", "timeout"].includes(result)) {
    after = await inputOf(where);
    steady = Boolean(before.input) && after.input === before.input && after.head === before.head;
  }
  // over: what the runner itself took so far, without the test and without waiting for others.
  let stands = null, lost = null;
  try {
    stands = publish(file, { at: new Date(new Date(row.started).getTime() + Math.round(seconds * 1000)).toISOString(), ...row, steady, result, seconds, over: Math.max(0, Math.round(performance.now() / 100 - (seconds + (waited || 0)) * 10) / 10), exit: first.ended?.code ?? null, ...(first.ended?.signal && { signal: first.ended.signal }) });
  } catch (err) { lost = err; }

  const run = { exec, root: root && { ...root, until }, worker: { pid: process.pid, until: Infinity } };
  let swept = null;
  if (first.result) {
    if (run.root) run.root.held = child.exitCode === null && child.signalCode === null;
    swept = await cleanup(run, { hurry: () => halt.hurry });
    if (child.exitCode === null && child.signalCode === null && swept.state === "unknown") child.kill("SIGKILL"); // our own child, whatever the list said
    try { append(file, { kind: "cleanup", at: new Date().toISOString(), of: exec, state: swept.state, stopped: swept.stopped, left: swept.left.length, unsure: swept.unsure.length, took: swept.took }); } catch { /* said below */ }
  }
  clearInterval(beat);
  leave(ticket);
  leave(slot);

  const word = { timeout: "TIMEOUT", cancelled: "CANCELLED", interrupted: "INTERRUPTED", error: "ERROR" }[result] || result.toUpperCase();
  const code = first.ended?.code;
  say(`\nrun id: ${exec}   (as evidence: --evidence ${exec})`);
  say(`\n${word} ${tier} in ${seconds}s at ${before.head}${result === "fail" && code !== 1 ? ` (${code === null ? `ended by ${first.ended.signal}` : `exit code ${code}`} of the command itself)` : ""}${before.dirty ? " (dirty tree, not reusable)" : steady || !after ? "" : " (files changed during the run, not reusable)"}: ${cmd}`);
  if (before.dirty && !before.why.startsWith("the tree has uncommitted changes")) say(`It counts for no commit: ${before.why}.`);
  if (before.sparse) say(`This checkout leaves out ${before.left} files of the commit, so the result counts for no other checkout.`);
  if (after && !steady && !before.dirty) say(`Changed since it started: ${(lib.git(["status", "--porcelain"], where) || (after.head !== before.head ? `HEAD moved to ${after.head}` : after.why || "files that Git does not list")).split("\n").slice(0, 5).map((l) => l.trim()).join(", ")}`);
  if (result === "timeout") say(`It ran longer than its limit of ${limit / 60} minutes and was stopped. That is no pass and no failed assertion. Find out what it waits for before you run it again. --timeout <minutes> gives one run another limit.`);
  if (result === "error") say(`The command could not start: ${first.ended.err.message}`);
  if (["cancelled", "interrupted"].includes(result)) say("It did not finish, so it says nothing about the files.");
  if (swept) say(`${{ done: `processes: stopped ${swept.stopped}, and found no other of this run`, partial: `processes: stopped ${swept.stopped}. THESE WOULD NOT STOP: ${people(swept.left)}`, unknown: swept.unsure.length ? `processes: stopped ${swept.stopped}. These started during the run and have lost their parent, so nothing shows whose they are, and they were left alone: ${people(swept.unsure)}. Look at them before you start the test again` : `processes: stopped ${swept.stopped}, and could not check what is left` }[swept.state]}.`);
  if (lost) say(lost.waits ? `NOT ADDED: ${file} could not be used (${lost.message}). The result waits beside it, and it counts as soon as the record can be read.` : `NOT RECORDED: ${file} could not be written (${lost.message}). Restore write access and run the check again.`);
  if (stands && stands.result !== result) say(`The record already says ${stands.result} for this run, and that stands.`);
  if (["pass", "fail"].includes(result) && (process.platform !== "win32" || (tier !== "focused" && seconds * 1000 >= LEAVE_CHECK))) {
    const { mine: left = [], suspects: unsure = [] } = (await leftovers(run)) || {};
    if (left.length) say(`still running from this command: ${people(left)}. A run that ends by itself stops nothing. End them if the test did not mean to leave them.`);
    if (unsure.length) say(`started during this run and lost their parent, so they may be from this command or from another program: ${people(unsure)}. Nothing was stopped.`);
  }
  if (lost && !lost.waits && result === "pass") return quit(EXITS.error);
  quit(EXITS[result] ?? (result === "pass" ? 0 : code || 1));
}

if (process.send && lib.isMain(import.meta.url)) {
  process.on("message", (m) => { if (m.cancel) stop("cancelled"); });
  process.on("disconnect", () => stop("interrupted"));
  process.on("SIGINT", () => stop("cancelled"));
  for (const s of ["SIGTERM", "SIGHUP"]) process.on(s, () => stop("interrupted"));
  process.once("message", (m) => main(m.job).catch((err) => { console.error(`The test runner itself failed: ${err.stack}`); quit(EXITS.error); }));
}
