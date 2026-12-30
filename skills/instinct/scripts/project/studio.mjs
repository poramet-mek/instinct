import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const rules = { web: "web:pass", unity: "unity:0", unreal: "unreal:pass" };
export const studioEngine = cmd => /^studio:(web|unity|unreal)$/.exec(cmd)?.[1];
export function rawHelper(command) {
  const cmd = String(command).replaceAll("\\", "/").replace(/["']/g, "");
  return /(?:^|[\s/])\.claude\/scripts\/test-run\.sh\b/i.test(cmd) ||
    /(?:^|[\s/])test-run\.sh\s+(?:web|godot|unity|unreal)\b/i.test(cmd);
}

export function validStudioPass(row) {
  if (row.result !== "pass") return true;
  if (rawHelper(row.cmd)) return false;
  const engine = studioEngine(row.cmd);
  if (!engine) return true;
  const s = row.studio;
  return s?.engine === engine && s.rule === rules[engine] && Number.isSafeInteger(s.passed) && s.passed > 0 &&
    s.total === s.passed && s.failed === 0 && row.exit === 0;
}

function count(value) {
  const match = /^total=([1-9]\d*) passed=([1-9]\d*) failed=0$/.exec(value);
  return match && match[1] === match[2] && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : 0;
}

// Studio reports observations in TSV. Its successful exit only means it finished collecting them.
export function observation(engine, output) {
  const fail = reason => ({ result: "fail", studio: { engine, reason } });
  if (!Object.hasOwn(rules, engine) || !output.endsWith("\n") || /[\0\ufffd]/.test(output)) return fail("invalid output");
  const rows = new Map(), halves = new Set();
  for (const line of output.replaceAll("\r\n", "\n").slice(0, -1).split("\n")) {
    const [key, value, detail, ...extra] = line.split("\t");
    if (!value || extra.length || rows.has(key)) return fail("duplicate or malformed row");
    if (key === "half") {
      if (engine !== "web" || !["unit", "e2e"].includes(value) || halves.has(value) || !detail || detail === "-") return fail("missing half");
      halves.add(value);
    } else {
      if (detail !== undefined && !["browser","e2e_browser","exe","command","timeout","runner","ran","zero_tests","rule","precheck","results_file","unit_zero_tests","e2e_zero_tests"].includes(key))
        return fail("unexpected detail");
      rows.set(key, { value, detail });
    }
  }
  const val = key => rows.get(key)?.value, detail = key => rows.get(key)?.detail;
  if (val("engine")?.toLowerCase() !== engine) return fail("wrong engine");
  if (val("rule") === "timeout" || [...rows].some(([k,v]) => k.endsWith("timed_out") && v.value === "yes"))
    return { result: "timeout", studio: { engine, reason: "inner deadline" } };
  const allowed = new Set(["engine", "exe", "command", "timeout", "ran", "exit", "timed_out", "zero_tests", "tests", "rule", "log"]);
  const complete = prefix => val(prefix + "exit") === "0" && val(prefix + "timed_out") === "no" &&
    val(prefix + "zero_tests") === "no" && detail(prefix + "zero_tests") === "-" && count(val(prefix + "tests"));
  const passed = complete("");
  if (!passed || val("ran") !== "yes" || detail("ran") !== "-" || !detail("rule") || !val("exe") || val("rule") !== rules[engine] || !val("log") || !detail("command") ||
      !/^[1-9]\d*$/.test(val("timeout")) || !["timeout","gtimeout","perl"].includes(detail("timeout")))
    return fail("missing or conflicting execution, count, deadline or rule");
  if (engine === "web" && halves.size) {
    for (const h of halves) for (const k of ["exit","timed_out","zero_tests","tests","log"]) allowed.add(h + "_" + k);
    allowed.add("browser");
    allowed.add("e2e_browser");
    allowed.add("e2e_build");
    if (!val("browser") || detail("browser") !== "page-shot.sh --which" ||
        val("e2e_browser") !== "started" || detail("e2e_browser") !== "-") return fail("browser did not start");
    const unit = complete("unit_"), e2e = complete("e2e_");
    if (val("runner") || halves.size !== 2 || !unit || !e2e || unit + e2e !== passed || val("e2e_build") !== "ok" ||
        !val("unit_log") || !val("e2e_log")) return fail("incomplete web suite");
  } else if (engine === "web") {
    allowed.add("runner");
    if (!["jest","vitest","playwright"].includes(val("runner"))) return fail("unverified web runner");
  } else if (engine === "unity") {
    allowed.add("precheck");
    allowed.add("results_file");
    if (detail("results_file") !== "present" || detail("precheck") !== "present") return fail("missing Unity results");
  } else {
    for (const k of ["build","build_exit","build_timed_out","pre_log"]) allowed.add(k);
    if (!val("build") || val("build") === "-" || val("build_exit") !== "0" || val("build_timed_out") !== "no" || !val("pre_log"))
      return fail("unverified Unreal build");
  }
  for (const key of rows.keys()) if (!allowed.has(key)) return fail("unexpected evidence row");
  return { result: "pass", studio: { engine, rule: rules[engine], total: passed, passed, failed: 0 } };
}

export function startStudio(engine, limit, options) {
  const gitBash = path.join(process.env.ProgramFiles || "C:/Program Files", "Git/bin/bash.exe");
  const bash = process.platform === "win32" && fs.existsSync(gitBash) ? gitBash : "bash";
  const child = spawn(bash, [".claude/scripts/test-run.sh", engine, "--timeout", String(Math.max(1, Math.floor(limit)))],
    { ...options, shell: false, stdio: ["ignore", "pipe", "inherit"] });
  let output = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", chunk => {
    if (output !== null) output = output.length + chunk.length > 65536 ? null : output + chunk;
  });
  child.stdout.on("error", () => { output = null; });
  return { child, inspect: () => observation(engine, output || "") };
}
