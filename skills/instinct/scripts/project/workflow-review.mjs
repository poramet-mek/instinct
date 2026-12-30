function text(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function fields(row, keys) {
  for (const key of keys.split(" ")) {
    if (!text(row?.[key])) throw new Error(`Expected nonempty ${key}.`);
  }
}

function choice(value, allowed) {
  if (!allowed.includes(value)) throw new Error(`Expected one of ${allowed.join(", ")}.`);
}

function match(planned, rows, key, blockers, inspect) {
  const pending = new Map(planned.map(item => [item[key], item]));
  if (pending.size !== planned.length) throw new Error(`Duplicate planned ${key}.`);
  for (const row of rows) {
    fields(row, `${key} evidence`);
    const item = pending.get(row[key]);
    if (!item) throw new Error(`Unexpected or duplicate ${key}: ${row[key]}`);
    pending.delete(row[key]);
    inspect(row, item);
  }
  for (const name of pending.keys()) blockers.push(`Missing report for ${name}.`);
}

// The planner supplies the requirements. This checks a self-report, never authorizes a change.
export function review(plan, report) {
  fields(report, "implementer revision");
  for (const key of ["skills", "cases", "runs", "findings"]) {
    if (!Array.isArray(report[key])) throw new Error(`Expected an array for ${key}.`);
  }
  const blockers = [], followUps = [];
  match(plan.skills, report.skills, "name", blockers, (row, skill) => {
    choice(row.action, ["used", "skipped", "failed"]);
    if (row.action === "failed") blockers.push(`Skill failed: ${row.name}.`);
    if (row.action === "used" && !skill.available) blockers.push(`Skill unavailable: ${row.name}.`);
  });
  match(plan.cases, report.cases, "id", blockers, row => {
    fields(row, "actual revision");
    if (row.revision !== report.revision) blockers.push(`Stale case: ${row.id}.`);
    choice(row.result, ["pass", "fail"]);
    if (row.result === "fail") blockers.push(`Failed case: ${row.id}.`);
  });

  if (plan.domain?.activities.length) {
    if (!Array.isArray(report.activities)) throw Error("Expected an array for activities.");
    match(plan.domain.activities, report.activities, "name", blockers, (row, item) => {
      fields(row, "revision performedBy");
      choice(row.result, ["pass", "fail", "unassessed"]);
      if (row.result === "pass") fields(row.details, item.fields.join(" "));
      if (row.revision !== report.revision || row.result !== "pass") blockers.push("Missing current evidence: " + row.name);
    });
  }
  const results = new Map(plan.checks.map(check => [check, "missing"]));
  for (const run of report.runs) {
    fields(run, "check revision evidence");
    choice(run.result, ["pass", "fail", "infra"]);
    if (run.revision !== report.revision) continue;
    // A retry can resolve infrastructure trouble. A product failure needs a new revision.
    if (results.get(run.check) !== "fail") results.set(run.check, run.result);
  }
  for (const [check, result] of results) {
    if (result !== "pass") blockers.push(`${check} on ${report.revision}: ${result}.`);
  }

  const check = report.review;
  if (check != null) {
    fields(check, "reviewer revision scope evidence");
    choice(check.result, ["pass", "fail"]);
    if (check.result === "fail") blockers.push("Reviewer requested changes.");
    if (check.revision !== report.revision || check.scope !== plan.scope) blockers.push("Review scope or revision differs.");
    const sameReviewer = name => check.reviewer.trim().toLowerCase() === name.trim().toLowerCase();
    if ((plan.independent || plan.domain?.activities.length) && sameReviewer(report.implementer)) {
      blockers.push("The implementer cannot supply independent review.");
    }
    if (plan.domain?.activities.length && report.activities.some(row => sameReviewer(row.performedBy)))
      blockers.push("A game activity author cannot supply its independent review.");
  } else if (plan.independent) blockers.push("Missing independent review.");

  for (const finding of report.findings) {
    fields(finding, "source likelihood detail");
    choice(finding.severity, ["P0", "P1", "P2", "P3"]);
    if (["P0", "P1"].includes(finding.severity)) blockers.push(`${finding.severity}: ${finding.detail}`);
    else if (!text(finding.followUp)) blockers.push(`Missing follow-up: ${finding.detail}`);
    else followUps.push(finding);
  }
  return { status: blockers.length ? "BLOCKED" : "READY_FOR_OWNER", blockers, followUps, reported: report };
}
