/**
 * Risk preview: the "before you start" risk summary (R-RE-5.2).
 *
 * `getRoundState` has nothing to say about risk when no round exists yet, so
 * the panel asks for this lightweight preview instead.
 *
 * Why this stays well under the 2 second resolver budget (R-RE-6.1):
 *   - it calls NO AI. `computeRisk` is a pure, rule-based function.
 *   - it does only the same Jira / Confluence reads that `startRound` does,
 *     and nothing is written or enqueued.
 *   - the context service never throws for optional data (pages, related
 *     bugs); it records `warnings` instead.
 *
 * Privacy: the context contains the story text, but we return ONLY the risk
 * result and the warnings. The story text never leaves the server here.
 * Jira reads inside `getContext` use `asUser()`, so Atlassian permissions
 * apply to the caller.
 */
import { getContext } from './contextService';
import { computeRisk } from './riskService';

/**
 * @param {object} args
 * @param {string} args.issueKey
 * @param {'LIVE'|'JUDGE'} [args.mode]
 * @param {string} [args.cloudId]
 * @param {object} [deps]  Injectable for tests.
 * @returns {Promise<{ risk: { level: string, flags: object[] }, warnings?: string[] }>}
 */
export async function getRiskPreview({ issueKey, mode = 'LIVE', cloudId }, deps = {}) {
  const loadContext = deps.getContext || getContext;
  const scoreRisk = deps.computeRisk || computeRisk;

  const context = await loadContext(issueKey, { mode, cloudId });
  const result = { risk: scoreRisk(context) };

  // Only include warnings when there are some, to keep the response small.
  if (context && Array.isArray(context.warnings) && context.warnings.length > 0) {
    result.warnings = context.warnings;
  }
  return result;
}
