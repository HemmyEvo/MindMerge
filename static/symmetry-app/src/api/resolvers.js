import { callResolver } from './client';
import { buildSubmitPayload } from '../shared/helpers';

/**
 * The only file in the Custom UI app that names backend resolvers.
 *
 * Every function builds its payload from explicit arguments, so nothing else
 * can slip in. The caller's identity is never sent: the server reads it from
 * the Forge invocation context. The only account IDs sent are the invitees in
 * `invitePlayers`, the lookup list in `getUsers`, and the people being invited
 * in `getAgentConnections` (PM-only on the server).
 *
 * Each call uses a string literal name so the static compliance test can
 * check it against the server's resolver.define(...) list.
 *
 * Every function returns `{ ok: true, result }` or `{ ok: false, error }`.
 */

// --- Rounds list and start --------------------------------------------------

/** Rounds the viewer takes part in (resolver added in task 4.5). */
export const listAllMyRounds = () => callResolver('listAllMyRounds', {});

export const getRoundState = (issueKey) => callResolver('getRoundState', { issueKey });

export const getRiskPreview = (issueKey) => callResolver('getRiskPreview', { issueKey });

export const getAgreedExamples = (issueKey) => callResolver('getAgreedExamples', { issueKey });

export const startRound = (issueKey) => callResolver('startRound', { issueKey });

// --- Setup (PM) -------------------------------------------------------------

/** @param {{ accountId: string, role: string }[]} invitees */
export const invitePlayers = (roundId, invitees) =>
  callResolver('invitePlayers', {
    roundId,
    invitees: (invitees || []).map((i) => ({ accountId: i.accountId, role: i.role })),
  });

export const respondToInvite = (roundId, decision) =>
  callResolver('respondToInvite', { roundId, decision });

export const updateQuestion = (roundId, questionId, text, options) => {
  const payload = { roundId, questionId, text };
  if (options !== undefined) payload.options = options;
  return callResolver('updateQuestion', payload);
};

/** `why_asked` and `options` are optional and left out when empty. */
export const addQuestion = (roundId, text, whyAsked, options) => {
  const payload = { roundId, text };
  if (whyAsked) payload.why_asked = whyAsked;
  if (Array.isArray(options) && options.length > 0) payload.options = options;
  return callResolver('addQuestion', payload);
};

export const removeQuestion = (roundId, questionId) =>
  callResolver('removeQuestion', { roundId, questionId });

export const regenerateQuestions = (roundId) => callResolver('regenerateQuestions', { roundId });

export const approveQuestions = (roundId, timeLimitMinutes) =>
  callResolver('approveQuestions', { roundId, timeLimitMinutes });

// --- Answering and reveal ---------------------------------------------------

/** @param {{ roundId, questionId, text, playerRole?, needsRole? }} args */
export const submitAnswer = (args) => callResolver('submitAnswer', buildSubmitPayload(args));

export const closeRound = (roundId) => callResolver('closeRound', { roundId });

export const retryComparison = (roundId) => callResolver('retryComparison', { roundId });

export const confirmStaleRound = (roundId, decision) =>
  callResolver('confirmStaleRound', { roundId, decision });

export const overrideVerdict = (roundId, questionId, verdict) =>
  callResolver('overrideVerdict', { roundId, questionId, verdict });

// --- Resolution (PM) --------------------------------------------------------

export const startResolution = (roundId) => callResolver('startResolution', { roundId });

/** @param {{ questionId: string, chosenAnswerId?: string, customText?: string }[]} decisions */
export const saveDecisions = (roundId, decisions) =>
  callResolver('saveDecisions', { roundId, decisions });

export const updateExample = (roundId, exampleId, { given, when, then }) =>
  callResolver('updateExample', { roundId, exampleId, given, when, then });

export const addExample = (roundId, questionId, { given, when, then }) =>
  callResolver('addExample', { roundId, questionId, given, when, then });

export const removeExample = (roundId, exampleId) =>
  callResolver('removeExample', { roundId, exampleId });

export const approveExamples = (roundId) => callResolver('approveExamples', { roundId });

// --- Story search (resolver added in task 12.15) ---------------------------

/**
 * Story picker. Sends only non-empty string fields. `issueType` is 'STORY' or
 * 'BUG'; the server defaults to STORY when it is left out.
 */
export const searchStories = ({ text, projectKey, cursor, issueType } = {}) => {
  const payload = {};
  if (typeof text === 'string' && text) payload.text = text;
  if (typeof projectKey === 'string' && projectKey) payload.projectKey = projectKey;
  if (typeof cursor === 'string' && cursor) payload.cursor = cursor;
  if (typeof issueType === 'string' && issueType) payload.issueType = issueType;
  return callResolver('searchStories', payload);
};

/** Round phase of one story for the viewer: { phase, status, isMember }. */
export const getStoryRoundSummary = (issueKey) => callResolver('getStoryRoundSummary', { issueKey });

// --- MCP connection status ----------------------------------------------------

/** No payload: the server reads the caller from the Forge context. */
export const getMcpStatus = () => callResolver('getMcpStatus', {});

/** PM only: { connections: { [accountId]: boolean } } for the invite form. */
export const getAgentConnections = (roundId, accountIds) =>
  callResolver('getAgentConnections', {
    roundId,
    accountIds: Array.isArray(accountIds) ? accountIds.slice(0, 26) : [],
  });

export const setConnectedAgents = (agents) =>
  callResolver('setConnectedAgents', { agents: Array.isArray(agents) ? agents : [] });

// --- Test Check (issueKey is sent because the global page has no issue context) ---

export const reportTests = (issueKey, tests) => callResolver('reportTests', { issueKey, tests });

/** `testCheckId` is optional; without it the server returns the latest check. */
export const getTestCheck = (issueKey, testCheckId) => {
  const payload = { issueKey };
  if (typeof testCheckId === 'string' && testCheckId) payload.testCheckId = testCheckId;
  return callResolver('getTestCheck', payload);
};

export const listTestChecks = (issueKey) => callResolver('listTestChecks', { issueKey });

export const overrideTestLabel = (issueKey, { testCheckId, targetType, targetId, label }) =>
  callResolver('overrideTestLabel', { issueKey, testCheckId, targetType, targetId, label });

// --- Bug Check (issueKey is the BUG key) -------------------------------------

export const startBugCheck = (issueKey) => callResolver('startBugCheck', { issueKey });

export const suggestStories = (issueKey) => callResolver('suggestStories', { issueKey });

export const linkStory = (issueKey, storyKey) => callResolver('linkStory', { issueKey, storyKey });

export const getBugCheck = (issueKey) => callResolver('getBugCheck', { issueKey });

export const submitReading = (issueKey, reading) =>
  callResolver('submitReading', { issueKey, reading });

export const overrideBugVerdict = (issueKey, verdict) =>
  callResolver('overrideBugVerdict', { issueKey, verdict });

// --- Judge Mode (sandbox: no issueKey and no mode are ever sent) --------------

export const getJudgeRoundState = () => callResolver('getJudgeRoundState', {});

export const startJudgeRound = () => callResolver('startJudgeRound', {});

/** @param {object[]} answers quick picks or free text, one per question */
export const submitJudgeAnswers = (roundId, answers) =>
  callResolver('submitJudgeAnswers', { roundId, answers });

export const resetJudgeRound = () => callResolver('resetJudgeRound', {});

export const resetAllLiveRounds = (confirmation) =>
  callResolver('resetAllLiveRounds', { confirmation });

// --- People lookup (resolvers added in task 4.5) ------------------------------

export const searchUsers = (query) => callResolver('searchUsers', { query });

/** @param {string[]} accountIds */
export const getUsers = (accountIds) => callResolver('getUsers', { accountIds });

// --- Readiness & Ranked Risky Stories (M8 & M9) -----------------------------

export const listRiskyStories = (projectOrOptions) => {
  if (typeof projectOrOptions === 'string') {
    return callResolver('listRiskyStories', projectOrOptions ? { projectKey: projectOrOptions } : {});
  }
  const opts = projectOrOptions || {};
  const payload = {};
  if (opts.projectKey) payload.projectKey = opts.projectKey;
  if (opts.pageToken) payload.pageToken = opts.pageToken;
  if (Number.isInteger(opts.limit) && opts.limit > 0) payload.limit = opts.limit;
  return callResolver('listRiskyStories', payload);
};

export const skipRound = (issueKey, reason) =>
  callResolver('skipRound', { issueKey, reason });

export const unskipRound = (issueKey) =>
  callResolver('unskipRound', { issueKey });

export const dismissAiSuggestion = (issueKey, index) =>
  callResolver('dismissAiSuggestion', { issueKey, index });

// --- Settings (backed by KVS + live Jira/MCP status) ------------------------

export const getSettings = () => callResolver('getSettings', {});

export const updateSettings = (patch) => callResolver('updateSettings', patch || {});
