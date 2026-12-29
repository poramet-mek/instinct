// The one place that decides how much to verify. test-runs.mjs policy prints it, and every skill, hook and
// provider asks it instead of reading the rule for itself. Rules in words: references/test-scope.md.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as lib from "./lib.mjs";

export const EVENTS = ["task-start", "task-complete", "task-merge", "integration", "promote", "pr-create", "pr-update", "release", "deploy", "explicit-request"];
const RULE_EVENTS = ["release", "deploy"];
const RECORD = "project record";

const plain = (name) => name.trim().replace(/^refs\/(heads|remotes\/origin)\//, "").replace(/^origin\//, "");
// HEAD is the caller's own checkout, for a worktree that sits on a commit and not on a branch.
const refOf = (root, name, order = ["refs/heads/", "refs/remotes/origin/"]) => (name === "HEAD" ? [""] : order).map((at) => at + name).find((ref) => lib.git(["rev-parse", "--verify", "-q", `${ref}^{commit}`], root) !== null) || null;
export const branchExists = (root, name) => refOf(root, name) !== null;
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
  const lines = [c.trunk.state === "configured"
    ? `branches: a task starts from ${c.trunk.value} and lands on ${c.trunk.value}, with the affected tests. ${at.length ? `The full test runs only at: ${at.join(", ")}, or when the operator asks` : "The full test runs only when the operator asks"}.`
    : "branches: not settled. Ask which branch a task starts from before you make one."];
  const gaps = [c.trunk, c.upstream, ...(c.fullOn.state === "invalid" ? [c.fullOn] : []), ...(c.release.state === "invalid" ? [c.release] : [])].filter(unsettled);
  if (gaps.length) lines.push(`gap: ${gaps.map((g) => `${g.key} is ${g.state}${g.why ? ` (${g.why})` : ""}`).join(", ")}. Ask the operator once, then record it: project.mjs set ${gaps.map((g) => FLAG[g.key]).join(" ")}. A gap is never a reason to run the full test.`);
  return lines;
}

// The recorded runs, and what else must match for one of them to count again.
export const runsFile = (common) => path.join(common, "instinct", "test-runs.jsonl");
export const readRuns = (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);
// A later fail of the same command on the same tree takes a pass back, for a run that only looked green.
// A fail typed in with "record" names no folder, so it counts for every folder.
export const standing = (rows) => rows.filter((x, i) => x.result === "pass" && !x.dirty && !rows.slice(i + 1).some((y) => y.result === "fail" && !y.dirty && y.tree === x.tree && y.tier === x.tier && y.cmd === x.cmd && (y.cwd === x.cwd || y.steady === undefined)));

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

// A pass counts again only when this script ran it and the files, the command, the folder and the environment are
// the same. The tree hash covers every file in git, lockfiles and test config included, and stays the same when a
// squash or a cherry-pick changes the commit. cmd and cwd name the tests the caller needs. Without them the
// project's recorded command is what counts, and full always means that one.
export function findPass({ rows, tree, tier, project, cmd, cwd = ".", env }) {
  const covers = lib.TIERS.slice(lib.TIERS.indexOf(tier));
  const same = tree ? standing(rows).filter((x) => x.tree === tree && covers.includes(x.tier)).reverse() : [];
  if (!same.length) return { hit: null, why: `no recorded pass of ${covers.join(" or ")} for tree ${tree?.slice(0, 10)}` };
  const refuse = (x) => {
    const pass = `the pass of ${x.tier} at ${x.at}`;
    if (x.ci) return `${pass} is a note about CI (${x.ci}). Nothing here checked its job, its commit or which tests it ran`;
    if (x.steady === false) return `files changed while ${pass} ran, so nothing shows which files it tested`;
    if (x.steady !== true) return `${pass} was typed in, not run by test-runs.mjs run`;
    const want = cmd && x.tier === tier && tier !== "full" ? { cmd, cwd } : { cmd: project?.tests?.[x.tier], cwd: "." };
    if (!want.cmd) return `no ${x.tier} command is recorded, so nothing shows that ${pass} ran the right tests`;
    if (x.cmd !== want.cmd) return `${pass} ran another command: ${x.cmd}`;
    if (x.cwd !== want.cwd) return `${pass} ran in another folder: ${x.cwd}`;
    const unknown = Object.keys({ ...env, ...x.env }).filter((k) => env[k] === null || x.env?.[k] === null);
    if (unknown.length) return `the environment could not be read, now or at ${pass}: ${unknown.join(", ")}`;
    const changed = Object.keys({ ...env, ...x.env }).filter((k) => env[k] !== x.env?.[k]);
    return changed.length ? `the environment changed since ${pass}: ${changed.map((k) => `${k} ${x.env?.[k] ?? "absent"} -> ${env[k] ?? "absent"}`).join(", ")}` : null;
  };
  let why = null;
  for (const x of same) {
    const no = refuse(x);
    if (!no) return { hit: x, why: "the files, the command, the folder and the environment are the same" };
    why ||= no;
  }
  return { hit: null, why };
}

// How to run a tier so that the result is recorded. The path is full, because the reader may be in any folder.
export const TEST_RUNS = `node "${fileURLToPath(new URL("./test-runs.mjs", import.meta.url)).replace(/\\/g, "/")}"`;
export const hasBlank = (command) => /<[^<>|&]+>/.test(command); // such as --test <name>, which someone has to fill in
const quoted = (command) => (command.includes('"') ? `'${command}'` : `"${command}"`);

// The folder a command runs in, from the top of the repository.
export const folderOf = (cwd) => (lib.git(["rev-parse", "--show-prefix"], cwd) || "").replace(/\/$/, "") || ".";

// The files that will exist after the merge, which is what a test has to cover, not the branch alone.
export function treeToShip(root, from, to) {
  const ours = from && refOf(root, from);
  const alone = ours ? lib.git(["rev-parse", `${ours}^{tree}`], root) : null;
  const theirs = to && to !== from ? refOf(root, to, ["refs/remotes/origin/", "refs/heads/"]) : null;
  if (!ours || !theirs) return { tree: alone, moved: false };
  if (lib.git(["merge-base", "--is-ancestor", theirs, ours], root) !== null) return { tree: alone, moved: false };
  const merged = lib.git(["merge-tree", "--write-tree", theirs, ours], root);
  if (!merged) return { tree: null, moved: true, conflict: true, target: theirs };
  const tree = merged.split("\n")[0];
  return { tree, moved: tree !== alone, target: theirs };
}

export function decide({ cwd, event, from, to, scope, cmd, env = process.env }) {
  const { workRoot: root, common } = lib.roots(cwd);
  const project = lib.findProject(cwd, env);
  const c = config(root, project);
  const { trunk, upstream, release, fullOn } = c;
  const current = lib.git(["symbolic-ref", "--short", "-q", "HEAD"], root) || "HEAD";
  const goesUp = ["promote", "pr-create", "pr-update"].includes(event);
  from = from ? plain(from) : event === "task-start" ? trunk.value : event === "integration" ? trunk.value || current : event === "release" ? upstream.value || trunk.value || current : current;
  to = to ? plain(to) : event === "release" ? release.value
    : event === "promote" || (goesUp && from === trunk.value) ? upstream.value
    : ["task-merge", "pr-create", "pr-update"].includes(event) ? trunk.value : null;

  const out = { event, from, to, decision: "run", scopes: {}, why: null, next: [], reuse: null, config: Object.values(c), missing: [], not_checked: [] };
  const need = (...settings) => out.missing.push(...settings.filter(unsettled).map(gapOf));
  const ask = (why, ...settings) => { out.decision = "ask"; out.why = why; need(...settings); return out; };
  if (!project) out.missing.push({ setting: "project", state: "missing", why: "this repository is not recorded", fix: "run the setup-project skill" });

  // A name that is no branch proves nothing about any files, so no pass and no scope can come from it.
  const unreal = [from, event === "deploy" ? null : to].filter((name) => name && !refOf(root, name));
  if (event !== "task-start" && unreal.length) {
    return ask(`There is no branch ${unreal.join(" and no branch ")} here. Check the name, or run git fetch.`, ...[trunk, upstream, release].filter((c) => unreal.includes(c.value)));
  }

  if (event === "task-start") {
    if (trunk.state !== "configured") return ask("The branch a task starts from is not settled, and guessing it puts work on the wrong base.", trunk);
    need(upstream);
    out.decision = "nothing";
    out.why = `A task starts from ${trunk.value}. Nothing has changed yet, so there is nothing to test.`;
    out.next.push(`git switch -c <task branch> ${trunk.value}`);
    return out;
  }

  // Only a rule the operator set, or the operator's own word, makes the scope full.
  const rule = fullOn.value.find((r) => (RULE_EVENTS.includes(r) ? r === event : !["task-complete", "integration", "deploy"].includes(event) && from && to && !badRule(root, r) && wild(r.split(":")[0], from) && wild(r.split(":")[1], to)));
  let tier;
  if (event === "explicit-request") {
    tier = scope || "full";
    out.why = `The operator asked for ${tier}.`;
  } else if (rule) {
    tier = "full";
    out.why = `full_on names ${rule} (${fullOn.source}).`;
  } else {
    const above = event === "promote" || RULE_EVENTS.includes(event) || [trunk.value, upstream.value].filter(Boolean).includes(from);
    const settled = fullOn.state === "configured" || fullOn.state === "none";
    if (above && !["task-complete", "integration"].includes(event) && !settled) {
      return ask(`Nobody has said what ${event}${to ? ` from ${from} to ${to}` : ""} needs, and this step is not a task landing. Ask the operator. Do not pick full or affected for them.`, ...(event === "release" ? [release] : event === "deploy" ? [] : [upstream]), fullOn.state === "default" ? { key: "full_on", state: "missing", why: `it covers only ${fullOn.value.join(", ")}` } : fullOn);
    }
    if ((goesUp || event === "task-merge") && !to) return ask("The branch this goes to is not settled.", trunk, upstream);
    if (event === "release" && !to && release.state !== "none") return ask("The release branch is not settled.", release);
    tier = "affected";
    out.why = event === "integration" ? "Landing more tasks starts no full test. Check the spots where two changes met." : `No rule in full_on names this step, so it proves what it changed and what that affects.`;
    if (["task-complete", "task-merge", "pr-create", "pr-update"].includes(event)) need(trunk);
  }
  out.scopes.functional = tier;

  const ship = ["task-merge", "promote", "pr-create", "pr-update", "release"].includes(event) ? treeToShip(root, from, to) : treeToShip(root, from || current, null);
  const recorded = project?.tests?.[tier] || null;
  const command = (tier !== "full" && cmd) || recorded;
  if (!command) out.missing.push({ setting: `tests.${tier}`, state: "missing", why: "no command is recorded", fix: `project.mjs set --test ${tier}=<command>` });
  const dirty = from === current && Boolean(lib.git(["status", "--porcelain"], root));
  if (dirty) out.reuse = { valid: false, why: "the tree has uncommitted changes, so no recorded run describes it" };
  else if (!ship.tree) out.reuse = { valid: false, why: ship.conflict ? `${from} conflicts with ${to}` : `the files of ${from} could not be read` };
  else {
    const { hit, why } = findPass({ rows: readRuns(runsFile(common)), tree: ship.tree, tier, project, cmd, cwd: folderOf(cwd), env: environment(root, project) });
    out.reuse = { valid: Boolean(hit), why, ...(hit && { run: { tier: hit.tier, at: hit.at, head: hit.head, cmd: hit.cmd, cwd: hit.cwd } }) };
  }
  if (out.reuse.valid) {
    out.decision = "reuse";
    out.not_checked.push("what git does not hold, such as ignored files, services and shared data");
  } else {
    if (ship.moved) out.next.push(`Bring ${to} into ${from} first${ship.conflict ? " and settle the conflict" : ""}: ${to} has changes the branch does not, so a run on the branch alone does not cover what will ship.`);
    out.next.push(`${TEST_RUNS} run --tier ${tier}${command === recorded && command && !hasBlank(command) ? "" : ` -- ${quoted(command || `<the ${tier} command>`)}`}`);
  }
  if (tier !== "full") out.not_checked.push(`everything outside the change and what it affects${fullOn.value.length ? `. The full test at ${fullOn.value.map((r) => r.replace(":", " -> ")).join(", ")} covers it` : ""}`);
  if (ship.target?.startsWith("refs/remotes/")) out.not_checked.push(`changes to ${to} on the server since the last git fetch`);
  return out;
}

export function explain(d) {
  const scope = Object.values(d.scopes)[0];
  const lines = [`${{ ask: "ASK the operator", nothing: "NOTHING to run", reuse: `REUSE ${scope}`, run: `RUN ${scope}` }[d.decision]}   ${d.event}${d.from ? `   ${d.from}${d.to ? ` -> ${d.to}` : ""}` : ""}`, `why: ${d.why}`];
  if (d.reuse) lines.push(`earlier pass: ${d.reuse.valid ? `yes, ${d.reuse.run.tier} at ${d.reuse.run.at} on ${d.reuse.run.head}. ` : "not usable. "}${d.reuse.why}`);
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
  const up = out.find((s) => s.setting === "upstream");
  if (up) out.push({ setting: "full_on", value: `${trunk}:${up.value}`, why: "work of many tasks leaves the gathering branch there" });
  return out;
}
