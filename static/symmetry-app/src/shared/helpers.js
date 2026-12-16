/**
 * Shared helpers barrel.
 *
 * The Custom UI app reuses the pure logic that the UI Kit screens already
 * have in src/frontend/. Every file re-exported here imports nothing from
 * @forge/*, React, or server code, so Vite can bundle it and jest can test it.
 *
 * Why plain relative paths: aliases would need a matching jest
 * moduleNameMapper. Relative paths work in both Vite and jest.
 *
 * Why named re-exports and not `export *`: two files export the same name,
 * and `export *` would hide the clash. Names are listed on purpose.
 *
 * NOT re-exported (they import @forge/bridge): callResolver, useRoundState,
 * fullViewHelpers. The Custom UI app has its own api/client.js and hooks.
 *
 * Name clashes resolved with an alias:
 *   - sortQuestions: answerFormHelpers keeps the plain name; the copy from
 *     resolutionHelpers is exported as sortQuestionsForResolution.
 *   - questionCount: questionEditHelpers keeps the plain name (counts
 *     state.questions); the copy from approveExamplesHelpers (counts distinct
 *     questions that have examples) is exported as exampleQuestionCount.
 */

export { pickView, isViewerDone } from '../../../../src/frontend/pickView';

export {
  CLIENT_ERROR_CODES,
  isSafeMessage,
  isRetryable,
  toDisplayError,
} from '../../../../src/frontend/errorHelpers';

// FULL_VIEW_MODULE_KEY is left out: it names a UI Kit module, not needed here.
export {
  MAX_ANSWER_LENGTH,
  MIN_QUESTION_LENGTH,
  MAX_QUESTION_LENGTH,
  MAX_WHY_LENGTH,
  MAX_OPTION_LENGTH,
  MAX_OPTIONS,
  MIN_QUESTIONS,
  MAX_QUESTIONS,
  MAX_REGENERATIONS,
  TIME_LIMIT_OPTIONS_MINUTES,
  DEFAULT_TIME_LIMIT_MINUTES,
  MIN_TIME_LIMIT_MINUTES,
  MAX_TIME_LIMIT_MINUTES,
  MAX_PLAYERS,
  INVITE_ROLES,
  MAX_GIVEN_LENGTH,
  MAX_WHEN_LENGTH,
  MAX_THEN_LENGTH,
  MAX_EXAMPLES,
} from '../../../../src/frontend/constants';

export { initialRoundState, roundStateReducer } from '../../../../src/frontend/roundStateReducer';

export {
  sortQuestions,
  buildInitialTexts,
  validateAnswers,
  describeValidation,
  changedQuestionIds,
  buildSubmitPayload,
  formatRemaining,
  sourceRefLabel,
  CUSTOM_ANSWER_CHOICE,
  CUSTOM_ANSWER_LABEL,
  questionOptions,
  seededOptions,
  buildInitialChoices,
  buildInitialDrafts,
  selectAnswerChoice,
} from '../../../../src/frontend/answerFormHelpers';

export { approvalReasons } from '../../../../src/frontend/approveHelpers';

export {
  SANDBOX_NOTICE,
  SANDBOX_DETAIL,
  isJudgeRound,
  showApproveControl,
  approveDisabledReason,
  questionCount as exampleQuestionCount,
  summaryText,
  confirmationLines,
  lastSaveFailed,
} from '../../../../src/frontend/approveExamplesHelpers';

export {
  READ_ONLY_NOTE,
  isJudgeState,
  formatApprovalDate,
  buildRows,
  buildViewModel,
  needsFetch,
} from '../../../../src/frontend/agreedExamplesHelpers';

export {
  POLL_INTERVAL_MS,
  MAX_POLL_MS,
  shouldKeepPolling,
  retryAction,
} from '../../../../src/frontend/generatingHelpers';

export {
  roleLabel,
  INVITE_ROLE_OPTIONS,
  timeLimitLabel,
  TIME_LIMIT_OPTIONS,
  timeLimitOption,
  minutesFromOption,
  toMinutes,
  timeLimitFromEntry,
  describeDuration,
  accountIdFromPicker,
  roleFromOption,
  playerCount,
  inviteRule,
  summarizePlayers,
} from '../../../../src/frontend/playerInviteHelpers';

export {
  validateQuestionText,
  validateWhyAsked,
  validateOptions,
  questionCount,
  removeRule,
  addRule,
  regenerationsLeft,
  regenerateRule,
} from '../../../../src/frontend/questionEditHelpers';

export {
  ORIGIN_DISPLAY,
  originDisplay,
  toSourceTags,
  sortByPosition,
  shouldShowFallbackNotice,
  shouldShowReview,
} from '../../../../src/frontend/questionReviewHelpers';

export {
  CUSTOM_CHOICE,
  sortQuestions as sortQuestionsForResolution,
  answerOptions,
  initialForm,
  validateDecisions,
  validationMessage,
  buildDecisions,
  counterText,
  draftingMode,
  resolutionControls,
  originLabel,
  showTemplateNotice,
  examplesFor,
  EXAMPLE_LIMITS,
  validateExampleDraft,
  isExampleChanged,
  canAddExample,
  EMPTY_EXAMPLE,
} from '../../../../src/frontend/resolutionHelpers';

export { shouldShowResolve } from '../../../../src/frontend/resolveHelpers';

export {
  OVERRIDE_VERDICTS,
  verdictAppearance,
  verdictLabel,
  impactAppearance,
  impactLabel,
  OVERRIDE_OPTIONS,
  summaryItems,
  canOverrideInStatus,
  overrideControls,
  isOverridden,
  aiSaidText,
  answerAuthor,
  groupTitle,
} from '../../../../src/frontend/revealHelpers';

export { buildTestCheckStatusSummary } from '../../../../src/frontend/testCheckHelpers';

export {
  ISSUE_KEY_PATTERN,
  isValidIssueKey,
  issueKeyFromSearch,
  issueKeyFromLocation,
  pickIssueKey,
  pickRevealPageView,
  statusLabel,
} from '../../../../src/frontend/revealPageHelpers';

export {
  countDone,
  progressValue,
  RETRY_COMPARISON_AFTER_MS,
  canRetryComparison,
} from '../../../../src/frontend/waitingHelpers';
