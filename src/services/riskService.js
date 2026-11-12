/**
 * Deterministic story risk check (R-RE-3.1 to R-RE-3.5).
 *
 * Pure function, no AI: the same story always gets the same result, it runs
 * in milliseconds inside the startRound resolver, and it can't be influenced
 * by prompt injection in the story text.
 */

export const RiskFlag = Object.freeze({
  VAGUE_WORDS: 'VAGUE_WORDS',
  MISSING_ACCEPTANCE_CRITERIA: 'MISSING_ACCEPTANCE_CRITERIA',
  PAST_BUGS_IN_COMPONENT: 'PAST_BUGS_IN_COMPONENT',
});

export const RiskLevel = Object.freeze({ LOW: 'LOW', MEDIUM: 'MEDIUM', HIGH: 'HIGH' });

// Words and phrases that usually hide an unstated assumption.
export const VAGUE_TERMS = [
  'fast', 'quick', 'quickly', 'easy', 'easily', 'simple', 'simply', 'appropriate', 'appropriately',
  'as needed', 'as appropriate', 'if needed', 'user-friendly', 'user friendly', 'intuitive',
  'seamless', 'seamlessly', 'robust', 'flexible', 'efficient', 'reasonable', 'normal', 'etc',
  'and so on', 'some', 'several', 'should work', 'handle it', 'properly', 'correctly',
];

// Labels that mark seed or housekeeping data, not a real functional area.
const IGNORED_LABELS = new Set(['symmetry-seed']);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Returns the vague terms found in `text`, in list order, without duplicates. */
export function findVagueTerms(text) {
  const haystack = String(text || '').toLowerCase();
  return VAGUE_TERMS.filter((term) => {
    // Word boundaries stop "fast" from matching "breakfast"; "etc" also
    // matches "etc." because the dot is outside the word.
    const pattern = new RegExp(`(^|[^a-z0-9-])${escapeRegExp(term)}($|[^a-z0-9-])`, 'i');
    return pattern.test(haystack);
  });
}

/**
 * True when the bug shares a functional area with the story: a common
 * component, or (for team-managed projects without components) a common
 * label other than housekeeping labels.
 */
export function sharesFunctionalArea(story, bug) {
  const storyComponents = new Set(story.components || []);
  if ((bug.components || []).some((name) => storyComponents.has(name))) return true;

  const storyLabels = new Set((story.labels || []).filter((label) => !IGNORED_LABELS.has(label)));
  return (bug.labels || []).some((label) => !IGNORED_LABELS.has(label) && storyLabels.has(label));
}

/**
 * @param {object} context  Context object from contextService.gatherContext.
 * @returns {{ level: string, flags: Array<{ code: string, detail: object }> }}
 */
export function computeRisk(context) {
  const story = (context && context.story) || {};
  const pastBugs = (context && context.pastBugs) || [];
  const flags = [];

  const vague = findVagueTerms(`${story.summary || ''}\n${story.text || ''}\n${story.acceptanceCriteria || ''}`);
  if (vague.length > 0) {
    flags.push({ code: RiskFlag.VAGUE_WORDS, detail: { words: vague } });
  }

  if (!String(story.acceptanceCriteria || '').trim()) {
    flags.push({ code: RiskFlag.MISSING_ACCEPTANCE_CRITERIA, detail: {} });
  }

  const relatedBugKeys = pastBugs.filter((bug) => sharesFunctionalArea(story, bug)).map((bug) => bug.key);
  if (relatedBugKeys.length > 0) {
    flags.push({ code: RiskFlag.PAST_BUGS_IN_COMPONENT, detail: { bugKeys: relatedBugKeys } });
  }

  // 0 flags = LOW, 1 flag = MEDIUM, 2 or more = HIGH.
  const level = flags.length === 0 ? RiskLevel.LOW : flags.length === 1 ? RiskLevel.MEDIUM : RiskLevel.HIGH;
  return { level, flags };
}
