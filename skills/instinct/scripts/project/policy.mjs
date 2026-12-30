// The one place that decides how much to verify. test-runs.mjs policy prints it, and every skill, hook and
// provider asks it instead of reading the rule for itself. Rules in words: references/test-scope.md.
import { execSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inputOf } from "./input.mjs";
import * as lib from "./lib.mjs";
import { beganAfter, inOrder, lostAfter, readLog, runsFile } from "./run-log.mjs";

export const EVENTS = ["task-start", "task-complete", "task-merge", "integration", "promote", "pr-create", "pr-update", "release", "deploy", "explicit-request"];
const RULE_EVENTS = ["release", "deploy"];
const RECORD = "project record";

const plain = (name) => name.trim().replace(/^(refs\/heads\/|refs\/remotes\/origin\/|origin\/)/, "");
// Which side of a branch a name asks for: origin/x is the server's, refs/heads/x is the one here, and x says neither.
const sideOf = (name) => (/^(refs\/remotes\/)?origin\//.test(name.trim()) ? "remote" : /^refs\/heads\//.test(name.trim()) ? "local" : null);
// HEAD is where a checkout stands and not a branch, so no setting can name it.
export const branchExists = (root, name) => name !== "HEAD" && ["refs/heads/", "refs/remotes/origin/"].some((at) => lib.git(["rev-parse", "--verify", "-q", `${at}${name}^{commit}`], root) !== null);
const wild = (pattern, name) => new RegExp(`^${pattern.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`).test(name);

// A rule is "<from>:<to>", where * stands for any text, or the name of an event. A branch name never holds a colon.
export function badRule(root, rule) {
  if (RULE_EVENTS.includes(rule)) return null;
  const sides = rule.split(":");
  if (sides.length !== 2 || sides.some((s) => !s)) return `"${rule}" is not <from>:<to>, release or deploy`;
  const gone = sides.filter((s) => !s.includes("*") && !branchExists(root, s));
  return gone.length ? `"${rule}" names ${gone.join(" and ")}, which is no branch here` : null;
}

// Each setting is configured, none (the operator said there is none), missing (nobody said) or invalid.
// Missing never means none, and neither of them ever means "run the full test".
export function config(root, project) {
  const branch = (key) => {
    const value = project?.[key];
    if (value === undefined || value === "") return { key, state: "missing", value: null, source: null };
    if (value === null) return { key, state: "none", value: null, source: RECORD };
    return branchExists(root, value) ? { key, state: "configured", value, source: RECORD } : { key, state: "invalid", value, source: RECORD, why: `there is no branch ${value} here` };
  };
  const trunk = branch("trunk"), upstream = branch("upstream"), release = branch("release");
  const rules = project?.fullOn;
  let fullOn;
  if (Array.isArray(rules)) {
    const bad = rules.map((r) => badRule(root, r)).filter(Boolean);
    fullOn = { key: "full_on", state: bad.length ? "invalid" : rules.length ? "configured" : "none", value: rules, source: RECORD, ...(bad.length && { why: bad.join("; ") }) };
  } else if (trunk.state === "configured" && upstream.state === "configured") {
    // A record from before full_on existed. Going up to upstream is what upstream was recorded for.
    fullOn = { key: "full_on", state: "default", value: [`${trunk.value}:${upstream.value}`], source: "default from trunk and upstream" };
  } else fullOn = { key: "full_on", state: "missing", value: [], source: null };
  return { trunk, upstream, release, fullOn };
}

const shown = (c) => (c.state === "missing" ? "missing" : c.state === "none" ? "none" : `${Array.isArray(c.value) ? c.value.join(",") : c.value}${c.state === "configured" ? "" : ` (${c.state})`}`);
const FLAG = { trunk: "--trunk <branch>", upstream: "--upstream <branch|none>", release: "--release <branch|none>", full_on: "--full-on <from:to,release,deploy|none>" };
const gapOf = (c) => ({ setting: c.key, state: c.state, why: c.why || "nobody recorded it", fix: `project.mjs set ${FLAG[c.key]}` });
const unsettled = (c) => c.state === "missing" || c.state === "invalid";

// What each session reads: where work starts, where the full test runs, and what nobody has settled.
export function summary(root, project) {
  const c = config(root, project);
  const at = c.fullOn.value.map((r) => r.replace(":", " -> "));
  const landsFull = c.trunk.state === "configured" && c.fullOn.value.some((r) => r.startsWith("*:") && wild(r.slice(2), c.trunk.value));
  const lines = [c.trunk.state === "configured"
    ? `branches: a task starts from ${c.trunk.value} and lands on ${c.trunk.value}, with the ${landsFull ? "full test" : "affected tests"}. ${at.length ? `The full test runs only at: ${at.join(", ")}, or when the operator asks` : "The full test runs only when the operator asks"}.`
    : "branches: not settled. Ask which branch a task starts from before you make one."];
  const gaps = [c.trunk, c.upstream, ...(c.fullOn.state === "invalid" ? [c.fullOn] : []), ...(c.release.state === "invalid" ? [c.release] : [])].filter(unsettled);
  if (gaps.length) lines.push(`gap: ${gaps.map((g) => `${g.key} is ${g.state}${g.why ? ` (${g.why})` : ""}`).join(", ")}. Ask the operator once, then record it: project.mjs set ${gaps.map((g) => FLAG[g.key]).join(" ")}. A gap is never a reason to run the full test.`);
  return lines;
}

// What else must match for a recorded run to count again.
const rank = (tier) => lib.TIERS.indexOf(tier);
// A name for one row that needs no change to the file, so rows from before this existed have one too.
export const runId = (x) => crypto.createHash("sha256").update(JSON.stringify([x.at, x.started, x.tier, x.cmd, x.cwd, x.tree, x.result, x.seconds])).digest("hex").slice(0, 10);
// A run that hit its time limit stands in the way as a failure does. One that was cancelled or broke off, or whose command
// could not start, says nothing about the files: it is no pass, and it takes nothing back.
export const isRed = (x) => x.result === "fail" || x.result === "timeout";
// The same check is the same command in the same folder, whatever tier it was called. A typed row names no folder.
export const sameCheck = (a, b) => a.cmd === b.cmd && (a.cwd === b.cwd || a.cwd === undefined || b.cwd === undefined);

// What a tree hash cannot see: the machine, and the tools the project named with --test-env.
// A probe that fails or says nothing is null: unknown, which is never the same as another unknown.
export function environment(root, project) {
  const env = { os: `${process.platform}-${process.arch}` };
  if (fs.existsSync(path.join(root, "package.json"))) env.node = process.version.split(".")[0];
  for (const command of project?.testEnv || []) {
    try { env[command] = execSync(command, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15000, windowsHide: true }).trim() || null; } catch { env[command] = null; }
  }
  return env;
}

// Why a result from one environment says nothing about another, or null when they are the same.
export function envGap(then = {}, now) {
  const keys = Object.keys({ ...now, ...then });
  const unknown = keys.filter((k) => now[k] === null || then[k] === null);
  if (unknown.length) return { unknown };
  const changed = keys.filter((k) => now[k] !== then[k]);
  return changed.length ? { changed } : null;
}

// Whether pass p takes failure f back, as far as the two runs can say it. Whoever asks has to know that both saw the same
// files. The same rule holds for policy, for a shared result and for the evidence of the work.
export const mends = (p, f) => p.result === "pass" && p.steady === true && p.proof === "content" && !p.dirty && !p.ci && sameCheck(p, f) && beganAfter(p, f) && !(p.env?.os && f.env?.os && p.env.os !== f.env.os);
// How to say that a newer result may be lost. The line stays as it is: nobody repairs the record by itself.
export const lostWords = (file, d) => `${d.why} in ${file.replace(/\\/g, "/")}, and it may be a newer failure`;

// Every failure recorded on these files, and what became of it. A failure stays open until the same check passes in a
// run that began after the failure ended, on the same system. When it began decides and not only the line in the file, because a slow run that began
// first is written last. Nothing else closes one: not another check, not a wider one, not a pass somebody typed.
// Without env, a pass in any environment closes it. A pass whose files were not compared with the commit closes none, and
// one from a sparse checkout closes only what failed without the same files.
export function failuresOn(rows, tree, env) {
  const aside = new Map(rows.filter((x) => x.kind === "void").map((x) => [x.voids, x]));
  const on = rows.filter((x) => x.tree === tree && !x.dirty);
  // A CI failure is answered by a later note about the same CI run, never by a run here.
  const job = (x) => x.ci?.replace(/\/attempts\/\d+$/, "");
  const closes = (p, f) => p.result === "pass" && p.cmd === f.cmd && (f.ci
    ? job(p) === job(f) && p.at > f.at && inOrder(p, f) > 0
    : mends(p, f) && (!p.sparse || p.sparse === f.sparse) && !(env && envGap(p.env, env)));
  return on.filter(isRed).map((f) => {
    const id = runId(f), by = aside.get(id);
    return { id, tier: f.tier, cmd: f.cmd, cwd: f.cwd, at: f.at, result: f.result, ...(f.ci && { ci: f.ci }), ...(env && !f.ci && f.env?.os && f.env.os !== env.os && { os: f.env.os }), state: by ? "set aside" : on.some((p) => closes(p, f) && !aside.has(runId(p))) ? "passed later" : "open", ...(by && { why: by.why }) };
  });
}

// Checks on these files whose last run did not finish. Nothing follows from them, and the reader should know they were tried.
export const unfinished = (rows, tree) => rows.filter((x, i) => x.tree === tree && !x.dirty && ["cancelled", "interrupted", "error"].includes(x.result)
  && !rows.some((y, j) => j !== i && y.tree === tree && y.tier === x.tier && y.result && sameCheck(x, y) && (y.at > x.at || (y.at === x.at && j > i))))
  .map((x) => ({ tier: x.tier, cmd: x.cmd, cwd: x.cwd, at: x.at, result: x.result }));

// Only programs known to test, lint or build, because each runs in a process of its own and cannot change what the next
// step does. A word of the shell can, and so can git, and no list of those is ever complete.
const RUNNERS = /^(npm|npx|pnpm|yarn|bun|bunx|node|deno|nx|turbo|tsc|eslint|prettier|biome|jest|vitest|mocha|playwright|cypress|python3?|py|pytest|tox|uv|poetry|ruff|mypy|go|cargo|dotnet|mvn|gradle|\.\/gradlew|\.\/mvnw|make|just|flutter|dart|swift|php|composer|phpunit|ruby|bundle|rake|mix)(\s|$)/;
// The steps of "a && b && c". When the whole passed, each step ran and passed, which is the one proof a command line
// gives by itself. A line with any other shell sign, or a step that is not a known program, proves nothing.
export function steps(command) {
  if (/[|;()<>^#`'$%!\r\n]|\\"|(^|[^&])&([^&]|$)/.test(command)) return [];
  const parts = command.split("&&").map((s) => s.trim());
  return parts.every((s) => RUNNERS.test(s) && (s.match(/"/g) || []).length % 2 === 0) ? parts : [];
}
const ranIn = (whole, wanted) => { const all = steps(whole), part = steps(wanted); return part.length > 0 && all.some((_, i) => part.every((s, j) => s === all[i + j])); };

// A failure that no run on this machine can answer.
const elsewhere = (f) => f.ci || f.os;

// Whether an earlier result answers for the check the caller needs. A pass counts again only when this script ran it,
// the files, the folder and the environment are the same, and its command is the one needed or has it as a step. That a
// wider tier passed is no proof: nothing shows which tests a command found. The tree hash covers every file in git,
// lockfiles and test config included, and stays the same when a squash or a cherry-pick changes the commit. cmd and cwd
// name the tests the caller needs. Without them the project's recorded command does, and full always means that one.
// ships: the step takes everything on the branch along, so a failure of any width counts. env null skips that comparison.
export function judge({ log, tree, tier, project, cmd, cwd = ".", env, ships = false }) {
  if (!tree) return { hit: null, why: "the files could not be read", failures: [] };
  const { rows } = log, own = project?.tests?.[tier];
  const want = cmd && tier !== "full" ? { cmd, cwd } : { cmd: own, cwd: "." };
  const failures = failuresOn(rows, tree, env).map((f) => ({ ...f, blocks: f.state === "open" && (ships || tier === "full" || sameCheck(f, want) || (tier !== "focused" && rank(f.tier) <= rank(tier))) }));
  const refuse = (x) => {
    const pass = `the pass of ${x.tier} at ${x.at}`;
    if (x.ci) return `${pass} is a note about CI (${x.ci}). Nothing here checked its job, its commit or which tests it ran`;
    if (x.steady === false) return `files changed while ${pass} ran, so nothing shows which files it tested`;
    if (x.steady !== true) return `${pass} was typed in, not run by test-runs.mjs run`;
    if (x.proof !== "content") return `${pass} comes from an older runner, which believed git status and did not compare the files with the commit`;
    if (x.sparse) return `${pass} ran in a sparse checkout that leaves out ${x.left ?? "some"} files of the commit`;
    if (!want.cmd) return `no ${tier} command is recorded, so nothing shows that ${pass} ran the right tests`;
    if (x.cmd !== want.cmd && !ranIn(x.cmd, want.cmd)) return `${pass} ran another command: ${x.cmd}. Nothing shows that it ran ${want.cmd}`;
    if (x.cwd !== want.cwd) return `${pass} ran in another folder: ${x.cwd}`;
    const gap = env && envGap(x.env, env);
    if (gap?.unknown) return `the environment could not be read, now or at ${pass}: ${gap.unknown.join(", ")}`;
    if (gap) return `the environment changed since ${pass}: ${gap.changed.map((k) => `${k} ${x.env?.[k] ?? "absent"} -> ${env[k] ?? "absent"}`).join(", ")}`;
    const cut = lostAfter(log, x);
    if (cut) return `${pass} is not enough: ${lostWords(log.file, cut)}. A new run counts again, and the line can stay as it is`;
    return failures.some((f) => f.state === "open" && !elsewhere(f) && sameCheck(f, x)) ? `${x.cmd} failed on the same files, and has not passed in a run that began after that` : null;
  };
  const aside = new Set(rows.filter((x) => x.kind === "void").map((x) => x.voids));
  const same = rows.filter((x) => x.result === "pass" && !x.dirty && x.tree === tree && rank(x.tier) >= rank(tier) && !(aside.size && aside.has(runId(x)))).reverse();
  let why = null;
  for (const x of same) {
    const no = refuse(x);
    if (!no) return { hit: x, why: x.cmd === want.cmd ? "the files, the command, the folder and the environment are the same" : `the files, the folder and the environment are the same, and ${want.cmd} is a step of ${x.cmd}, which stops at its first failure`, failures };
    why ||= no;
  }
  return { hit: null, why: why || `no recorded pass of ${lib.TIERS.slice(rank(tier)).join(" or ")} for tree ${tree.slice(0, 10)}${log.damage.length ? `, and ${log.damage.at(-1).why} in ${log.file.replace(/\\/g, "/")}` : ""}`, failures };
}

// How to run a tier so that the result is recorded. The path is full, because the reader may be in any folder.
export const TEST_RUNS = `node "${fileURLToPath(new URL("./test-runs.mjs", import.meta.url)).replace(/\\/g, "/")}"`;
export const hasBlank = (command) => /<[^<>|&]+>/.test(command); // such as --test <name>, which someone has to fill in
// PowerShell drops quotes inside quotes, so on Windows a command with its own quotes gets none around it.
const quoted = (command) => (process.platform === "win32" ? (command.includes('"') ? command : `"${command}"`) : /["$`\\!]/.test(command) ? `'${command}'` : `"${command}"`);
const slash = (dir) => dir.replace(/\\/g, "/").replace(/\/$/, "");
// How to run a failed check again, and nothing wider, in the folder where it failed.
export function rerun(root, project, f) {
  if (f.ci) return `Run the CI job again (${f.ci}), read its result, and record it with test-runs.mjs record --tier ${f.tier} --result <pass|fail> --ci "${f.ci}" --cmd ${quoted(f.cmd)}`;
  const own = project?.tests?.[f.tier] === f.cmd && (f.cwd || ".") === "." && !hasBlank(f.cmd);
  // By its name and not by its words, because each shell drops other quotes.
  return `${f.os ? `On ${f.os}, where it failed: ` : ""}${own ? `${TEST_RUNS} run --tier ${f.tier}` : `Run again what failed, ${f.cmd}${(f.cwd || ".") === "." ? "" : ` in ${f.cwd}`}: ${TEST_RUNS} run --again ${f.id} --dir "${slash(root)}"`}`;
}

// The folder a command runs in, from the top of the repository.
export const folderOf = (cwd) => (lib.git(["rev-parse", "--show-prefix"], cwd) || "").replace(/\/$/, "") || ".";

// A branch as this repository knows it: here, on the server at the last fetch, and how the two relate. No network.
// The names are matched whole, so HEAD, a tag or a pattern never stands in for a branch. points: the ref is only another
// name for a branch, as origin/HEAD is.
function sides(root, branch) {
  const [here, there] = [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`];
  const refs = (lib.git(["for-each-ref", "--format=%(refname)%09%(objectname)%09%(tree)%09%(symref)", here, there], root) || "").split("\n").map((l) => l.split("\t"));
  const at = (name) => { const [ref, head, tree, points] = refs.find(([ref]) => ref === name) || []; return tree ? { ref, head, tree, ...(points && { points }) } : null; };
  const holds = (a, b) => lib.git(["merge-base", "--is-ancestor", b.head, a.head], root) !== null;
  const local = at(here), remote = at(there);
  const state = !local || !remote ? "alone" : local.tree === remote.tree ? "same" : holds(remote, local) ? "behind" : holds(local, remote) ? "ahead" : "diverged";
  return { local, remote, state };
}
// A checkout that sits on a commit and on no branch.
function detached(root) {
  const [head, tree] = (lib.git(["log", "-1", "--no-show-signature", "--format=%H%n%T", "HEAD", "--"], root) || "").split("\n");
  return { local: head ? { ref: "HEAD", head, tree } : null, remote: null, state: "alone" };
}

// The files that will exist after the merge, which is what a test has to cover, not the branch alone.
export function treeToShip(root, ours, theirs) {
  if (!theirs || lib.git(["merge-base", "--is-ancestor", theirs.head, ours.head], root) !== null) return { tree: ours.tree, moved: false };
  const merged = lib.git(["merge-tree", "--write-tree", theirs.head, ours.head], root);
  if (!merged) return { tree: null, moved: true, conflict: true };
  const tree = merged.split("\n")[0];
  return { tree, moved: tree !== ours.tree };
}

export async function decide({ cwd, event, from, to, scope, cmd, env = process.env }) {
  const { workRoot: root, common } = lib.roots(cwd);
  const project = lib.findProject(cwd, env);
  const c = config(root, project);
  const { trunk, upstream, release, fullOn } = c;
  const branch = lib.git(["symbolic-ref", "-q", "HEAD"], root)?.replace(/^refs\/heads\//, "") || null; // null on a commit and no branch
  const current = branch || "HEAD";
  const named = Boolean(from);
  // HEAD alone is the branch checked out, by its own name, before anything is chosen from that name. A ref that only ends
  // in HEAD is not.
  const nameOf = (given) => (branch && given?.trim() === "HEAD" ? `refs/heads/${branch}` : given);
  const loose = !branch && (!named || from.trim() === "HEAD");
  [from, to] = [nameOf(from), nameOf(to)];
  const nowhere = to?.trim() === "HEAD";
  const fromSide = from ? sideOf(from) : null;
  const toSide = to ? sideOf(to) : null;
  const goesUp = ["promote", "pr-create", "pr-update"].includes(event);
  const aimed = Boolean(to);
  from = from ? plain(from) : event === "task-start" ? trunk.value : event === "integration" ? trunk.value || current : event === "release" ? upstream.value || trunk.value || current : current;
  to = to ? plain(to) : event === "release" ? release.value
    : event === "promote" || (goesUp && from === trunk.value) ? upstream.value
    : ["task-merge", "pr-create", "pr-update"].includes(event) ? trunk.value : null;

  const checkout = from === current && !named;
  const labelOf = (name, side) => (side === "remote" ? `origin/${name}` : side === "local" && /^(HEAD$|origin\/)/.test(name) ? `refs/heads/${name}` : name);
  const fromLabel = from && labelOf(from, fromSide), toLabel = to && labelOf(to, toSide);

  const out = { event, from: fromLabel, to: toLabel, decision: "run", scopes: {}, why: null, next: [], reuse: null, config: Object.values(c), failures: [], unfinished: [], notes: [], missing: [], not_checked: [] };
  const need = (...settings) => out.missing.push(...settings.filter(unsettled).map(gapOf));
  const ask = (why, ...settings) => { out.decision = "ask"; out.why = why; need(...settings); return out; };
  if (!project) out.missing.push({ setting: "project", state: "missing", why: "this repository is not recorded", fix: "run the setup-project skill" });

  if (nowhere && !["task-start", "deploy"].includes(event)) return ask("HEAD is on no branch here, so nothing can go to it. Name the branch with --to.");

  // The rules go by the name of the branch that goes up. A commit has none, and a branch that holds it is only a guess.
  if (event === "promote" && loose) return ask("This checkout is on no branch, so nothing says which branch goes up, and full_on goes by its name. Name it with --from <branch>.");

  // A name that is no branch proves nothing about any files, so no pass and no scope can come from it.
  const source = from && (loose && from === "HEAD" ? detached(root) : sides(root, from)), target = to && event !== "deploy" ? sides(root, to) : null;
  const known = (s, side) => (side ? s[side] : s.local || s.remote);
  const unreal = [source && !known(source, fromSide) && fromLabel, target && !known(target, toSide) && toLabel].filter(Boolean);
  if (event !== "task-start" && unreal.length) {
    return ask(`There is no branch ${unreal.join(" and no branch ")} here. Check the name, or run git fetch.`, ...[trunk, upstream, release].filter((c) => unreal.map(plain).includes(c.value)));
  }

  // The rules go by the name of a branch, so another name for it would slip past them.
  const aliases = [[source, fromSide, fromLabel], [target, toSide, toLabel]].flatMap(([s, side, label]) => { const points = s && known(s, side)?.points; return points ? [`${label} is another name for ${points.replace(/^refs\/(heads|remotes)\//, "")}`] : []; });
  if (event !== "task-start" && aliases.length) return ask(`${aliases.join(", and ")}. Name that branch itself, because the rules go by its name.`);

  if (event === "task-start") {
    if (trunk.state !== "configured") return ask("The branch a task starts from is not settled, and guessing it puts work on the wrong base.", trunk);
    need(upstream);
    out.decision = "nothing";
    out.why = `A task starts from ${trunk.value}. Nothing has changed yet, so there is nothing to test.`;
    out.next.push(`git switch -c <task branch> ${trunk.value}`);
    return out;
  }

  // A commit on no branch goes up under some name, and nothing here says which. When the name could change the target or the
  // tier, the caller has to give it.
  const pushes = ["task-merge", "promote", "pr-create", "pr-update", "release"].includes(event);
  const nameless = pushes && loose && from === "HEAD";
  const settled = fullOn.state === "configured" || fullOn.state === "none";
  const fullGap = fullOn.state === "default" ? { key: "full_on", state: "missing", why: `it covers only ${fullOn.value.join(", ")}` } : fullOn;
  if (nameless) {
    const open = goesUp && !aimed && trunk.value && upstream.state !== "none" && upstream.value !== trunk.value;
    const rules = fullOn.value.filter((r) => !RULE_EVENTS.includes(r) && !badRule(root, r) && to && wild(r.split(":")[1], to));
    const sure = fullOn.value.includes(event) || rules.some((r) => /^\*+$/.test(r.split(":")[0]));
    const unset = !sure && !settled && Boolean(trunk.value || upstream.value);
    const reasons = [
      open && `a pull request from ${trunk.value} goes to ${upstream.value || "the branch above it, which is not settled"}, and one from any other branch goes to ${trunk.value}`,
      !open && !sure && rules.length && `full_on has ${rules.join(", ")}, which goes by the name of the branch`,
      !open && unset && "full_on is not settled, and what this step needs depends on the branch",
    ].filter(Boolean);
    if (reasons.length) {
      if (open) out.to = null;
      return ask(`This checkout is on no branch, so nothing says which branch goes up, and the answer depends on it: ${reasons.join("; ")}. Name it with --from <branch>.`, ...(open ? [upstream] : []), ...(unset ? [fullGap] : []));
    }
  }

  // Which files the step takes. A step on the server takes the server's branch, or this one once it is pushed. When the
  // two went separate ways, or a deploy could take either, no answer is safe but the caller's.
  const home = to === from && !fromSide; // work made on a shared branch itself: it goes from here to that branch on the server
  const either = [];
  const shared = [trunk.value, upstream.value].includes(from);
  let ours = source && known(source, fromSide), theirs = target && known(target, toSide);
  // Commits that are not pushed: what ships may be the server's older files. A task branch goes up with its pull request.
  const unpushed = source?.state === "ahead" && !fromSide && (["deploy", "release", "promote"].includes(event) || (goesUp && shared));
  if (unpushed) either.push(["from", from, "ahead"]);
  else if (source && !fromSide && !home) {
    const own = checkout && !shared && from !== release.value; // a rebased task branch is pushed from here
    if ((event === "deploy" && ["behind", "diverged"].includes(source.state)) || (pushes && source.state === "diverged" && !own)) either.push(["from", from, source.state]);
    else if (pushes && source.state === "behind") ours = source.remote;
  }
  if (target && !toSide) {
    if (to === from) theirs = target.remote;
    else if (pushes && target.state === "diverged") either.push(["to", to, target.state]);
    else if (target.state !== "ahead") theirs = target.remote || target.local;
  }
  if (either.length) return ask(either.map(([flag, b, state]) => `${b} here and origin/${b} hold different files (${state === "diverged" ? "each has commits the other lacks" : state === "ahead" ? `the one here has commits that are not on origin/${b} as of the last git fetch` : `the one here is ${state}`}), and nothing says which one this step takes. ${state === "ahead" ? "Ask again once it is pushed, or name the side" : "Name it"}: --${flag} refs/heads/${b} for the files here, or --${flag} origin/${b} for the server's.`).join(" "));

  if (event === "integration" && !named && trunk.state !== "configured") return ask("The branch that gathers the work is not settled, so nothing says what to check together. Name it with --from, or record it.", trunk);

  // Only a rule the operator set, or the operator's own word, makes the scope full.
  const rule = fullOn.value.find((r) => (RULE_EVENTS.includes(r) ? r === event : !["task-complete", "integration", "deploy"].includes(event) && from && to && !badRule(root, r) && wild(r.split(":")[0], from) && wild(r.split(":")[1], to)));
  const above = ["promote", ...RULE_EVENTS].includes(event) || (!["task-complete", "integration", "explicit-request"].includes(event) && [trunk.value, upstream.value].filter(Boolean).includes(from));
  let tier;
  if (event === "explicit-request") {
    tier = scope || "full";
    out.why = `The operator asked for ${tier}.`;
  } else if (rule) {
    tier = "full";
    out.why = `full_on names ${rule} (${fullOn.source}).`;
  } else {
    if (above && !settled) {
      return ask(`Nobody has said what ${event}${to ? ` from ${from} to ${to}` : ""} needs, and this step is not a task landing. Ask the operator. Do not pick full or affected for them.`, ...(event === "release" ? [release] : event === "deploy" ? [] : [upstream]), fullGap);
    }
    if ((goesUp || event === "task-merge") && !to) return ask(event !== "task-merge" && from === trunk.value && upstream.state === "none" ? `The record says there is no branch above ${from}, so this step goes nowhere. Name the branch with --to, or ask for the step you mean, such as release or task-merge.` : "The branch this goes to is not settled.", trunk, upstream);
    if (event === "release" && !to && release.state !== "none") return ask("The release branch is not settled.", release);
    tier = "affected";
    out.why = event === "integration" ? "Landing more tasks starts no full test. Check the spots where two changes met." : `No rule in full_on names this step, so it proves what it changed and what that affects.`;
    if (["task-complete", "task-merge", "pr-create", "pr-update"].includes(event)) need(trunk);
  }
  out.scopes.functional = tier;

  const ship = treeToShip(root, ours, pushes ? theirs : null);
  const behind = ours === source.remote && !fromSide && source.state === "behind";
  const told = (s) => ({ ref: s.ref, head: s.head.slice(0, 10) });
  out.source = { ...told(ours), state: source.state };
  if (pushes && theirs) out.target = { ...told(theirs), state: target.state };
  const recorded = project?.tests?.[tier] || null;
  const command = (tier !== "full" && cmd) || recorded;
  if (!command) out.missing.push({ setting: `tests.${tier}`, state: "missing", why: "no command is recorded", fix: `project.mjs set --test ${tier}=<command>` });
  if (tier === "full" && cmd && (cmd !== recorded || folderOf(cwd) !== ".")) out.notes.push(`${cmd}${folderOf(cwd) === "." ? "" : ` in ${folderOf(cwd)}`} is not used. This answer is about the full command, ${recorded || "which is not recorded"}, and says nothing about whether yours passed.`);
  const here = from === current && fromSide !== "remote" ? await inputOf(root) : null;
  // Past the gathering branch, or into the release branch, everything on the branch ships. A commit with no name may be that branch.
  const ships = above || (nameless && Boolean(trunk.value || upstream.value)) || Boolean(to && to === release.value);
  if (here?.dirty) out.reuse = { valid: false, why: `${here.why}, so no recorded run describes it` };
  else if (!ship.tree) out.reuse = { valid: false, why: ship.conflict ? `${fromLabel} conflicts with ${toLabel}` : `the files of ${fromLabel} could not be read` };
  else {
    const log = readLog(runsFile(common)), { hit, why, failures } = judge({ log, tree: ship.tree, tier, project, cmd, cwd: folderOf(cwd), env: environment(root, project), ships });
    out.failures = failures;
    out.unfinished = unfinished(log.rows, ship.tree);
    if (hit && log.damage.some((d) => !d.tree || d.tree === ship.tree)) out.not_checked.push(`what a damaged part of ${log.file.replace(/\\/g, "/")} said. The pass began after it`);
    out.reuse = { valid: Boolean(hit), why, ...(hit && { run: { tier: hit.tier, at: hit.at, head: hit.head, cmd: hit.cmd, cwd: hit.cwd, exec: hit.exec, seconds: hit.seconds } }) };
  }
  const elsewhereRun = tier !== "full" && cmd && folderOf(cwd) !== "."; // the same words in another folder are another check
  const red = out.failures.filter((f) => f.blocks);
  if (out.reuse.valid) out.not_checked.push("what git does not hold, such as ignored files, services and shared data");
  if (!out.reuse.valid || red.length) {
    if (behind) out.next.push(`Bring your copy of ${from} up to date first: it is behind the server, and the server's files are what ships.`);
    if (!(behind && from === current) && ours.tree !== lib.git(["rev-parse", "HEAD^{tree}"], root)) out.next.push(`Switch to ${fromLabel}, or do this in a worktree of it: this checkout holds other files.`);
  }
  if (out.reuse.valid && !red.length) out.decision = "reuse";
  else if (out.reuse.valid) out.decision = "recheck";
  else {
    if (ship.moved) out.next.push(`Bring ${toLabel} into ${fromLabel} first${ship.conflict ? " and settle the conflict" : ""}: ${toLabel} has changes the branch does not, so a run on the branch alone does not cover what will ship.`);
    out.next.push(`${TEST_RUNS} run --tier ${tier}${command === recorded && command && !hasBlank(command) && !elsewhereRun ? "" : `${elsewhereRun ? ` --dir "${slash(cwd)}"` : ""} -- ${quoted(command || `<the ${tier} command>`)}`}`);
  }
  // The run above settles its own check. Each other red check needs a run of its own, and only of that check.
  const settles = out.decision === "run" ? { cmd: command, cwd: tier !== "full" && cmd ? folderOf(cwd) : "." } : {};
  for (const [i, f] of red.entries()) if ((elsewhere(f) || !sameCheck(f, settles)) && red.findIndex((g) => sameCheck(f, g) && elsewhere(f) === elsewhere(g)) === i) out.next.push(rerun(root, project, f));
  if (red.length) out.next.push("Then ask again. A check that passes now is flaky: report it. One that fails again is a defect: fix it, and do not run it until it is green.");
  if (tier !== "full") out.not_checked.push(`everything outside the change and what it affects${fullOn.value.length ? `. The full test at ${fullOn.value.map((r) => r.replace(":", " -> ")).join(", ")} covers it` : ""}`);
  if (!pushes && !fromSide && ours === source.local && !["alone", "same"].includes(source.state)) out.not_checked.push(`origin/${from}, which holds other files: the one here is ${source.state === "diverged" ? "on another path" : source.state}`);
  if (pushes && ours === source.local && source.state === "ahead") out.not_checked.push(`whether ${from} is pushed: it has commits that origin/${from} lacks, and this answer counts them in`);
  const heard = [...new Set([ours, out.target && theirs].filter((s) => s?.ref.startsWith("refs/remotes/")).map((s) => s.ref.slice(13)))];
  if (heard.length) out.not_checked.push(`changes to ${heard.join(" and ")} on the server since the last git fetch`);
  return out;
}

export function explain(d) {
  const scope = Object.values(d.scopes)[0];
  const lines = [`${{ ask: "ASK the operator", nothing: "NOTHING to run", reuse: `REUSE ${scope}`, recheck: `RECHECK ${scope}`, run: `RUN ${scope}` }[d.decision]}   ${d.event}${d.from ? `   ${d.from}${d.to ? ` -> ${d.to}` : ""}` : ""}`, `why: ${d.why}`];
  for (const n of d.notes) lines.push(`note: ${n}`);
  if (d.source) lines.push(`files: ${d.source.ref} at ${d.source.head}${d.target ? `, into ${d.target.ref} at ${d.target.head}` : ""}`);
  if (d.reuse) lines.push(`earlier pass: ${d.reuse.valid ? `yes, ${d.reuse.run.tier} at ${d.reuse.run.at} on ${d.reuse.run.head}. ` : "not usable. "}${d.reuse.why}`);
  for (const f of d.failures) {
    const what = `${f.id}  ${f.tier}  ${f.cmd}${f.cwd && f.cwd !== "." ? `  (in ${f.cwd})` : ""}  ${f.result === "timeout" ? "ran into its time limit" : "failed"} at ${f.at}`;
    if (f.state === "set aside") lines.push(`set aside by the operator: ${what}. Reason: ${f.why}. That is not a pass.`);
    else if (f.state === "passed later") lines.push(`failed before: ${what}, and passed on the same files later. Report it as flaky.`);
    else lines.push(`open failure: ${what}. ${f.blocks ? "This is not ready to merge, release or deploy." : "It is still red, and this answer does not cover it. Say so in the reply. Nothing ships past the gathering branch until it is green."}`);
  }
  for (const u of d.unfinished) lines.push(`unfinished: ${u.tier}  ${u.cmd}${u.cwd && u.cwd !== "." ? `  (in ${u.cwd})` : ""}  ${{ cancelled: "was cancelled", interrupted: "was interrupted", error: "could not start" }[u.result]} at ${u.at}. It says nothing about the files.`);
  for (const step of d.next) lines.push(`next: ${step}`);
  lines.push(`config: ${d.config.map((c) => `${c.key}=${shown(c)}`).join("  ")}`);
  for (const m of d.missing) lines.push(`missing: ${m.setting} is ${m.state} (${m.why}). ${m.fix}`);
  for (const n of d.not_checked) lines.push(`not checked: ${n}`);
  return lines.join("\n");
}

// What the repository itself suggests. A suggestion is shown at setup and never recorded without the operator's word.
export function suggest(root) {
  const branches = lib.longBranches(root);
  const out = [];
  const gathering = branches.filter((b) => /^(dev|develop)[-_]/.test(b));
  const shared = ["develop", "dev"].find((b) => branches.includes(b));
  const trunk = gathering.length === 1 ? gathering[0] : gathering.length ? null : shared || lib.trunkOf(root);
  if (gathering.length > 1) out.push({ setting: "trunk", value: null, why: `several people's branches: ${gathering.join(", ")}. Ask which one is the operator's` });
  else if (trunk) out.push({ setting: "trunk", value: trunk, why: gathering.length ? "the one branch that gathers a person's work" : "the shared development branch, or the default branch" });
  const above = trunk && trunk.replace(/[-_][^/]+$/, "");
  if (above && above !== trunk && branches.includes(above)) out.push({ setting: "upstream", value: above, why: `${trunk} is named after it` });
  const dir = path.join(root, ".github/workflows");
  const seen = new Map();
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    if (!/deploy|release|publish/i.test(f + text)) continue;
    const push = text.match(/^\s+push:\s*\r?\n((?:\s{4,}.*\r?\n?)+)/m)?.[1] || "";
    const names = push.match(/branches:\s*\[([^\]]*)\]/)?.[1].split(",") || [...(push.match(/branches:\s*\r?\n((?:\s*-\s*.*\r?\n?)+)/)?.[1] || "").matchAll(/-\s*(.+)/g)].map((m) => m[1]);
    for (const n of names.map((x) => x.trim().replace(/^["']|["']$/g, "")).filter((x) => branches.includes(x))) seen.set(n, [...(seen.get(n) || []), f]);
  }
  for (const [branch, files] of seen) out.push({ setting: "release", value: branch, why: `a push to it starts ${files.slice(0, 3).join(", ")}${files.length > 3 ? ` and ${files.length - 3} more` : ""}` });
  // Everything that enters the main branch, a release or a deploy. A pass carries over between them while the files stay the same.
  const up = out.find((s) => s.setting === "upstream")?.value;
  const top = ["main", "master"].find((b) => branches.includes(b)) || [...seen.keys()].find((b) => b !== trunk);
  if (trunk) {
    const rules = [...(up && up !== top ? [`${trunk}:${up}`] : []), ...(top ? [`*:${top}`] : []), "release", "deploy"];
    out.push({ setting: "full_on", value: rules.join(","), why: `${up ? "the work of many tasks leaves the gathering branch, and " : ""}what enters ${top || "a release"}, a release or a deploy reaches everyone. One full pass serves all of them while the files stay the same` });
  }
  return out;
}
