import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { domainPlan } from "./domains.mjs";
import { findProject } from "./lib.mjs";
import { review } from "./workflow-review.mjs";

const routes = {
  bug: ["write-test-first", "prove-change"],
  recurring: ["write-test-first", "prevent-mistakes", "learn-lessons", "prove-change"],
  feature: ["design-code", "check-impact"],
  refactor: ["check-impact", "prove-change"],
  decision: ["stress-test", "check-impact"],
  performance: ["check-benchmark"],
  large: ["plan-large-task", "fan-out-work"],
  docs: ["write-docs"],
};
const tiers = { docs: ["docs-check"], local: ["focused"], shared: ["affected", "integration"], core: ["full"], release: ["full"] };
const hazards = ["integrity", "installer", "deletion", "verdict", "multi-system"];
const text = value => typeof value === "string" && value.trim().length > 0;

export function workflowPlan(spec, root = new URL("../../../", import.meta.url), registered) {
  const { task, scope, kind, impact, risks = [], cases } = spec;
  const extra = Object.keys(spec).filter(k => !["task", "scope", "kind", "impact", "risks", "cases", "profiles", "activities"].includes(k));
  if (extra.length) throw Error("Unknown plan fields: " + extra);
  if (!text(task) || !text(scope) || !text(kind) || !Object.hasOwn(routes, kind) ||
      !text(impact) || !Object.hasOwn(tiers, impact) || (impact === "docs" && kind !== "docs"))
    throw Error("Supply task, scope, kind (" + Object.keys(routes) + ") and impact (" + Object.keys(tiers) + ").");
  if (!Array.isArray(risks) || risks.some(r => !hazards.includes(r)))
    throw Error("Choose risks from " + hazards);
  const domain = domainPlan(spec, registered);
  const independent = domain?.profiles.includes("backoffice") || risks.length > 0 || kind === "decision" || ["core", "release"].includes(impact);
  const required = independent ? ["normal", "invalid", "recovery"] : ["normal"];
  if (!Array.isArray(cases) || cases.some(c => !text(c?.id) || !text(c.input) || !text(c.expected)) ||
      new Set(cases.map(c => c.id)).size !== cases.length || required.some(id => !cases.some(c => c.id === id)))
    throw Error("Plan unique cases with id, input and expected. Required ids: " + required);
  const skills = routes[kind].map(name => ({
    name, available: fs.existsSync(new URL(name + "/SKILL.md", root)),
  }));
  const plan = { task, scope, kind, impact, risks, cases, independent, checks: tiers[impact], skills, ...(domain && { domain }) };
  return { ...plan, planId: createHash("sha256").update(JSON.stringify(plan)).digest("hex") };
}

export function workflow(o) {
  if (!o.plan) throw Error("Supply --plan <file.json>.");
  const read = file => JSON.parse(fs.readFileSync(path.resolve(o.dir || ".", file), "utf8").replace(/^\uFEFF/, ""));
  const plan = workflowPlan(read(o.plan), undefined, findProject(path.resolve(o.dir || "."))?.profiles);
  let output = { ...plan, template: {
    planId: plan.planId, implementer: "", revision: "",
    skills: plan.skills.map(({ name }) => ({ name, action: "", evidence: "" })),
    cases: plan.cases.map(({ id }) => ({ id, revision: "", actual: "", result: "", evidence: "" })),
    runs: plan.checks.map(check => ({ check, revision: "", result: "", evidence: "" })),
    ...(plan.independent && { review: { reviewer: "", result: "", revision: "", scope: plan.scope, evidence: "" } }),
    ...(plan.domain?.activities.length && { activities: plan.domain.activities.map(({ name, fields }) => ({
      name, performedBy: "", revision: "", result: "", evidence: "", details: Object.fromEntries(fields.map(field => [field, ""])),
    })) }),
    findings: [],
  } };
  if (o.report) {
    const report = read(o.report);
    if (report?.planId !== plan.planId) throw Error("Plan changed or missing planId. Reconcile the scope before review.");
    output = { plan, ...review(plan, report), basis: "self-reported, no execution or owner approval verified" };
    if (output.status === "BLOCKED") process.exitCode = 1;
  }
  console.log(JSON.stringify(output, null, 2));
}
