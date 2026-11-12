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
