import test from "node:test";
import assert from "node:assert/strict";
import { repo, run, set, put, git, results, log } from "./testkit.mjs";

const spec = { task: "shop", scope: "price", kind: "feature", impact: "shared",
  cases: ["normal", "invalid", "recovery"].map(id => ({ id, input: id, expected: "amount" })) };
const project = (root, ...args) => run(args, root, { script: "project.mjs" });
test("registered mixed profiles select only the requested activities without changing the default plan", () => {
  const root = repo("domain", "--mode", "ask");
  const plan = extra => {
    put(root, "plan.json", JSON.stringify({ ...spec, ...extra }));
    return project(root, "workflow", "--plan", "plan.json");
  };
  const legacy = JSON.parse(plan({}).stdout);
  assert.equal(legacy.domain, undefined);
  set(root, "--profile", "game,general,backoffice");
  const chosen = JSON.parse(plan({ profiles: ["game"], activities: ["balance-check"] }).stdout);
  assert.deepEqual(chosen.domain.roles, ["economy-designer"]);
  assert.equal(chosen.domain.activities.length, 1);
  assert.notEqual(chosen.planId, legacy.planId);
  const all = JSON.parse(plan({}).stdout);
  assert.ok(all.independent);
  assert.equal(all.domain.profiles.length, 3);
  assert.equal(plan({ profiles:["general"], activities:["scope-check"] }).status, 2);
  assert.equal(plan({ profiles:["game"], activities:["unknown"] }).status, 2);
  assert.equal(project(root, "set", "--profile", "games").status, 2);
  assert.equal(JSON.parse(plan({}).stdout).planId, all.planId);
  set(root, "--profile", "backoffice");
  assert.equal(plan({profiles:["general"]}).status,2);
  set(root, "--profile", "none");
  assert.equal(JSON.parse(plan({}).stdout).planId, legacy.planId);
});
test("direct Studio helper is refused even when it returns zero", () => {
  assert.ok(!rawHelper("bash tools/test-run.sh --local"));
  assert.ok(rawHelper('bash ".claude/scripts/test-run.sh" --help'));
  const root = repo("direct");
  put(root, ".claude/scripts/test-run.sh", "exit 0\n");
  const r = run(["run", "--tier", "focused", "--", "bash .claude/scripts/test-run.sh web"], root);
  assert.equal(r.status, 2);
  assert.equal(results(root).length, 0);
});
import { workflowPlan } from "./workflow.mjs";
import { review } from "./workflow-review.mjs";
import { observation, rawHelper, validStudioPass } from "./studio.mjs";
import { readLog } from "./run-log.mjs";

test("seven independent activity briefs and evidence follow the selected revision", () => {
  const activities = ["map-systems","design-system","balance-check","playtest-report","scope-check","vertical-slice","test-evidence-review"];
  const plan = workflowPlan({ ...spec, profiles:["game","backoffice"], activities });
  assert.equal(new Set(plan.domain.roles).size, 7);
  assert.equal(plan.independent, true);
  const record = {revision:"rev", result:"pass", evidence:"example"};
  const report = { revision:"rev", implementer:"dev", findings:[],
    skills:plan.skills.map(({name})=>({name,action:"used",evidence:"example"})),
    cases:plan.cases.map(({id})=>({id,actual:"amount",...record})),
    runs:plan.checks.map(check=>({check,...record})),
    review:{reviewer:"qa",scope:spec.scope,...record},
    activities:plan.domain.activities.map(({name,fields})=>({name,performedBy:"designer",...record,details:Object.fromEntries(fields.map(k=>[k,"sample"]))})) };
  assert.equal(review(plan,report).status,"READY_FOR_OWNER");
  for (const change of [{result:"unassessed"},{result:"fail"},{revision:"other"}]) {
    assert.equal(review(plan,{...report,activities:report.activities.map(row => row.name === "playtest-report" ? {...row,...change} : row)}).status,"BLOCKED");
  }
  const gameOnly = workflowPlan({...spec,profiles:["game"],activities});
  for (const reviewer of ["DEV","designer"]) {
    const reviewed = review(gameOnly,{...report,review:{...report.review,reviewer}});
    assert.equal(reviewed.status,"BLOCKED");
  }
  assert.throws(()=>review(plan,{...report,activities:[{...report.activities[0],details:{}}]}),/inputs/);
  assert.equal(review(plan,{...report,activities:[]}).status,"BLOCKED");
  assert.throws(()=>workflowPlan({...spec, profiles:["game"], activities:["constructor"]}));
  assert.throws(()=>workflowPlan({...spec, profiles:["game","game"]}));
});

const clean = "engine\tWeb\nexe\tnpm\tpath\ncommand\tdefault\tnpm test\ntimeout\t60\ttimeout\nrunner\tvitest\tthe command\nran\tyes\t-\nexit\t0\ntimed_out\tno\nzero_tests\tno\t-\ntests\ttotal=2 passed=2 failed=0\nrule\tweb:pass\tok\nlog\t/tmp/example\n";
test("a zero helper exit is insufficient, including old rows and truncated or contradictory summaries", () => {
  const accepted = observation("web",clean);
  assert.equal(accepted.result,"pass");
  const old = {at:new Date().toISOString(),exec:"abc",result:"pass",exit:0,cmd:"studio:web",tier:"affected"};
  assert.ok(validStudioPass({...old,...accepted}));
  assert.ok(!validStudioPass(old));
  const root = repo("historic");
  put(root,".git/instinct/test-runs.jsonl",JSON.stringify({...old,cmd:"bash .claude/scripts/test-run.sh web"})+"\n");
  assert.equal(readLog(log(root)).rows.length,0);
  assert.equal(readLog(log(root)).damage.length,1);
  for (const [from,to] of [["exit\t0","exit\t1"],["ran\tyes","ran\tno"],["web:pass","web:0"],["web:pass","future"],
    ["failed=0","failed=1"],["total=2","total=1"],["passed=2","passed=0"],["zero_tests\tno","zero_tests\tyes"],
    ["60\ttimeout","60\tnone"],["runner\tvitest","runner\tother"],["log\t","failed\t"],["exit\t0","exit\t0\nexit\t0"]])
    assert.equal(observation("web",clean.replace(from,to)).result,"fail",from);
  assert.equal(observation("web",clean.replace("timed_out\tno","timed_out\tyes")).result,"timeout");
  assert.equal(observation("web",clean.slice(0,-1)).result,"fail");
  assert.equal(observation("web",clean+"bogus\trow\n").result,"fail");
});

test("engine-specific outcomes and both web halves must agree", () => {
  const unity = clean.replace("Web","Unity").replace("web:pass","unity:0").replace("runner\tvitest\tthe command","precheck\tpackage\tpresent\nresults_file\tfile\tpresent");
  assert.equal(observation("unity",unity).result,"pass");
  assert.equal(observation("unity",unity.replace("file\tpresent","file\tabsent")).result,"fail");
  const unreal = clean.replace("Web","Unreal").replace("web:pass","unreal:pass").replace("runner\tvitest\tthe command","build\tcommand\nbuild_exit\t0\nbuild_timed_out\tno\npre_log\tfile");
  assert.equal(observation("unreal",unreal).result,"pass");
  assert.equal(observation("unreal",unreal.replace("build_exit\t0","build_exit\t1")).result,"fail");
  const halves = clean.replace("runner\tvitest\tthe command",["unit","e2e"].map(h=>"half\t"+h+"\tcmd\n"+["exit\t0","timed_out\tno","zero_tests\tno\t-","tests\ttotal=1 passed=1 failed=0","log\tfile"].map(k=>h+"_"+k).join("\n")).join("\n")+"\nbrowser\tchrome\tpage-shot.sh --which\ne2e_browser\tstarted\t-\ne2e_build\tok");
  assert.equal(observation("web",halves).result,"pass");
  assert.equal(observation("web",halves.replace("started","failed")).result,"fail");
  assert.equal(observation("web",halves.replace("e2e_browser\tstarted\t-\n","")).result,"fail");
  assert.equal(observation("web",halves.replace("e2e_exit\t0","e2e_exit\t1")).result,"fail");
  assert.equal(observation("web",halves.replace("total=2 passed=2","total=1 passed=1")).result,"fail");
});

test("Studio uses a bounded whole-machine run and publishes only counted passes", () => {
  const root = repo("studio", "--test","affected=studio:web");
  const args = ["run","--tier","affected"];
  assert.equal(run([...args,"--timeout","none"],root).status,2);
  assert.equal(run([...args,"--","studio:godot"],root).status,2);
  assert.match(run([...args,"--dry-run"],root).stdout,/whole/);
  assert.equal(results(root).length,0);
  for (const [output,result] of [[clean,"pass"],[clean.replace("web:pass","web:failed"),"fail"],[clean.replace("web:pass","timeout"),"timeout"]]) {
    put(root,".claude/scripts/test-run.sh","cat <<'END'\n"+output+"END\nexit 0\n");
    git(root,"add","-A");git(root,"commit","-qm",result);
    const r=run(args,root);
    assert.equal(r.status,{pass:0,fail:1,timeout:124}[result],r.stdout+r.stderr);
    const row=results(root).at(-1);
    assert.equal(row.result,result);
    assert.equal(row.weight,"whole");
    assert.equal(row.studio.engine,"web");
    const check=run(["check","--tier","affected"],root);
    assert.equal(check.status===0,result==="pass",check.stdout);
  }
});
