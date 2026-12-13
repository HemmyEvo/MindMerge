import { SCRIPTED_QUESTIONS, buildJudgeQuestions } from './scriptedQuestions.js';
import { getJudgeSampleContext } from './sampleContext.js';
import { MAX_ANSWER_LENGTH } from '../services/roundService.js';

/** Every ref the sample context offers (story, pages, past bugs). */
function sampleRefs() {
  const ctx = getJudgeSampleContext();
  return new Set(
    [ctx.story, ...ctx.pages, ...ctx.pastBugs].map((item) => item.source_ref).filter(Boolean),
  );
}

describe('scripted judge questions', () => {
  test('has 5 questions with unique ids q1 to q5', () => {
    expect(SCRIPTED_QUESTIONS).toHaveLength(5);
    expect(SCRIPTED_QUESTIONS.map((q) => q.id)).toEqual(['q1', 'q2', 'q3', 'q4', 'q5']);
  });

  test('every source_ref exists in the sample context', () => {
    const refs = sampleRefs();
    for (const q of SCRIPTED_QUESTIONS) {
      expect(q.source_refs.length).toBeGreaterThan(0);
      for (const ref of q.source_refs) expect(refs.has(ref)).toBe(true);
    }
  });

  test('picks: 4 per question, unique pickKey, answer within limit', () => {
    for (const q of SCRIPTED_QUESTIONS) {
      expect(q.picks).toHaveLength(4);
      const keys = q.picks.map((p) => p.pickKey);
      expect(new Set(keys).size).toBe(keys.length);
      for (const p of q.picks) {
        expect(p.label.length).toBeGreaterThan(0);
        expect(p.answerText.trim().length).toBeGreaterThan(0);
        expect(p.answerText.length).toBeLessThanOrEqual(MAX_ANSWER_LENGTH);
      }
    }
  });

  test('buildJudgeQuestions returns saved-question rows tagged JUDGE', () => {
    const rows = buildJudgeQuestions('round-1');
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      expect(row.origin).toBe('JUDGE');
      expect(row.generation).toBe(1);
      expect(row).not.toHaveProperty('picks');
    }
  });
});
