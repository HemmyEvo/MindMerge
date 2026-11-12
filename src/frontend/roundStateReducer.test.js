import { initialRoundState, roundStateReducer } from './roundStateReducer';

const err = { code: 'NETWORK', message: 'x', retryable: true };

describe('roundStateReducer', () => {
  test('starts in loading', () => {
    expect(initialRoundState.status).toBe('loading');
  });

  test('LOAD_SUCCESS leaves loading and clears the error', () => {
    const next = roundStateReducer({ status: 'loading', data: null, error: err }, { type: 'LOAD_SUCCESS', data: { round: null } });
    expect(next).toEqual({ status: 'data', data: { round: null }, error: null });
  });

  test('LOAD_FAILURE on the first load shows the error screen, not a spinner', () => {
    const next = roundStateReducer(initialRoundState, { type: 'LOAD_FAILURE', error: err, showSpinner: true });
    expect(next.status).toBe('error');
    expect(next.error).toBe(err);
  });

  test('retry cycle: error -> loading -> data', () => {
    let s = roundStateReducer(initialRoundState, { type: 'LOAD_FAILURE', error: err, showSpinner: true });
    s = roundStateReducer(s, { type: 'LOAD_START', showSpinner: true });
    expect(s.status).toBe('loading');
    expect(s.error).toBeNull();
    s = roundStateReducer(s, { type: 'LOAD_SUCCESS', data: { a: 1 } });
    expect(s.status).toBe('data');
  });

  test('a failed retry returns to error, never stays loading', () => {
    let s = roundStateReducer(initialRoundState, { type: 'LOAD_START', showSpinner: true });
    s = roundStateReducer(s, { type: 'LOAD_FAILURE', error: err, showSpinner: true });
    expect(s.status).toBe('error');
  });

  test('quiet reload does not flash the spinner', () => {
    const s = { status: 'data', data: { a: 1 }, error: null };
    expect(roundStateReducer(s, { type: 'LOAD_START', showSpinner: false })).toBe(s);
  });

  test('quiet reload failure keeps the data on screen', () => {
    const s = { status: 'data', data: { a: 1 }, error: null };
    const next = roundStateReducer(s, { type: 'LOAD_FAILURE', error: err, showSpinner: false });
    expect(next.status).toBe('data');
    expect(next.data).toEqual({ a: 1 });
    expect(next.error).toBe(err);
  });

  test('every failure/success action ends with status other than loading', () => {
    ['LOAD_SUCCESS', 'LOAD_FAILURE'].forEach((type) => {
      [true, false].forEach((showSpinner) => {
        const next = roundStateReducer(
          { status: 'loading', data: null, error: null },
          { type, data: {}, error: err, showSpinner }
        );
        expect(next.status).not.toBe('loading');
      });
    });
  });

  test('unknown actions leave state unchanged', () => {
    expect(roundStateReducer(initialRoundState, { type: 'NOPE' })).toBe(initialRoundState);
  });
});
