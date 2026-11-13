import { validateAgainstSchema } from './schemaValidator';

// The strict question schema from design.md.
const questionSchema = {
  type: 'object',
  required: ['questions'],
  additionalProperties: false,
  properties: {
    questions: {
      type: 'array',
      minItems: 3,
      maxItems: 5,
      items: {
        type: 'object',
        required: ['text', 'why_asked', 'source_refs'],
        additionalProperties: false,
        properties: {
          text: { type: 'string', minLength: 10, maxLength: 300 },
          why_asked: { type: 'string', maxLength: 300 },
          source_refs: {
            type: 'array',
            minItems: 1,
            items: { type: 'string' },
          },
        },
      },
    },
  },
};

const goodQuestion = {
  text: 'What happens if the user submits an empty form?',
  why_asked: 'Acceptance criteria are silent on empty input.',
  source_refs: ['PROJ-1'],
};

describe('validateAgainstSchema', () => {
  test('accepts a valid question payload', () => {
    const data = { questions: [goodQuestion, goodQuestion, goodQuestion] };
    expect(validateAgainstSchema(questionSchema, data)).toEqual({
      valid: true,
      errors: [],
    });
  });

  test('rejects wrong type, missing required, and extra properties', () => {
    expect(validateAgainstSchema(questionSchema, []).valid).toBe(false);
    expect(validateAgainstSchema(questionSchema, {}).errors[0]).toMatch(
      /missing required property "questions"/
    );
    const extra = { questions: [goodQuestion, goodQuestion, goodQuestion], x: 1 };
    expect(validateAgainstSchema(questionSchema, extra).errors[0]).toMatch(
      /unexpected property "x"/
    );
  });

  test('enforces item counts and string lengths with paths', () => {
    const tooFew = { questions: [goodQuestion] };
    expect(validateAgainstSchema(questionSchema, tooFew).errors[0]).toMatch(
      /at least 3 items/
    );

    const shortText = { ...goodQuestion, text: 'short' };
    const result = validateAgainstSchema(questionSchema, {
      questions: [shortText, goodQuestion, goodQuestion],
    });
    expect(result.errors).toEqual([
      '$.questions[0].text: must be at least 10 characters',
    ]);
  });

  test('supports enum, integer and null, and does not leak values', () => {
    const schema = { type: 'string', enum: ['AGREED', 'DIFFERENT'] };
    expect(validateAgainstSchema(schema, 'AGREED').valid).toBe(true);
    const bad = validateAgainstSchema(schema, 'secret-customer-text');
    expect(bad.valid).toBe(false);
    expect(bad.errors.join()).not.toMatch(/secret-customer-text/);
    expect(validateAgainstSchema({ type: 'integer' }, 1.5).valid).toBe(false);
    expect(validateAgainstSchema({ type: 'null' }, null).valid).toBe(true);
  });

  test('throws on unsupported schema keywords', () => {
    expect(() =>
      validateAgainstSchema({ type: 'string', pattern: '^a' }, 'abc')
    ).toThrow(/Unsupported schema keyword "pattern"/);
  });
});
