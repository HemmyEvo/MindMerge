import { callResolver } from './client';
import { buildSubmitPayload } from '../shared/helpers';

/**
 * The only file in the Custom UI app that names backend resolvers.
 *
 * Every function builds its payload from explicit arguments, so nothing else
 * can slip in. The caller's identity is never sent: the server reads it from
 * the Forge invocation context. The only account IDs sent are the invitees in
 * `invitePlayers` and the lookup list in `getUsers`.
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

export const updateQuestion = (roundId, questionId, text) =>
  callResolver('updateQuestion', { roundId, questionId, text });

/** `why_asked` is optional and left out when empty (same as the UI Kit form). */
export const addQuestion = (roundId, text, whyAsked) => {
  const payload = { roundId, text };
  if (whyAsked) payload.why_asked = whyAsked;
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

/** Story picker on the Start screen. Sends only non-empty string fields. */
export const searchStories = ({ text, projectKey, cursor } = {}) => {
  const payload = {};
  if (typeof text === 'string' && text) payload.text = text;
  if (typeof projectKey === 'string' && projectKey) payload.projectKey = projectKey;
  if (typeof cursor === 'string' && cursor) payload.cursor = cursor;
  return callResolver('searchStories', payload);
};

// --- People lookup (resolvers added in task 4.5) ------------------------------

export const searchUsers = (query) => callResolver('searchUsers', { query });

/** @param {string[]} accountIds */
export const getUsers = (accountIds) => callResolver('getUsers', { accountIds });
