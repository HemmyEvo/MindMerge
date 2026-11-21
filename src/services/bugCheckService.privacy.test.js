/**
 * bugCheckService.getView (task 6.2): the reading privacy choke point.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));

import { createBugCheckService } from './bugCheckService';

const SECRET = 'SECRET-READING-TEXT';

function viewFor(record, accountId) {
  const store = new Map([['100', { bugKey: 'BUG-1', bugIssueId: '100', storyKey: 'SYM-5', ...record }]]);
  const repo = {
    getBugCheckIdByKey: jest.fn(async () => '100'),
    getBugCheck: jest.fn(async (id) => store.get(id) || null),
  };
  const service = createBugCheckService({ repo, audit: jest.fn(), now: () => 'T' });
  return service.getView({ bugKey: 'BUG-1', accountId });
}

const base = {
  examples: [{ id: 'e1', given: 'g', when: 'w', then: 't', internal: 'x' }],
  developerAccountId: 'dev1',
  reading: SECRET,
  qaReport: { summary: 'S', description: 'D' },
  aiVerdict: 'DIFFERENT',
  reason: 'Why',
  exampleIds: ['e1'],
};

describe('bugCheckService.getView privacy', () => {
  test('other user does not get the reading or verdict before COMPLETE', async () => {
    const view = await viewFor({ ...base, status: 'READING_SUBMITTED' }, 'other');
    expect(view.readingSubmitted).toBe(true);
    expect(view.qaReport).toEqual({ summary: 'S', description: 'D' });
    expect(JSON.stringify(view)).not.toContain(SECRET);
    expect(view).not.toHaveProperty('reading');
    expect(view).not.toHaveProperty('verdict');
    expect(view).not.toHaveProperty('reason');
    expect(view).not.toHaveProperty('exampleIds');
    expect(view.examples[0]).toEqual({ id: 'e1', given: 'g', when: 'w', then: 't' });
  });

  test('the author sees their own reading before COMPLETE, but no verdict', async () => {
    const view = await viewFor({ ...base, status: 'READING_SUBMITTED' }, 'dev1');
    expect(view.reading).toBe(SECRET);
    expect(view).not.toHaveProperty('verdict');
  });

  test('an anonymous viewer is never treated as the author', async () => {
    const view = await viewFor({ ...base, status: 'READING_SUBMITTED', developerAccountId: undefined }, undefined);
    expect(view).not.toHaveProperty('reading');
  });

  test('before a reading is submitted there is no reading or QA report', async () => {
    const view = await viewFor({ status: 'LINKED', examples: [], noExamples: true }, 'dev1');
    expect(view.readingSubmitted).toBe(false);
    expect(view.noExamples).toBe(true);
    expect(view).not.toHaveProperty('reading');
    expect(view).not.toHaveProperty('qaReport');
  });

  test('COMPLETE shows reading, verdict, reason and example ids to anyone', async () => {
    const view = await viewFor({ ...base, status: 'COMPLETE' }, 'other');
    expect(view).toMatchObject({ reading: SECRET, verdict: 'DIFFERENT', reason: 'Why', exampleIds: ['e1'] });
  });

  test('a human override wins over the AI verdict', async () => {
    const view = await viewFor({ ...base, status: 'COMPLETE', verdict: 'SAME' }, 'other');
    expect(view.verdict).toBe('SAME');
  });
});
