/**
 * Bundled sample context for Judge Mode (R-RE-2.7).
 *
 * HOOK POINT: contextService.getContext() returns this object when
 * mode === 'JUDGE', so Judge Mode needs zero Jira setup and never touches
 * Jira or Confluence. The judge-mode spec will own and replace the content
 * here (scripted questions, simulated answers). Keep the SHAPE identical to
 * buildContext()'s output: { story, pages, pastBugs, warnings, source, source_ref }.
 */
export function getJudgeSampleContext() {
  const issueKey = 'JUDGE-1';

  // A small, deliberately ambiguous story: no refund, limit, or failure rules.
  const story = {
    key: issueKey,
    summary: 'Pay with wallet balance at checkout',
    text: 'As a shopper, I can pay for my order with my wallet balance so checkout is faster.',
    acceptanceCriteria: 'Wallet balance is deducted when the order is placed.',
    components: ['Payments'],
    labels: ['wallet'],
    links: [],
    descriptionUrls: [],
    source_ref: issueKey,
  };

  const pastBugs = [
    {
      key: 'JUDGE-BUG-1',
      summary: 'Wallet balance went negative when two orders were placed at once',
      status: 'Done',
      components: ['Payments'],
      labels: ['wallet'],
      source_ref: 'JUDGE-BUG-1',
    },
    {
      key: 'JUDGE-BUG-2',
      summary: 'Wallet was charged but the order failed, with no refund',
      status: 'Done',
      components: ['Payments'],
      labels: ['wallet'],
      source_ref: 'JUDGE-BUG-2',
    },
  ];

  return {
    story,
    pages: [],
    pastBugs,
    warnings: [],
    source: 'SAMPLE',
    source_ref: issueKey,
  };
}
