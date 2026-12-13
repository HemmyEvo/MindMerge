/**
 * Static sample story for MindMerge Challenge (SUB-77).
 *
 * Why a separate file: the sample context (sampleContext.js) and the scripted
 * questions (scriptedQuestions.js) must agree on the same story and source
 * references. Keeping the data here gives both one source of truth.
 *
 * Nothing in this file touches Jira, Confluence or any AI model.
 */

// Sandbox issue key. It is not a real Jira issue and is never written to.
export const JUDGE_ISSUE_KEY = 'SUB-77';

export const SAMPLE_STORY_TEXT =
  'As a subscriber, I want to cancel my subscription at any time so that I control my membership and future payments.';
export const SAMPLE_ACCEPTANCE_CRITERIA = [
  'The subscriber can cancel from Account settings.',
  'A confirmation message is shown.',
  'No further payments are taken after cancelling.',
].join('\n');

export const SAMPLE_PAST_BUGS = [
  {
    key: 'SUP-882',
    summary: 'Refund complaints from annual subscribers who cancelled mid-year',
    status: 'Done',
    components: ['Subscriptions'],
    labels: ['billing', 'refund'],
    source_ref: 'SUP-882',
  },
  {
    key: 'BUG-640',
    summary: 'Customer charged after cancelling during automatic renewal',
    status: 'Done',
    components: ['Subscriptions'],
    labels: ['billing', 'renewal'],
    source_ref: 'BUG-640',
  },
  {
    key: 'BUG-655',
    summary: 'Reactivating a cancelled subscription created a second subscription',
    status: 'Done',
    components: ['Subscriptions'],
    labels: ['billing'],
    source_ref: 'BUG-655',
  },
  {
    key: 'SUP-910',
    summary: 'Family plan members lost access without warning when owner cancelled',
    status: 'Done',
    components: ['Subscriptions'],
    labels: ['family-plan'],
    source_ref: 'SUP-910',
  },
];

export const SAMPLE_PAGES = [
  {
    pageId: 'CONF-PRIVACY',
    title: 'Privacy: data retention policy',
    excerpt: 'Customer data is retained for a 30-day recovery period after subscription end unless law requires longer.',
    source_ref: 'CONF-PRIVACY',
  },
];

// Every source_ref the scripted questions may cite.
export const SAMPLE_SOURCE_REFS = Object.freeze({
  STORY: JUDGE_ISSUE_KEY,
  SUP_882: 'SUP-882',
  BUG_640: 'BUG-640',
  CONF_PRIVACY: 'CONF-PRIVACY',
  BUG_655: 'BUG-655',
  SUP_910: 'SUP-910',
});

export function buildSampleStory() {
  return {
    key: JUDGE_ISSUE_KEY,
    summary: 'Customers can cancel their subscription anytime',
    text: SAMPLE_STORY_TEXT,
    acceptanceCriteria: SAMPLE_ACCEPTANCE_CRITERIA,
    components: ['Subscriptions'],
    labels: ['refund', 'payments'],
    links: [],
    descriptionUrls: [],
    source_ref: JUDGE_ISSUE_KEY,
  };
}
