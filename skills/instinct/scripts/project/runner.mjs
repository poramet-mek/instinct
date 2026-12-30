// The settings of the runner. For a project: a time limit and a weight for each tier. For the computer: how many heavy runs
// fit at once, and how long a run waits for its turn. A bad value stops the command before it does anything.
import * as lib from "./lib.mjs";

export const DEFAULT_MINUTES = 60, MAX_MINUTES = 14 * 24 * 60;
// Minutes, or "none". Undefined when it is neither.
export function minutes(text) {
  if (text === "none") return null;
  const n = /^\d+(\.\d+)?$/.test(String(text)) ? Number(text) : NaN;
  return n > 0 && n <= MAX_MINUTES ? n : undefined;
}
export const MINUTES_ARE = `minutes above 0 and up to ${MAX_MINUTES}, or none`;
// light runs at once and is not counted, heavy takes one place, whole takes all of them. A short run is no light one by
// itself: only the project says so.
export const WEIGHTS = { light: 0, heavy: 1, whole: 99 }, WEIGHT_OF = { focused: "light", affected: "heavy", full: "heavy" };
export function weightOf(project, tier) {
  const own = project?.runner?.weights?.[tier] ?? WEIGHT_OF[tier];
  if (!Object.hasOwn(WEIGHTS, own)) lib.misuse(`The recorded weight of ${tier} is ${JSON.stringify(own)}, and has to be ${Object.keys(WEIGHTS).join(", ")}. Nothing was done. Set it with: project.mjs set --weight ${tier}=heavy`);
  return own;
}
export const DEFAULT_SLOTS = 2, MAX_SLOTS = 64, DEFAULT_QUEUE = 30;
export const slotsIn = (text) => (/^\d+$/.test(String(text)) && Number(text) <= MAX_SLOTS ? Number(text) : undefined);
export function machine() {
  const own = lib.readRegistry().runner || {}, slots = slotsIn(own.slots ?? DEFAULT_SLOTS), queue = minutes(own.queueMinutes ?? DEFAULT_QUEUE);
  if (slots === undefined || !queue) lib.misuse(`The recorded settings of this computer are ${JSON.stringify(own)}. slots has to be 0 to ${MAX_SLOTS}, and queueMinutes above 0. Nothing was done. Set them with: project.mjs machine --slots ${DEFAULT_SLOTS} --queue-minutes ${DEFAULT_QUEUE}`);
  return { slots, queue };
}
// The recorded limit in words, also when it is a bad one.
export const limitText = (project, tier) => { const own = project.runner.minutes[tier], m = minutes(own); return m === undefined ? `INVALID ${JSON.stringify(own)}` : m === null ? "none" : `${m} minutes`; };

// Seconds, or null for no limit, which only a clear "none" gives.
export function limitOf(project, tier, given) {
  if (given !== undefined && minutes(given) === undefined) lib.misuse(`--timeout takes ${MINUTES_ARE}. Nothing was done.`);
  const own = project?.runner?.minutes?.[tier];
  if (given === undefined && own !== undefined && minutes(own) === undefined) lib.misuse(`The recorded time limit of ${tier} is ${JSON.stringify(own)}, and has to be ${MINUTES_ARE}. Nothing was done. Set it with: project.mjs set --timeout ${tier}=<minutes>`);
  const m = given !== undefined ? minutes(given) : own !== undefined ? minutes(own) : DEFAULT_MINUTES;
  return m === null ? null : Math.round(m * 60000) / 1000;
}
