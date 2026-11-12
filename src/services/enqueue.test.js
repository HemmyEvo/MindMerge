/**
 * Regression test for the "Event body must be an object" queue error.
 *
 * Runs the REAL @forge/events validator (validatePushEvents) against the
 * exact event our producer pushes, so a wrong event shape fails here
 * instead of on the deployed site.
 */
import { validatePushEvents } from '@forge/events/out/validators';

const mockPush = jest.fn(async () => ({ jobId: 'job-1' }));
jest.mock('@forge/events', () => ({
  Queue: jest.fn().mockImplementation(() => ({ push: mockPush })),
}));

// Imported after the mock so defaultEnqueue uses the fake Queue.
import { defaultEnqueue, QUESTION_GENERATION_QUEUE, ANSWER_COMPARISON_QUEUE } from './roundService';

describe('defaultEnqueue event shape', () => {
  beforeEach(() => mockPush.mockClear());

  test.each([QUESTION_GENERATION_QUEUE, ANSWER_COMPARISON_QUEUE])('%s: pushes { body: { roundId } }', async (queueKey) => {
    await defaultEnqueue(queueKey, { roundId: 'r1' });
    expect(mockPush).toHaveBeenCalledWith({ body: { roundId: 'r1' } });
  });

  test('the pushed event passes the real @forge/events validator', async () => {
    await defaultEnqueue(QUESTION_GENERATION_QUEUE, { roundId: 'r1' });
    const event = mockPush.mock.calls[0][0];
    expect(() => validatePushEvents(event)).not.toThrow();
  });

  test('the old bare payload is rejected by the validator (documents the bug)', () => {
    expect(() => validatePushEvents({ roundId: 'r1' })).toThrow(/body must be an object/i);
  });
});
