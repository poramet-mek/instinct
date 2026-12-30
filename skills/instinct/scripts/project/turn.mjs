// When a run may start, and whether it has to run at all. Two agents that ask for the same test on the same files at the
// same time get one run: the second waits, reads the record of the first and checks it as it would any other evidence.
// The line only says whom to wait for. A ticket is never proof of a result.
import crypto from "node:crypto";
import path from "node:path";
import * as lib from "./lib.mjs";
import { join, leave, look, readTicket, ticketsIn } from "./line.mjs";
import { environment, envGap, folderOf, isRed, runId, sameCheck } from "./policy.mjs";
import { who } from "./activity.mjs";
import { inputOf } from "./input.mjs";
import { append, beganAfter, lostAfter, readLog } from "./run-log.mjs";
import { lifeOf, sleep } from "./proc.mjs";
import { studioEngine } from "./studio.mjs";
import { WEIGHTS } from "./runner.mjs";

const CHANGES = 3; // how often the files may change under a run that waits before it stops looking for company
// Variables that commonly change what a test does. Others are not compared: --test-env names a probe for them.
const TELLING = /^(CI|TZ|LANG|LANGUAGE|LC_.*|DEBUG|FORCE_COLOR|NO_COLOR|NODE_.*|NPM_CONFIG_.*|PYTHON.*|VIRTUAL_ENV|JAVA_.*|GO(FLAGS|OS|ARCH|PATH)|RUST.*|DATABASE_URL|.*TEST.*|E2E.*|PLAYWRIGHT.*|PWDEBUG|JEST.*|CYPRESS.*|HEADLESS|HEADED|BROWSER|BASE_URL|PORT)$/i;
const told = () => Object.entries(process.env).filter(([k]) => TELLING.test(k)).map(([k, v]) => `${process.platform === "win32" ? k.toUpperCase() : k}=${v}`).sort();

// The same name means the same test: these files, this command, folder, tier and environment. It is a hash, so no value of
// a variable is written anywhere. null: this run has no company, because its files are not those of a commit or
// something about it is unknown. Runs on uncommitted files are never shared.
function nameOf(state, env, job) {
  if (state.dirty || state.proof !== "content" || !state.input || Object.values(env).includes(null)) return null;
  return crypto.createHash("sha256").update(JSON.stringify([state.input, job.cmd, folderOf(job.at), job.tier, env, told()])).digest("hex").slice(0, 32);
}

// Whether the run that this one waited for answers for it. The record is read again, with the rules for any other evidence.
function answers(log, exec, state, env, job) {
  const { rows } = log, x = rows.find((r) => r.exec === exec && !r.kind);
  if (!x || !["pass", "fail", "timeout"].includes(x.result) || x.steady !== true || x.proof !== "content" || x.dirty) return null;
  if (x.input !== state.input || x.tier !== job.tier || x.cmd !== job.cmd || x.cwd !== folderOf(job.at) || envGap(x.env, env)) return null;
  // A run that may take longer than the one that was stopped can still pass.
  if (x.result === "timeout" && (job.limit === null || job.limit > x.limit)) return null;
  // To run a failure again takes a run that began after it.
  if (job.after && !(x.started >= job.after)) return null;
  // Runs from an older version do not stand in this line, so a failure may have come while this one passed.
  // The same holds when a result may be lost that is not older than this pass.
  if (x.result === "pass" && (lostAfter(log, x) || rows.some((r) => isRed(r) && !r.ci && r !== x && !r.dirty && r.tree === x.tree && sameCheck(r, x) && !beganAfter(x, r)))) return null;
  return x;
}

// One place in the line of this computer, over every project of this user. Resolves to { ticket, queue } or { stopped, why }.
// left() says how many ms of waiting remain. Only the number of a process and a weight stand in this line, no project and
// no command. It counts the runs that come through here, and not what a test opens by itself.
async function place(job, at, left, waits) {
  if (!WEIGHTS[job.weight]) return { queue: "light" };
  if (!job.slots) return { queue: "uncontrolled" };
  const dir = path.join(lib.homeDir(), "slots"), size = Math.min(WEIGHTS[job.weight], job.slots);
  // A run inside a test uses the place of that test, else the two would wait for each other. Only a living ticket shows it.
  for (const t of ticketsIn(dir).filter((x) => !x.choosing && job.inside.includes(x.exec))) {
    if ((await lifeOf(readTicket(dir, t.name))) !== "alive") continue;
    if (Math.min(t.weight, job.slots) >= size) return { queue: "inside" };
    return { stopped: "busy", why: "it needs the whole computer, and it is part of a run that holds only one place. Give the outer test the weight whole (project.mjs set --weight)" };
  }
  const open = () => { try { return join(dir, "all", WEIGHTS[job.weight], at.exec, { pid: at.owner.pid, born: at.owner.born, host: at.owner.host, boot: at.owner.boot }); } catch (err) { if (studioEngine(job.cmd)) return null; at.say(`UNCONTROLLED: the line for heavy runs cannot be used (${err.code || err.message}), so nothing limits how many run at once now.`); return null; } };
  let ticket = open(), told = -Infinity;
  while (ticket) {
    const now = await look(ticket, job.slots);
    if (at.halt.reason) { leave(ticket); return { stopped: at.halt.reason }; }
    if (now.lost) { ticket = open(); continue; }
    if (now.ready) return { ticket, queue: "controlled" };
    if (left() <= 0) { leave(ticket); return { stopped: "busy", why: `its turn did not come within ${job.queue} minutes. ${now.before?.length ?? "Some"} heavy runs were before it, in ${dir}. Try later, or run only what you changed as focused` }; }
    if (now.before && performance.now() - told > 60000) { waits(); at.say(`QUEUED: ${now.before.length} heavy run${now.before.length > 1 ? "s are" : " is"} before this one, and this computer takes ${job.slots} at once. It starts by itself, or gives up in ${Math.ceil(left() / 60000)} minutes.`); told = performance.now(); }
    await Promise.race([sleep(200), at.halt.asked]);
  }
  if (studioEngine(job.cmd)) return { stopped: "busy", why: "Studio needs a working queue" };
  return { queue: "uncontrolled" };
}

// Resolves to { start: { state, env, ticket, slot, queue, waited } }, { shared: row, waited } or { stopped, waited }.
// at: { file, running, owner, exec, halt, say, closeDead, meter }
export async function turn(job, project, at) {
  const { file, running, exec, halt, say } = at;
  const wall = performance.now(), seconds = () => Math.round((performance.now() - wall) / 100) / 10;
  const asked = new Date().toISOString();
  let waited = false, idle = 0; // ms spent waiting for something to start
  // With its place in hand it looks at its files once more, since they may have changed while it waited.
  const begin = async (state, env, ticket, name) => {
    const tick = at.meter();
    let queued = false;
    const got = await place(job, at, () => job.queue * 60000 - idle - tick(), () => { queued = waited = true; });
    idle += tick();
    if (got.stopped) { leave(ticket); return { ...got, waited: waited && seconds() }; }
    if (queued) {
      [state, env] = [await inputOf(job.where), environment(job.where, project)];
      if (name && nameOf(state, env, job) !== name) { leave(got.ticket); return null; }
    }
    return { start: { state, env, ticket, slot: got.ticket, queue: got.queue, waited: waited ? seconds() : 0 } };
  };
  for (let changes = 0; ; changes++) {
    const state = await inputOf(job.where), env = environment(job.where, project);
    // A run inside another run never waits for a third: two such pairs could wait for each other.
    const name = changes > CHANGES || job.inside.length ? null : nameOf(state, env, job);
    let ticket = null;
    try { ticket = join(running, name || exec, 1, exec, at.owner); } catch { /* .git cannot be written. The record will say so */ }
    if (halt.reason) { leave(ticket); return { stopped: halt.reason, waited: waited && seconds() }; }
    if (!ticket || !name) return begin(state, env, ticket, null);

    const seen = new Set(), done = new Set();
    let spent = at.meter(), ahead = null;
    let moved = false, last = 0;
    const tick = at.meter();
    for (;;) {
      const now = await look(ticket, 1, at.closeDead);
      if (now.before) {
        const there = new Set(now.before.map((t) => t.exec)), first = now.before[0];
        if (first?.exec !== ahead?.exec) { ahead = first; spent = at.meter(); }
        if (first && !waited) {
          waited = true;
          const leader = readTicket(running, first.name);
          say(`WAITING: the same test on the same files is already here (run ${first.exec}${leader?.who ? ` of ${leader.who}` : ""}${leader?.started ? `, started at ${leader.started}` : ""}). ${job.fresh ? "This one starts when that one has ended" : "Its result is used if nothing changes until then"}. You can stop waiting: that run goes on.`);
        }
        for (const x of there) seen.add(x);
        // Whoever left the line may have left an answer.
        // So may a run that began and ended since this one was asked for, while it stood in another line.
        const log = job.fresh ? null : readLog(file), since = now.ready && waited && log ? log.rows.filter((x) => x.exec && !x.kind && x.started >= asked).map((x) => x.exec) : [];
        for (const x of [...seen, ...since]) if (!there.has(x) && !done.has(x)) {
          done.add(x);
          const row = log && answers(log, x, state, env, job);
          if (!row) continue;
          if (nameOf(await inputOf(job.where), environment(job.where, project), job) !== name) { moved = true; break; }
          leave(ticket);
          try { append(file, { kind: "shared", at: new Date().toISOString(), of: x, task: job.task, ...who(), gave: row.result, waited: seconds(), spared: row.seconds }); } catch { /* the answer is as good without it */ }
          return { shared: row, waited: seconds() };
        }
      }
      if (moved || now.lost) break;
      if (now.ready) {
        const [fresh, freshEnv] = seen.size ? [await inputOf(job.where), environment(job.where, project)] : [state, env];
        const got = nameOf(fresh, freshEnv, job) === name && await begin(fresh, freshEnv, ticket, name);
        if (got) return got;
        break;
      }
      // One that may go on for longer than this one would is not waited for to its end. One with a shorter limit ends by itself.
      const leader = ahead && readTicket(running, ahead.name), t = tick();
      if (leader && !leader.started) idle += t - last;
      last = t;
      if (idle > job.queue * 60000) { leave(ticket); return { stopped: "busy", why: `the run it waits for did not start within ${job.queue} minutes`, waited: seconds() }; }
      if (leader?.started && job.limit !== null && spent() > job.limit * 1000 && ((x) => x === null || x > job.limit)(leader.row?.limit)) { leave(ticket); return { stopped: "busy", why: `the same test has been running for longer than the limit of this one, ${job.limit / 60} minutes`, waited: seconds() }; }
      await Promise.race([sleep(200), halt.asked]);
      if (halt.reason) { leave(ticket); return { stopped: halt.reason, waited: seconds() }; }
    }
    leave(ticket);
    say("Something changed while it waited, so it looks again.");
  }
}

export function sayShared(say, row, waited) {
  say(`\nSHARED ${row.result.toUpperCase()} ${row.tier}: run ${row.exec} tested the same files, command, folder and environment in ${row.seconds}s and ended at ${row.at}. This one waited ${waited}s and ran nothing: ${row.cmd}`);
  if (row.result !== "pass") say(`What it printed is with whoever ran it. ${row.result === "timeout" ? `It was stopped at its limit of ${row.limit / 60} minutes. ` : ""}To see it fail here, run it with --fresh. Once you know the cause, run --again ${runId(row)}.`);
}
