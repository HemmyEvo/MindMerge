import {
  OVERRIDE_OPTIONS,
  aiSaidText,
  answerAuthor,
  groupTitle,
  isOverridden,
  overrideControls,
  summaryItems,
  verdictAppearance,
  verdictLabel,
} from './revealHelpers';

const stateWith = (status, isPm = false) => ({ round: { status }, isPm });

describe('overrideControls visibility matrix (R-CE-3.1, R-CE-3.2, R-CE-3.5)', () => {
  const STATUSES = ['DRAFT', 'OPEN', 'CLOSED', 'REVEALED', 'RESOLVING', 'DONE'];
  const VERDICTS = ['AGREED', 'DIFFERENT', 'UNCLEAR'];

  test.each(STATUSES.flatMap((s) => VERDICTS.map((v) => [s, v])))('status %s, verdict %s', (status, verdict) => {
    const overridable = status === 'REVEALED' || status === 'RESOLVING';
    const nonPm = overrideControls(stateWith(status, false), { verdict });
    const pm = overrideControls(stateWith(status, true), { verdict });

    // A non-PM never sees the PM select, in any status.
    expect(nonPm.showPmOverride).toBe(false);
    if (!overridable) {
      // Nothing at all before the reveal and once the round is DONE.
      expect(nonPm).toEqual({ showActuallySame: false, showPmOverride: false });
      expect(pm).toEqual({ showActuallySame: false, showPmOverride: false });
    } else {
      expect(pm.showPmOverride).toBe(true);
      expect(nonPm.showActuallySame).toBe(verdict !== 'AGREED');
    }
  });

  test('a missing isPm flag is treated as non-PM', () => {
    expect(overrideControls({ round: { status: 'REVEALED' } }, { verdict: 'AGREED' }).showPmOverride).toBe(false);
  });
});

describe('verdict display', () => {
  test('lozenge appearance per verdict', () => {
    expect(verdictAppearance('AGREED')).toBe('success');
    expect(verdictAppearance('DIFFERENT')).toBe('removed');
    expect(verdictAppearance('UNCLEAR')).toBe('moved');
    expect(verdictAppearance('???')).toBe('default');
  });

  test('labels and PM options', () => {
    expect(verdictLabel('DIFFERENT')).toBe('Different');
    expect(OVERRIDE_OPTIONS.map((o) => o.value)).toEqual(['AGREED', 'DIFFERENT', 'UNCLEAR']);
  });

  test('summaryItems fills missing counts with 0', () => {
    const items = summaryItems({ AGREED: 2, UNCLEAR: 1 });
    expect(items.map((i) => i.text)).toEqual(['2 Agreed', '0 Different', '1 Unclear']);
    expect(items[1].appearance).toBe('removed');
    expect(summaryItems(null)).toHaveLength(3);
  });
});

describe('overrideControls', () => {
  test('"Actually the same" only for DIFFERENT / UNCLEAR', () => {
    expect(overrideControls(stateWith('REVEALED'), { verdict: 'DIFFERENT' }).showActuallySame).toBe(true);
    expect(overrideControls(stateWith('REVEALED'), { verdict: 'UNCLEAR' }).showActuallySame).toBe(true);
    expect(overrideControls(stateWith('REVEALED'), { verdict: 'AGREED' }).showActuallySame).toBe(false);
  });

  test('PM select only for the PM', () => {
    expect(overrideControls(stateWith('RESOLVING', true), { verdict: 'AGREED' }).showPmOverride).toBe(true);
    expect(overrideControls(stateWith('RESOLVING', false), { verdict: 'AGREED' }).showPmOverride).toBe(false);
  });

  test.each(['DONE', 'OPEN', 'CLOSED', 'DRAFT'])('everything hidden in %s', (status) => {
    expect(overrideControls(stateWith(status, true), { verdict: 'DIFFERENT' })).toEqual({
      showActuallySame: false,
      showPmOverride: false,
    });
  });

  test('handles missing input', () => {
    expect(overrideControls(null, null)).toEqual({ showActuallySame: false, showPmOverride: false });
  });
});

describe('override labels', () => {
  test('AI said only when overridden', () => {
    expect(aiSaidText({ aiVerdict: 'DIFFERENT', overriddenBy: 'pm-1' })).toBe('AI said Different');
    expect(aiSaidText({ aiVerdict: 'DIFFERENT', overriddenBy: null })).toBeNull();
    expect(isOverridden({ overriddenBy: 'pm-1' })).toBe(true);
    expect(isOverridden({})).toBe(false);
  });
});

describe('answerAuthor and groupTitle', () => {
  test('real user', () => {
    expect(answerAuthor({ accountId: 'a1', role: 'DEV', isYou: true })).toMatchObject({
      kind: 'user',
      accountId: 'a1',
      isYou: true,
    });
  });

  test('simulated teammate with a displayLabel is shown by that name', () => {
    const a = answerAuthor({ accountId: null, role: 'PM', simulated: true, displayLabel: 'Sim PM' });
    expect(a).toMatchObject({ kind: 'text', label: 'Sim PM' });
  });

  test('simulated teammate has no account', () => {
    const a = answerAuthor({ accountId: null, role: 'QA', simulated: true });
    expect(a.kind).toBe('text');
    expect(a.label).toMatch(/\(simulated\)$/);
    expect(a.isYou).toBe(false);
  });

  test('groupTitle numbers groups and tolerates empty outcome', () => {
    expect(groupTitle({ outcome: 'Rejected' }, 0)).toBe('Outcome 1: Rejected');
    expect(groupTitle({}, 1)).toBe('Outcome 2: No outcome given');
  });
});
