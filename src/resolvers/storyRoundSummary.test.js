/**
 * getStoryRoundSummary resolver (global-page-improvements task 5.1, D5).
 * Order: key pattern check, asUser view check, then the service.
 * The caller comes from the signed context, never the payload.
 */
jest.mock('@forge/events', () => ({ Queue: jest.fn() }));
jest.mock('../services/jiraClient', () => ({ createJiraClient: jest.fn() }));
jest.mock('../services/riskPreview', () => ({ getRiskPreview: jest.fn() }));
jest.mock('../services/roundService', () => ({
  roundService: { getStoryRoundSummary: jest.fn() },
  MAX_ANSWER_LENGTH: 2000,
}));

import { roundService } from '../services/roundService';
import { createJiraClient } from '../services/jiraClient';
import { getStoryRoundSummary } from './index';

const req = (payload) => ({ context: { accountId: 'real-user' }, payload });

beforeEach(() => jest.resetAllMocks());

describe('getStoryRoundSummary resolver (Requirements 13.1, 14.6)', () => {
  test('checks view permission with the Jira client, then calls the service with the context caller', async () => {
    const getIssue = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    createJiraClient.mockReturnValue({ getIssue });
    roundService.getStoryRoundSummary.mockResolvedValue({ phase: 'ACTIVE', status: 'OPEN', isMember: false });

    const res = await getStoryRoundSummary(req({ issueKey: 'KAN-7', accountId: 'evil' }));

    expect(res).toEqual({ phase: 'ACTIVE', status: 'OPEN', isMember: false });
    expect(getIssue).toHaveBeenCalledWith('KAN-7', ['summary']);
    expect(roundService.getStoryRoundSummary).toHaveBeenCalledWith({ issueKey: 'KAN-7', accountId: 'real-user' });
  });

  test('a bad key is INVALID_INPUT before Jira or the service is called', async () => {
    const res = await getStoryRoundSummary(req({ issueKey: 'kan-7" OR 1=1' }));
    expect(res.error.code).toBe('INVALID_INPUT');
    expect(createJiraClient).not.toHaveBeenCalled();
    expect(roundService.getStoryRoundSummary).not.toHaveBeenCalled();
  });

  test('an issue the caller cannot see is NOT_FOUND and the service is not called', async () => {
    createJiraClient.mockReturnValue({ getIssue: jest.fn().mockResolvedValue({ ok: false, status: 404 }) });
    const res = await getStoryRoundSummary(req({ issueKey: 'KAN-7' }));
    expect(res.error.code).toBe('NOT_FOUND');
    expect(roundService.getStoryRoundSummary).not.toHaveBeenCalled();
  });
});
