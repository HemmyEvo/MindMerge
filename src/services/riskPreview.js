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
import { computeReadiness } from './readinessService';
import { normalizeSettings } from './settingsService';
import { getOrGenerateAiSuggestions } from './riskSuggestionService';
import { createJiraClient } from './jiraClient';
import { getRepository } from '../storage/repository';

/**
 * @param {object} args
 * @param {string} args.issueKey
 * @param {'LIVE'|'JUDGE'} [args.mode]
 * @param {string} [args.cloudId]
 * @param {object} [deps]  Injectable for tests.
 * @returns {Promise<{ risk: object, readiness?: object, warnings?: string[] }>}
 */
export async function getRiskPreview({ issueKey, mode = 'LIVE', cloudId }, deps = {}) {
  const loadContext = deps.getContext || getContext;
  const scoreRisk = deps.computeRisk || computeRisk;

  let repo = null;
  let storedSettings = null;
  if (mode === 'LIVE' && issueKey) {
    try {
      repo = (deps.getRepo || getRepository)();
      if (typeof repo.getSettings === 'function') {
        storedSettings = await repo.getSettings('default');
      }
    } catch {
      repo = null;
    }
  }
  const settings = normalizeSettings(storedSettings);

  const context = await loadContext(issueKey, { mode, cloudId });
  const risk = scoreRisk(context, {
    threshold: settings.riskThreshold,
    enabledSignals: settings.enabledSignals,
    suggestOnRiskyStories: settings.suggestOnRiskyStories,
  });
  const result = { risk };

  // Include Ready check status (M9) and AI risk suggestions (CR-1) when repository is available.
  if (mode === 'LIVE' && issueKey && repo) {
    try {
      const round = await repo.findActiveLiveRound(issueKey);
      const skip = typeof repo.getRoundSkip === 'function' ? await repo.getRoundSkip(issueKey) : null;
      result.readiness = computeReadiness({ round, skip, risk });
    } catch {
      // Non-fatal: preview still returns risk when storage is not wired in tests.
    }

    if (context && context.story) {
      const loadAi = deps.getAiSuggestions || getOrGenerateAiSuggestions;
      const aiSuggestions = await loadAi(
        { issueKey, mode, story: context.story, reasons: risk.reasons, repo },
        deps,
      );
      if (Array.isArray(aiSuggestions) && aiSuggestions.length > 0) {
        result.aiSuggestions = aiSuggestions;
      }
      try {
        const client = (deps.getJiraClient || createJiraClient)();
        const permRes = await client.getMyPermissions(issueKey.trim(), ['EDIT_ISSUES']);
        result.canDismiss = Boolean(
          permRes &&
            permRes.ok &&
            permRes.data &&
            permRes.data.permissions &&
            permRes.data.permissions.EDIT_ISSUES &&
            permRes.data.permissions.EDIT_ISSUES.havePermission,
        );
      } catch {
        result.canDismiss = false;
      }
    }
  }

  // Only include warnings when there are some, to keep the response small.
  if (context && Array.isArray(context.warnings) && context.warnings.length > 0) {
    result.warnings = context.warnings;
  }
  return result;
}
