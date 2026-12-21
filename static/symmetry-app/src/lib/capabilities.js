// Capability flags for the Test Check, Bug Check and Judge Mode screens (R-GP-5.1).
// All three backends exist now, so every flag is on. A flag set to false makes
// the screen show its "Coming soon" placeholder and make no resolver call.
export const CAPABILITIES = Object.freeze({
  testCheck: true,
  bugCheck: true,
  judgeMode: true,
});

// Resolvers each capability needs. A jest test fails when a capability is true and
// one of these names is not defined on the server (R-GP-5.2, 5.3).
export const REQUIRED_RESOLVERS = Object.freeze({
  testCheck: Object.freeze([
    'listRiskyStories',
    'getAgreedExamples',
    'reportTests',
    'getTestCheck',
    'listTestChecks',
    'overrideTestLabel',
  ]),
  bugCheck: Object.freeze([
    'searchStories',
    'startBugCheck',
    'suggestStories',
    'linkStory',
    'getBugCheck',
    'submitReading',
    'overrideBugVerdict',
  ]),
  judgeMode: Object.freeze([
    'getJudgeRoundState',
    'startJudgeRound',
    'submitJudgeAnswers',
    'resetJudgeRound',
    'getUsers',
  ]),
});

// Pure check: for every capability whose flag is exactly true, lists each required
// resolver that is not in `defined` (a Set or an array of names).
// Returns [{ capability, resolver }]; an empty array means everything is defined.
export function missingResolvers(flags, required, defined) {
  const have = new Set(defined instanceof Set ? [...defined] : Array.isArray(defined) ? defined : []);
  const missing = [];
  if (!flags || !required) return missing;
  Object.keys(flags).forEach((capability) => {
    if (flags[capability] !== true) return;
    const list = Object.prototype.hasOwnProperty.call(required, capability) ? required[capability] : [];
    (list || []).forEach((resolver) => {
      if (!have.has(resolver)) missing.push({ capability, resolver });
    });
  });
  return missing;
}

// Returns true only when `name` is a known capability whose flag is exactly true.
// `flags` is injectable so tests can try "on" states without editing CAPABILITIES.
export function isEnabled(name, flags = CAPABILITIES) {
  if (typeof name !== 'string' || !flags) return false;
  // Own-property check stops names like "toString" or "__proto__" from matching.
  if (!Object.prototype.hasOwnProperty.call(flags, name)) return false;
  return flags[name] === true;
}
