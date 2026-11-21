import { parseInput, MAX_INPUT_LENGTH } from './schemas';

describe('schemas allowLong', () => {
  test('normal fields stay capped at 4,000 even with a larger maxLength', () => {
    const fields = { a: { type: 'string', required: true, maxLength: 60000 } };
    expect(() => parseInput(fields, { a: 'x'.repeat(MAX_INPUT_LENGTH + 1) })).toThrow(/too long/);
    expect(parseInput(fields, { a: 'x'.repeat(MAX_INPUT_LENGTH) }).a).toHaveLength(4000);
  });

  test('allowLong fields use their own maxLength', () => {
    const fields = { a: { type: 'string', required: true, maxLength: 60000, allowLong: true } };
    expect(parseInput(fields, { a: 'x'.repeat(60000) }).a).toHaveLength(60000);
    expect(() => parseInput(fields, { a: 'x'.repeat(60001) })).toThrow(/too long/);
  });
});
