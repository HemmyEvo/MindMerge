/**
 * Pure helpers for the Test Check page (Requirements 1.3 to 1.6, 2.4).
 * No React and no network, so every rule can be tested with plain objects.
 */

export const MIN_TEST_ROWS = 1;
export const MAX_TEST_ROWS = 50;

/** Poll every 5 seconds, and stop after 3 minutes (Requirement 1.4). */
export const CHECK_POLL_MS = 5000;
export const CHECK_POLL_WINDOW_MS = 180000;

// Statuses that mean "the server is still working" (test check and bug check).
const PENDING_STATUSES = ['PENDING', 'READING_SUBMITTED'];

// Labels a human may choose. Must equal ALLOWED_OVERRIDE_LABELS in
// src/services/testCheckService.js (a parity test checks this).
const OVERRIDE_LABELS = {
  EXAMPLE: ['COVERED', 'MISSING', 'CONTRADICTS'],
  TEST: ['UNMATCHED', 'COVERED', 'CONTRADICTS'],
};

const EXAMPLE_LABELS = ['COVERED', 'MISSING', 'CONTRADICTS'];

const isText = (v) => typeof v === 'string' && v.trim() !== '';

/**
 * Checks the report form rows.
 * Name and description are required. Empty steps and expected are dropped.
 * @param {Array<{name?: string, description?: string, steps?: string, expected?: string}>} rows
 * @returns {{ ok: boolean, errors: string[], tests: Array<object> }}
 */
export function validateTestRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const errors = [];

  if (list.length < MIN_TEST_ROWS || list.length > MAX_TEST_ROWS) {
    errors.push(`Report between ${MIN_TEST_ROWS} and ${MAX_TEST_ROWS} tests.`);
  }

  const tests = list.map((row, index) => {
    const r = row && typeof row === 'object' ? row : {};
    if (!isText(r.name)) errors.push(`Test ${index + 1}: name is required.`);
    if (!isText(r.description)) errors.push(`Test ${index + 1}: description is required.`);

    const test = {
      name: isText(r.name) ? r.name.trim() : '',
      description: isText(r.description) ? r.description.trim() : '',
    };
    if (isText(r.steps)) test.steps = r.steps.trim();
    if (isText(r.expected)) test.expected = r.expected.trim();
    return test;
  });

  const ok = errors.length === 0;
  return { ok, errors, tests: ok ? tests : [] };
}

/**
 * Delay before the next poll, or null to stop.
 * `pending` (boolean) wins when given, else the status decides.
 * @returns {number|null}
 */
export function nextCheckPollDelayMs({ status, elapsedMs, pending } = {}) {
  const isPending = typeof pending === 'boolean' ? pending : PENDING_STATUSES.includes(status);
  if (!isPending) return null;
  if (typeof elapsedMs !== 'number' || Number.isNaN(elapsedMs) || elapsedMs >= CHECK_POLL_WINDOW_MS) {
    return null;
  }
  return CHECK_POLL_MS;
}

/**
 * Shapes a getTestCheck result for display (Requirements 1.5, 1.6).
 * Every example and every unmatched test appears once. `overridden` is true
 * only when the server set `overriddenBy`.
 */
export function groupTestResult(result) {
  const source = result && typeof result === 'object' ? result : {};
  const examples = (Array.isArray(source.examples) ? source.examples : []).map((ex) => ({
    ...ex,
    label: EXAMPLE_LABELS.includes(ex && ex.label) ? ex.label : 'MISSING',
    testIds: Array.isArray(ex && ex.testIds) ? ex.testIds : [],
    overridden: Boolean(ex && ex.overriddenBy),
  }));
  const unmatched = (Array.isArray(source.unmatched) ? source.unmatched : []).map((t) => ({
    ...t,
    overridden: Boolean(t && t.overriddenBy),
  }));

  const counts = { COVERED: 0, MISSING: 0, CONTRADICTS: 0, unmatched: unmatched.length };
  for (const ex of examples) counts[ex.label] += 1;

  return { examples, unmatched, counts };
}

/**
 * Labels a human may pick for a row.
 * @param {'EXAMPLE'|'TEST'} targetType
 * @returns {string[]} a copy, empty for an unknown type
 */
export function overrideOptions(targetType) {
  return [...(OVERRIDE_LABELS[targetType] || [])];
}
