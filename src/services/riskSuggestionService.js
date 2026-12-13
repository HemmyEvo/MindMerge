import { createHash } from 'crypto';
import { registerTask, runAiTask } from '../ai/gateway.js';
import { riskSuggesterTask, buildRiskSuggesterInput, MAX_AI_SUGGESTIONS } from '../ai/tasks/riskSuggester.js';

registerTask(riskSuggesterTask);

/**
 * Compute a stable SHA-256 hash of the story text + enabled rule reasons so
 * cached AI suggestions are reused until the story text changes.
 *
 * @param {object} story { summary?, text?, acceptanceCriteria? }
 * @returns {string}
 */
export function hashStoryText(story) {
  const s = story || {};
  const payload = JSON.stringify({
    summary: String(s.summary || ''),
    text: String(s.text || ''),
    acceptanceCriteria: String(s.acceptanceCriteria || ''),
  });
  return createHash('sha256').update(payload).digest('hex');
}

/**
 * Filter a cached AI suggestion record down to visible suggestions,
 * preserving each item's original `index` so dismiss calls target the right slot.
 *
 * @param {object|null} record { hash, suggestions, dismissedIndices }
 * @param {string} currentHash
 * @returns {Array<{ index: number, label: string, reason: string }>}
 */
export function visibleSuggestionsFromRecord(record, currentHash) {
  if (!record || record.hash !== currentHash || !Array.isArray(record.suggestions)) {
    return [];
  }
  const dismissed = new Set(Array.isArray(record.dismissedIndices) ? record.dismissedIndices : []);
  return record.suggestions
    .map((item, index) => ({ index, label: item.label, reason: item.reason }))
    .filter((item) => !dismissed.has(item.index))
    .slice(0, MAX_AI_SUGGESTIONS);
}

/**
 * Get or generate AI risk suggestions for one story.
 * - Returns [] in JUDGE mode (0 AI calls).
 * - Reuses cached suggestions when story text hash matches.
 * - Falls back to [] on any AI or storage error.
 */
export async function getOrGenerateAiSuggestions(
  { issueKey, mode = 'LIVE', story, reasons, repo },
  deps = {},
) {
  if (mode !== 'LIVE' || !issueKey || !story) {
    return [];
  }

  const hash = hashStoryText(story);
  if (repo && typeof repo.getAiSuggestions === 'function') {
    try {
      const cached = await repo.getAiSuggestions(issueKey);
      if (cached && cached.hash === hash) {
        return visibleSuggestionsFromRecord(cached, hash);
      }
    } catch {
      // Non-fatal: continue to generate or return empty.
    }
  }

  const runTask = deps.runAiTask || runAiTask;
  try {
    const input = buildRiskSuggesterInput({ ...story, key: issueKey }, reasons);
    const res = await runTask('riskSuggester', input, deps.aiOptions);
    const rawList = res && res.data && Array.isArray(res.data.suggestions) ? res.data.suggestions : [];
    const suggestions = rawList.slice(0, MAX_AI_SUGGESTIONS).map((item) => ({
      label: String(item.label || '').trim(),
      reason: String(item.reason || '').trim(),
    })).filter((item) => item.label && item.reason);

    const record = {
      issueKey,
      hash,
      suggestions,
      dismissedIndices: [],
      updatedAt: new Date().toISOString(),
    };
    if (repo && typeof repo.saveAiSuggestions === 'function') {
      try {
        await repo.saveAiSuggestions(issueKey, record);
      } catch {
        // Non-fatal: still return generated suggestions.
      }
    }
    return visibleSuggestionsFromRecord(record, hash);
  } catch {
    return [];
  }
}
