import {
  validateQuestionText,
  validateWhyAsked,
  validateOptions,
  questionCount,
  removeRule,
  addRule,
  regenerationsLeft,
  regenerateRule,
} from './questionEditHelpers';
import * as clientLimits from './constants';
import { QUESTION_SCHEMA, MIN_QUESTIONS, MAX_QUESTIONS } from '../ai/tasks/questionWriter';
import { MAX_REGENERATIONS } from '../lib/limits';

describe('frontend limits match the server', () => {
  test('constants mirror the AI schema and shared limits', () => {
    const item = QUESTION_SCHEMA.properties.questions.items.properties;
    expect(clientLimits.MIN_QUESTION_LENGTH).toBe(item.text.minLength);
    expect(clientLimits.MAX_QUESTION_LENGTH).toBe(item.text.maxLength);
    expect(clientLimits.MAX_WHY_LENGTH).toBe(item.why_asked.maxLength);
    expect(clientLimits.MIN_QUESTIONS).toBe(MIN_QUESTIONS);
    expect(clientLimits.MAX_QUESTIONS).toBe(MAX_QUESTIONS);
    expect(clientLimits.MAX_REGENERATIONS).toBe(MAX_REGENERATIONS);
  });
});

describe('validateQuestionText', () => {
  test('accepts 10 to 300 trimmed characters', () => {
    expect(validateQuestionText('a'.repeat(10))).toBeNull();
    expect(validateQuestionText(`  ${'a'.repeat(300)}  `)).toBeNull();
  });

  test('rejects too short, too long, blank and non-strings', () => {
    expect(validateQuestionText('a'.repeat(9))).toMatch(/between 10 and 300/);
    expect(validateQuestionText('a'.repeat(301))).toMatch(/between 10 and 300/);
    expect(validateQuestionText('          ')).not.toBeNull();
    expect(validateQuestionText(undefined)).not.toBeNull();
  });
});

describe('validateWhyAsked', () => {
  test('is optional and capped at 300', () => {
    expect(validateWhyAsked('')).toBeNull();
    expect(validateWhyAsked(undefined)).toBeNull();
    expect(validateWhyAsked('a'.repeat(300))).toBeNull();
    expect(validateWhyAsked('a'.repeat(301))).toMatch(/at most 300/);
  });
});

describe('count rules', () => {
  test('questionCount handles missing data', () => {
    expect(questionCount(null)).toBe(0);
    expect(questionCount({ questions: [1, 2] })).toBe(2);
  });

  test('remove is blocked at the minimum', () => {
    expect(removeRule(1).allowed).toBe(false);
    expect(removeRule(1).reason).toMatch(/at least 1/);
    expect(removeRule(2)).toEqual({ allowed: true, reason: null });
  });

  test('add is blocked at the maximum', () => {
    expect(addRule(5).allowed).toBe(false);
    expect(addRule(5).reason).toMatch(/at most 5/);
    expect(addRule(4)).toEqual({ allowed: true, reason: null });
  });

  test('validateOptions checks count and length', () => {
    expect(validateOptions(['Option A', 'Option B'])).toBeNull();
    expect(validateOptions(['1', '2', '3', '4', '5', '6'])).toMatch(/at most 5/);
    expect(validateOptions(['x'.repeat(201)])).toMatch(/at most 200/);
  });
});

describe('regeneration rules', () => {
  test('uses the server value, clamped, defaulting to the maximum', () => {
    expect(regenerationsLeft({ regenerationsLeft: 1 })).toBe(1);
    expect(regenerationsLeft({ regenerationsLeft: -2 })).toBe(0);
    expect(regenerationsLeft({ regenerationsLeft: 9 })).toBe(3);
    expect(regenerationsLeft({})).toBe(3);
    expect(regenerationsLeft(null)).toBe(3);
  });

  test('regenerate is disabled at zero', () => {
    expect(regenerateRule({ regenerationsLeft: 0 })).toMatchObject({ allowed: false, left: 0 });
    expect(regenerateRule({ regenerationsLeft: 2 })).toMatchObject({ allowed: true, left: 2, reason: null });
  });
});
