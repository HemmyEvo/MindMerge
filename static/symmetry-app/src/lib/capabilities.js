// Capability flags for screens whose backend is not built yet (R-GP-13.1).
// Each flag is off by default, so the screen shows its "Coming soon" placeholder
// and makes no resolver call (R-GP-13.2).
export const CAPABILITIES = Object.freeze({
  testCheck: false,
  bugCheck: false,
  judgeMode: false,
});

// Resolvers each capability needs once it is switched on. A jest test fails when a
// capability is true and one of these names is not defined in src/resolvers/index.js
// (R-GP-13.3). The testCheck and bugCheck names are provisional until the
// test-and-bug-check spec defines its resolvers.
export const REQUIRED_RESOLVERS = Object.freeze({
  testCheck: Object.freeze(['reportTests', 'getTestCheck', 'overrideTestLabel']),
  bugCheck: Object.freeze([
    'suggestStories',
    'linkStory',
    'submitReading',
    'getBugCheck',
    'overrideBugVerdict',
  ]),
  judgeMode: Object.freeze([
    'startJudgeRound',
    'submitJudgeAnswers',
    'approveJudgeExamples',
    'resetJudgeRound',
  ]),
});

// Returns true only when `name` is a known capability whose flag is exactly true.
// `flags` is injectable so tests can try "on" states without editing CAPABILITIES.
export function isEnabled(name, flags = CAPABILITIES) {
  if (typeof name !== 'string' || !flags) return false;
  // Own-property check stops names like "toString" or "__proto__" from matching.
  if (!Object.prototype.hasOwnProperty.call(flags, name)) return false;
  return flags[name] === true;
}
