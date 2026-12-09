/**
 * Outbound webhook notification service for MindMerge round invitations
 * and round openings (Slack, Discord, Microsoft Teams, or generic HTTPS webhooks).
 *
 * All sends are best-effort and time-bounded so a slow or failing webhook
 * never blocks PM actions like inviting players or approving questions.
 */

const WEBHOOK_TIMEOUT_MS = 4000;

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
}) {
  const title = summary ? `${issueKey}: ${summary}` : issueKey;
  const roleText = roles.length > 0 ? ` (${roles.join(', ')})` : '';
  const text =
    event === 'mindmerge.round.opened'
      ? `MindMerge round is now OPEN for ${title}. Submit your private answers${timeLimitMinutes ? ` within ${timeLimitMinutes} min` : ''}.`
      : event === 'mindmerge.webhook.test'
        ? 'MindMerge webhook test successful! Team round notifications will appear here.'
        : `You have been invited to a MindMerge alignment round on ${title}${roleText}. Open MindMerge for Jira to review and answer privately.`;

  return {
    event,
    text,
    content: text,
    issueKey: issueKey || null,
    summary: summary || null,
    roundId: roundId || null,
    roles,
    timeLimitMinutes: timeLimitMinutes || null,
  };
}

export function createNotificationService({
  getStoredSettings,
  fetchImpl = typeof fetch === 'function' ? fetch : null,
  notifyJiraUsers = null,
} = {}) {
  async function postWebhook(webhookUrl, payload) {
    const url = typeof webhookUrl === 'string' ? webhookUrl.trim() : '';
    if (!url) return { sent: false, reason: 'NOT_CONFIGURED' };
    if (!isValidWebhookUrl(url)) return { sent: false, reason: 'INVALID_URL' };
    if (typeof fetchImpl !== 'function') return { sent: false, reason: 'FETCH_UNAVAILABLE' };

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS) : null;

    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {}),
      });
      return { sent: Boolean(res && res.ok), status: res ? res.status : 0 };
    } catch (err) {
      return { sent: false, reason: err && err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR' };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function resolveWebhookUrl() {
    if (typeof getStoredSettings !== 'function') return '';
    const settings = await getStoredSettings();
    return settings && typeof settings.notificationWebhookUrl === 'string'
      ? settings.notificationWebhookUrl.trim()
      : '';
  }

  async function sendJiraEmail({ issueKey, summary, accountIds, subject, text, round }) {
    if (typeof notifyJiraUsers !== 'function') return { sent: false, reason: 'NOT_CONFIGURED' };
    const ids = [...new Set((Array.isArray(accountIds) ? accountIds : []).filter(Boolean))];
    if (!issueKey || ids.length === 0) return { sent: false, reason: 'NO_RECIPIENTS' };
    const title = summary ? `${issueKey}: ${summary}` : issueKey;
    try {
      return await notifyJiraUsers({
        issueKey,
        accountIds: ids,
        subject: subject || `MindMerge: ${title}`,
        textBody: text,
        htmlBody: `<p>${String(text || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`,
        round,
      });
    } catch (_err) {
      return { sent: false, reason: 'ERROR' };
    }
  }

  async function notifyRoundInvited({ issueKey, summary, roundId, invitees = [], round } = {}) {
    try {
      const roles = [...new Set(invitees.map((i) => i && i.role).filter(Boolean))];
      const accountIds = invitees.map((i) => i && i.accountId).filter(Boolean);
      const payload = buildRoundNotificationPayload({
        event: 'mindmerge.round.invited',
        issueKey,
        summary,
        roundId,
        roles,
      });
      const emailResult = await sendJiraEmail({
        issueKey,
        summary,
        accountIds,
        subject: `MindMerge round invitation: ${issueKey}`,
        text: payload.text,
        round,
      });
      const webhookUrl = await resolveWebhookUrl();
      const webhookResult = webhookUrl ? await postWebhook(webhookUrl, payload) : { sent: false, reason: 'NOT_CONFIGURED' };
      return {
        sent: Boolean(emailResult.sent || webhookResult.sent),
        email: emailResult,
        webhook: webhookResult,
        ...(webhookResult.status ? { status: webhookResult.status } : {}),
      };
    } catch (_err) {
      return { sent: false, reason: 'ERROR' };
    }
  }

  async function notifyRoundOpened({ issueKey, summary, roundId, timeLimitMinutes, accountIds = [], round } = {}) {
    try {
      const payload = buildRoundNotificationPayload({
        event: 'mindmerge.round.opened',
        issueKey,
        summary,
        roundId,
        timeLimitMinutes,
      });
      const emailResult = await sendJiraEmail({
        issueKey,
        summary,
        accountIds,
        subject: `MindMerge round is open: ${issueKey}`,
        text: payload.text,
        round,
      });
      const webhookUrl = await resolveWebhookUrl();
      const webhookResult = webhookUrl ? await postWebhook(webhookUrl, payload) : { sent: false, reason: 'NOT_CONFIGURED' };
      return {
        sent: Boolean(emailResult.sent || webhookResult.sent),
        email: emailResult,
        webhook: webhookResult,
        ...(webhookResult.status ? { status: webhookResult.status } : {}),
      };
    } catch (_err) {
      return { sent: false, reason: 'ERROR' };
    }
  }

  async function sendTestNotification({ webhookUrl } = {}) {
    const target = typeof webhookUrl === 'string' && webhookUrl.trim() ? webhookUrl.trim() : await resolveWebhookUrl();
    if (!target) return { sent: false, reason: 'NOT_CONFIGURED' };
    const payload = buildRoundNotificationPayload({ event: 'mindmerge.webhook.test', issueKey: 'TEST' });
    return postWebhook(target, payload);
  }

  return { notifyRoundInvited, notifyRoundOpened, sendTestNotification };
}
