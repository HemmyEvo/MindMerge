import { judgeDoneMessage, JUDGE_DONE_MESSAGE } from './judgeDoneHelpers';
import { pickView } from './pickView';

describe('judgeDoneMessage', () => {
  test('returns the sandbox message for a JUDGE round', () => {
    expect(judgeDoneMessage({ mode: 'JUDGE' })).toBe(
      'In a real round, this would be saved to the Jira Issue Property'
    );
    expect(JUDGE_DONE_MESSAGE).toBe(judgeDoneMessage({ mode: 'JUDGE' }));
  });

  test('returns null for LIVE, missing, or empty rounds', () => {
    expect(judgeDoneMessage({ mode: 'LIVE' })).toBeNull();
    expect(judgeDoneMessage({})).toBeNull();
    expect(judgeDoneMessage(null)).toBeNull();
    expect(judgeDoneMessage(undefined)).toBeNull();
  });
});

describe('pickView for a loaded Judge round', () => {
  test('DONE Judge round routes to DONE', () => {
    expect(pickView({ round: { mode: 'JUDGE', status: 'DONE' }, players: [] })).toBe('DONE');
  });
});
