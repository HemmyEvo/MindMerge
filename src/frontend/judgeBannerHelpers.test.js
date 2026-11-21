import { SANDBOX_BANNER_TEXT, SANDBOX_BANNER_TITLE, RESET_LABEL } from './judgeBannerHelpers';

describe('judgeBannerHelpers', () => {
  test('exposes the exact banner copy and reset label', () => {
    expect(SANDBOX_BANNER_TEXT).toBe('Sandbox, nothing is written to Jira');
    expect(SANDBOX_BANNER_TITLE).toBe('Sandbox');
    expect(RESET_LABEL).toBe('Reset');
  });
});
