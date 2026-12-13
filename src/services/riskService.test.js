import {
  computeRisk,
  findVagueTerms,
  sharesFunctionalArea,
  VAGUE_TERMS,
  RiskFlag,
  RiskLevel,
} from './riskService';

const cleanStory = {
  summary: 'Pay with wallet',
  text: 'Shopper pays with wallet balance.',
  acceptanceCriteria: 'Given a balance of 10, paying 5 leaves 5.',
  components: ['Payments'],
  labels: [],
};

const codes = (risk) => risk.flags.map((f) => f.code);
const flag = (risk, code) => risk.flags.find((f) => f.code === code);

describe('findVagueTerms / VAGUE_WORDS (R-RE-3.2)', () => {
  it.each(VAGUE_TERMS)('detects the term "%s"', (term) => {
    expect(findVagueTerms(`The page must be ${term} for users.`)).toContain(term);
  });

  it.each(VAGUE_TERMS)('detects "%s" in upper case and at the very start/end of the text', (term) => {
    expect(findVagueTerms(term.toUpperCase())).toContain(term);
  });

  it('includes every example word from the spec', () => {
    ['fast', 'easy', 'appropriate', 'etc', 'as needed', 'user-friendly'].forEach((word) => {
      expect(VAGUE_TERMS).toContain(word);
    });
  });

  it('does not match inside longer words (no substring false positives)', () => {
    const text = 'Breakfast, fastener, easyJet, simplex, quickest, robustness, reasonableness, handled, somewhere, abnormal.';
    expect(findVagueTerms(text)).toEqual([]);
  });

  it('matches "etc." with a trailing dot', () => {
    expect(findVagueTerms('cards, wallets, etc.')).toEqual(['etc']);
  });

  it('matches terms next to punctuation', () => {
    expect(findVagueTerms('(fast), "easy"; simple!')).toEqual(expect.arrayContaining(['fast', 'easy', 'simple']));
  });

  it('matches multi-word terms and hyphenated terms', () => {
    const found = findVagueTerms('Show errors as needed, and so on. Keep it user-friendly and user friendly.');
    expect(found).toEqual(expect.arrayContaining(['as needed', 'and so on', 'user-friendly', 'user friendly']));
  });

  it('does not match a multi-word term when its words are separated', () => {
    expect(findVagueTerms('as is, not needed')).not.toContain('as needed');
  });

  it('reports each term once, in list order, however often it appears', () => {
    const found = findVagueTerms('easy easy EASY fast');
    expect(found).toEqual(['fast', 'easy']);
  });

  it('returns [] for empty, null and undefined text', () => {
    expect(findVagueTerms('')).toEqual([]);
    expect(findVagueTerms(null)).toEqual([]);
    expect(findVagueTerms(undefined)).toEqual([]);
  });
});

describe('computeRisk VAGUE_WORDS flag', () => {
  it('flags vague words, case-insensitively and whole-word only', () => {
    const r = computeRisk({ story: { ...cleanStory, text: 'It must be FAST, breakfast aside, etc.' }, pastBugs: [] });
    expect(r.level).toBe(RiskLevel.MEDIUM);
    expect(flag(r, RiskFlag.VAGUE_WORDS).detail.words).toEqual(['fast', 'etc']);
  });

  it('scans the summary, description text and acceptance criteria', () => {
    expect(codes(computeRisk({ story: { ...cleanStory, summary: 'Fast checkout' } }))).toContain('VAGUE_WORDS');
    expect(codes(computeRisk({ story: { ...cleanStory, text: 'Make it easy' } }))).toContain('VAGUE_WORDS');
    expect(codes(computeRisk({ story: { ...cleanStory, acceptanceCriteria: 'Handle it' } }))).toContain('VAGUE_WORDS');
  });

  it('does not flag a clean story', () => {
    expect(codes(computeRisk({ story: cleanStory, pastBugs: [] }))).not.toContain('VAGUE_WORDS');
  });
});

describe('computeRisk MISSING_ACCEPTANCE_CRITERIA flag (R-RE-3.3)', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['empty string', ''],
    ['whitespace only', '  \n\t  '],
  ])('flags when acceptance criteria is %s', (_label, value) => {
    const r = computeRisk({ story: { ...cleanStory, acceptanceCriteria: value }, pastBugs: [] });
    expect(codes(r)).toEqual(['MISSING_ACCEPTANCE_CRITERIA']);
    expect(r.flags[0].detail).toEqual({});
  });

  it('does not flag when acceptance criteria has content', () => {
    expect(codes(computeRisk({ story: cleanStory, pastBugs: [] }))).not.toContain('MISSING_ACCEPTANCE_CRITERIA');
  });
});

describe('computeRisk PAST_BUGS_IN_COMPONENT flag (R-RE-3.4)', () => {
  it('lists only the bugs that share a component, in order', () => {
    const r = computeRisk({
      story: cleanStory,
      pastBugs: [
        { key: 'KAN-1', components: ['Payments'], labels: [] },
        { key: 'KAN-2', components: ['Other'], labels: [] },
        { key: 'KAN-5', components: ['Other', 'Payments'], labels: [] },
      ],
    });
    expect(flag(r, RiskFlag.PAST_BUGS_IN_COMPONENT).detail.bugKeys).toEqual(['KAN-1', 'KAN-5']);
  });

  it('does not flag when there is no overlap', () => {
    const r = computeRisk({
      story: { ...cleanStory, labels: ['wallet'] },
      pastBugs: [{ key: 'KAN-2', components: ['Other'], labels: ['search'] }],
    });
    expect(codes(r)).toEqual([]);
  });

  it('does not flag when there are no past bugs', () => {
    expect(codes(computeRisk({ story: cleanStory, pastBugs: [] }))).toEqual([]);
    expect(codes(computeRisk({ story: cleanStory }))).toEqual([]);
  });

  it('falls back to shared labels, ignoring symmetry-seed', () => {
    const story = { ...cleanStory, components: [], labels: ['symmetry-seed', 'wallet'] };
    const r = computeRisk({
      story,
      pastBugs: [
        { key: 'KAN-3', components: [], labels: ['symmetry-seed'] },
        { key: 'KAN-4', components: [], labels: ['wallet'] },
      ],
    });
    expect(flag(r, RiskFlag.PAST_BUGS_IN_COMPONENT).detail.bugKeys).toEqual(['KAN-4']);
  });

  it('does not flag when the only shared label is symmetry-seed', () => {
    const story = { ...cleanStory, components: [], labels: ['symmetry-seed'] };
    const r = computeRisk({ story, pastBugs: [{ key: 'KAN-3', components: [], labels: ['symmetry-seed'] }] });
    expect(codes(r)).toEqual([]);
  });

  it('sharesFunctionalArea tolerates missing components and labels', () => {
    expect(sharesFunctionalArea({}, {})).toBe(false);
    expect(sharesFunctionalArea({ components: ['A'] }, { components: ['A'] })).toBe(true);
  });
});

describe('computeRisk level thresholds (R-RE-3.5)', () => {
  const vagueStory = { ...cleanStory, text: 'Must be fast.' };
  const noAcStory = { ...cleanStory, acceptanceCriteria: '' };
  const relatedBug = [{ key: 'KAN-1', components: ['Payments'], labels: [] }];

  it('is LOW with 0 flags', () => {
    expect(computeRisk({ story: cleanStory, pastBugs: [] })).toMatchObject({ level: 'LOW', flags: [] });
  });

  it('is MEDIUM with exactly 1 flag, whichever flag it is', () => {
    expect(computeRisk({ story: vagueStory, pastBugs: [] }).level).toBe('MEDIUM');
    expect(computeRisk({ story: noAcStory, pastBugs: [] }).level).toBe('MEDIUM');
    expect(computeRisk({ story: cleanStory, pastBugs: relatedBug }).level).toBe('MEDIUM');
  });

  it('is HIGH with 2 flags', () => {
    const r = computeRisk({ story: vagueStory, pastBugs: relatedBug });
    expect(r.flags).toHaveLength(2);
    expect(r.level).toBe('HIGH');
  });

  it('is HIGH with all 3 flags', () => {
    const r = computeRisk({ story: { ...vagueStory, acceptanceCriteria: '' }, pastBugs: relatedBug });
    expect(codes(r)).toEqual(['VAGUE_WORDS', 'MISSING_ACCEPTANCE_CRITERIA', 'PAST_BUGS_IN_COMPONENT']);
    expect(r.level).toBe('HIGH');
  });
});

describe('computeRisk robustness', () => {
  it('is deterministic: same input gives deep-equal output and does not mutate input', () => {
    const context = {
      story: { ...cleanStory, text: 'fast and easy, etc.', acceptanceCriteria: '' },
      pastBugs: [{ key: 'KAN-1', components: ['Payments'], labels: [] }],
    };
    const snapshot = JSON.parse(JSON.stringify(context));
    expect(computeRisk(context)).toEqual(computeRisk(context));
    expect(context).toEqual(snapshot);
  });

  it('does not throw on empty or undefined context', () => {
    [undefined, null, {}, { story: null }, { pastBugs: null }].forEach((context) => {
      expect(() => computeRisk(context)).not.toThrow();
    });
  });

  it('treats an empty context as ambiguous criteria plus missing edge cases (score 6)', () => {
    expect(computeRisk(undefined)).toMatchObject({
      level: 'MEDIUM',
      flags: [{ code: 'MISSING_ACCEPTANCE_CRITERIA', detail: {} }],
      score: 6,
      threshold: 6,
      needsRound: true,
    });
  });

  it('scores PAY-318 style risky stories above threshold 6 using the 9-rule checklist', () => {
    const r = computeRisk({
      story: {
        summary: 'Pay by card at checkout',
        text: 'If the bank fails to reply in time, show an error and let the user retry.',
        acceptanceCriteria: 'User can pay by card.',
        components: ['Payments'],
        hasUnansweredComment: true,
        assignedToAi: true,
      },
      pastBugs: [{ key: 'BUG-512', components: ['Payments'] }],
    });
    // 3 ambiguous AC + 3 edge cases + 3 money + 3 past bugs + 2 comment
    // + 2 unhappy path + 2 external system + 1 AI assignee = 19.
    expect(r.score).toBe(19);
    expect(r.threshold).toBe(6);
    expect(r.needsRound).toBe(true);
    // Same order as the rule catalog shown in Settings.
    expect(r.reasons.map((x) => x.code)).toEqual([
      'THIN_OR_MISSING_AC',
      'MISSING_EDGE_CASES',
      'MONEY_SECURITY_PII',
      'PAST_BUGS',
      'UNANSWERED_COMMENT',
      'UNHAPPY_PATH',
      'EXTERNAL_SYSTEM',
      'AI_ASSIGNEE',
    ]);
  });
});

describe('computeRisk 9-rule points', () => {
  const longAc =
    'Given a wallet balance of 10 when the shopper pays 5 then the balance shows 5 and a receipt is emailed to the shopper right away';

  it('can never score above the maximum of 20', () => {
    const r = computeRisk({
      story: {
        summary: 'Fast card checkout',
        text: 'If the bank fails, retry via the payment gateway.',
        acceptanceCriteria: '',
        components: ['Payments'],
        hasUnansweredComment: true,
        assignedToAi: true,
      },
      pastBugs: [{ key: 'BUG-1', components: ['Payments'] }],
    });
    // Every rule fires: 3+3+3+3+2+2+2+1+1.
    expect(r.score).toBe(20);
    expect(r.reasons).toHaveLength(9);
  });

  it('Missing edge cases (+3) fires when nothing mentions empty input, limits or duplicates', () => {
    const r = computeRisk({ story: { summary: 'Show wallet', text: 'Show the balance.', acceptanceCriteria: longAc } });
    expect(r.reasons.find((x) => x.code === 'MISSING_EDGE_CASES')).toMatchObject({ points: 3 });
  });

  it.each(['empty', 'limit', 'maximum', 'duplicate', 'already exists', 'invalid'])(
    'Missing edge cases does not fire when the story mentions "%s"',
    (term) => {
      const r = computeRisk({ story: { summary: 'Show wallet', text: `Handle the ${term} case.`, acceptanceCriteria: longAc } });
      expect(r.reasons.map((x) => x.code)).not.toContain('MISSING_EDGE_CASES');
    },
  );

  it('Ambiguous acceptance criteria (+3) fires for vague wording even in long criteria', () => {
    const r = computeRisk({ story: { summary: 'Show wallet', text: 'Show it.', acceptanceCriteria: `${longAc} and it should be fast` } });
    const ac = r.reasons.find((x) => x.code === 'THIN_OR_MISSING_AC');
    expect(ac).toMatchObject({ points: 3, label: 'Ambiguous acceptance criteria (vague wording)' });
  });

  it('Vague words are worth +1', () => {
    const r = computeRisk({ story: { summary: 'Fast wallet', text: 'Show it.', acceptanceCriteria: longAc } });
    expect(r.reasons.find((x) => x.code === 'VAGUE_WORDS')).toMatchObject({ points: 1 });
  });

  it('a disabled signal is skipped', () => {
    const r = computeRisk({ story: {} }, { enabledSignals: { MISSING_EDGE_CASES: false } });
    expect(r.reasons.map((x) => x.code)).not.toContain('MISSING_EDGE_CASES');
  });
});
