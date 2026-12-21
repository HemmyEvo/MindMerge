/**
 * In-platform notification service for MindMerge round invitations
 * and round openings (via Jira issue notifications).
 *
 * External webhooks are disabled so all data stays inside Atlassian
 * (required for Runs on Atlassian eligibility).
 */

import { getAppContext } from '@forge/api';

const APP_UUID_RE = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
const ALL_UUIDS_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Extracts the UUID from a Forge appId or ARI string. */
export function extractAppUuid(appId) {
  if (typeof appId !== 'string') return '';
  const match = appId.match(APP_UUID_RE);
  return match ? match[1] : '';
}

/**
 * Extracts the environment UUID from an environmentId or environmentAri.
 * An environmentAri looks like `ari:cloud:ecosystem::environment/<appId>/<envId>`,
 * so we take the last UUID rather than the first (which is the appId).
 */
export function extractEnvUuid(environmentId) {
  if (typeof environmentId !== 'string') return '';
  const matches = environmentId.match(ALL_UUIDS_RE);
  return matches && matches.length > 0 ? matches[matches.length - 1] : '';
}

/**
 * Builds a direct link to the MindMerge round (`/jira/apps/<appId>/<envId>/round/<issueKey>`),
 * falling back to `/browse/<issueKey>` only when app/environment IDs are unavailable.
 */
export function buildRoundUrl({ siteUrl, appId, environmentId, issueKey }) {
  const cleanSite = typeof siteUrl === 'string' ? siteUrl.trim().replace(/\/+$/, '') : '';
  const cleanKey = typeof issueKey === 'string' ? issueKey.trim() : '';
  if (!cleanSite || !cleanKey) return '';
  const appUuid = extractAppUuid(appId);
  const envId = extractEnvUuid(environmentId) || (typeof environmentId === 'string' ? environmentId.trim() : '');
  if (appUuid && envId) {
    return `${cleanSite}/jira/apps/${appUuid}/${envId}/round/${cleanKey}`;
  }
  return `${cleanSite}/browse/${cleanKey}`;
}

/**
 * Validates an optional webhook URL. Empty string is allowed (disables webhook).
 * Non-empty values must be public `https://` URLs (blocks localhost/private IPs).
 */
export function isValidWebhookUrl(raw) {
  if (raw === '' || raw === null || raw === undefined) return true;
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (_err) {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return false;
  }
  return true;
}

/** Builds a JSON payload compatible with Slack, Discord, Teams, and generic webhooks. */
export function buildRoundNotificationPayload({
  event,
  issueKey,
  summary,
  roundId,
  roles = [],
  timeLimitMinutes,
  roundUrl = '',
}) {
  const title = summary ? `${issueKey}: ${summary}` : issueKey;
  const roleText = roles.length > 0 ? ` (${roles.join(', ')})` : '';
  const baseText =
    event === 'mindmerge.round.opened'
      ? `MindMerge intent alignment is now OPEN for ${title}. Submit your private answers${timeLimitMinutes ? ` within ${timeLimitMinutes} min` : ''}.`
      : event === 'mindmerge.webhook.test'
        ? 'MindMerge webhook test successful! Team intent alignment notifications will appear here.'
        : `You have been invited to an intent alignment on ${title}${roleText}. Open MindMerge for Jira to review and answer privately.`;
  const text = roundUrl ? `${baseText}\nOpen MindMerge intent alignment: ${roundUrl}` : baseText;

  return {
    event,
    text,
    content: text,
    issueKey: issueKey || null,
    summary: summary || null,
    roundId: roundId || null,
    roles,
    timeLimitMinutes: timeLimitMinutes || null,
    ...(roundUrl ? { roundUrl } : {}),
  };
}

/** Escapes HTML special characters for safe email rendering. */
function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Builds clean plain-text and HTML email content with a direct round button. */
function buildEmailContent({ event, issueKey, summary, roles = [], timeLimitMinutes, roundUrl = '' }) {
  const title = summary ? `${issueKey}: ${summary}` : issueKey;
  const safeTitle = escapeHtml(title);
  const safeUrl = roundUrl ? escapeHtml(roundUrl) : '';
  const roleLabel = roles.length > 0 ? roles.join(', ') : '';
  const ctaButtonHtml = safeUrl
    ? `<p style="margin:16px 0 8px 0;"><a href="${safeUrl}" style="display:inline-block;background-color:#0052CC;color:#FFFFFF;font-weight:600;font-size:14px;line-height:20px;text-decoration:none;padding:10px 20px;border-radius:6px;"><span style="color:#FFFFFF;text-decoration:none;">Open alignment</span></a></p>`
    : '';

  if (event === 'mindmerge.round.opened') {
    const subject = `Intent alignment is open: ${title}`;
    const timeLine = timeLimitMinutes
      ? `Submit your private answers within ${timeLimitMinutes} minutes.`
      : 'Submit your private answers when you are ready.';
    const textBody = [
      `Hi,`,
      ``,
      `The intent alignment for ${title} is now open.`,
      timeLine,
      `Your answers stay private until everyone submits or the alignment closes.`,
      ...(roundUrl ? ['', `Open alignment:`, roundUrl] : []),
    ].join('\n');
    const htmlBody = [
      `<p>Hi,</p>`,
      `<p>The intent alignment for <strong>${safeTitle}</strong> is now open.</p>`,
      `<p>${escapeHtml(timeLine)} Your answers stay private until everyone submits or the alignment closes.</p>`,
      ctaButtonHtml,
    ].join('');
    return { subject, textBody, htmlBody };
  }

  const subject = `You're invited to an intent alignment: ${title}`;
  const roleSentence = roleLabel
    ? `You have been invited as ${roleLabel} to an intent alignment for ${title}.`
    : `You have been invited to an intent alignment for ${title}.`;
  const sep = roundUrl.includes('?') ? '&' : '?';
  const acceptUrl = roundUrl ? `${roundUrl}${sep}invite=accept` : '';
  const declineUrl = roundUrl ? `${roundUrl}${sep}invite=decline` : '';
  const inviteButtonsHtml = roundUrl
    ? `<p style="margin:16px 0 8px 0;"><a href="${escapeHtml(acceptUrl)}" style="display:inline-block;background-color:#0052CC;color:#FFFFFF;font-weight:600;font-size:14px;line-height:20px;text-decoration:none;padding:10px 20px;border-radius:6px;margin-right:8px;"><span style="color:#FFFFFF;text-decoration:none;">Accept round</span></a><a href="${escapeHtml(declineUrl)}" style="display:inline-block;background-color:#FFFFFF;color:#172B4D;border:1px solid #DFE1E6;font-weight:600;font-size:14px;line-height:20px;text-decoration:none;padding:10px 20px;border-radius:6px;"><span style="color:#172B4D;text-decoration:none;">Decline</span></a></p>`
    : '';
  const textBody = [
    `Hi,`,
    ``,
    roleSentence,
    `Review the scenario questions and submit your answers privately before coding begins.`,
    ...(roundUrl ? ['', `Accept round: ${acceptUrl}`, `Decline: ${declineUrl}`] : []),
  ].join('\n');
  const htmlBody = [
    `<p>Hi,</p>`,
    `<p>${roleLabel ? `You have been invited as <strong>${escapeHtml(roleLabel)}</strong> to an intent alignment for <strong>${safeTitle}</strong>.` : `You have been invited to an intent alignment for <strong>${safeTitle}</strong>.`}</p>`,
    `<p>Review the scenario questions and submit your answers privately before coding begins.</p>`,
    inviteButtonsHtml,
  ].join('');
  return { subject, textBody, htmlBody };
}

export function createNotificationService({
  notifyJiraUsers = null,
  getSiteUrl = null,
  getAppCtx = () => getAppContext(),
} = {}) {
  async function resolveRoundUrl(issueKey) {
    if (!issueKey) return '';
    let appId = '';
    let environmentId = '';
    try {
      const ctx = typeof getAppCtx === 'function' ? getAppCtx() : null;
      const appCandidates = [
        ctx && ctx.appId,
        ctx && ctx.appAri && ctx.appAri.appId,
        ctx && ctx.appAri ? String(ctx.appAri) : '',
        typeof process !== 'undefined' && process.env ? process.env.FORGE_APP_ID : '',
      ];
      appId = appCandidates.find((v) => extractAppUuid(typeof v === 'string' ? v : '')) || '';
      const envCandidates = [
        ctx && ctx.environmentId,
        ctx && ctx.environmentAri ? String(ctx.environmentAri) : '',
      ];
      environmentId = envCandidates.find((v) => typeof v === 'string' && v.trim()) || '';
    } catch (_err) {
      appId = '';
      environmentId = '';
    }
    let siteUrl = '';
    if (typeof getSiteUrl === 'function') {
      try {
        siteUrl = (await getSiteUrl()) || '';
      } catch (_err) {
        siteUrl = '';
      }
    }
    return buildRoundUrl({ siteUrl, appId, environmentId, issueKey });
  }

  async function sendJiraEmail({ issueKey, accountIds, subject, textBody, htmlBody, round }) {
    if (typeof notifyJiraUsers !== 'function') return { sent: false, reason: 'NOT_CONFIGURED' };
    const ids = [...new Set((Array.isArray(accountIds) ? accountIds : []).filter(Boolean))];
    if (!issueKey || ids.length === 0) return { sent: false, reason: 'NO_RECIPIENTS' };
    try {
      return await notifyJiraUsers({
        issueKey,
        accountIds: ids,
        subject,
        textBody,
        htmlBody,
        round,
      });
    } catch (_err) {
      return { sent: false, reason: 'ERROR' };
    }
  }

  async function notifyRoundInvited({ issueKey, summary, invitees = [], round } = {}) {
    try {
      const roles = [...new Set(invitees.map((i) => i && i.role).filter(Boolean))];
      const accountIds = invitees.map((i) => i && i.accountId).filter(Boolean);
      const roundUrl = await resolveRoundUrl(issueKey);
      const emailContent = buildEmailContent({
        event: 'mindmerge.round.invited',
        issueKey,
        summary,
        roles,
        roundUrl,
      });
      const emailResult = await sendJiraEmail({
        issueKey,
        accountIds,
        ...emailContent,
        round,
      });
      return {
        sent: Boolean(emailResult.sent),
        email: emailResult,
      };
    } catch (_err) {
      return { sent: false, reason: 'ERROR' };
    }
  }

  async function notifyRoundOpened({ issueKey, summary, timeLimitMinutes, accountIds = [], round } = {}) {
    try {
      const roundUrl = await resolveRoundUrl(issueKey);
      const emailContent = buildEmailContent({
        event: 'mindmerge.round.opened',
        issueKey,
        summary,
        timeLimitMinutes,
        roundUrl,
      });
      const emailResult = await sendJiraEmail({
        issueKey,
        accountIds,
        ...emailContent,
        round,
      });
      return {
        sent: Boolean(emailResult.sent),
        email: emailResult,
      };
    } catch (_err) {
      return { sent: false, reason: 'ERROR' };
    }
  }

  return { notifyRoundInvited, notifyRoundOpened };
}
