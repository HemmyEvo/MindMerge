import { pickRoundResolver } from './judgeRoutingHelpers';

describe('pickRoundResolver', () => {
  it('uses the Judge resolver only when judge is exactly true', () => {
    expect(pickRoundResolver({ judge: true })).toBe('getJudgeRoundState');
  });

  it('defaults to the live resolver', () => {
    expect(pickRoundResolver()).toBe('getRoundState');
    expect(pickRoundResolver({})).toBe('getRoundState');
    expect(pickRoundResolver({ judge: false })).toBe('getRoundState');
    expect(pickRoundResolver({ judge: 'true' })).toBe('getRoundState');
  });
});
