/**
 * Simulated teammates for MindMerge Challenge (SUB-77).
 *
 * A Judge round has the viewer plus four scripted teammates:
 * Sarah (PM), James (developer), Olivia (QA), and AI coding agent (AI).
 * Only Q4 agrees across the whole team ("The team agreed on only 1 of 5 questions.").
 */

import { playerId } from '../storage/keys.js';

/** Roles of the simulated teammates, in display order. */
export const SIMULATED_ROLES = Object.freeze(['PM', 'DEV', 'QA', 'AI']);

/** Static description of each simulated teammate. */
export const SIMULATED_PLAYERS = Object.freeze([
  Object.freeze({ role: 'PM', accountId: 'sim:PM', displayLabel: 'Sarah (PM)' }),
  Object.freeze({ role: 'DEV', accountId: 'sim:DEV', displayLabel: 'James (developer)' }),
  Object.freeze({ role: 'QA', accountId: 'sim:QA', displayLabel: 'Olivia (QA)' }),
  Object.freeze({ role: 'AI', accountId: 'sim:AI', displayLabel: 'AI coding agent' }),
]);

/** Scripted answer text, by question id and then role. */
export const SIMULATED_ANSWERS = Object.freeze({
  q1: Object.freeze({
    PM: 'Keep access until the paid year ends. No refund.',
    DEV: 'Stop access now. No refund.',
    QA: 'Keep access until the paid year ends. No refund.',
    AI: 'Stop access now and refund the unused months.',
  }),
  q2: Object.freeze({
    PM: 'Show the cancellation as pending until the payment result is known.',
    DEV: 'Let the payment finish, then refund it.',
    QA: 'Show the cancellation as pending until the payment result is known.',
    AI: 'Stop the renewal payment if it can still be stopped.',
  }),
  q3: Object.freeze({
    PM: 'Keep it for a set recovery period, then delete it.',
    DEV: 'Delete it straight away, except what the law says we must keep.',
    QA: 'Keep it for a set recovery period, then delete it.',
    AI: 'Let the customer download it before it is deleted.',
  }),
  q4: Object.freeze({
    PM: 'Restore the same subscription. No extra charge.',
    DEV: 'Restore the same subscription. No extra charge.',
    QA: 'Restore the same subscription. No extra charge.',
    AI: 'Restore the same subscription. No extra charge.',
  }),
  q5: Object.freeze({
    PM: 'Everyone keeps access until the paid period ends.',
    DEV: 'Stop access for everyone now.',
    QA: 'Let another member take over the plan.',
    AI: 'Everyone keeps access until the paid period ends.',
  }),
});

/**
 * Build the simulated player rows for a Judge round. Same fields roundService
 * stores. They are `done: true` because their answers are saved up front.
 *
 * @param {string} roundId
 * @returns {Array<object>}
 */
export function buildSimulatedPlayers(roundId) {
  return SIMULATED_PLAYERS.map((p) => ({
    id: playerId(roundId, p.accountId, p.role),
    accountId: p.accountId,
    role: p.role,
    displayLabel: p.displayLabel,
    done: true,
    simulated: true,
  }));
}
