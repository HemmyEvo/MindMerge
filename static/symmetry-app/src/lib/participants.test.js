import { buildParticipants } from './participants';

const players = [
  { playerId: 'p1', accountId: 'acc-1', role: 'PM', done: true, isYou: true },
  { playerId: 'p2', role: 'QA', done: false, simulated: true },
  { role: 'AI', done: false },
];

describe('buildParticipants', () => {
  it.each([[null], [undefined], ['x'], [{}], [7]])('returns [] for non-array input %p', (input) => {
    expect(buildParticipants(input, {}, 'OPEN')).toEqual([]);
  });

  it('returns [] for an empty list', () => {
    expect(buildParticipants([], {}, 'OPEN')).toEqual([]);
  });

  it('tags everyone Invited before the round opens', () => {
    const rows = buildParticipants(players, {}, 'DRAFT');
    expect(rows.map((r) => r.status)).toEqual(['Invited', 'Invited', 'Invited']);
  });

  it('tags Answered and Not yet once the round is open', () => {
    const rows = buildParticipants(players, {}, 'OPEN');
    expect(rows.map((r) => r.status)).toEqual(['Answered', 'Not yet', 'Not yet']);
  });

  it('treats an unknown or missing status like a round that has not opened', () => {
    expect(buildParticipants(players, {}, 'WHATEVER')[0].status).toBe('Invited');
    expect(buildParticipants(players, {})[0].status).toBe('Invited');
  });

  it('uses cached names, role labels, and falls back to the role without a name', () => {
    const rows = buildParticipants(players, { 'acc-1': 'Ada' }, 'OPEN');
    expect(rows[0].label).toBe('Ada (Product manager) (you)');
    expect(rows[0].role).toBe('Product manager');
    expect(rows[1].label).toBe('QA engineer (simulated)');
    const noNames = buildParticipants(players, null, 'OPEN');
    expect(noNames[0].label).toBe('Product manager (you)');
  });

  it('builds stable keys, with an index fallback', () => {
    const rows = buildParticipants(players, {}, 'OPEN');
    expect(rows.map((r) => r.key)).toEqual(['p1', 'p2', 'player-2']);
  });

  it('skips junk entries', () => {
    expect(buildParticipants([null, 3, { role: 'DEV' }], {}, 'OPEN')).toHaveLength(1);
  });

  it('returns only key, label, role, status and no answer text it was not given', () => {
    const withText = [{ playerId: 'p9', role: 'DEV', done: true, text: 'SECRET', answers: ['SECRET'] }];
    const rows = buildParticipants(withText, {}, 'OPEN');
    expect(Object.keys(rows[0]).sort()).toEqual(['key', 'label', 'role', 'status']);
    expect(JSON.stringify(rows)).not.toContain('SECRET');
  });
});
