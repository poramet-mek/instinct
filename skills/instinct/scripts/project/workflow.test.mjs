import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const script = fileURLToPath(new URL("./project.mjs", import.meta.url));
const spec = {task:"T1", scope:"pricing", kind:"decision", impact:"shared",
  cases:["normal","invalid","recovery"].map(id => ({id,input:id,expected:"price or refusal"}))};
function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),"workflow-"));
  t.after(() => fs.rmSync(cwd,{recursive:true,force:true}));
  return (plan,report,status=0) => {
    const args = [script,"workflow","--plan","plan.json"];
    fs.writeFileSync(path.join(cwd,"plan.json"),JSON.stringify(plan));
    if (report) {
      fs.writeFileSync(path.join(cwd,"result.json"),JSON.stringify(report));
      args.push("--report","result.json");
    }
    const r = spawnSync(process.execPath,args,{cwd,encoding:"utf8"});
    assert.equal(r.status,status,r.stderr+r.stdout);
    return status === 2 ? null : JSON.parse(r.stdout);
  };
}
test("route by task and impact, require cases before handoff", t => {
  const run = fixture(t), plan = run(spec);
  assert.deepEqual(plan.checks,["affected","integration"]);
  assert.ok(plan.independent && plan.skills.some(s => s.name === "stress-test"));
  for (const [impact,check] of [["local","focused"],["docs","docs-check"],["core","full"],["release","full"]]) {
    const p = run({...spec,kind:impact === "docs" ? "docs" : "feature",impact});
    assert.ok(p.checks.includes(check));
    assert.equal(p.independent,["core","release"].includes(impact));
  }
  run({...spec,cases:spec.cases.slice(0,1)},null,2);
  run({...spec,kind:"constructor"},null,2);
  run({...spec,impact:"docs"},null,2);
});
test("one report binds task, revision, reviewer, outcomes and follow-ups", t => {
  const run = fixture(t), plan = run(spec), revision = "abc1234";
  const report = {planId:plan.planId,revision,implementer:"dev",
    skills:plan.skills.map(({name})=>({name,action:"skipped",evidence:"manual equivalent"})),
    cases:spec.cases.map(({id})=>({id,revision,actual:"ok",result:"pass",evidence:"test/"+id})),
    runs:plan.checks.map(check=>({check,revision,result:"pass",evidence:"run/"+check})),
    review:{reviewer:"peer",result:"pass",revision,scope:spec.scope,evidence:"review/1"},findings:[]};
  assert.equal(run(spec,report).status,"READY_FOR_OWNER");
  const finding = {severity:"P2",source:"fixture",likelihood:"low",detail:"clock",followUp:"T2"};
  assert.equal(run(spec,{...report,findings:[finding]}).followUps.length,1);
  for (const change of [{review:{...report.review,reviewer:"DEV"}},{review:{...report.review,revision:"old"}},
    {runs:[]},{skills:[]},{cases:[]},{findings:[{...finding,severity:"P1"}]},
    {runs:[...report.runs,{...report.runs[0],result:"fail"}]}]) {
    assert.equal(run(spec,{...report,...change},1).status,"BLOCKED");
  }
  run({...spec,task:"T2"},report,2);
});
test("retain retries, reject unsafe shortcuts and expose the report template", t => {
  const run = fixture(t), p = run({...spec,kind:"bug",impact:"local",risks:["deletion"]});
  assert.ok(p.template.review);
  assert.equal(p.template.skills[0].name,"write-test-first");
  run({...spec,risk:["deletion"]},null,2);
  const plan = run(spec), r = plan.template;
  r.implementer = "dev";
  r.revision = "rev";
  Object.assign(r.review,{reviewer:"peer",result:"pass",revision:"rev",evidence:"review"});
  for (const s of r.skills) Object.assign(s,{action:"used",evidence:"invocation"});
  for (const c of r.cases) Object.assign(c,{revision:"rev",actual:"price",evidence:"test",result:"pass"});
  for (const a of r.runs) Object.assign(a,{revision:"rev",evidence:"log",result:"pass"});
  r.runs.unshift({...r.runs[0],result:"infra"});
  assert.equal(run(spec,r).reported.runs.length,3);
  r.runs[0].result = "fail";
  run(spec,r,1);
  r.runs[0].revision = "old";
  run(spec,r);
  run(spec,{...r,review:null},1);
  run(spec,{...r,review:{...r.review,result:"fail"}},1);
  run(spec,{...r,cases:r.cases.map(c=>({...c,revision:"old"}))},1);
  run(spec,{...r,cases:[...r.cases,r.cases[0]]},2);
  r.skills[0].action = "failed";
  run(spec,r,1);
});
