/**
 * Shared helpers for example records (R-CE-4.6).
 *
 * Stored examples have deterministic ids `<roundId>:<questionId>:<position>`
 * (see repo.saveExamples). The repository derives the id from the position, so
 * every helper here only deals with positions and never invents ids.
 */

/**
 * Returns a client-safe copy of an example, built field by field (allow-list).
 * Examples are agreed behaviour text, not private answers, but a field added to
 * the stored record later (for example `sandbox`) stays hidden until listed.
 */
export function toClientExample(example) {
  if (!example) return null;
  return {
    id: example.id,
    questionId: example.questionId,
    position: example.position,
    given: example.given,
    when: example.when,
    then: example.then,
    origin: example.origin,
  };
}

/**
 * Sorts examples by question order, then by position, and renumbers positions
 * 1..n WITHIN each question. Examples of unknown questions go last.
 * Returns new objects; the input is untouched.
 */
export function orderExamples(questions, examples) {
  const order = new Map((questions || []).map((q, index) => [q.id, index]));
  const rank = (e) => (order.has(e.questionId) ? order.get(e.questionId) : Number.MAX_SAFE_INTEGER);
  const sorted = [...(examples || [])].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      String(a.questionId).localeCompare(String(b.questionId)) ||
      (a.position || 0) - (b.position || 0)
  );
  const counters = new Map();
  return sorted.map((e) => {
    const next = (counters.get(e.questionId) || 0) + 1;
    counters.set(e.questionId, next);
    return { ...e, position: next };
  });
}
