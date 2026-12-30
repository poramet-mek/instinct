const profiles = {
  general: "Trace input through API and storage. Check retry, concurrency and recovery against the contract.",
  backoffice: "Check the role × transition table at UI and API, denied side effects, repeat requests and redacted audit history.",
  game: "Keep play observations, simulation results and owner judgement separate. Only request a specialist when needed.",
};

const games = {
  "map-systems": ["systems-designer", "Trace sources, sinks and dependencies. Name a feedback loop and what breaks it."],
  "design-system": ["game-designer", "Define a choice, state transitions, formula, win/loss and a counterexample to the intended strategy."],
  "balance-check": ["economy-designer", "Compare at least two strategies on the same seeds. Cite data, sample size, resource changes and progression outliers."],
  "playtest-report": ["ux-designer", "Record player actions, hesitation and quotes separately from your inference. No player means unassessed."],
  "scope-check": ["qa-lead", "Compare proposed work to agreed acceptance criteria. List cuts and uncovered critical paths."],
  "vertical-slice": ["prototyper", "Demonstrate start, choice, consequence, end and restart in a single build. Name any stubbed system."],
  "test-evidence-review": ["qa-tester", "Challenge a claim with a negative case. Link assertions, run IDs, missing checks and revision."],
};

const deliverables = {
  "map-systems": ["inputs", "dependencies", "feedback"],
  "design-system": ["choice", "rules", "counterexample"],
  "balance-check": ["data", "strategies", "sample", "outliers"],
  "playtest-report": ["session", "observation", "interpretation"],
  "scope-check": ["criteria", "included", "deferred"],
  "vertical-slice": ["build", "loop", "restart", "stubs"],
  "test-evidence-review": ["claim", "negativeCase", "runIds", "gaps"],
};

export function profileList(input) {
  if (!Array.isArray(input) || !input.length || new Set(input).size !== input.length ||
      input.some(x => typeof x !== "string" || !Object.hasOwn(profiles, x)))
    throw Error("Choose distinct profiles: game, general, backoffice.");
  return [...input].sort();
}

export function domainPlan(spec, registered) {
  if (spec.profiles === undefined && registered === undefined && spec.activities === undefined) return;
  const available = registered === undefined ? undefined : profileList(registered);
  const selected = spec.profiles === undefined && available ? available : profileList(spec.profiles);
  if (available && selected.some(x => !available.includes(x)))
    throw Error("The task must select from the project's registered profiles.");
  const game = selected.includes("game");
  const names = spec.activities === undefined ? (game ? ["test-evidence-review"] : []) : spec.activities;
  if (!Array.isArray(names) || (!game && spec.activities !== undefined) || (game && !names.length) ||
      new Set(names).size !== names.length || names.some(x => typeof x !== "string" || !Object.hasOwn(games, x)))
    throw Error("Only game takes activities. Choose distinct names: " + Object.keys(games).join(", "));
  const activities = names.map(name => ({ name, role: games[name][0], brief: games[name][1], fields: deliverables[name] }));
  return { profiles: selected, guidance: selected.map(x => profiles[x]), activities, roles: activities.map(x => x.role) };
}
