// When a run may start, and whether it has to run at all. Two agents that ask for the same test on the same files at the
// same time get one run: the second waits, reads the record of the first and checks it as it would any other evidence.
// The line only says whom to wait for. A ticket is never proof of a result.
import crypto from "node:crypto";
import { join, leave, look, readTicket } from "./line.mjs";
import { environment, envGap, folderOf, isRed, runId, sameCheck } from "./policy.mjs";
import { inputOf } from "./input.mjs";
import { append, readRuns } from "./run-log.mjs";
import { sleep } from "./proc.mjs";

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
function answers(rows, exec, state, env, job) {
  const x = rows.find((r) => r.exec === exec && !r.kind);
  if (!x || !["pass", "fail", "timeout"].includes(x.result) || x.steady !== true || x.proof !== "content" || x.dirty) return null;
  if (x.input !== state.input || x.tier !== job.tier || x.cmd !== job.cmd || x.cwd !== folderOf(job.at) || envGap(x.env, env)) return null;
  // A run that may take longer than the one that was stopped can still pass.
  if (x.result === "timeout" && (job.limit === null || job.limit > x.limit)) return null;
  // To run a failure again takes a run that began after it.
  if (job.after && !(x.started >= job.after)) return null;
  // Runs from an older version do not stand in this line, so a failure may have come while this one passed.
  if (x.result === "pass" && rows.some((r) => isRed(r) && !r.ci && r !== x && !r.dirty && r.tree === x.tree && sameCheck(r, x) && r.at > x.started)) return null;
  return x;
}

// Resolves to { start: { state, env, ticket, waited } }, { shared: row, waited } or { stopped, waited }.
// at: { file, running, owner, exec, halt, say, closeDead, meter }
export async function turn(job, project, at) {
  const { file, running, exec, halt, say } = at;
  const wall = performance.now(), seconds = () => Math.round((performance.now() - wall) / 100) / 10;
  let waited = false;
  for (let changes = 0; ; changes++) {
    const state = await inputOf(job.where), env = environment(job.where, project);
    // A run inside another run never waits for a third: two such pairs could wait for each other.
    const name = changes > CHANGES || job.inside.length ? null : nameOf(state, env, job);
    let ticket = null;
    try { ticket = join(running, name || exec, 1, exec, at.owner); } catch { /* .git cannot be written. The record will say so */ }
    if (halt.reason) { leave(ticket); return { stopped: halt.reason, waited: waited && seconds() }; }
    if (!ticket || !name) return { start: { state, env, ticket, waited: waited ? seconds() : 0 } };

    const seen = new Set(), done = new Set();
    let spent = at.meter(), ahead = null;
    let moved = false;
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
        for (const x of seen) if (!there.has(x) && !done.has(x)) {
          done.add(x);
          const row = !job.fresh && answers(readRuns(file), x, state, env, job);
          if (!row) continue;
          if (nameOf(await inputOf(job.where), environment(job.where, project), job) !== name) { moved = true; break; }
          leave(ticket);
          try { append(file, { at: new Date().toISOString(), kind: "shared", of: x, gave: row.result, waited: seconds(), spared: row.seconds }); } catch { /* the answer is as good without it */ }
          return { shared: row, waited: seconds() };
        }
      }
      if (moved || now.lost) break;
      if (now.ready) {
        if (!seen.size) return { start: { state, env, ticket, waited: waited ? seconds() : 0 } };
        const fresh = await inputOf(job.where), freshEnv = environment(job.where, project);
        if (nameOf(fresh, freshEnv, job) !== name) break;
        return { start: { state: fresh, env: freshEnv, ticket, waited: seconds() } };
      }
      // One that may go on for longer than this one would is not waited for to its end. One with a shorter limit ends by itself.
      if (ahead && job.limit !== null && spent() > job.limit * 1000 && ((x) => x === null || x > job.limit)(readTicket(running, ahead.name)?.row?.limit)) { leave(ticket); return { stopped: "busy", why: `the same test has been running for longer than the limit of this one, ${job.limit / 60} minutes`, waited: seconds() }; }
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
