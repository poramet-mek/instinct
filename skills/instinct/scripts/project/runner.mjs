// The settings of the runner. For the project: a time limit for each tier. A bad value stops the command before it does anything.
import * as lib from "./lib.mjs";

export const DEFAULT_MINUTES = 60, MAX_MINUTES = 14 * 24 * 60;
// Minutes, or "none". Undefined when it is neither.
export function minutes(text) {
  if (text === "none") return null;
  const n = /^\d+(\.\d+)?$/.test(String(text)) ? Number(text) : NaN;
  return n > 0 && n <= MAX_MINUTES ? n : undefined;
}
export const MINUTES_ARE = `minutes above 0 and up to ${MAX_MINUTES}, or none`;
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
