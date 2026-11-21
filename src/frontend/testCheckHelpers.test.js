import {
  MAX_TESTS,
  MAX_TEXT_FIELD,
  emptyTest,
  labelAppearance,
  orderExamplesForDisplay,
  toPayload,
  validateTests,
} from './testCheckHelpers';

const good = (over = {}) => ({ ...emptyTest(), name: 'Login works', description: 'User logs in', ...over });

describe('emptyTest', () => {
  test('returns blank fields with unique row keys', () => {
    const a = emptyTest();
    const b = emptyTest();
    expect(a).toMatchObject({ name: '', description: '', steps: '', expected: '' });
    expect(a.rowKey).not.toBe(b.rowKey);
  });
});

describe('validateTests', () => {
  test('accepts a valid list', () => {
    expect(validateTests([good()])).toMatchObject({ valid: true, formError: null });
  });

  test('rejects an empty list', () => {
    const r = validateTests([]);
    expect(r.valid).toBe(false);
    expect(r.formError).toMatch(/at least one/i);
  });

  test('rejects more than 50 tests', () => {
    const r = validateTests(Array.from({ length: MAX_TESTS + 1 }, () => good()));
    expect(r.valid).toBe(false);
    expect(r.formError).toMatch(/50/);
  });

  test('requires name and description', () => {
    const r = validateTests([good({ name: '  ', description: '' })]);
    expect(r.valid).toBe(false);
    expect(r.rowErrors[0].name).toBeTruthy();
    expect(r.rowErrors[0].description).toBeTruthy();
  });

  test('rejects a field over 4,000 characters without echoing it', () => {
    const r = validateTests([good({ steps: 'x'.repeat(MAX_TEXT_FIELD + 1) })]);
    expect(r.valid).toBe(false);
    expect(r.rowErrors[0].steps).not.toContain('xxx');
  });

  test('rejects a total over 60,000 characters', () => {
    // 16 tests x 4,000 characters = 64,000.
    const tests = Array.from({ length: 16 }, () => good({ description: 'y'.repeat(MAX_TEXT_FIELD) }));
    const r = validateTests(tests);
    expect(r.valid).toBe(false);
    expect(r.formError).toMatch(/60000/);
  });
});

describe('toPayload', () => {
  test('trims, drops empty optionals and local keys', () => {
    const out = toPayload([good({ name: ' A ', steps: '  ', expected: ' ok ' })]);
    expect(out).toEqual([{ name: 'A', description: 'User logs in', expected: 'ok' }]);
  });
});

describe('orderExamplesForDisplay', () => {
  test('orders CONTRADICTS, MISSING, COVERED and is stable', () => {
    const input = [
      { exampleId: 'a', label: 'COVERED' },
      { exampleId: 'b', label: 'MISSING' },
      { exampleId: 'c', label: 'CONTRADICTS' },
      { exampleId: 'd', label: 'COVERED' },
      { exampleId: 'e', label: 'MISSING' },
      { exampleId: 'f', label: 'CONTRADICTS' },
    ];
    const copy = [...input];
    expect(orderExamplesForDisplay(input).map((e) => e.exampleId)).toEqual(['c', 'f', 'b', 'e', 'a', 'd']);
    expect(input).toEqual(copy); // not mutated
  });

  test('handles non-arrays and unknown labels', () => {
    expect(orderExamplesForDisplay(null)).toEqual([]);
    const out = orderExamplesForDisplay([{ exampleId: 'x', label: '?' }, { exampleId: 'y', label: 'COVERED' }]);
    expect(out.map((e) => e.exampleId)).toEqual(['y', 'x']);
  });
});

describe('labelAppearance', () => {
  test('maps labels to Lozenge appearances', () => {
    expect(labelAppearance('COVERED')).toBe('success');
    expect(labelAppearance('CONTRADICTS')).toBe('removed');
    expect(labelAppearance('MISSING')).toBe('moved');
    expect(labelAppearance('other')).toBe('default');
  });
});
