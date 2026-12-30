// Which processes belong to a run, and how to stop those and no other. A process number is never proof by itself,
// because the system gives it out again: a process is known by its number and the time it started.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";

const WIN = process.platform === "win32", LINUX = process.platform === "linux";
const exec = (file, args, ms = 15000) => new Promise((done) => execFile(file, args, { encoding: "utf8", windowsHide: true, timeout: ms, maxBuffer: 64 << 20, env: { ...process.env, LC_ALL: "C" } }, (err, out) => done(err ? null : out)));
const powershell = (script) => exec("powershell", ["-NoProfile", "-NonInteractive", "-Command", script]);
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
// Counts ms that a run really had. A computer that sleeps leaves a long gap, which counts as one step. The clock is the one
// that nobody can set, so a change of the time of day does nothing here.
export function meter(clock = () => performance.now()) {
  let last = clock(), sum = 0;
  return () => { const now = clock(); sum += Math.min(now - last, 5000); last = now; return sum; };
}
const read = (file) => { try { return fs.readFileSync(file, "utf8"); } catch { return null; } };

// Windows counts 100 ns from the year 1. born is for comparing, on the clock that clock() reads, and id is the exact text for proving.
const EPOCH = 621355968000000000n;
const ticksToMs = (t) => Number((BigInt(t) - EPOCH) / 10n) / 1000;
// Linux counts ticks since the computer started. They are never turned into a time of day: the start of the computer is
// only given in whole seconds (btime), which would make a new process up to a second older than the run that started it.
function linuxProcess(pid, ended = false) {
  const s = read(`/proc/${pid}/stat`);
  if (!s) return null;
  const f = s.slice(s.lastIndexOf(")") + 2).split(" ");
  return !ended && (f[0] === "Z" || f[0] === "X") ? null : { pid: Number(pid), ppid: Number(f[1]), group: Number(f[3]), id: f[19], born: Number(f[19]), name: s.slice(s.indexOf("(") + 1, s.lastIndexOf(")")) };
}
// Ticks in a second, as the kernel told this process (AT_CLKTCK), or 0 when that cannot be read.
export function ticksPerSecond(file = "/proc/self/auxv") {
  try {
    const b = fs.readFileSync(file), size = ["ia32", "arm", "mips", "mipsel", "ppc", "s390"].includes(process.arch) ? 4 : 8, le = os.endianness() === "LE";
    const at = (i) => (size === 8 ? Number(le ? b.readBigUInt64LE(i) : b.readBigUInt64BE(i)) : le ? b.readUInt32LE(i) : b.readUInt32BE(i));
    for (let i = 0; i + 2 * size <= b.length; i += 2 * size) if (at(i) === 17) return at(i + size);
  } catch { /* not told */ }
  return 0;
}
// Now, as born counts. On Linux it is the start of this process plus the time it has been running, which is never later than
// the real time: node starts to count after the process began, and stops while the computer sleeps. So "born before this" is proof.
const start = LINUX ? { born: linuxProcess(process.pid)?.born ?? 0, rate: ticksPerSecond() } : null;
export const clock = () => (LINUX ? start.born + Math.floor(process.uptime() * start.rate) : Date.now());
// The shell that was started just now, as a root for ownedBy. before is clock() from before the start. Linux knows the exact
// start of a child, also of one that has ended, until its parent has heard of it.
export function rootOf(pid, before) {
  const p = LINUX ? linuxProcess(pid, true) : null;
  return LINUX ? { pid, id: p?.id, from: p?.born ?? before } : { pid, from: before };
}

// Every process this user can see, or null when the system did not say.
export async function processes() {
  if (LINUX) { try { return fs.readdirSync("/proc").filter((n) => /^\d+$/.test(n)).map((n) => linuxProcess(n)).filter(Boolean); } catch { return null; } }
  if (WIN) {
    const out = await powershell(`$l=Get-CimInstance Win32_Process -ErrorAction Stop; "me $PID"; foreach($p in $l){ if($p.CreationDate){ "$($p.ProcessId) $($p.ParentProcessId) $($p.CreationDate.ToUniversalTime().Ticks) $($p.SessionId) $($p.Name)" } }`);
    if (!out) return null;
    const lines = out.split(/\r?\n/).filter(Boolean), me = Number(lines[0].slice(3));
    const list = lines.slice(1).map((l) => l.match(/^(\d+) (\d+) (\d+) (\d+) (.*)$/)).filter(Boolean).map(([, pid, ppid, id, session, name]) => ({ pid: Number(pid), ppid: Number(ppid), id, born: ticksToMs(id), session, name }));
    return list.length ? list.filter((p) => p.pid !== me && p.ppid !== me) : null;
  }
  // ps gives whole seconds.
  const out = await exec("ps", ["-axo", "pid=,ppid=,pgid=,lstart=,comm="]);
  return out && out.split("\n").map((l) => l.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d+)\s+(.*)$/)).filter(Boolean).map(([, pid, ppid, group, id, name]) => ({ pid: Number(pid), ppid: Number(ppid), group: Number(group), id, born: Date.parse(id), name }));
}

// Who a ticket belongs to. In a container or on another computer the same number is another process, so the place counts too.
export const HOST = `${process.platform}/${os.hostname()}${LINUX ? `/${(() => { try { return fs.readlinkSync("/proc/self/ns/pid"); } catch { return "?"; } })()}` : ""}`;
// Linux counts start times from its own start, so a ticket has to say which start that was.
const BOOT = LINUX ? read("/proc/sys/kernel/random/boot_id")?.trim() || null : null;
export async function self() {
  const id = LINUX ? linuxProcess(process.pid)?.id : WIN ? String(Math.round(performance.timeOrigin)) : (await exec("ps", ["-o", "lstart=", "-p", String(process.pid)]))?.trim();
  return { pid: process.pid, born: id || null, host: HOST, ...(BOOT && { boot: BOOT }) };
}
// "dead" only with proof. Anything that cannot be told is "unknown", and is treated as alive. deep: also rule out that
// the number went to another process, which on Windows costs a third of a second.
export async function lifeOf(owner, deep = true) {
  if (!owner || owner.host !== HOST || !Number.isInteger(owner.pid)) return "unknown";
  if (BOOT && owner.boot && owner.boot !== BOOT) return "dead";
  try { process.kill(owner.pid, 0); } catch (err) { if (err.code === "ESRCH") return "dead"; }
  if (!owner.born || !deep) return "alive";
  if (LINUX) { const p = linuxProcess(owner.pid); return !p || p.id !== owner.born ? "dead" : "alive"; }
  if (WIN) {
    const out = await powershell(`$p=Get-CimInstance Win32_Process -Filter "ProcessId=${owner.pid}"; if($p){ $p.CreationDate.ToUniversalTime().Ticks } else { "gone" }`);
    if (!/^(gone|\d+)\s*$/.test(out || "")) return "unknown";
    // Node knows its own start to a few ms. Another process with this number started after the owner was gone.
    return out.startsWith("gone") || ticksToMs(out.trim()) > Number(owner.born) + 2000 ? "dead" : "alive";
  }
  const out = await exec("ps", ["-o", "lstart=", "-p", String(owner.pid)]);
  return out === null ? "unknown" : out.trim() !== owner.born ? "dead" : "alive";
}

// What Linux says of a process beyond its line in the list. null: it has left.
function about(pid) {
  let env = null;
  try { env = fs.readFileSync(`/proc/${pid}/environ`, "utf8").split("\0"); } catch (err) { if (!["EACCES", "EPERM"].includes(err.code)) return null; }
  const value = (name) => env?.find((x) => x.startsWith(`${name}=`))?.slice(name.length + 1).split(" ") || [];
  return { runs: env && [...value("INSTINCT_RUN"), ...value("INSTINCT_RUNS")] };
}
const sameUser = (pid) => Number(read(`/proc/${pid}/status`)?.match(/^Uid:\s+(\d+)/m)?.[1]) === process.getuid();
// One that is just ending or turning into another program has no command line either. It is gone, or shows itself, in the next look.
const standsOut = (pid) => { const words = read(`/proc/${pid}/cmdline`)?.split("\0"); return Boolean(words?.[0]) && !words[1]?.endsWith("run-worker.mjs"); };

// The processes of one run. root is the shell that the worker started: { pid, id, from, until, held }, where only that shell
// had its number between those times. With an id, only the process with exactly that start is the shell. held: the caller is its parent and has not seen it end, so the number is still its own. past holds processes proven earlier, with the time until which each had its number.
// On Linux and macOS every process keeps the group (session) of the worker, also when its parent has gone, until it
// makes one of its own. On Linux the environment names the run, and the runs around it. That name is random and is given to
// nobody else, so it is proof in any case, and no time is compared with it.
export function ownedBy(list, { root, worker, exec: run, past = new Map() }) {
  const at = new Map(list.map((p) => [p.pid, p])), mine = new Map();
  const spans = new Map([...(root?.pid ? [[root.pid, root]] : []), ...past]);
  const slack = process.platform === "darwin" ? 1000 : 0; // ps cuts the start time to whole seconds
  const told = new Map(); // what Linux says of each process that is not ours by its place
  const within = (p, s) => p.born >= s.from - slack && p.born <= s.until;
  for (const p of list) {
    if (p.pid === process.pid || p.pid === worker?.pid) continue;
    const s = spans.get(p.pid);
    if (s && (s.id ? s.id === p.id : p.pid === root?.pid && (root.held || within(p, s)))) mine.set(p.pid, p);
    else if (worker && p.group === worker.pid && p.ppid !== worker.pid && p.born <= worker.until) mine.set(p.pid, p);
    else if (LINUX && run) {
      const x = about(p.pid);
      if (x?.runs?.includes(run)) mine.set(p.pid, p); else if (x) told.set(p.pid, x);
    }
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const p of list) {
      if (mine.has(p.pid) || p.pid === process.pid || p.pid === worker?.pid) continue;
      const parent = mine.get(p.ppid), s = spans.get(p.ppid);
      if ((parent && p.born >= parent.born) || (!parent && s && within(p, s))) { mine.set(p.pid, p); grew = true; }
    }
  }
  if (LINUX) return { mine: [...mine.values()], suspects: list.filter((p) => !mine.has(p.pid) && told.has(p.pid) && maybe(p, told.get(p.pid), at, { root, worker }) && sameUser(p.pid) && standsOut(p.pid)) };
  // Windows keeps no trace of a parent that left. Such a process started during the run may be ours or anyone's.
  const session = at.get(worker?.pid)?.session ?? at.get(process.pid)?.session;
  const suspects = !WIN || !root ? [] : list.filter((p) => !mine.has(p.pid) && p.pid !== worker?.pid && p.session === session && p.born >= root.from && !((at.get(p.ppid)?.born ?? Infinity) <= p.born));
  return { mine: [...mine.values()], suspects };
}

// Linux loses sight of a process only when it made a session of its own, dropped its environment (or hides it) and lost its
// parent. Then it was handed to the first process of the system, or to the one that looks after the session of the user.
// Such a one that started during the run may be ours or anyone's. So may one in the session of a worker that is gone.
function maybe(p, { runs }, at, { root, worker }) {
  if (runs?.length) return false; // of another run
  if (worker && p.group === worker.pid && p.ppid !== worker.pid && !at.has(worker.pid)) return true;
  if (!root || !worker?.until || p.born < root.from) return false;
  if (p.ppid === 1) return true;
  for (let up = at.get(process.pid), i = 0; up && i < 100; up = at.get(up.ppid), i++) if (up.pid === p.ppid) return up.name === "systemd";
  return false;
}

// Stops exactly these. The start time is compared again at the last moment, on Windows through the same handle that
// stops the process. Returns the time after which none of the stopped ones can have a new child, or null on failure.
async function stop(list, signal) {
  if (WIN) {
    const out = await powershell(`${list.map((p) => `$p=Get-Process -Id ${p.pid} -ErrorAction SilentlyContinue; if($p){ try { $null=$p.Handle; if([math]::Abs($p.StartTime.ToUniversalTime().Ticks-${p.id}) -le 10){ $p.Kill(); $null=$p.WaitForExit(3000) } } catch {} }`).join("\n")}\n"now $((Get-Date).ToUniversalTime().Ticks)"`);
    const now = out?.match(/now (\d+)/)?.[1];
    return now ? ticksToMs(now) : null;
  }
  for (const p of list) {
    if (LINUX && linuxProcess(p.pid)?.id !== p.id) continue;
    try { process.kill(p.pid, signal); } catch { /* it left */ }
  }
  return clock();
}

// Ends what a run left behind. run: { root, worker, exec }. hurry() says that nobody wants to wait for a polite end.
// state: done (looked, and found nothing more), partial (some of ours would not stop), unknown (could not look, or
// found what may be ours and cannot be proven).
export async function cleanup(run, { hurry = () => false, grace = 5000 } = {}) {
  const t0 = performance.now(), past = new Map(), stopped = new Map();
  const end = (state, left = [], unsure = []) => ({ state, stopped: stopped.size, left: left.map(({ pid, name }) => ({ pid, name })), unsure: unsure.map(({ pid, name }) => ({ pid, name })), took: Math.round(performance.now() - t0) / 1000 });
  const look = async () => { const list = await processes(); return list && ownedBy(list, { ...run, past }); };
  let now = await look();
  if (now && !WIN && now.mine.length) {
    await stop(now.mine, "SIGTERM");
    for (const p of now.mine) stopped.set(p.pid, p);
    for (const until = performance.now() + grace; now?.mine.length && performance.now() < until && !hurry(); now = await look()) await sleep(process.platform === "darwin" ? 300 : 50);
  }
  // A process that is just turning into another program shows no environment for a moment, so on Linux one look that finds
  // nothing is not enough.
  if (LINUX && now && !now.mine.length) { await sleep(50); now = await look(); }
  for (let i = 0; i < 5 && now?.mine.length; i++) {
    const until = await stop(now.mine, "SIGKILL");
    if (until === null) break;
    for (const p of now.mine) { past.set(p.pid, { from: p.born, until, id: p.id }); stopped.set(p.pid, p); }
    if (!WIN) await sleep(50);
    now = await look();
    if (LINUX && now && !now.mine.length) { await sleep(50); now = await look(); }
  }
  if (!now) return end("unknown");
  for (const p of now.mine) stopped.delete(p.pid);
  return end(now.mine.length ? "partial" : now.suspects.length ? "unknown" : "done", now.mine, now.suspects);
}

// What is still there after a command that ended by itself. Nothing is stopped: a test may leave a server on purpose.
export async function leftovers(run) {
  const list = await processes();
  return list && ownedBy(list, run);
}
