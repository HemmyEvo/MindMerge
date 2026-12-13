import { getJudgeSampleContext } from './sampleContext';
import { JUDGE_ISSUE_KEY, SAMPLE_SOURCE_REFS, SAMPLE_STORY_TEXT } from './sampleStory';
import { computeRisk } from '../services/riskService';

describe('getJudgeSampleContext', () => {
  it('returns the context shape with the SUB-77 key', () => {
    const ctx = getJudgeSampleContext();
    expect(Object.keys(ctx).sort()).toEqual(['pages', 'pastBugs', 'source', 'source_ref', 'story', 'warnings']);
    expect(ctx.source).toBe('SAMPLE');
    expect(ctx.source_ref).toBe('SUB-77');
    expect(ctx.story.key).toBe(JUDGE_ISSUE_KEY);
    expect(ctx.story.text).toBe(SAMPLE_STORY_TEXT);
    expect(ctx.pastBugs).toHaveLength(4);
    expect(ctx.pages).toHaveLength(1);
    ctx.pastBugs.forEach((bug) => expect(bug.source_ref).toBeTruthy());
  });

  it('exposes source refs that exist in the context', () => {
    const ctx = getJudgeSampleContext();
    const known = new Set([
      ctx.story.key,
      ...ctx.pastBugs.map((b) => b.key),
      ...ctx.pages.map((p) => p.source_ref),
    ]);
    Object.values(SAMPLE_SOURCE_REFS).forEach((ref) => expect(known.has(ref)).toBe(true));
  });

  it('works with computeRisk', () => {
    const risk = computeRisk(getJudgeSampleContext());
    expect(['LOW', 'MEDIUM', 'HIGH']).toContain(risk.level);
    expect(Array.isArray(risk.flags)).toBe(true);
  });
});
