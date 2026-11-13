import { approvalReasons } from './approveHelpers';

const q = (position, text = 'What happens when the user submits twice?') => ({ id: `q${position}`, position, text });
const pm = { role: 'PM', isYou: true };
const dev = { role: 'DEV' };

describe('approvalReasons', () => {
  test('is empty for 3 valid questions and an invited player', () => {
    expect(approvalReasons({ questions: [q(1), q(2), q(3)], players: [pm, dev] })).toEqual([]);
  });

  test('flags too few and too many questions', () => {
    expect(approvalReasons({ questions: [q(1), q(2)], players: [pm, dev] })[0]).toMatch(/3 to 5 questions \(it has 2\)/);
    const six = [1, 2, 3, 4, 5, 6].map((n) => q(n));
    expect(approvalReasons({ questions: six, players: [pm, dev] })[0]).toMatch(/it has 6/);
  });

  test('flags a question whose trimmed text is too short or too long', () => {
    const reasons = approvalReasons({ questions: [q(1, '   short  '), q(2), q(3, 'x'.repeat(301))], players: [pm, dev] });
    expect(reasons).toHaveLength(2);
    expect(reasons[0]).toMatch(/Question 1/);
    expect(reasons[1]).toMatch(/Question 3/);
  });

  test('requires a player besides the PM', () => {
    expect(approvalReasons({ questions: [q(1), q(2), q(3)], players: [pm] })).toEqual([
      'Invite at least one player besides yourself.',
    ]);
  });

  test('reports every problem at once and tolerates missing state', () => {
    expect(approvalReasons({ questions: [], players: [] })).toHaveLength(2);
    expect(approvalReasons(null)).toHaveLength(2);
  });
});
