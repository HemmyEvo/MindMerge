/**
 * Static fixtures for Judge Mode (R-JM-3.1, R-JM-4.1).
 *
 * A Judge round never calls the AI. Instead of the comparison worker asking a
 * model, `comparisonFor` returns a ready-made comparison record, and
 * `draftsFor` returns ready-made Given / When / Then drafts. All text is static.
 *
 * Shape rules (the task 1.5 test checks them against the real AI schemas):
 *  - groups use labels A..D exactly once each (4 players)
 *  - reasons and outcomes are at most 200 characters
 *  - drafts respect the drafter limits (given/when 300, then 500 characters)
 *
 * This file must not import src/ai/ or src/dev/.
 */

// Same limits as the example drafter. Copied (not imported) to keep src/ai/ out of runtime code.
const MAX_GIVEN_LENGTH = 300;
const MAX_WHEN_LENGTH = 300;
const MAX_THEN_LENGTH = 500;

/** Labels handed out in player order. */
const LABELS = ['A', 'B', 'C', 'D'];

/**
 * How the three simulated players (indexes 0..2, i.e. PM, DEV, QA) are grouped
 * for each question, plus where the viewer lands.
 *
 * `simGroups`: groups of simulated players, each with a short outcome text.
 * `viewerJoins`: pickKey -> index of the simGroups entry the viewer joins.
 * Any pick not listed forms its own group, named by `viewerOutcomes[pickKey]`.
 *
 * These groupings assume the scripted simulated answers from
 * simulatedAnswers.js: q1 all reject, q2 PM replaces / DEV stacks / QA blocks,
 * q3 three different readings, q4 all exclude sale items.
 */
const SPECS = {
  q1: {
    // AGREED whatever the viewer picks: both quick-picks reject the code.
    verdict: () => 'AGREED',
    reason: () => 'Everyone expects an expired code to be rejected with no discount.',
    impact: () => 'LOW',
    impactReason: () => 'Team is aligned on rejecting expired discount codes.',
    impactCitations: () => ['STORY'],
    simGroups: [{ outcome: 'Expired code is rejected, no discount', sims: [0, 1, 2] }],
    viewerJoins: { reject: 0, 'reject-silent': 0 },
  },
  q2: {
    verdict: () => 'DIFFERENT',
    reason: () => 'The team is split on what happens when a second code is applied.',
    impact: () => 'HIGH',
    impactReason: () => 'Stacking two discount codes risks double-discounting checkout orders.',
    impactCitations: () => ['STORY'],
    simGroups: [
      { outcome: 'Second code replaces the first', sims: [0] },
      { outcome: 'Both codes stack', sims: [1] },
      { outcome: 'Second code is blocked', sims: [2] },
    ],
    viewerJoins: { replace: 0, stack: 1, block: 2 },
  },
  q3: {
    verdict: () => 'UNCLEAR',
    reason: () => 'The answers do not describe the same situation, so the rule is unclear.',
    impact: () => 'NEEDS_REVIEW',
    impactReason: () => 'Rule is undefined and needs a product decision before implementation.',
    impactCitations: () => [],
    // PM leans "remove the code" but is unsure, DEV needs a decision,
    // QA cannot test it yet. A viewer who picks "block-checkout" is alone.
    simGroups: [
      { outcome: 'Code is probably removed, but unsure', sims: [0] },
      { outcome: 'Story does not say, needs a decision', sims: [1] },
      { outcome: 'Cannot be tested until defined', sims: [2] },
    ],
    viewerJoins: { 'remove-code': 0, 'not-sure': 1 },
    viewerOutcomes: { 'block-checkout': 'Checkout is blocked until fixed' },
  },
  q4: {
    // Depends on the pick: agree with the team (exclude) or differ (stack).
    verdict: (pickKey) => (pickKey === 'exclude-sale' ? 'AGREED' : 'DIFFERENT'),
    reason: (pickKey) =>
      pickKey === 'exclude-sale'
        ? 'Everyone expects codes to skip items that are already on sale.'
        : 'The team expects sale items to be excluded, but one answer stacks both discounts.',
    impact: (pickKey) => (pickKey === 'exclude-sale' ? 'LOW' : 'MEDIUM'),
    impactReason: (pickKey) =>
      pickKey === 'exclude-sale'
        ? 'Sale item exclusion is agreed across answers.'
        : 'Unclear discount margin impact on already-discounted items.',
    impactCitations: () => ['STORY'],
    simGroups: [{ outcome: 'Code skips sale items', sims: [0, 1, 2] }],
    viewerJoins: { 'exclude-sale': 0 },
    viewerOutcomes: { 'stack-sale': 'Code stacks on the sale price' },
  },
};

/**
 * Build the comparison record for one question.
 *
 * @param {string} questionId 'q1'..'q4'.
 * @param {string} pickKey The viewer's quick-pick for that question.
 * @param {Array<{id: string}>} players Expected order: the viewer FIRST, then the
 *   3 simulated players (PM, DEV, QA). Labels A..D follow this order.
 * @param {string} roundId Stored on the record.
 * @returns {object} Record for `repo.saveComparison`.
 */
export function comparisonFor(questionId, pickKey, players, roundId) {
  const spec = SPECS[questionId];
  if (!spec) throw new Error(`No judge fixture for question ${questionId}`);
  if (!Array.isArray(players) || players.length !== LABELS.length) {
    throw new Error('Judge fixtures need exactly 4 players: viewer first, then 3 simulated');
  }

  // Label -> real player id. Server-only, never sent to clients.
  const labelMap = {};
  LABELS.forEach((label, i) => {
    labelMap[label] = players[i].id;
  });

  const viewerLabel = LABELS[0];
  const simLabel = (simIndex) => LABELS[simIndex + 1];

  // Start from the simulated groups, then place the viewer.
  const groups = spec.simGroups.map((g) => ({ outcome: g.outcome, labels: g.sims.map(simLabel) }));
  const joinIndex = spec.viewerJoins[pickKey];
  if (Number.isInteger(joinIndex)) {
    groups[joinIndex].labels.unshift(viewerLabel);
  } else {
    const outcome = (spec.viewerOutcomes && spec.viewerOutcomes[pickKey]) || 'Different reading';
    groups.push({ outcome, labels: [viewerLabel] });
  }

  const verdict = spec.verdict(pickKey);
  return {
    roundId,
    questionId,
    aiVerdict: verdict,
    verdict,
    reason: spec.reason(pickKey),
    impact: spec.impact(pickKey),
    impactReason: spec.impactReason(pickKey),
    impactCitations: spec.impactCitations(pickKey),
    groups,
    labelMap,
    templateVersion: 'judge-fixture',
    fallback: false,
  };
}

// 1 to 2 drafts per question. Text is static and short.
const DRAFTS = {
  q1: [
    {
      given: 'A shopper has an expired discount code',
      when: 'They apply the code at checkout',
      then: 'The code is rejected, the total does not change, and the shopper sees an expiry message.',
    },
  ],
  q2: [
    {
      given: 'A shopper has already applied one discount code',
      when: 'They apply a second code to the same order',
      then: 'The second code replaces the first, so only one code is active at a time.',
    },
  ],
  q3: [
    {
      given: 'A code with a minimum order value is applied',
      when: 'The cart drops below that minimum',
      then: 'The code is removed and the shopper is told the minimum is no longer met.',
    },
  ],
  q4: [
    {
      given: 'The cart holds items that are already on sale',
      when: 'The shopper applies a discount code',
      then: 'The code skips sale items. Only full-price items get the discount.',
    },
    {
      given: 'The cart holds both sale and full-price items',
      when: 'The shopper applies a discount code',
      then: 'Only the full-price items are discounted. Sale items keep their sale price.',
    },
  ],
};

/**
 * Draft examples for the given questions.
 *
 * @param {string[]} questionIds Ids such as ['q1','q2'].
 * @returns {Array<{questionId, position, given, when, then, origin}>}
 *   `position` is the 1-based order inside that question's drafts.
 */
export function draftsFor(questionIds) {
  const out = [];
  (Array.isArray(questionIds) ? questionIds : []).forEach((questionId) => {
    (DRAFTS[questionId] || []).forEach((d, i) => {
      out.push({
        questionId,
        position: i + 1,
        given: d.given.slice(0, MAX_GIVEN_LENGTH),
        when: d.when.slice(0, MAX_WHEN_LENGTH),
        then: d.then.slice(0, MAX_THEN_LENGTH),
        origin: 'TEMPLATE',
      });
    });
  });
  return out;
}
