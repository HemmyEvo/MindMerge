/**
 * Queue consumer STUB for the `answer-comparison` queue (R-RE-6.2).
 *
 * Why it exists: closing a round (PM close, last answer, or timer) pushes
 * `{ roundId }` to this queue. Forge needs a `consumer` module for that queue,
 * so this no-op handler keeps the pipeline wired end to end.
 *
 * The real work (blind A to E comparison through the AI gateway) is built in
 * a later spec. Until then this handler only logs the round id and returns.
 *
 * Idempotent by design: it changes nothing, so a retried or duplicated event
 * is harmless. Real implementations must stay idempotent keyed by roundId.
 *
 * Privacy: only the round id is logged, never answers or account data.
 */
export async function handler(event) {
  // With @forge/events v2+, the pushed payload arrives in `event.body`.
  const roundId = event && event.body ? event.body.roundId : undefined;
  console.log(`answer-comparison stub received round ${roundId}`);
}
