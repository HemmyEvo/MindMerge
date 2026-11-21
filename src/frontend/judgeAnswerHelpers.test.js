import { isReadyToSubmit, buildAnswersPayload, selectPick, setCustomText } from './judgeAnswerHelpers';

const questions = [{ id: 'q1' }, { id: 'q2' }];

describe('judgeAnswerHelpers', () => {
  test('not ready until every question has a pick or text', () => {
    let c = selectPick({}, 'q1', 'reject');
    expect(isReadyToSubmit(c, questions)).toBe(false);
    c = setCustomText(c, 'q2', '   ');
    expect(isReadyToSubmit(c, questions)).toBe(false);
    c = setCustomText(c, 'q2', 'my own answer');
    expect(isReadyToSubmit(c, questions)).toBe(true);
    expect(isReadyToSubmit(c, [])).toBe(false);
  });

  test('picking clears text and typing clears the pick', () => {
    let c = setCustomText({}, 'q1', 'hello');
    c = selectPick(c, 'q1', 'reject');
    expect(c.q1).toEqual({ pickKey: 'reject', text: '' });
    c = setCustomText(c, 'q1', 'again');
    expect(c.q1).toEqual({ pickKey: null, text: 'again' });
  });

  test('payload has exactly one of pickKey or text per question', () => {
    const c = { q1: { pickKey: 'reject', text: '' }, q2: { pickKey: null, text: '  free  ' } };
    expect(buildAnswersPayload(c)).toEqual([
      { questionId: 'q1', pickKey: 'reject' },
      { questionId: 'q2', text: 'free' },
    ]);
  });
});
