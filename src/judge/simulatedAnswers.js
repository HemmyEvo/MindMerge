/**
 * Simulated teammates for Judge Mode (R-JM-2.1, R-JM-2.2).
 *
 * A Judge round has the viewer plus three scripted teammates (PM, DEV, QA).
 * Their answers are fixed text, so a round never needs a real teammate or an
 * AI call to answer. The scripts are chosen so the fixture verdicts differ:
 *   q1 AGREED    all three reject the expired code
 *   q2 DIFFERENT PM replaces, DEV stacks, QA blocks
 *   q3 UNCLEAR   vague or unsure answers
 *   q4 the team agrees on "exclude sale items" (the viewer's pick decides
 *      whether the round ends AGREED or DIFFERENT)
 *
 * This file does not import src/dev/ (see noDevInAdapters.test.js). The row
 * shape mirrors the simulated rows the dev tools and roundService store.
 */

import { playerId } from '../storage/keys.js';

/** Roles of the simulated teammates, in display order. */
export const SIMULATED_ROLES = Object.freeze(['PM', 'DEV', 'QA']);

/** Static description of each simulated teammate. */
export const SIMULATED_PLAYERS = Object.freeze([
  Object.freeze({ role: 'PM', accountId: 'sim:PM', displayLabel: 'Sim PM' }),
  Object.freeze({ role: 'DEV', accountId: 'sim:DEV', displayLabel: 'Sim Dev' }),
  Object.freeze({ role: 'QA', accountId: 'sim:QA', displayLabel: 'Sim QA' }),
]);

/** Scripted answer text, by question id and then role. */
export const SIMULATED_ANSWERS = Object.freeze({
  q1: Object.freeze({
    PM: 'The code is rejected and the order total does not change. The shopper sees that the code has expired.',
    DEV: 'An expired code is rejected. No discount is applied and the shopper sees an expiry message.',
    QA: 'The expired code is rejected, the total stays the same, and the shopper is told the code has expired.',
  }),
  q2: Object.freeze({
    PM: 'The second code replaces the first one. Only one code is active on an order at a time.',
    DEV: 'Both codes apply and the discounts add up on the same order.',
    QA: 'The second code is blocked. The first code stays and the shopper is told only one code is allowed.',
  }),
  q3: Object.freeze({
    PM: 'Probably the code should go away, but I am not sure. It depends on the rule we choose.',
    DEV: 'Not sure. The story does not say, so I would need a decision before building it.',
    QA: 'Unclear. I cannot write a test for this until someone defines what should happen.',
  }),
  q4: Object.freeze({
    PM: 'The code does not apply to sale items. Only full-price items in the cart get the discount.',
    DEV: 'Sale items are excluded from the code. Only full-price items are discounted.',
    QA: 'The discount code excludes sale items, and only full-price items get the discount.',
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
