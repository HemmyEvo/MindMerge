import { buildReadings, alignmentScore, HEADLINE_MAX, DETAIL_MAX } from './readings';

const group = (outcome, ...answers) => ({ outcome, answers });

describe('buildReadings', () => {
  it.each([[null], [undefined], ['x'], [{}], [42]])('returns [] for non-array input %p', (input) => {
    expect(buildReadings(input)).toEqual([]);
  });

  it('returns [] for an empty list', () => {
    expect(buildReadings([])).toEqual([]);
  });

  it('labels A, B and builds headline, detail, who', () => {
    const readings = buildReadings([
      group('Order is rejected', { role: 'DEV', text: 'Reject it' }),
      group('Order is queued', { role: 'QA', text: 'Queue it', isYou: true }, { role: 'PM', text: 'Queue' }),
    ]);
    expect(readings.map((r) => r.label)).toEqual(['A', 'B']);
    expect(readings[0]).toMatchObject({ headline: 'Order is rejected', detail: 'Reject it' });
    expect(readings[1].who).toBe('QA engineer (you), Product manager');
    expect(readings[0].tone).not.toBe(readings[1].tone);
  });

  it('uses names from the cache and the simulated label for text authors', () => {
    const [r] = buildReadings(
      [group('x', { role: 'DEV', accountId: 'acc-1', text: 't' }, { role: 'QA', simulated: true, text: 'u' })],
      { 'acc-1': 'Ada' },
    );
    expect(r.who).toBe('Ada (Developer), QA engineer (simulated)');
  });

  it('keeps at most five readings', () => {
    const groups = Array.from({ length: 8 }, (_, i) => group(`o${i}`, { role: 'DEV', text: `t${i}` }));
    const readings = buildReadings(groups);
    expect(readings).toHaveLength(5);
    expect(readings.map((r) => r.label)).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  it('skips junk entries and tolerates missing fields', () => {
    const readings = buildReadings([null, 'x', { outcome: 'only outcome' }, { answers: 'nope' }]);
    expect(readings).toHaveLength(2);
    expect(readings[0]).toMatchObject({ label: 'A', headline: 'only outcome', detail: '', who: '' });
    expect(readings[1]).toMatchObject({ headline: '', detail: '' });
  });

  it('cuts long text with an ellipsis and leaves short text alone', () => {
    const [r] = buildReadings([group('h'.repeat(300), { role: 'DEV', text: 'd'.repeat(500) })]);
    expect(r.headline.length).toBeLessThanOrEqual(HEADLINE_MAX);
    expect(r.detail.length).toBeLessThanOrEqual(DETAIL_MAX);
    expect(r.headline.endsWith('\u2026')).toBe(true);
    const [short] = buildReadings([group('short', { role: 'DEV', text: 'brief' })]);
    expect(short).toMatchObject({ headline: 'short', detail: 'brief' });
  });

  it('returns no answer text when the input has none', () => {
    expect(buildReadings([group('Outcome', { role: 'DEV' })])[0].detail).toBe('');
    expect(buildReadings([group('Outcome')])[0].detail).toBe('');
  });

  it('returns only text taken from the given groups', () => {
    const given = [group('Outcome one', { role: 'DEV', text: 'GIVEN-TEXT' })];
    const out = JSON.stringify(buildReadings(given));
    expect(out).toContain('GIVEN-TEXT');
    expect(out).not.toContain('NEVER-GIVEN');
  });
});

describe('alignmentScore', () => {
  it.each([[null], [undefined], ['AGREED'], [{}]])('returns zeros for %p', (input) => {
    expect(alignmentScore(input)).toEqual({ agreed: 0, total: 0 });
  });

  it('returns zeros for an empty list', () => {
    expect(alignmentScore([])).toEqual({ agreed: 0, total: 0 });
  });

  it('counts strings and objects, ignoring junk', () => {
    expect(
      alignmentScore(['AGREED', { verdict: 'DIFFERENT' }, { verdict: 'AGREED' }, 'UNCLEAR', null, {}, 3, '']),
    ).toEqual({ agreed: 2, total: 4 });
  });

  it('treats an unknown verdict as not agreed', () => {
    expect(alignmentScore(['MAYBE'])).toEqual({ agreed: 0, total: 1 });
  });
});
