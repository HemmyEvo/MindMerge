/**
 * Scripted questions for Judge Mode (R-JM-1.3, R-JM-2.3).
 *
 * Judge rounds never call the AI question writer. They use these 4 fixed
 * questions about the sample story ("apply a discount code at checkout").
 * Each question offers 2 to 3 quick-picks. The viewer taps one instead of
 * typing, and `answerText` is stored as their answer.
 *
 * Source refs come from sampleStory.js, so they always exist in the sample
 * context and would pass the same grounding check as AI questions.
 */

import { SAMPLE_SOURCE_REFS } from './sampleStory.js';

const { STORY, BUG_DOUBLE_APPLY, BUG_EXPIRED } = SAMPLE_SOURCE_REFS;

export const SCRIPTED_QUESTIONS = Object.freeze([
  {
    id: 'q1',
    position: 1,
    text: 'What happens if a shopper applies a discount code that has already expired?',
    why_asked: 'The story does not say how expired codes are handled, and a past bug let one through.',
    source_refs: [STORY, BUG_EXPIRED],
    // The simulated team will AGREE here, whatever the viewer picks.
    picks: [
      {
        pickKey: 'reject',
        label: 'Reject the code',
        answerText:
          'The code is rejected and the order total stays the same. The shopper sees a message that the code has expired.',
      },
      {
        pickKey: 'reject-silent',
        label: 'Reject quietly',
        answerText: 'The code is not applied and no discount is given. The shopper can continue to pay.',
      },
    ],
  },
  {
    id: 'q2',
    position: 2,
    text: 'What happens if a shopper applies a second discount code to the same order?',
    why_asked: 'The acceptance criteria mention one code only. Stacking rules are not defined.',
    source_refs: [STORY, BUG_DOUBLE_APPLY],
    // The simulated team will be DIFFERENT here.
    picks: [
      {
        pickKey: 'replace',
        label: 'Replace the first code',
        answerText: 'The second code replaces the first one. Only one code is active on an order at a time.',
      },
      {
        pickKey: 'stack',
        label: 'Stack both codes',
        answerText: 'Both codes apply and the discounts add up on the same order.',
      },
      {
        pickKey: 'block',
        label: 'Block the second code',
        answerText:
          'The second code is blocked. The first code stays and the shopper is told only one code is allowed.',
      },
    ],
  },
  {
    id: 'q3',
    position: 3,
    text: 'What happens if a code is applied and the cart then drops below the minimum order value for that code?',
    why_asked: 'The story has no rule for changes to the cart after the code is applied.',
    source_refs: [STORY],
    // The simulated team will be UNCLEAR here.
    picks: [
      {
        pickKey: 'remove-code',
        label: 'Remove the code',
        answerText:
          'The code is removed automatically and the shopper is told the minimum order value is no longer met.',
      },
      {
        pickKey: 'block-checkout',
        label: 'Block checkout',
        answerText:
          'The code stays on the order, but the shopper cannot pay until they add items or remove the code.',
      },
      {
        pickKey: 'not-sure',
        label: 'Not sure',
        answerText: 'The story does not say. It needs a decision before we build it.',
      },
    ],
  },
  {
    id: 'q4',
    position: 4,
    text: 'What happens if a discount code is applied to items that are already on sale?',
    why_asked: 'It is not defined whether codes combine with sale prices.',
    source_refs: [STORY],
    // The verdict depends on the viewer's pick (agree with the team or differ).
    picks: [
      {
        pickKey: 'exclude-sale',
        label: 'Exclude sale items',
        answerText: 'The code does not apply to sale items. Only full-price items in the cart get the discount.',
      },
      {
        pickKey: 'stack-sale',
        label: 'Stack with sale price',
        answerText: 'The code applies on top of the sale price, so sale items get both discounts.',
      },
    ],
  },
]);

/**
 * Build the question rows stored for a Judge round. Same fields as the rows
 * questionGenerationConsumer saves, with origin 'JUDGE' and generation 1.
 * Ids are fixed (q1 to q4) because questions are stored per round.
 *
 * @param {string} roundId Unused today; kept so callers pass the round they build for.
 * @returns {Array<object>}
 */
// eslint-disable-next-line no-unused-vars
export function buildJudgeQuestions(roundId) {
  return SCRIPTED_QUESTIONS.map((q) => ({
    id: q.id,
    position: q.position,
    text: q.text,
    why_asked: q.why_asked,
    source_refs: [...q.source_refs],
    origin: 'JUDGE',
    generation: 1,
  }));
}
