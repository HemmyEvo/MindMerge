import {
  isValidIssueKey,
  issueKeyFromSearch,
  issueKeyFromLocation,
  pickIssueKey,
  pickRevealPageView,
  statusLabel,
} from './revealPageHelpers';

describe('isValidIssueKey', () => {
  test.each(['SYM-1', 'KAN-123', 'AB_C1-42'])('accepts %s', (key) => {
    expect(isValidIssueKey(key)).toBe(true);
  });
  test.each(['', 'sym-1', 'SYM-0', 'SYM-', '1SYM-1', 'SYM-1; DROP', '<b>SYM-1</b>', 'SYM-1 ', null, undefined, 42])(
    'rejects %p',
    (key) => {
      expect(isValidIssueKey(key)).toBe(false);
    }
  );
});

describe('key parsing', () => {
  test('reads ?issue= from a search string', () => {
    expect(issueKeyFromSearch('?issue=SYM-7&x=1')).toBe('SYM-7');
    expect(issueKeyFromSearch('?issue=bad key')).toBeNull();
    expect(issueKeyFromSearch('')).toBeNull();
    expect(issueKeyFromSearch(undefined)).toBeNull();
  });

  test('reads ?issue= from a full URL and from a relative one', () => {
    expect(issueKeyFromLocation('https://x.atlassian.net/jira/software/projects/SYM/apps/a/b?issue=SYM-7')).toBe('SYM-7');
    expect(issueKeyFromLocation('/apps/a/b?issue=SYM-8')).toBe('SYM-8');
    expect(issueKeyFromLocation('https://x.atlassian.net/jira/software/projects/SYM')).toBeNull();
    expect(issueKeyFromLocation('http://[bad')).toBeNull();
    expect(issueKeyFromLocation(null)).toBeNull();
  });

  test('prefers location, falls back to the history search', () => {
    expect(pickIssueKey({ location: 'https://h/p?issue=SYM-1', search: '?issue=SYM-2' })).toBe('SYM-1');
    expect(pickIssueKey({ location: 'https://h/p', search: '?issue=SYM-2' })).toBe('SYM-2');
    expect(pickIssueKey({ location: 'https://h/p?issue=nope', search: '' })).toBeNull();
    expect(pickIssueKey()).toBeNull();
  });
});

describe('pickRevealPageView', () => {
  const withStatus = (status) => ({ round: { status } });
  test('no round', () => {
    expect(pickRevealPageView(null)).toBe('NO_ROUND');
    expect(pickRevealPageView({ round: null })).toBe('NO_ROUND');
  });
  test('REVEALED shows the reveal view and DONE the agreed examples', () => {
    expect(pickRevealPageView(withStatus('REVEALED'))).toBe('REVEAL');
    expect(pickRevealPageView(withStatus('DONE'))).toBe('AGREED');
  });
  test('RESOLVING shows the resolution view (task 5.6)', () => {
    expect(pickRevealPageView(withStatus('RESOLVING'))).toBe('RESOLUTION');
  });
  test('earlier statuses are not revealed', () => {
    for (const s of ['DRAFT', 'OPEN', 'CLOSED', 'WHATEVER']) {
      expect(pickRevealPageView(withStatus(s))).toBe('NOT_REVEALED');
    }
  });
});

test('statusLabel maps known statuses and tolerates unknown ones', () => {
  expect(statusLabel('REVEALED')).toBe('Revealed');
  expect(statusLabel('X')).toBe('X');
  expect(statusLabel(undefined)).toBe('Unknown');
});
