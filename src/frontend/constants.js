/**
 * Small constants shared by frontend views.
 *
 * Why a separate file: the server limit lives in src/services/roundService.js,
 * which imports Forge backend modules. Importing it here would pull those
 * into the frontend bundle, so we mirror the number instead. Keep the two in
 * sync (the server remains the real enforcer).
 */

/** Longest answer, in characters, after trimming. Mirrors MAX_ANSWER_LENGTH on the server. */
export const MAX_ANSWER_LENGTH = 2000;

/**
 * Question review limits (task 4.2). Mirrored from the server for the same
 * reason as above (the server modules import Forge backend packages).
 * A jest test in questionEditHelpers.test.js compares them with the server
 * values so they cannot drift apart unnoticed.
 */
export const MIN_QUESTION_LENGTH = 10;
export const MAX_QUESTION_LENGTH = 300;
export const MAX_WHY_LENGTH = 300;
export const MIN_QUESTIONS = 1;
// A round can have 1 to 5 questions (mirrors src/ai/tasks/questionWriter.js).
export const MAX_QUESTIONS = 5;
export const MAX_OPTION_LENGTH = 200;
export const MAX_OPTIONS = 5;
export const MAX_REGENERATIONS = 3;

/**
 * Player invitation and time limit (task 4.4, R-QW-3.6, R-QW-3.7).
 * Mirrored from the server for the same reason as above. playerInviteHelpers.test.js
 * compares them with the server values (TIME_LIMIT_OPTIONS_MINUTES,
 * DEFAULT_TIME_LIMIT_MINUTES, MAX_PLAYERS) so they cannot drift apart.
 */
/** Allowed round time limits in minutes: 15 minutes, 1 hour, 24 hours. */
export const TIME_LIMIT_OPTIONS_MINUTES = [15, 60, 1440];
/** Allowed range for a time limit: 5 minutes to 30 days. */
export const MIN_TIME_LIMIT_MINUTES = 5;
export const MAX_TIME_LIMIT_MINUTES = 43200;

/** Default time limit: 24 hours. */
export const DEFAULT_TIME_LIMIT_MINUTES = 1440;
/** A round holds up to 26 players, the PM included (A to Z anonymization). */
export const MAX_PLAYERS = 26;
/** Roles the PM can pick when inviting. The PM player is created when the round starts. */
export const INVITE_ROLES = ['DEV', 'QA', 'AI'];

/**
 * Key of the jira:projectPage module that hosts the full-width reveal view.
 * Must match the `key` under `jira:projectPage` in manifest.yml
 * (fullViewHelpers.test.js reads the manifest to check this).
 */
export const FULL_VIEW_MODULE_KEY = 'symmetry-reveal-page';

/**
 * Example limits for the resolution editor (task 5.6, R-CE-4.6). Mirrored from
 * src/ai/tasks/exampleDrafter.js for the same reason as above.
 * resolutionHelpers.test.js compares them with the server values (and
 * MAX_ANSWER_LENGTH with roundService.js) so they cannot drift apart.
 */
export const MAX_GIVEN_LENGTH = 300;
export const MAX_WHEN_LENGTH = 300;
export const MAX_THEN_LENGTH = 500;
export const MAX_EXAMPLES = 15;
