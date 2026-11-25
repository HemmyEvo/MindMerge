/**
 * Pure helpers for the "Test check" form (R-TB-1.1, R-TB-1.3).
 *
 * The limits mirror the server (src/services/testBugGuards.js). They are
 * repeated here because the frontend bundle must not import server code. The
 * server stays the real gatekeeper; these checks only give fast feedback.
 *
 * No React or Forge imports, so this file is trivially unit tested.
 */

export const MAX_TESTS = 50;
export const MAX_TEXT_FIELD = 4000;
export const MAX_TEST_TEXT_TOTAL = 60000;

const TEXT_FIELDS = ['name', 'description', 'steps', 'expected'];

// A client-only counter gives each row a stable React key. It is never sent.
let nextRowKey = 1;

/** A blank test row. `rowKey` is local only and removed by `toPayload`. */
export function emptyTest() {
  const rowKey = `row-${nextRowKey}`;
  nextRowKey += 1;
  return { rowKey, name: '', description: '', steps: '', expected: '' };
}

function textOf(value) {
  return typeof value === 'string' ? value : '';
}

/**
 * Checks the rows against the server limits.
 * Returns `{ valid, formError, rowErrors }`:
 *   - formError: one message about the whole list, or null.
 *   - rowErrors: array, one entry per row, each `{ name, description, steps, expected }`
 *     holding a message or null. Messages never repeat the user's text.
 */
export function validateTests(tests) {
  const list = Array.isArray(tests) ? tests : [];
  let formError = null;
  if (list.length === 0) formError = 'Add at least one test.';
  else if (list.length > MAX_TESTS) formError = `A report can hold at most ${MAX_TESTS} tests.`;

  let total = 0;
  const rowErrors = list.map((test) => {
    const errors = { name: null, description: null, steps: null, expected: null };
    TEXT_FIELDS.forEach((field) => {
      const value = textOf(test && test[field]).trim();
      total += value.length;
      if (value.length > MAX_TEXT_FIELD) {
        errors[field] = `Use at most ${MAX_TEXT_FIELD} characters.`;
      }
    });
    if (!textOf(test && test.name).trim()) errors.name = 'Name is required.';
    if (!textOf(test && test.description).trim()) errors.description = 'Description is required.';
    return errors;
  });

  if (!formError && total > MAX_TEST_TEXT_TOTAL) {
    formError = `The whole report can hold at most ${MAX_TEST_TEXT_TOTAL} characters.`;
  }

  const hasRowError = rowErrors.some((e) => TEXT_FIELDS.some((f) => e[f]));
  return { valid: !formError && !hasRowError, formError, rowErrors };
}

/**
 * Builds the resolver payload: trimmed text, no local keys, and empty
 * optional fields left out.
 */
export function toPayload(tests) {
  const list = Array.isArray(tests) ? tests : [];
  return list.map((test) => {
    const out = {
      name: textOf(test && test.name).trim(),
      description: textOf(test && test.description).trim(),
    };
    const steps = textOf(test && test.steps).trim();
    const expected = textOf(test && test.expected).trim();
    if (steps) out.steps = steps;
    if (expected) out.expected = expected;
    return out;
  });
}

// ---- Result display (R-TB-3.1, R-TB-3.2) ----

/** Display order of example labels: problems first (R-TB-3.2). */
const LABEL_ORDER = ['CONTRADICTS', 'MISSING', 'COVERED'];

/** Labels a human may pick for an example (mirrors the server). */
export const EXAMPLE_OVERRIDE_LABELS = ['CONTRADICTS', 'MISSING', 'COVERED'];

/**
 * Returns a new list ordered CONTRADICTS, then MISSING, then COVERED. The sort
 * is stable: examples with the same label keep their original order. Unknown
 * labels go last. The input array is not changed.
 */
export function orderExamplesForDisplay(examples) {
  const list = Array.isArray(examples) ? examples : [];
  const rank = (e) => {
    const i = LABEL_ORDER.indexOf(e && e.label);
    return i === -1 ? LABEL_ORDER.length : i;
  };
  // Pair each item with its index so equal ranks keep their order on any engine.
  return list
    .map((example, index) => ({ example, index }))
    .sort((a, b) => rank(a.example) - rank(b.example) || a.index - b.index)
    .map((pair) => pair.example);
}

/** Lozenge appearance for a label. The label text is always shown too. */
export function labelAppearance(label) {
  switch (label) {
    case 'COVERED':
      return 'success';
    case 'CONTRADICTS':
      return 'removed';
    case 'MISSING':
      return 'moved';
    default:
      return 'default';
  }
}

/**
 * Three-part summary status strip for Test Check (Task 4.4):
 *   1. Agreement:      'Approved' | 'Open' | 'Stale'
 *   2. Reported tests: 'Not reported' | 'Consistent' | 'Contradictions' | 'Incomplete' | 'Stale report'
 *   3. Code:           'Not inspected'
 *
 * `allGreenVerified` is strictly false whenever any contradiction, incomplete check,
 * open/stale agreement, or stale report is present.
 */
export function buildTestCheckStatusSummary({ agreed = null, check = null, round = null, roundSummary = null } = {}) {
  const isStaleAgreement = Boolean((round && round.stale === true) || (roundSummary && roundSummary.stale === true));
  const hasApprovedExamples = Boolean(
    (agreed && agreed.found === true) ||
    (roundSummary && roundSummary.status === 'DONE') ||
    (check && Number.isInteger(check.exampleVersion)),
  );
  const version =
    (agreed && Number.isInteger(agreed.version) && agreed.version >= 1 && agreed.version) ||
    (check && Number.isInteger(check.exampleVersion) && check.exampleVersion >= 1 && check.exampleVersion) ||
    null;

  let agreement;
  if (isStaleAgreement) {
    agreement = { label: 'Stale', appearance: 'moved', tone: 'amber', version };
  } else if (hasApprovedExamples) {
    agreement = { label: 'Approved', appearance: 'success', tone: 'success', version: version || 1 };
  } else {
    agreement = { label: 'Open', appearance: 'default', tone: 'grey', version: null };
  }

  let reportedTests;
  let hasContradictions = false;
  if (!check || typeof check !== 'object') {
    reportedTests = { label: 'Not reported', appearance: 'default', tone: 'grey' };
  } else if (check.status === 'STALE_REPORT') {
    reportedTests = { label: 'Stale report', appearance: 'moved', tone: 'amber' };
  } else if (check.status !== 'COMPLETE') {
    reportedTests = { label: 'Incomplete', appearance: 'moved', tone: 'amber' };
  } else {
    const examples = Array.isArray(check.examples) ? check.examples : [];
    const unmatched = Array.isArray(check.unmatched) ? check.unmatched : [];
    hasContradictions =
      examples.some((e) => e && e.label === 'CONTRADICTS') ||
      unmatched.some((u) => u && u.label === 'CONTRADICTS');
    const hasMissingOrUnmatched =
      check.fallback === true ||
      examples.length === 0 ||
      examples.some((e) => !e || e.label === 'MISSING') ||
      unmatched.some((u) => !u || u.label !== 'COVERED');

    if (hasContradictions) {
      reportedTests = { label: 'Contradictions', appearance: 'removed', tone: 'danger' };
    } else if (hasMissingOrUnmatched) {
      reportedTests = { label: 'Incomplete', appearance: 'moved', tone: 'amber' };
    } else {
      reportedTests = { label: 'Consistent', appearance: 'success', tone: 'success' };
    }
  }

  const code = { label: 'Not inspected', appearance: 'default', tone: 'grey' };
  const allGreenVerified = Boolean(
    agreement.label === 'Approved' &&
    reportedTests.label === 'Consistent' &&
    !hasContradictions,
  );

  return { agreement, reportedTests, code, hasContradictions, allGreenVerified };
}
