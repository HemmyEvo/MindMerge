import { anonymizeAnswers, mapLabelsToPlayers, LABELS } from './anonymizer';

const rows = [
  { playerId: 'p1', accountId: 'acc-1', role: 'PM', text: 'one', simulated: false },
  { playerId: 'p2', accountId: 'acc-2', role: 'DEV', text: 'two', simulated: true },
  { playerId: 'p3', accountId: 'acc-3', role: 'QA', text: 'three' },
];

describe('anonymizeAnswers', () => {
  test('labeled entries contain only label and text', () => {
    const { labeled } = anonymizeAnswers(rows);
    labeled.forEach((l) => expect(Object.keys(l).sort()).toEqual(['label', 'text']));
    expect(labeled.map((l) => l.label)).toEqual(['A', 'B', 'C']);
  });

  test('uses the injected random source (deterministic shuffle)', () => {
    // random always 0 => each step swaps with index 0.
    const a = anonymizeAnswers(rows, { random: () => 0 });
    const b = anonymizeAnswers(rows, { random: () => 0 });
    expect(a).toEqual(b);
    expect(a.labeled.map((l) => l.text)).not.toEqual(['one', 'two', 'three']);
  });

  test('labelMap maps back to the original players', () => {
    const { labeled, labelMap } = anonymizeAnswers(rows);
    labeled.forEach((l) => {
      const original = rows.find((r) => r.playerId === labelMap[l.label]);
      expect(original.text).toBe(l.text);
    });
  });

  test('throws for more than 5 answers', () => {
    const many = LABELS.concat('F').map((x, i) => ({ playerId: `p${i}`, text: x }));
    expect(() => anonymizeAnswers(many)).toThrow();
  });
});

describe('mapLabelsToPlayers', () => {
  test('maps known labels and returns null for unknown', () => {
    expect(mapLabelsToPlayers(['B', 'Z'], { A: 'p1', B: 'p2' })).toEqual(['p2', null]);
  });
});

// ---------------------------------------------------------------------------
// Task 2.2 additions (R-CE-1.4, R-CE-1.5)
// ---------------------------------------------------------------------------
import { toClientComparison } from '../storage/comparisonRecords';

// Small deterministic PRNG (mulberry32) so "property" loops are reproducible.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Adapter: anonymizer expects random(n) -> integer in [0, n).
const seededInt = (seed) => {
  const r = mulberry32(seed);
  return (n) => Math.floor(r() * n);
};

describe('anonymizeAnswers: no identity in payload', () => {
  const identityRows = [
    {
      playerId: 'PLAYER-ID-ZXQ1',
      accountId: 'ACCOUNT-ID-ZXQ1',
      displayName: 'Distinctive Dana Whitfield',
      name: 'NAME-ZXQ1',
      role: 'PRODUCT_MANAGER_ZXQ',
      email: 'dana.zxq@example.test',
      simulated: true,
      isYou: true,
      text: 'Refund goes to the original card.',
    },
    {
      playerId: 'PLAYER-ID-ZXQ2',
      accountId: 'ACCOUNT-ID-ZXQ2',
      displayName: 'Distinctive Eli Marchetti',
      name: 'NAME-ZXQ2',
      role: 'QA_ENGINEER_ZXQ',
      email: 'eli.zxq@example.test',
      simulated: false,
      isYou: false,
      text: 'Refund goes to store credit.',
    },
  ];

  test('serialized labeled payload has no identity values or keys', () => {
    const { labeled } = anonymizeAnswers(identityRows, { random: seededInt(7) });
    const json = JSON.stringify(labeled);
    const forbiddenValues = [
      'PLAYER-ID-ZXQ1', 'PLAYER-ID-ZXQ2', 'ACCOUNT-ID-ZXQ1', 'ACCOUNT-ID-ZXQ2',
      'Distinctive Dana Whitfield', 'Distinctive Eli Marchetti', 'NAME-ZXQ1', 'NAME-ZXQ2',
      'PRODUCT_MANAGER_ZXQ', 'QA_ENGINEER_ZXQ', 'dana.zxq@example.test', 'eli.zxq@example.test',
    ];
    forbiddenValues.forEach((v) => expect(json).not.toContain(v));
    ['playerId', 'accountId', 'displayName', 'name', 'role', 'email', 'simulated', 'isYou'].forEach((k) =>
      expect(json).not.toContain(`"${k}"`),
    );
  });

  test('answer text is passed through unchanged', () => {
    const { labeled } = anonymizeAnswers(identityRows);
    expect(labeled.map((l) => l.text).sort()).toEqual(identityRows.map((r) => r.text).sort());
  });
});

describe('anonymizeAnswers: round-trip properties', () => {
  test('labels A..n in order, labelMap is a bijection back to rows, nothing dropped or duplicated', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const gen = mulberry32(seed * 7919);
      const n = 1 + Math.floor(gen() * 5);
      const input = Array.from({ length: n }, (_, i) => ({
        playerId: `pid-${seed}-${i}-${Math.floor(gen() * 1e9)}`,
        accountId: `acc-${i}`,
        role: ['PM', 'DEV', 'QA', 'AI'][i % 4],
        text: `text ${seed}/${i}/${Math.floor(gen() * 1e9)}`,
      }));

      const { labeled, labelMap } = anonymizeAnswers(input, { random: seededInt(seed) });

      expect(labeled.map((l) => l.label)).toEqual(LABELS.slice(0, n));
      expect(Object.keys(labelMap)).toEqual(LABELS.slice(0, n));

      // Bijection: distinct player ids, and exactly the input set.
      const mappedIds = Object.values(labelMap);
      expect(new Set(mappedIds).size).toBe(n);
      expect([...mappedIds].sort()).toEqual(input.map((r) => r.playerId).sort());

      // Each label maps back to the row holding that text.
      labeled.forEach((l) => {
        const row = input.find((r) => r.playerId === labelMap[l.label]);
        expect(row.text).toBe(l.text);
      });
      // No text dropped or duplicated.
      expect(labeled.map((l) => l.text).sort()).toEqual(input.map((r) => r.text).sort());
    }
  });

  test('shuffle varies: label A is not always the first (PM) row', () => {
    const input = [
      { playerId: 'pm', text: 'pm answer' },
      { playerId: 'dev', text: 'dev answer' },
      { playerId: 'qa', text: 'qa answer' },
      { playerId: 'ai', text: 'ai answer' },
    ];
    const firstIds = new Set();
    for (let seed = 1; seed <= 50; seed += 1) {
      const { labelMap } = anonymizeAnswers(input, { random: seededInt(seed) });
      firstIds.add(labelMap.A);
    }
    expect(firstIds.size).toBeGreaterThan(1);
  });

  test('default random source yields a valid bijection', () => {
    const input = [
      { playerId: 'p1', text: 't1' },
      { playerId: 'p2', text: 't2' },
      { playerId: 'p3', text: 't3' },
      { playerId: 'p4', text: 't4' },
      { playerId: 'p5', text: 't5' },
    ];
    for (let i = 0; i < 20; i += 1) {
      const { labeled, labelMap } = anonymizeAnswers(input);
      expect(labeled.map((l) => l.label)).toEqual(LABELS.slice(0, input.length));
      expect(Object.values(labelMap).sort()).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
      labeled.forEach((l) => {
        expect(input.find((r) => r.playerId === labelMap[l.label]).text).toBe(l.text);
      });
    }
  });
});

describe('anonymizeAnswers: edge cases', () => {
  test('empty array, null and undefined give empty results', () => {
    [[], null, undefined].forEach((v) => {
      expect(anonymizeAnswers(v)).toEqual({ labeled: [], labelMap: {} });
    });
  });

  test('up to LABELS.length answers is accepted, one more throws', () => {
    const mk = (n) => Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, text: `t${i}` }));
    expect(anonymizeAnswers(mk(LABELS.length)).labeled).toHaveLength(LABELS.length);
    expect(() => anonymizeAnswers(mk(LABELS.length + 1))).toThrow();
  });

  test('duplicate texts from different players get distinct labels and ids', () => {
    const input = [
      { playerId: 'a', text: 'same' },
      { playerId: 'b', text: 'same' },
      { playerId: 'c', text: 'same' },
    ];
    const { labeled, labelMap } = anonymizeAnswers(input, { random: seededInt(3) });
    expect(new Set(labeled.map((l) => l.label)).size).toBe(3);
    expect(Object.values(labelMap).sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('toClientComparison', () => {
  test('strips labelMap and unknown extra fields', () => {
    const stored = {
      id: 'c1',
      roundId: 'r1',
      questionId: 'q1',
      aiVerdict: 'DIFFERENT',
      verdict: 'DIFFERENT',
      reason: 'because',
      groups: [{ labels: ['A'], outcome: 'x' }],
      overriddenBy: null,
      templateVersion: 'v1',
      fallback: false,
      labelMap: { A: 'player-secret-1', B: 'player-secret-2' },
      someFutureField: 'player-secret-3',
    };
    const client = toClientComparison(stored);
    expect(client).not.toHaveProperty('labelMap');
    expect(client).not.toHaveProperty('someFutureField');
    expect(JSON.stringify(client)).not.toContain('player-secret');
    expect(client.id).toBe('c1');
    expect(toClientComparison(null)).toBeNull();
  });
});
