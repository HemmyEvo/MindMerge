/**
 * Static fixtures for MindMerge Challenge (SUB-77).
 *
 * A Judge round never calls the AI. Instead of the comparison worker asking a
 * model, `comparisonFor` returns a ready-made comparison record, and
 * `draftsFor` returns the 5 ready-made Given / When / Then PM decisions.
 *
 * Shape rules:
 *  - groups use labels A..E exactly once each (viewer + 4 simulated teammates)
 *  - reasons and outcomes are at most 200 characters
 *  - drafts respect the drafter limits (given/when 300, then 500 characters)
 *
 * This file must not import src/ai/ or src/dev/.
 */

const MAX_GIVEN_LENGTH = 300;
const MAX_WHEN_LENGTH = 300;
const MAX_THEN_LENGTH = 500;

/** Labels handed out in player order: viewer (A), PM (B), DEV (C), QA (D), AI (E). */
const LABELS = ['A', 'B', 'C', 'D', 'E'];

const SPECS = {
  q1: {
    verdict: () => 'DIFFERENT',
    reason: () => '3 readings: Sarah & Olivia keep access until year end, James stops access with no refund, and the AI agent refunds unused months.',
    impact: () => 'HIGH',
    impactReason: () => 'Annual cancellation access and refund rules directly affect revenue and support complaints.',
    impactCitations: () => ['SUP-882'],
    simGroups: [
      { outcome: 'Keep access until paid year ends, no refund', sims: [0, 2] },
      { outcome: 'Stop access now, no refund', sims: [1] },
      { outcome: 'Stop access now and refund unused months', sims: [3] },
    ],
    viewerJoins: { 'keep-no-refund': 0, 'stop-no-refund': 1, 'stop-refund-unused': 2 },
    viewerOutcomes: { 'customer-choice': 'Let the customer choose: keep access or part refund' },
  },
  q2: {
    verdict: () => 'DIFFERENT',
    reason: () => '3 readings: Sarah & Olivia show pending, James lets the payment finish then refunds, and the AI agent stops the renewal.',
    impact: () => 'HIGH',
    impactReason: () => 'Cancelling mid-renewal risks double-charging or orphaned payment states.',
    impactCitations: () => ['BUG-640'],
    simGroups: [
      { outcome: 'Show cancellation as pending until result known', sims: [0, 2] },
      { outcome: 'Let payment finish, then refund it', sims: [1] },
      { outcome: 'Stop the renewal payment if possible', sims: [3] },
    ],
    viewerJoins: { 'show-pending': 0, 'finish-then-refund': 1, 'stop-renewal': 2 },
    viewerOutcomes: { 'cancel-next-cycle': 'Let renewal finish and cancel from next billing cycle' },
  },
  q3: {
    verdict: () => 'DIFFERENT',
    reason: () => '3 readings: Sarah & Olivia keep data for a recovery period, James deletes it straight away, and the AI agent lets customers download it.',
    impact: () => 'MEDIUM',
    impactReason: () => 'Data deletion timing affects privacy compliance and accidental-cancellation recovery.',
    impactCitations: () => ['CONF-PRIVACY'],
    simGroups: [
      { outcome: 'Keep for a set recovery period, then delete', sims: [0, 2] },
      { outcome: 'Delete straight away except legally required', sims: [1] },
      { outcome: 'Let the customer download before deletion', sims: [3] },
    ],
    viewerJoins: { 'recovery-period': 0, 'delete-now': 1, 'download-first': 2 },
    viewerOutcomes: { 'read-only': 'Keep data and give read-only access' },
  },
  q4: {
    verdict: (pickKey) => (pickKey === 'restore-same' ? 'AGREED' : 'DIFFERENT'),
    reason: (pickKey) =>
      pickKey === 'restore-same'
        ? 'Everyone chose to restore the same subscription with no extra charge.'
        : 'The team agreed to restore the same subscription, but one answer differed.',
    impact: (pickKey) => (pickKey === 'restore-same' ? 'LOW' : 'MEDIUM'),
    impactReason: (pickKey) =>
      pickKey === 'restore-same'
        ? 'Reactivation behaviour is aligned across the team.'
        : 'Reactivating a cancelled plan needs one consistent rule.',
    impactCitations: () => ['BUG-655'],
    simGroups: [{ outcome: 'Restore the same subscription, no extra charge', sims: [0, 1, 2, 3] }],
    viewerJoins: { 'restore-same': 0 },
    viewerOutcomes: {
      'new-subscription': 'Start a new subscription and billing cycle',
      'push-renewal': 'Restore it and push next renewal date back',
      'after-period': 'Only allow reactivation after current period ends',
    },
  },
  q5: {
    verdict: () => 'DIFFERENT',
    reason: () => '3 readings: Sarah & AI keep access until paid period ends, James stops access now, and Olivia lets another member take over.',
    impact: () => 'HIGH',
    impactReason: () => 'Family plan members could lose access unexpectedly without a clear rule.',
    impactCitations: () => ['SUP-910'],
    simGroups: [
      { outcome: 'Everyone keeps access until paid period ends', sims: [0, 3] },
      { outcome: 'Stop access for everyone now', sims: [1] },
      { outcome: 'Let another member take over the plan', sims: [2] },
    ],
    viewerJoins: { 'keep-until-end': 0, 'stop-everyone': 1, 'take-over': 2 },
    viewerOutcomes: { 'move-free': 'Move members to free individual accounts' },
  },
};

export function comparisonFor(questionId, pickKey, players, roundId) {
  const spec = SPECS[questionId];
  if (!spec) throw new Error(`No judge fixture for question ${questionId}`);
  if (!Array.isArray(players) || players.length !== LABELS.length) {
    throw new Error('Judge fixtures need exactly 5 players: viewer first, then 4 simulated');
  }

  const labelMap = {};
  LABELS.forEach((label, i) => {
    labelMap[label] = players[i].id;
  });

  const viewerLabel = LABELS[0];
  const simLabel = (simIndex) => LABELS[simIndex + 1];

  const groups = spec.simGroups.map((g) => ({
    outcome: g.outcome,
    labels: g.sims.map(simLabel),
  }));

  const joined = spec.viewerJoins[pickKey];
  if (joined !== undefined) {
    groups[joined] = {
      outcome: groups[joined].outcome,
      labels: [viewerLabel, ...groups[joined].labels],
    };
  } else {
    const ownOutcome =
      (spec.viewerOutcomes && spec.viewerOutcomes[pickKey]) || 'A different behaviour specified by the reviewer';
    groups.push({ outcome: ownOutcome, labels: [viewerLabel] });
  }

  return {
    id: `${roundId}:${questionId}`,
    roundId,
    questionId,
    verdict: spec.verdict(pickKey),
    reason: spec.reason(pickKey),
    impact: spec.impact(pickKey),
    impactReason: spec.impactReason(pickKey),
    impactCitations: spec.impactCitations(pickKey),
    groups,
    labelMap,
    fallback: false,
  };
}

/** Static PM decisions (Given / When / Then) for SUB-77. */
const DRAFTS = {
  q1: {
    given: 'an annual subscriber cancels halfway through the year',
    when: 'the cancellation is confirmed',
    then: 'access continues until the paid year ends, and no further payments are taken',
  },
  q2: {
    given: 'a renewal payment is still going through',
    when: 'the customer cancels',
    then: 'the cancellation shows as pending, and if the renewal succeeds it is refunded in full',
  },
  q3: {
    given: 'a subscription has ended',
    when: '30 days pass',
    then: 'the data is deleted, except what the law requires us to keep, and the customer can download it during those 30 days',
  },
  q4: {
    given: 'a cancelled subscription is still inside its paid period',
    when: 'the customer reactivates',
    then: 'the same subscription continues with no extra charge',
  },
  q5: {
    given: 'the owner of a family plan cancels',
    when: 'the cancellation is confirmed',
    then: 'every member keeps access until the paid period ends and is told by email',
  },
};

export function draftsFor(questionIds) {
  return (questionIds || []).map((questionId) => {
    const draft = DRAFTS[questionId];
    if (!draft) throw new Error(`No judge draft for question ${questionId}`);
    return {
      questionId,
      position: 1,
      given: draft.given.slice(0, MAX_GIVEN_LENGTH),
      when: draft.when.slice(0, MAX_WHEN_LENGTH),
      then: draft.then.slice(0, MAX_THEN_LENGTH),
      origin: 'TEMPLATE',
    };
  });
}
