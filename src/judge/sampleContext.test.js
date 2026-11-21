import { getJudgeSampleContext } from './sampleContext';
import { JUDGE_ISSUE_KEY, SAMPLE_SOURCE_REFS } from './sampleStory';
import { computeRisk } from '../services/riskService';

describe('getJudgeSampleContext', () => {
  it('returns the context shape with the JUDGE-SAMPLE key', () => {
    const ctx = getJudgeSampleContext();
    expect(Object.keys(ctx).sort()).toEqual(['pages', 'pastBugs', 'source', 'source_ref', 'story', 'warnings']);
    expect(ctx.source).toBe('SAMPLE');
    expect(ctx.source_ref).toBe('JUDGE-SAMPLE');
    expect(ctx.story.key).toBe(JUDGE_ISSUE_KEY);
    expect(ctx.story.text).toBe('As a shopper, I can apply a discount code at checkout.');
    expect(ctx.pastBugs).toHaveLength(2);
    ctx.pastBugs.forEach((bug) => expect(bug.source_ref).toBeTruthy());
  });

  it('exposes source refs that exist in the context', () => {
    const ctx = getJudgeSampleContext();
    const known = new Set([ctx.story.key, ...ctx.pastBugs.map((b) => b.key)]);
    Object.values(SAMPLE_SOURCE_REFS).forEach((ref) => expect(known.has(ref)).toBe(true));
  });

  it('works with computeRisk', () => {
    const risk = computeRisk(getJudgeSampleContext());
    expect(['LOW', 'MEDIUM', 'HIGH']).toContain(risk.level);
    expect(Array.isArray(risk.flags)).toBe(true);
  });
});
