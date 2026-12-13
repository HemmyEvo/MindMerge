/**
 * Scripted questions for MindMerge Challenge (SUB-77).
 *
 * All 5 challenge questions, options, and "Why we ask" lines live in this
 * single data file so wording can change without touching UI or service logic.
 */

import { SAMPLE_SOURCE_REFS } from './sampleStory.js';

const { SUP_882, BUG_640, CONF_PRIVACY, BUG_655, SUP_910 } = SAMPLE_SOURCE_REFS;

export const SCRIPTED_QUESTIONS = Object.freeze([
  {
    id: 'q1',
    position: 1,
    text: 'A customer cancels an annual plan halfway through the year. What happens to their access and money?',
    why_asked: 'Refund complaints from annual subscribers (SUP-882).',
    source_refs: [SUP_882],
    picks: [
      {
        pickKey: 'keep-no-refund',
        label: 'Keep access until the paid year ends. No refund.',
        answerText: 'Keep access until the paid year ends. No refund.',
      },
      {
        pickKey: 'stop-refund-unused',
        label: 'Stop access now and refund the unused months.',
        answerText: 'Stop access now and refund the unused months.',
      },
      {
        pickKey: 'stop-no-refund',
        label: 'Stop access now. No refund.',
        answerText: 'Stop access now. No refund.',
      },
      {
        pickKey: 'customer-choice',
        label: 'Let the customer choose: keep access or get a part refund.',
        answerText: 'Let the customer choose: keep access or get a part refund.',
      },
    ],
  },
  {
    id: 'q2',
    position: 2,
    text: 'A customer cancels while their automatic renewal payment is still going through. What happens?',
    why_asked: 'Customer charged after cancelling during renewal (BUG-640).',
    source_refs: [BUG_640],
    picks: [
      {
        pickKey: 'stop-renewal',
        label: 'Stop the renewal payment if it can still be stopped.',
        answerText: 'Stop the renewal payment if it can still be stopped.',
      },
      {
        pickKey: 'finish-then-refund',
        label: 'Let the payment finish, then refund it.',
        answerText: 'Let the payment finish, then refund it.',
      },
      {
        pickKey: 'cancel-next-cycle',
        label: 'Let the renewal finish and cancel from the next billing cycle.',
        answerText: 'Let the renewal finish and cancel from the next billing cycle.',
      },
      {
        pickKey: 'show-pending',
        label: 'Show the cancellation as pending until the payment result is known.',
        answerText: 'Show the cancellation as pending until the payment result is known.',
      },
    ],
  },
  {
    id: 'q3',
    position: 3,
    text: "The subscription has ended. What happens to the customer's saved data?",
    why_asked: 'Privacy: data retention policy (Confluence).',
    source_refs: [CONF_PRIVACY],
    picks: [
      {
        pickKey: 'delete-now',
        label: 'Delete it straight away, except what the law says we must keep.',
        answerText: 'Delete it straight away, except what the law says we must keep.',
      },
      {
        pickKey: 'recovery-period',
        label: 'Keep it for a set recovery period, then delete it.',
        answerText: 'Keep it for a set recovery period, then delete it.',
      },
      {
        pickKey: 'read-only',
        label: 'Keep it and give read-only access.',
        answerText: 'Keep it and give read-only access.',
      },
      {
        pickKey: 'download-first',
        label: 'Let the customer download it before it is deleted.',
        answerText: 'Let the customer download it before it is deleted.',
      },
    ],
  },
  {
    id: 'q4',
    position: 4,
    text: 'A customer who cancelled changes their mind before the paid period ends. What happens when they reactivate?',
    why_asked: 'Reactivation created a second subscription (BUG-655).',
    source_refs: [BUG_655],
    picks: [
      {
        pickKey: 'restore-same',
        label: 'Restore the same subscription. No extra charge.',
        answerText: 'Restore the same subscription. No extra charge.',
      },
      {
        pickKey: 'new-subscription',
        label: 'Start a new subscription and a new billing cycle.',
        answerText: 'Start a new subscription and a new billing cycle.',
      },
      {
        pickKey: 'push-renewal',
        label: 'Restore it and push the next renewal date back.',
        answerText: 'Restore it and push the next renewal date back.',
      },
      {
        pickKey: 'after-period',
        label: 'Only allow it after the current period ends.',
        answerText: 'Only allow it after the current period ends.',
      },
    ],
  },
  {
    id: 'q5',
    position: 5,
    text: 'The owner of a family plan cancels. What happens to the other members?',
    why_asked: 'Family plan members lost access without warning (SUP-910).',
    source_refs: [SUP_910],
    picks: [
      {
        pickKey: 'stop-everyone',
        label: 'Stop access for everyone now.',
        answerText: 'Stop access for everyone now.',
      },
      {
        pickKey: 'keep-until-end',
        label: 'Everyone keeps access until the paid period ends.',
        answerText: 'Everyone keeps access until the paid period ends.',
      },
      {
        pickKey: 'take-over',
        label: 'Let another member take over the plan.',
        answerText: 'Let another member take over the plan.',
      },
      {
        pickKey: 'move-free',
        label: 'Move members to free individual accounts.',
        answerText: 'Move members to free individual accounts.',
      },
    ],
  },
]);

/**
 * Build the question rows stored for a Judge round. Same fields as the rows
 * questionGenerationConsumer saves, with origin 'JUDGE' and generation 1.
 * Ids are fixed (q1 to q5) because questions are stored per round.
 *
 * @param {string} roundId Unused today; kept so callers pass the round they build for.
 * @returns {Array<object>}
 */
export function buildJudgeQuestions(roundId) {
  void roundId;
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
