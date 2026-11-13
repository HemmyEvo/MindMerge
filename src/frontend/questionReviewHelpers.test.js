import {
  originDisplay,
  shouldShowFallbackNotice,
  shouldShowReview,
  sortByPosition,
  toSourceTags,
} from './questionReviewHelpers';

describe('questionReviewHelpers', () => {
  test('shouldShowFallbackNotice is true only when a CHECKLIST question exists', () => {
    expect(shouldShowFallbackNotice([{ origin: 'AI' }, { origin: 'CHECKLIST' }])).toBe(true);
    expect(shouldShowFallbackNotice([{ origin: 'AI' }, { origin: 'PM' }])).toBe(false);
    expect(shouldShowFallbackNotice([])).toBe(false);
    expect(shouldShowFallbackNotice(undefined)).toBe(false);
    expect(shouldShowFallbackNotice([null])).toBe(false);
  });

  test('toSourceTags links Jira keys, keeps others plain, dedupes', () => {
    expect(toSourceTags(['KAN-12', 'page-99', 'KAN-12', '', null, { title: 'Spec' }])).toEqual([
      { text: 'KAN-12', href: '/browse/KAN-12' },
      { text: 'page-99' },
      { text: 'Spec' },
    ]);
    expect(toSourceTags(undefined)).toEqual([]);
  });

  test('originDisplay maps known origins and tolerates unknown ones', () => {
    expect(originDisplay('AI').label).toBe('AI');
    expect(originDisplay('CHECKLIST').label).toBe('Checklist');
    expect(originDisplay('PM').label).toBe('PM');
    expect(originDisplay('X').label).toBe('X');
    expect(originDisplay(null).label).toBe('Unknown');
  });

  test('sortByPosition does not mutate its input', () => {
    const input = [{ position: 2 }, { position: 1 }];
    expect(sortByPosition(input).map((q) => q.position)).toEqual([1, 2]);
    expect(input[0].position).toBe(2);
  });

  test('shouldShowReview is PM + DRAFT + questions only', () => {
    const base = { isPm: true, round: { status: 'DRAFT' }, questions: [{ id: 'q' }] };
    expect(shouldShowReview(base)).toBe(true);
    expect(shouldShowReview({ ...base, isPm: false })).toBe(false);
    expect(shouldShowReview({ ...base, round: { status: 'OPEN' } })).toBe(false);
    expect(shouldShowReview({ ...base, questions: [] })).toBe(false);
    expect(shouldShowReview(null)).toBe(false);
    // READY and legacy null generation still show the list.
    expect(shouldShowReview({ ...base, round: { status: 'DRAFT', generation: 'READY' } })).toBe(true);
    expect(shouldShowReview({ ...base, round: { status: 'DRAFT', generation: null } })).toBe(true);
    // Stale questions are hidden while a regeneration is queued or failed to queue.
    expect(shouldShowReview({ ...base, round: { status: 'DRAFT', generation: 'QUEUED' } })).toBe(false);
    expect(shouldShowReview({ ...base, round: { status: 'DRAFT', generation: 'ENQUEUE_FAILED' } })).toBe(false);
  });
});
