/**
 * Static sample story for Judge Mode.
 *
 * Why a separate file: the sample context (sampleContext.js) and the scripted
 * questions (scriptedQuestions.js) must agree on the same story and source
 * references. Keeping the data here gives both one source of truth.
 *
 * Nothing in this file touches Jira, Confluence or any AI model.
 */

// Sandbox issue key. It is not a real Jira issue and is never written to.
export const JUDGE_ISSUE_KEY = 'JUDGE-SAMPLE';

// Deliberately thin: no rules for stacking, expiry, minimums or invalid codes.
export const SAMPLE_STORY_TEXT = 'As a shopper, I can apply a discount code at checkout.';
export const SAMPLE_ACCEPTANCE_CRITERIA = 'A valid discount code reduces the order total.';

export const SAMPLE_PAST_BUGS = [
  {
    key: 'JUDGE-BUG-1',
    summary: 'Discount code could be applied twice to the same order',
    status: 'Done',
    components: ['Checkout'],
    labels: ['discount'],
    source_ref: 'JUDGE-BUG-1',
  },
  {
    key: 'JUDGE-BUG-2',
    summary: 'Expired discount code was still accepted at checkout',
    status: 'Done',
    components: ['Checkout'],
    labels: ['discount'],
    source_ref: 'JUDGE-BUG-2',
  },
];

// Every source_ref the scripted questions may cite. Task 1.2 imports this.
export const SAMPLE_SOURCE_REFS = Object.freeze({
  STORY: JUDGE_ISSUE_KEY,
  BUG_DOUBLE_APPLY: 'JUDGE-BUG-1',
  BUG_EXPIRED: 'JUDGE-BUG-2',
});

export function buildSampleStory() {
  return {
    key: JUDGE_ISSUE_KEY,
    summary: 'Apply a discount code at checkout',
    text: SAMPLE_STORY_TEXT,
    acceptanceCriteria: SAMPLE_ACCEPTANCE_CRITERIA,
    components: ['Checkout'],
    labels: ['discount'],
    links: [],
    descriptionUrls: [],
    source_ref: JUDGE_ISSUE_KEY,
  };
}
