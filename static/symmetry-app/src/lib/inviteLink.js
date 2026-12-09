import { isAppId } from './mcpInfo';

/**
 * Builds a shareable Jira Global Page URL for a MindMerge round.
 * Falls back to `/browse/<issueKey>` when app/environment IDs are missing.
 */
export function buildRoundInviteUrl({ siteUrl, appId, environmentId, issueKey }) {
  const cleanSite = typeof siteUrl === 'string' ? siteUrl.replace(/\/+$/, '') : '';
  const cleanKey = typeof issueKey === 'string' ? issueKey.trim() : '';
  if (!cleanSite || !cleanKey) return '';
  if (isAppId(appId) && typeof environmentId === 'string' && environmentId.trim()) {
    return `${cleanSite}/jira/apps/${appId}/${environmentId.trim()}/round/${cleanKey}`;
  }
  return `${cleanSite}/browse/${cleanKey}`;
}
