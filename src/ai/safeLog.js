// Safe logging for AI calls (R-QW-1.13).
//
// Rule: we log only task name, template id/version, provider, outcome, attempt
// and latency. We NEVER log Jira text, Confluence text, prompts, model output
// or player answers, because they are customer data.
//
// How it is enforced: this is an ALLOWLIST. Every field is copied into a fresh
// object only if its name is on the list AND its value has a safe shape
// (short, restricted characters). Anything else is dropped, so a developer who
// accidentally passes `{ answer: '...' }` cannot leak it.

/** Field names that may be logged. Everything else is dropped. */
const ALLOWED_FIELDS = new Set([
  'taskName',
  'templateId',
  'templateVersion',
  'provider',
  'outcome',
  'reason',
  'attempt',
  'latencyMs',
]);

// Short identifier-like strings only: letters, digits, dot, dash, underscore,
// colon. No spaces, so free-form customer sentences cannot pass through.
const MAX_STRING_LENGTH = 64;
const UNSAFE_CHARS = /[^A-Za-z0-9._:-]/g;

/**
 * Make a string safe to log: replace disallowed characters and truncate.
 * @param {string} value
 * @returns {string}
 */
export function sanitizeLogString(value) {
  return String(value).replace(UNSAFE_CHARS, '_').slice(0, MAX_STRING_LENGTH);
}

/**
 * Keep only allowlisted fields with safe values.
 * @param {object} fields
 * @returns {object} A new object that is safe to log.
 */
export function pickSafeFields(fields) {
  const safe = {};
  if (!fields || typeof fields !== 'object') {
    return safe;
  }
  for (const [key, value] of Object.entries(fields)) {
    if (!ALLOWED_FIELDS.has(key)) {
      continue; // unknown field: dropped on purpose
    }
    if (typeof value === 'string') {
      safe[key] = sanitizeLogString(value);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      safe[key] = value;
    }
    // null, objects, arrays, booleans etc. are dropped.
  }
  return safe;
}

/**
 * Log one AI event through console with only allowlisted fields.
 *
 * @param {string} event Short event name, e.g. 'success' or 'fallback'.
 * @param {object} [fields] Candidate fields; unknown ones are dropped.
 */
export function logAiEvent(event, fields) {
  console.log(`[ai] ${sanitizeLogString(event)}`, JSON.stringify(pickSafeFields(fields)));
}

/**
 * Tiny timer for latencyMs.
 * @returns {() => number} Call it to get elapsed milliseconds.
 */
export function startTimer() {
  const start = Date.now();
  return () => Date.now() - start;
}
