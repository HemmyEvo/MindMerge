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

// MindMerge 8-rule risk scoring (System Design v2, section 4 & 8).
// Score >= 6 suggests a round; max possible score is 18.
export const RISK_THRESHOLD = 6;
export const MAX_RISK_SCORE = 18;
const THIN_AC_WORD_LIMIT = 20;

const MONEY_SECURITY_TERMS = [
  'pay', 'payment', 'charge', 'discount', 'login', 'password', 'delete',
  'checkout', 'refund', 'card', 'billing', 'invoice', 'personal data', 'pii', 'security',
];

const UNHAPPY_PATH_TERMS = [
  'fail', 'failed', 'failure', 'retry', 'cancel', 'refund', 'expire', 'expired', 'timeout',
];

const EXTERNAL_SYSTEM_TERMS = [
  'bank', 'api', 'email provider', 'third-party', 'third party', 'webhook', 'gateway',
];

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

/** Returns every term from `list` found in `text` (whole-word, case-insensitive). */
function findTerms(text, list) {
  const haystack = String(text || '').toLowerCase();
  return list.filter((term) => {
    // Word boundaries stop "fast" from matching "breakfast"; "etc" also
    // matches "etc." because the dot is outside the word.
    const pattern = new RegExp(`(^|[^a-z0-9-])${escapeRegExp(term)}($|[^a-z0-9-])`, 'i');
    return pattern.test(haystack);
  });
}

/** Returns the vague terms found in `text`, in list order, without duplicates. */
export function findVagueTerms(text) {
  return findTerms(text, VAGUE_TERMS);
}

/** Counts words in a string for the thin-acceptance-criteria rule (< 20 words). */
function wordCount(text) {
  const trimmed = String(text || '').trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** True when the story carries an unanswered question in its comments. */
function hasUnansweredComment(story) {
  if (story.hasUnansweredComment === true) return true;
  const comments = Array.isArray(story.comments) ? story.comments : [];
  if (comments.length === 0) return false;
  const last = comments[comments.length - 1];
  const body = typeof last === 'string' ? last : (last && last.body) || '';
  return body.trim().endsWith('?');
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
 * @param {object} [options] Optional settings overrides ({ threshold, enabledSignals, suggestOnRiskyStories }).
 * @returns {{ level: string, flags: Array<{ code: string, detail: object }> }}
 */
export function computeRisk(context, options = {}) {
  const story = (context && context.story) || {};
  const pastBugs = (context && context.pastBugs) || [];
  const enabledSignals = options && options.enabledSignals ? options.enabledSignals : null;
  const isSignalOn = (code) => !enabledSignals || enabledSignals[code] !== false;
  const threshold = Number.isInteger(options && options.threshold) ? options.threshold : RISK_THRESHOLD;
  const suggestOnRisky = !options || options.suggestOnRiskyStories !== false;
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

  // 0 flags = LOW, 1 flag = MEDIUM, 2 or more = HIGH (kept for existing callers).
  const level = flags.length === 0 ? RiskLevel.LOW : flags.length === 1 ? RiskLevel.MEDIUM : RiskLevel.HIGH;

  // 8-rule weighted risk score (threshold 6, max 18).
  const fullText = `${story.summary || ''}\n${story.text || ''}\n${story.acceptanceCriteria || ''}`;
  const reasons = [];

  if (isSignalOn('PAST_BUGS') && relatedBugKeys.length > 0) {
    reasons.push({
      code: 'PAST_BUGS',
      label: 'Linked to past bugs',
      points: 3,
      detail: { bugKeys: relatedBugKeys },
    });
  }

  const acWords = wordCount(story.acceptanceCriteria);
  if (isSignalOn('THIN_OR_MISSING_AC') && acWords < THIN_AC_WORD_LIMIT) {
    reasons.push({
      code: 'THIN_OR_MISSING_AC',
      label: acWords === 0 ? 'No acceptance criteria' : 'Thin acceptance criteria',
      points: 3,
      detail: { wordCount: acWords },
    });
  }

  const moneyTerms = isSignalOn('MONEY_SECURITY_PII') ? findTerms(fullText, MONEY_SECURITY_TERMS) : [];
  if (moneyTerms.length > 0) {
    reasons.push({
      code: 'MONEY_SECURITY_PII',
      label: 'Money, security or personal data',
      points: 3,
      detail: { terms: moneyTerms },
    });
  }

  const unhappyTerms = isSignalOn('UNHAPPY_PATH') ? findTerms(fullText, UNHAPPY_PATH_TERMS) : [];
  if (unhappyTerms.length > 0) {
    reasons.push({
      code: 'UNHAPPY_PATH',
      label: 'Unhappy path with no detail',
      points: 2,
      detail: { terms: unhappyTerms },
    });
  }

  if (isSignalOn('VAGUE_WORDS') && vague.length > 0) {
    reasons.push({
      code: 'VAGUE_WORDS',
      label: 'Vague words',
      points: 2,
      detail: { words: vague },
    });
  }

  const systemTerms = isSignalOn('EXTERNAL_SYSTEM') ? findTerms(fullText, EXTERNAL_SYSTEM_TERMS) : [];
  if (systemTerms.length > 0) {
    reasons.push({
      code: 'EXTERNAL_SYSTEM',
      label: 'Another system involved',
      points: 2,
      detail: { terms: systemTerms },
    });
  }

  if (isSignalOn('UNANSWERED_COMMENT') && hasUnansweredComment(story)) {
    reasons.push({
      code: 'UNANSWERED_COMMENT',
      label: 'Unanswered question in comments',
      points: 2,
      detail: {},
    });
  }

  if (isSignalOn('AI_ASSIGNEE') && story.assignedToAi === true) {
    reasons.push({
      code: 'AI_ASSIGNEE',
      label: 'Assigned to an AI coding agent',
      points: 1,
      detail: {},
    });
  }

  const score = Math.min(
    MAX_RISK_SCORE,
    reasons.reduce((sum, r) => sum + r.points, 0),
  );

  return {
    level,
    flags,
    score,
    threshold,
    needsRound: suggestOnRisky && score >= threshold,
    reasons,
  };
}
