/**
 * jiraClient.searchJql optional page token (global-page-ui task 12.12,
 * R-GP-22.2, R-GP-22.4). The Forge api is mocked.
 */
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: {},
  route: (strings, ...values) =>
    strings.reduce((out, part, i) => out + part + (i < values.length ? encodeURIComponent(values[i]) : ''), ''),
  assumeTrustedRoute: (s) => s,
}));

import api from '@forge/api';
import { createJiraClient } from './jiraClient';

function mockApi() {
  const requests = [];
  api.asUser = () => ({
    requestJira: async (...a) => {
      requests.push(a);
      return { ok: true, status: 200, json: async () => ({ issues: [] }) };
    },
  });
  return requests;
}

describe('searchJql nextPageToken', () => {
  it('leaves the body unchanged when no token is given', async () => {
    const requests = mockApi();
    await createJiraClient().searchJql('project = A', ['summary'], 20);
    const [url, opts] = requests[0];
    expect(url).toBe('/rest/api/3/search/jql');
    expect(opts.method).toBe('POST');
    expect(opts.body).toBe(JSON.stringify({ jql: 'project = A', fields: ['summary'], maxResults: 20 }));
    expect(JSON.parse(opts.body)).not.toHaveProperty('nextPageToken');
  });

  it('puts a non-empty token in the body', async () => {
    const requests = mockApi();
    await createJiraClient().searchJql('project = A', ['summary'], 20, 'tok123');
    expect(JSON.parse(requests[0][1].body)).toEqual({
      jql: 'project = A',
      fields: ['summary'],
      maxResults: 20,
      nextPageToken: 'tok123',
    });
  });

  it('omits an empty-string token', async () => {
    const requests = mockApi();
    await createJiraClient().searchJql('project = A', ['summary'], 20, '');
    expect(JSON.parse(requests[0][1].body)).not.toHaveProperty('nextPageToken');
  });
});
