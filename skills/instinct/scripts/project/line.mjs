// A line of tickets, one small file for each run that waits or runs. It gives turns and nothing else: no result is ever
// read from it, so a line that breaks can cost time and never makes a result look better than it is.
//
// Taking a number has two steps (Lamport's bakery), so that no wait of a fixed length is needed for it to be right:
// say "choosing", take the highest number plus one, write the ticket, and only then stop choosing. Whoever looks waits
// until one listing shows nobody choosing, and then reads the tickets from a SECOND listing. A run that was not
// choosing in the first has either its ticket in the second, or will take a higher number. One listing is not enough.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { lifeOf } from "./proc.mjs";

const pad = (n) => String(n).padStart(12, "0");
const parse = (name) => {
  const m = name.match(/^([^~]+)~(?:(choosing)|(\d{12})~(\d+))~([0-9a-f]+)\.json$/);
  return m && { name, key: m[1], choosing: Boolean(m[2]), number: Number(m[3]), weight: Number(m[4]), exec: m[5] };
};
// Written beside and then named, so a reader never sees half a file.
function put(dir, name, data) {
  const tmp = path.join(dir, `.${crypto.randomBytes(6).toString("hex")}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(data));
  for (let i = 0; ; i++) {
    try { return fs.renameSync(tmp, path.join(dir, name)); }
    catch (err) { if (i > 40 || !["EPERM", "EACCES", "EBUSY"].includes(err.code)) { fs.rmSync(tmp, { force: true }); throw err; } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5); } // Windows, while someone reads it
  }
}
const drop = (dir, name) => { try { fs.rmSync(path.join(dir, name), { force: true, maxRetries: 10, retryDelay: 20 }); } catch { /* the next run finds it dead */ } };
export const ticketsIn = (dir) => { try { return fs.readdirSync(dir).map(parse).filter(Boolean); } catch { return []; } };
export const readTicket = (dir, name) => { try { return JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")); } catch { return null; } };

// info has to hold the owner: { pid, born, host }.
export function join(dir, key, weight, exec, info) {
  fs.mkdirSync(dir, { recursive: true });
  const choosing = `${key}~choosing~${exec}.json`;
  put(dir, choosing, info);
  const number = 1 + Math.max(0, ...ticketsIn(dir).filter((t) => t.key === key && !t.choosing).map((t) => t.number));
  const name = `${key}~${pad(number)}~${weight}~${exec}.json`;
  put(dir, name, info);
  drop(dir, choosing);
  return { dir, key, weight, exec, number, name, info, checked: new Map() };
}
export function mark(ticket, more) {
  Object.assign(ticket.info, more);
  if (fs.existsSync(path.join(ticket.dir, ticket.name))) put(ticket.dir, ticket.name, ticket.info);
}
export const leave = (ticket) => ticket && drop(ticket.dir, ticket.name);

// Removes a ticket whose owner is proven dead. Its name is never used again, so two that do this at once do no harm.
// The number of the process is asked every time, and whether it went to another process now and then.
async function dead(ticket, t, onDead) {
  let text;
  try { text = fs.readFileSync(path.join(ticket.dir, t.name), "utf8"); } catch (err) { return err.code === "ENOENT"; }
  let owner = null;
  // A ticket is named only once it is whole, so one that cannot be read was cut by a power loss, and its run with it.
  try { owner = JSON.parse(text); } catch { drop(ticket.dir, t.name); return true; }
  const seen = ticket.checked.get(t.name) || ticket.checked.set(t.name, { next: performance.now() + 3000 }).get(t.name);
  const deep = process.platform === "linux" || performance.now() >= seen.next;
  if (deep) seen.next = performance.now() + 60000;
  if ((await lifeOf(owner, deep)) !== "dead") return false;
  await onDead?.(owner, t);
  drop(ticket.dir, t.name);
  return true;
}

// One look at the line: { ready, before, lost }. before lists the living tickets ahead, first one first. ready means that
// they and this one fit in capacity together. Nobody overtakes, so a run that needs all of it gets its turn as well.
export async function look(ticket, capacity, onDead) {
  const others = () => ticketsIn(ticket.dir).filter((t) => t.key === ticket.key && t.exec !== ticket.exec);
  for (const t of others().filter((x) => x.choosing)) if (!(await dead(ticket, t, onDead))) return { ready: false, before: null, lost: false };
  // After dead() took time, someone new may be choosing: the listing that shows nobody has to be one listing.
  if (others().some((t) => t.choosing)) return { ready: false, before: null, lost: false };
  const before = [];
  for (const t of others().filter((x) => !x.choosing && (x.number - ticket.number || (x.exec < ticket.exec ? -1 : 1)) < 0).sort((a, b) => a.number - b.number || (a.exec < b.exec ? -1 : 1))) {
    if (!(await dead(ticket, t, onDead))) before.push(t);
  }
  const lost = !fs.existsSync(path.join(ticket.dir, ticket.name));
  const size = (w) => Math.min(w, capacity);
  return { ready: !lost && before.reduce((sum, t) => sum + size(t.weight), 0) + size(ticket.weight) <= capacity, before, lost };
}

// Every dead ticket of a folder, whatever its key. Also the scraps of a write that never ended.
export async function sweep(dir, onDead) {
  for (const t of ticketsIn(dir)) await dead({ dir, checked: new Map() }, t, onDead);
  try { for (const n of fs.readdirSync(dir)) if (n.endsWith(".tmp") && Date.now() - fs.statSync(path.join(dir, n)).mtimeMs > 864e5) drop(dir, n); } catch { /* nothing there */ }
}
