/**
 * Queue consumer STUB for the `question-generation` queue (R-RE-6.2).
 *
 * Why it exists: `startRound` pushes `{ roundId }` to this queue through
 * `@forge/events`. Forge needs a `consumer` module in the manifest for that
 * queue, so this no-op handler keeps the pipeline wired end to end.
 *
 * The real work (calling the AI gateway to write 3 to 5 questions) is built in
 * a later spec. Until then this handler only logs the round id and returns.
 *
 * Idempotent by design: it changes nothing, so a retried or duplicated event
 * is harmless. Real implementations must stay idempotent keyed by roundId.
 *
 * Privacy: only the round id is logged, never story text or account data.
 */
export async function handler(event) {
  // With @forge/events v2+, the pushed payload arrives in `event.body`.
  const roundId = event && event.body ? event.body.roundId : undefined;
  console.log(`question-generation stub received round ${roundId}`);
}
