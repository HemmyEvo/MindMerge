/**
 * Resolvers: thin wrappers around the round service (design.md, "Resolvers").
 *
 * Every business rule lives in `services/roundService.js`. A resolver only:
 *   1. reads WHO is calling from the Forge invocation context,
 *   2. cleans the payload,
 *   3. calls the service,
 *   4. maps any thrown error to `{ error: { code, message } }`.
 *
 * Why identity comes from `req.context.accountId` and never the payload
 * (R-RE-4.12): the payload is typed by the browser, so anyone could put
 * another person's account ID in it. Forge fills `req.context` itself from
 * the signed invocation, so it cannot be forged by the caller.
 *
 * Permission modes: these resolvers do not call Jira directly. Reads of Jira
 * and Confluence happen inside the service (contextService) with `asUser()` so
 * Atlassian permissions apply. Round storage uses the app's own storage
 * (`asApp()` semantics), which is fine because every service method checks
 * the caller's role (PM / invited player) before touching a round.
 *
 * Speed (R-RE-6.1): no AI is called here. `startRound` and `closeRound` only
 * enqueue jobs through `@forge/events`.
 */
import Resolver from '@forge/resolver';
import { roundService, MAX_ANSWER_LENGTH } from '../services/roundService';
import { judgeService } from '../services/judgeService';
import { AppError, ErrorCodes } from '../lib/errors';
import { questionService } from '../services/questionService';
import { comparisonService } from '../services/comparisonService';
import { resolutionService } from '../services/resolutionService';
import { getRiskPreview as getRiskPreviewService } from '../services/riskPreview';
import { readinessService } from '../services/readinessService';
import { settingsService } from '../services/settingsService';
import { getAgreedExamples as getAgreedExamplesService, pickIssueKey } from '../services/agreedExamplesReader';
import { mcpConnectionService } from '../services/mcpConnectionService';
import { userDirectoryService } from '../services/userDirectoryService';
import { storySearchService } from '../services/storySearchService';
import { assertDevToolsEnabled, isDevToolsEnabled } from '../dev/devGate';
import { simulatedTeammates } from '../dev/simulatedTeammates';
import { getCallerAccountId, stripIdentityFields, toResolverError } from './identity';
import { guarded } from './guarded';
import { ISSUE_KEY_PATTERN } from './checkIssueKey';
import { assertCanViewIssue } from '../services/issueAccess';
import { createJiraClient } from '../services/jiraClient';
import { testCheckResolverDefinitions } from './testCheckResolvers';
import { bugCheckResolverDefinitions } from './bugCheckResolvers';

/**
 * Picks the mode for a call.
 *
 * Always 'LIVE'. Judge Mode now has its own resolvers, so the generic
 * resolvers must never create or read a JUDGE round, even if a caller sends
 * `mode: 'JUDGE'`. The services still accept JUDGE when judgeService calls
 * them directly. The function stays so the call sites do not change.
 */
// eslint-disable-next-line no-unused-vars
function resolveMode(input) {
  return 'LIVE';
}

/**
 * Picks the issue key. Inside the Jira issue panel Forge supplies the issue
 * in `req.context.extension.issue.key`; that is trusted over the payload so
 * the panel cannot be pointed at a different issue by editing the request.
 * The payload value is only a fallback (e.g. for tests or other surfaces).
 */
function resolveIssueKey(req, input) {
  const fromContext = req && req.context && req.context.extension && req.context.extension.issue
    ? req.context.extension.issue.key
    : undefined;
  return fromContext || input.issueKey;
}

/** PM starts (or re-opens the existing) round for the current issue. */
export const startRound = guarded(({ req, accountId, input }) =>
  roundService.startRound({
    issueKey: resolveIssueKey(req, input),
    mode: resolveMode(input),
    accountId,
    // cloudId is used by the Teamwork Graph lookup in the context service.
    cloudId: req.context.cloudId,
  })
);

/**
 * Risk preview for the "no round yet" screen. Read-only, no AI, returns only
 * { risk, warnings? } (see services/riskPreview.js).
 */
export const getRiskPreview = guarded(({ req, input }) =>
  getRiskPreviewService({
    issueKey: resolveIssueKey(req, input),
    mode: resolveMode(input),
    cloudId: req.context.cloudId,
  })
);

/**
 * Start page summary of a story's round (global-page-improvements D5).
 * Order: validate the key pattern, prove the caller can read the issue with
 * asUser() (NOT_FOUND hides private issues), then ask the service. The caller
 * comes from the signed context only. Returns { phase, status, isMember }.
 */
export const getStoryRoundSummary = guarded(async ({ accountId, input }) => {
  const issueKey = input.issueKey;
  if (typeof issueKey !== 'string' || !ISSUE_KEY_PATTERN.test(issueKey)) {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'A valid issue key is required.');
  }
  await assertCanViewIssue(issueKey, createJiraClient());
  return roundService.getStoryRoundSummary({ issueKey, accountId });
});

/**
 * Has the CALLER connected an AI agent to Symmetry MCP? (D6, R-8.7)
 * The account id comes only from the signed context, never the payload, so
 * nobody can probe another person's connection. Returns
 * { connected, firstCallAt, lastCallAt } and nothing else.
 */
export const getMcpStatus = guarded(({ accountId }) => mcpConnectionService.getStatus({ accountId }));

/**
 * Invite form: which of these people have connected an AI agent? PM of the
 * round only; returns true/false per account id. The caller comes from the
 * signed context, never the payload.
 */
export const getAgentConnections = guarded(({ accountId, input }) =>
  mcpConnectionService.getConnectionsForRound({
    accountId,
    roundId: input && input.roundId,
    accountIds: input && input.accountIds,
  })
);

export const setConnectedAgents = guarded(({ accountId, input }) =>
  mcpConnectionService.setConnectedAgents({
    accountId,
    agents: input && input.agents,
  })
);

/** PM invites players (R-RE-4.4). Only the PM check happens in the service. */
export const invitePlayers = guarded(({ accountId, input }) =>
  roundService.invitePlayers({
    roundId: input.roundId,
    accountId,
    invitees: input.invitees,
  })
);

/** Any invited player (or the PM) loads the round. Answers are redacted by the service. */
export const getRoundState = guarded(async ({ req, accountId, input }) => {
  const state = await roundService.getRoundState({
    roundId: input.roundId,
    issueKey: resolveIssueKey(req, input),
    mode: resolveMode(input),
    accountId,
  });
  return withDevFlags(state, req.context);
});

/**
 * Adds the dev-tools flags to a getRoundState result (R-RE-7.2, 7.5, 7.13).
 *
 * Why here and not in the service: the service must never import src/dev, so
 * the gate check lives in the resolver layer. `devTools` is true only when
 * the gate passes AND the viewer is the PM AND the round is LIVE. The flags
 * carry no answer data. `hasSimulatedPlayers` reads the `simulated` flag the
 * service already puts on each player.
 */
function withDevFlags(state, context) {
  const round = state && state.round;
  if (!round) return { ...state, devTools: false, hasSimulatedPlayers: false };
  const players = Array.isArray(state.players) ? state.players : [];
  return {
    ...state,
    devTools: isDevToolsEnabled(context) && state.isPm === true && round.mode === 'LIVE',
    hasSimulatedPlayers: players.some((p) => p && p.simulated === true),
  };
}

/**
 * Full-page view fallback list (R-CE-2.7): the caller's own rounds in this
 * project, as summaries only. The project comes from the signed context on a
 * project page; the payload value is only a fallback hint. Membership is
 * checked per round in the service, so the hint grants nothing.
 */
export const listMyRounds = guarded(({ req, accountId, input }) => {
  const ext = req && req.context && req.context.extension;
  const fromContext = ext && ext.project ? ext.project.key : undefined;
  return roundService.listMyRounds({ projectKey: fromContext || input.projectKey, accountId });
});

/**
 * Global page Home list (global-page-ui, D1): the caller's own LIVE rounds
 * across all projects, as summaries only. The caller comes from the signed
 * context; membership is checked per round inside the service.
 */
export const listAllMyRounds = guarded(({ accountId }) =>
  roundService.listAllMyRounds({ accountId })
);

/**
 * Global page invite form (global-page-ui, D2): look up users by name.
 * Jira is called with asUser() inside the service, so Jira decides who the
 * caller may see. Only { query } is passed on.
 */
export const searchUsers = guarded(({ input }) =>
  userDirectoryService.searchUsers({ query: input.query })
);

/** Global page (D2): show display names for account IDs. Only { accountIds } is passed on. */
export const getUsers = guarded(({ input }) =>
  userDirectoryService.getUsers({ accountIds: input.accountIds })
);

/**
 * Global page Start screen (global-page-ui, R-GP-22): search stories to start
 * a round on. Jira is read with asUser() inside the service, so the caller
 * sees only issues they may read. Only { text, projectKey, cursor } is passed
 * on; the service returns only { stories, nextPageToken }. No AI is called.
 */
export const searchStories = guarded(async ({ input }) => {
  const { stories, nextPageToken } = await storySearchService.searchStories({
    text: input.text,
    projectKey: input.projectKey,
    cursor: input.cursor,
    // Validated in the service (STORY or BUG, else INVALID_INPUT) before Jira is called.
    issueType: input.issueType,
  });
  return { stories, nextPageToken };
});

/** An invited player saves or overwrites their private answer. */
export const submitAnswer = guarded(({ accountId, input }) =>
  roundService.submitAnswer({
    roundId: input.roundId,
    questionId: input.questionId,
    text: input.text,
    playerRole: input.playerRole,
    accountId,
  })
);

/** PM closes the answering phase early. */
export const closeRound = guarded(({ accountId, input }) =>
  roundService.closeRound({ roundId: input.roundId, accountId })
);

/** Sends a test notification email to the PM for the round's issue. */
export const sendTestEmail = guarded(({ accountId, input }) =>
  roundService.sendTestEmail({ roundId: input.roundId, accountId })
);

/**
 * PM question review (R-QW-3.2). The PM + DRAFT check lives in questionService,
 * identity comes from req.context only. No AI is called here.
 */
export const updateQuestion = guarded(({ accountId, input }) =>
  questionService.updateQuestion({
    roundId: input.roundId,
    questionId: input.questionId,
    text: input.text,
    ...(input.options !== undefined ? { options: input.options } : {}),
    accountId,
  })
);

export const addQuestion = guarded(({ accountId, input }) =>
  questionService.addQuestion({
    roundId: input.roundId,
    text: input.text,
    why_asked: input.why_asked,
    ...(input.options !== undefined ? { options: input.options } : {}),
    accountId,
  })
);

export const removeQuestion = guarded(({ accountId, input }) =>
  questionService.removeQuestion({ roundId: input.roundId, questionId: input.questionId, accountId })
);

/** PM re-queues a stuck answer comparison of a CLOSED round. Only enqueues. */
export const retryComparison = guarded(({ accountId, input }) =>
  roundService.retryComparison({ roundId: input.roundId, accountId })
);

/** PM confirms Continue anyway or Restart on a round whose Jira story changed (Task 3.3). */
export const confirmStaleRound = guarded(({ accountId, input }) =>
  roundService.confirmStaleRound({
    roundId: input.roundId,
    decision: input.decision,
    accountId,
  })
);

/** PM asks for a new question set (max 3). Only enqueues; no AI here (R-QW-3.4). */
export const regenerateQuestions = guarded(({ accountId, input }) =>
  questionService.regenerateQuestions({ roundId: input.roundId, accountId })
);

/**
 * PM approves the questions: validates, sets the timer and opens the round
 * (R-QW-3.8). Validation problems come back as error.details (a list).
 */
export const approveQuestions = guarded(({ accountId, input }) =>
  questionService.approveQuestions({
    roundId: input.roundId,
    timeLimitMinutes: input.timeLimitMinutes,
    accountId,
  })
);

/**
 * Human override of an AI verdict (R-CE-3). Role, status and audit rules live
 * in comparisonService; identity comes from req.context only.
 */
export const overrideVerdict = guarded(({ accountId, input }) =>
  comparisonService.overrideVerdict({
    roundId: input.roundId,
    questionId: input.questionId,
    verdict: input.verdict,
    accountId,
  })
);

/**
 * PM starts resolution: REVEALED -> RESOLVING (R-CE-4.1). The PM-only rule
 * (R-CE-4.7) lives in resolutionService; identity comes from req.context only.
 */
export const startResolution = guarded(({ accountId, input }) =>
  resolutionService.startResolution({ roundId: input.roundId, accountId })
);

/**
 * PM saves one decision per question and queues example drafting
 * (R-CE-4.2, R-CE-4.3). PM-only (R-CE-4.7); identity from req.context only.
 */
export const saveDecisions = guarded(({ accountId, input }) =>
  resolutionService.saveDecisions({ roundId: input.roundId, accountId, decisions: input.decisions })
);

/**
 * PM edits, adds or deletes a drafted example (R-CE-4.6). PM-only (R-CE-4.7);
 * identity from req.context only. Examples are addressed by their CURRENT id.
 */
export const updateExample = guarded(({ accountId, input }) =>
  resolutionService.updateExample({
    roundId: input.roundId,
    exampleId: input.exampleId,
    given: input.given,
    when: input.when,
    then: input.then,
    accountId,
  })
);

export const addExample = guarded(({ accountId, input }) =>
  resolutionService.addExample({
    roundId: input.roundId,
    questionId: input.questionId,
    given: input.given,
    when: input.when,
    then: input.then,
    accountId,
  })
);

export const removeExample = guarded(({ accountId, input }) =>
  resolutionService.removeExample({ roundId: input.roundId, exampleId: input.exampleId, accountId })
);

/**
 * PM approves the examples and they are written to Jira (R-CE-5.2). PM-only;
 * the approver is the caller from req.context, never a payload field.
 * Runs in the user's context, which jiraWriter needs for its asUser() checks.
 */
export const approveExamples = guarded(({ accountId, input }) =>
  resolutionService.approveExamples({ roundId: input.roundId, accountId })
);

/**
 * Read-only agreed examples from the issue property (R-CE-6.1, R-CE-6.2).
 * Read with asUser() inside the reader, so Jira enforces the caller's right to
 * see the issue; no round membership is needed (see agreedExamplesReader.js).
 * The issue key comes from the signed context; the payload key is only a
 * validated fallback for the project page. Never reads app storage.
 */
export const getAgreedExamples = guarded(({ req, input }) => {
  const ext = req && req.context && req.context.extension;
  const contextKey = ext && ext.issue ? ext.issue.key : undefined;
  return getAgreedExamplesService({ issueKey: pickIssueKey(contextKey, input.issueKey) });
});

/**
 * DEV-ONLY resolvers (R-RE-7). Each one checks the dev gate FIRST, before
 * identity or payload handling, and fails with a generic FORBIDDEN so the
 * tool's existence is not revealed. The round id is looked up on the server
 * from the issue's active LIVE round; a payload `roundId` is never used.
 * These must never be imported by src/symmetry-mcp-tools.js (R-RE-7.12).
 */
function guardedDev(run) {
  return async (req) => {
    try {
      assertDevToolsEnabled(req && req.context);
      const accountId = getCallerAccountId(req);
      const input = stripIdentityFields(req && req.payload);
      const issueKey = req.context.extension && req.context.extension.issue ? req.context.extension.issue.key : undefined;
      const roundId = await simulatedTeammates.resolveActiveLiveRoundId(issueKey);
      return await run({ accountId, input, roundId });
    } catch (error) {
      return toResolverError(error);
    }
  };
}

/** Dev: PM adds simulated DEV / QA / AI players. */
export const devAddSimulatedPlayers = guardedDev(({ accountId, input, roundId }) =>
  simulatedTeammates.addSimulatedPlayers({ roundId, accountId, roles: input.roles })
);

/** Dev: PM fills all missing simulated answers. Returns counts only. */
export const devSimulateAnswers = guardedDev(({ accountId, roundId }) =>
  simulatedTeammates.simulateAnswers({ roundId, accountId })
);

/** Dev: PM writes one answer as the simulated player of a role. Returns counts only. */
export const devAnswerAs = guardedDev(({ accountId, input, roundId }) =>
  simulatedTeammates.answerAs({
    roundId,
    accountId,
    role: input.role,
    questionId: input.questionId,
    text: input.text,
  })
);

// ---------------------------------------------------------------------------
// Judge Mode resolvers (judge-mode task 4.1).
//
// Why separate resolvers: the generic ones above are pinned to LIVE rounds
// when they look a round up by issue key. The sandbox round is found by the
// viewer's account instead, so judgeService owns that lookup. Resolution
// actions (startResolution, saveDecisions, approveExamples, ...) work on a
// Judge round by roundId and need no Judge twin.
// ---------------------------------------------------------------------------

/** Most answers one submit may carry (the sandbox round has 4 questions). */
const MAX_JUDGE_ANSWERS = 10;
/** Upper bound for ids coming from the browser, so junk cannot be huge. */
const MAX_JUDGE_ID_LENGTH = 200;

/** Returns `value` when it is a non-empty string within the id limit, else throws. */
function requireJudgeId(value, label) {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_JUDGE_ID_LENGTH) {
    throw new AppError(ErrorCodes.INVALID_INPUT, `${label} is required.`);
  }
  return value;
}

/**
 * Cleans the browser-supplied answers (trust boundary). Only the three known
 * fields are copied, so nothing else reaches the service. Whether a pick key
 * exists, or exactly one of pickKey/text is set, is judged by judgeService.
 */
function cleanJudgeAnswers(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_JUDGE_ANSWERS) {
    throw new AppError(ErrorCodes.INVALID_INPUT, `Send between 1 and ${MAX_JUDGE_ANSWERS} answers.`);
  }
  return raw.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Each answer must be an object.');
    }
    const clean = { questionId: requireJudgeId(item.questionId, 'questionId') };
    if (item.pickKey !== undefined && item.pickKey !== null) {
      clean.pickKey = requireJudgeId(item.pickKey, 'pickKey');
    }
    if (item.text !== undefined && item.text !== null) {
      if (typeof item.text !== 'string' || item.text.length > MAX_ANSWER_LENGTH) {
        throw new AppError(ErrorCodes.INVALID_INPUT, `Answer text must be a string of at most ${MAX_ANSWER_LENGTH} characters.`);
      }
      clean.text = item.text;
    }
    return clean;
  });
}

/** Viewer starts (or re-opens) their own sandbox round. No issue is involved. */
export const startJudgeRound = guarded(
  ({ accountId }) => judgeService.startJudgeRound({ accountId }),
  'Judge Mode start'
);

/** Viewer loads their sandbox round. The service redacts answers until REVEALED. */
export const getJudgeRoundState = guarded(({ accountId }) =>
  judgeService.getJudgeRoundState({ accountId })
);

/** Viewer submits all answers (quick picks or free text) in one call. */
export const submitJudgeAnswers = guarded(({ accountId, input }) =>
  judgeService.submitJudgeAnswers({
    roundId: requireJudgeId(input.roundId, 'roundId'),
    accountId,
    answers: cleanJudgeAnswers(input.answers),
  }),
  'Judge Mode submit answers'
);

/** Viewer throws away their sandbox round and starts fresh. */
export const resetJudgeRound = guarded(({ accountId }) =>
  judgeService.resetJudgeRound({ accountId })
);

const resolver = new Resolver();

// Placeholder from the template. The current UI still calls it; it is
// removed when the panel is rewritten (task 6).
resolver.define('getText', (req) => {
  console.log(req);
  return 'Hello, world!';
});

resolver.define('startRound', startRound);
export const listRiskyStories = guarded(({ accountId, input }) =>
  readinessService.listRiskyStories({
    projectKey: input && input.projectKey,
    pageToken: input && input.pageToken,
    limit: input && input.limit,
    accountId,
  })
);

export const skipRound = guarded(({ accountId, input }) =>
  readinessService.skipRound({ issueKey: input && input.issueKey, reason: input && input.reason, accountId })
);

export const unskipRound = guarded(({ accountId, input }) =>
  readinessService.unskipRound({ issueKey: input && input.issueKey, accountId })
);

export const dismissAiSuggestion = guarded(({ accountId, input }) =>
  readinessService.dismissAiSuggestion({
    issueKey: input && input.issueKey,
    index: input && input.index,
    accountId,
  })
);

export const getSettings = guarded(({ accountId }) =>
  settingsService.getSettings({ accountId })
);

export const updateSettings = guarded(({ accountId, input }) =>
  settingsService.updateSettings({ accountId, patch: input })
);

export const resetAllLiveRounds = guarded(({ accountId, input }) =>
  settingsService.resetAllLiveRounds({
    accountId,
    confirmation: input && input.confirmation,
  })
);

resolver.define('getRiskPreview', getRiskPreview);
resolver.define('listRiskyStories', listRiskyStories);
resolver.define('skipRound', skipRound);
resolver.define('unskipRound', unskipRound);
resolver.define('dismissAiSuggestion', dismissAiSuggestion);
resolver.define('getSettings', getSettings);
resolver.define('updateSettings', updateSettings);
resolver.define('resetAllLiveRounds', resetAllLiveRounds);
resolver.define('getStoryRoundSummary', getStoryRoundSummary);
resolver.define('getMcpStatus', getMcpStatus);
resolver.define('setConnectedAgents', setConnectedAgents);
resolver.define('getAgentConnections', getAgentConnections);
resolver.define('invitePlayers', invitePlayers);
resolver.define('sendTestEmail', sendTestEmail);
resolver.define('getRoundState', getRoundState);
resolver.define('listMyRounds', listMyRounds);
resolver.define('listAllMyRounds', listAllMyRounds);
resolver.define('searchUsers', searchUsers);
resolver.define('getUsers', getUsers);
resolver.define('searchStories', searchStories);
resolver.define('submitAnswer', submitAnswer);
resolver.define('closeRound', closeRound);
resolver.define('retryComparison', retryComparison);
resolver.define('confirmStaleRound', confirmStaleRound);
resolver.define('updateQuestion', updateQuestion);
resolver.define('addQuestion', addQuestion);
resolver.define('removeQuestion', removeQuestion);
resolver.define('regenerateQuestions', regenerateQuestions);
resolver.define('approveQuestions', approveQuestions);
resolver.define('overrideVerdict', overrideVerdict);
resolver.define('startResolution', startResolution);
resolver.define('saveDecisions', saveDecisions);
resolver.define('updateExample', updateExample);
resolver.define('addExample', addExample);
resolver.define('removeExample', removeExample);
resolver.define('approveExamples', approveExamples);
resolver.define('getAgreedExamples', getAgreedExamples);
resolver.define('startJudgeRound', startJudgeRound);
resolver.define('getJudgeRoundState', getJudgeRoundState);
resolver.define('submitJudgeAnswers', submitJudgeAnswers);
resolver.define('resetJudgeRound', resetJudgeRound);
// Test check resolvers (test-and-bug-check task 4.3).
Object.entries(testCheckResolverDefinitions).forEach(([name, fn]) => resolver.define(name, fn));
// Bug check resolvers (test-and-bug-check task 5.4).
Object.entries(bugCheckResolverDefinitions).forEach(([name, fn]) => resolver.define(name, fn));
resolver.define('devAddSimulatedPlayers', devAddSimulatedPlayers);
resolver.define('devSimulateAnswers', devSimulateAnswers);
resolver.define('devAnswerAs', devAnswerAs);

export const handler = resolver.getDefinitions();
