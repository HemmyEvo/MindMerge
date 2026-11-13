/**
 * Shared helpers for the comparison-engine records (R-CE-1.3, R-CE-1.5).
 *
 * `labelMap` maps the anonymous labels A-E back to player ids. It is
 * SERVER-ONLY: it lets the reveal service name the players after REVEALED,
 * but it must never be sent to a client or MCP caller. Any helper that builds
 * a client-facing payload must go through `toClientComparison`.
 */

/** Verdicts a comparison may hold. */
export const COMPARISON_VERDICTS = ['AGREED', 'DIFFERENT', 'UNCLEAR'];

/** Origins an example may have. */
export const EXAMPLE_ORIGINS = ['AI', 'TEMPLATE', 'PM'];

/**
 * Returns a copy of a comparison without server-only fields.
 * Allow-list style: a field added later stays hidden until listed here.
 */
export function toClientComparison(comparison) {
  if (!comparison) return null;
  return {
    id: comparison.id,
    roundId: comparison.roundId,
    questionId: comparison.questionId,
    aiVerdict: comparison.aiVerdict,
    verdict: comparison.verdict,
    reason: comparison.reason,
    groups: comparison.groups,
    overriddenBy: comparison.overriddenBy,
    templateVersion: comparison.templateVersion,
    fallback: comparison.fallback,
  };
}
