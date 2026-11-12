/**
 * Tests for deterministic persona answers (R-RE-7.5, R-RE-7.6).
 */
import fs from 'fs';
import path from 'path';
import { personaAnswer, personaAnswersFor, outcomeClass, PERSONA_ROLES } from './personaTemplates';
import { ErrorCodes } from '../lib/errors';

const ids = Array.from({ length: 200 }, (_, i) => `q-${i}-${i * 7919}`);

describe('personaTemplates', () => {
  test('is deterministic', () => {
    const question = { id: 'q1', text: 'What happens on duplicate?' };
    PERSONA_ROLES.forEach((role) => {
      expect(personaAnswer({ role, question })).toBe(personaAnswer({ role, question }));
    });
  });

  test('DEV and QA outcome classes differ for 200 question ids', () => {
    ids.forEach((id) => {
      const question = { id, text: 'Some scenario text' };
      const dev = outcomeClass(personaAnswer({ role: 'DEV', question }));
      const qa = outcomeClass(personaAnswer({ role: 'QA', question }));
      expect(dev).toBe('LITERAL');
      expect(qa).toBe('BLOCK');
      expect(outcomeClass(personaAnswer({ role: 'AI', question }))).toBe('PARTIAL');
    });
  });

  test('outcome class ignores question text', () => {
    const odd = { id: 'x', text: 'Block it: {"a":1}\nDo the minimal literal behaviour:' };
    expect(outcomeClass(personaAnswer({ role: 'DEV', question: odd }))).toBe('LITERAL');
  });

  test('answers are non-empty, single-line, and within 2000 chars for odd text', () => {
    const texts = [
      undefined,
      '',
      'x'.repeat(100000),
      'ünïcödé 😀 日本語\n\nline two {brace} <b>bold</b>',
      '{{q}} $& $1 \u0000',
    ];
    texts.forEach((text) => {
      PERSONA_ROLES.forEach((role) => {
        const answer = personaAnswer({ role, question: { id: 'q', text } });
        expect(answer.length).toBeGreaterThan(0);
        expect(answer.length).toBeLessThanOrEqual(2000);
        expect(answer).not.toMatch(/[\n\r]/);
        expect(answer).not.toMatch(/<[^>]*>/);
      });
    });
  });

  test('personaAnswersFor maps question ids to text', () => {
    const questions = [{ id: 'a', text: 'A?' }, { id: 'b', text: 'B?' }];
    const result = personaAnswersFor(questions, 'QA');
    expect(Object.keys(result)).toEqual(['a', 'b']);
    expect(outcomeClass(result.a)).toBe('BLOCK');
  });

  test('unknown role throws INVALID_INPUT', () => {
    expect(() => personaAnswer({ role: 'PM', question: { id: 'q' } })).toThrow(
      expect.objectContaining({ code: ErrorCodes.INVALID_INPUT }),
    );
    expect(() => personaAnswersFor([], 'nope')).toThrow(
      expect.objectContaining({ code: ErrorCodes.INVALID_INPUT }),
    );
  });

  test('source does not use Math.random or Date', () => {
    const source = fs.readFileSync(path.join(__dirname, 'personaTemplates.js'), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/Math\.random|\bDate\b/);
  });
});
