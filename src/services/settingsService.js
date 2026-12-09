/**
 * Settings service: stores and reads MindMerge site/project settings in KVS,
 * checks Jira permissions with `asUser()`, and reports live connection status.
 */
import { getRepository } from '../storage/repository';
import { createJiraClient } from './jiraClient';
import { mcpConnectionService } from './mcpConnectionService';
import { writeAudit, ActorType, AuditAction } from './audit';
import { RISK_THRESHOLD, MAX_RISK_SCORE } from './riskService';
import { createNotificationService, isValidWebhookUrl } from './notificationService';
import { AppError, ErrorCodes } from '../lib/errors';

export const ROUND_CLOSE_OPTIONS = Object.freeze([
  { value: 'BEFORE_ESTIMATION', label: 'Before estimation' },
  { value: 'BEFORE_SPRINT_PLANNING', label: 'Before sprint planning' },
]);

export const QUESTION_COUNT_OPTIONS = Object.freeze([2, 3, 4, 5]);

/** Catalog of the 8 deterministic risk rules from riskService.js. */
export const RISK_RULE_CATALOG = Object.freeze([
  { code: 'PAST_BUGS', label: 'Linked to past bugs', points: 3 },
  { code: 'THIN_OR_MISSING_AC', label: 'No or thin acceptance criteria (< 20 words)', points: 3 },
  { code: 'MONEY_SECURITY_PII', label: 'Money, security or personal data', points: 3 },
  { code: 'UNHAPPY_PATH', label: 'Unhappy path with no detail', points: 2 },
  { code: 'VAGUE_WORDS', label: 'Vague words (“fast”, “handle errors”)', points: 2 },
  { code: 'EXTERNAL_SYSTEM', label: 'Another system involved', points: 2 },
  { code: 'UNANSWERED_COMMENT', label: 'Unanswered question in comments', points: 2 },
  { code: 'AI_ASSIGNEE', label: 'Assigned to an AI coding agent', points: 1 },
]);

const VALID_CLOSE_VALUES = new Set(ROUND_CLOSE_OPTIONS.map((o) => o.value));
const VALID_RULE_CODES = new Set(RISK_RULE_CATALOG.map((r) => r.code));

export const DEFAULT_SETTINGS = Object.freeze({
  roundCloses: 'BEFORE_ESTIMATION',
  questionsPerRound: 3,
  suggestOnRiskyStories: true,
  riskThreshold: RISK_THRESHOLD,
  // PM approval for Jira writes is always enforced by the backend.
  pmApprovesChanges: true,
  notificationWebhookUrl: '',
  enabledSignals: Object.freeze({
    PAST_BUGS: true,
    THIN_OR_MISSING_AC: true,
    MONEY_SECURITY_PII: true,
    UNHAPPY_PATH: true,
    VAGUE_WORDS: true,
    EXTERNAL_SYSTEM: true,
    UNANSWERED_COMMENT: true,
    AI_ASSIGNEE: true,
  }),
});

/** Merges a stored KVS record with DEFAULT_SETTINGS so missing fields get safe defaults. */
export function normalizeSettings(stored) {
  const src = stored && typeof stored === 'object' ? stored : {};
  const enabledSignals = {};
  for (const code of VALID_RULE_CODES) {
    const raw = src.enabledSignals && Object.prototype.hasOwnProperty.call(src.enabledSignals, code)
      ? src.enabledSignals[code]
      : DEFAULT_SETTINGS.enabledSignals[code];
    enabledSignals[code] = raw !== false;
  }

  return {
    roundCloses: VALID_CLOSE_VALUES.has(src.roundCloses) ? src.roundCloses : DEFAULT_SETTINGS.roundCloses,
    questionsPerRound: QUESTION_COUNT_OPTIONS.includes(src.questionsPerRound)
      ? src.questionsPerRound
      : DEFAULT_SETTINGS.questionsPerRound,
    suggestOnRiskyStories: typeof src.suggestOnRiskyStories === 'boolean'
      ? src.suggestOnRiskyStories
      : DEFAULT_SETTINGS.suggestOnRiskyStories,
    riskThreshold: Number.isInteger(src.riskThreshold) && src.riskThreshold >= 1 && src.riskThreshold <= MAX_RISK_SCORE
      ? src.riskThreshold
      : DEFAULT_SETTINGS.riskThreshold,
    pmApprovesChanges: true,
    notificationWebhookUrl: isValidWebhookUrl(src.notificationWebhookUrl)
      ? String(src.notificationWebhookUrl || '').trim()
      : '',
    enabledSignals,
  };
}

export function createSettingsService({
  getRepo = getRepository,
  getJiraClient = createJiraClient,
  getMcpStatus = ({ accountId }) => mcpConnectionService.getStatus({ accountId }),
  audit = writeAudit,
  now = () => new Date().toISOString(),
  fetchImpl,
} = {}) {
  /** Checks whether the signed-in user can administer or edit Jira projects. */
  async function canUserEditSettings() {
    try {
      const res = await getJiraClient().getGlobalPermissions(['ADMINISTER_PROJECTS', 'EDIT_ISSUES']);
      const perms = res && res.ok && res.data && res.data.permissions ? res.data.permissions : {};
      return Boolean(
        (perms.ADMINISTER_PROJECTS && perms.ADMINISTER_PROJECTS.havePermission)
        || (perms.EDIT_ISSUES && perms.EDIT_ISSUES.havePermission)
      );
    } catch (_err) {
      return false;
    }
  }

  /** Reads stored settings (safe for backend services like readinessService). */
  async function getStoredSettings() {
    const repo = getRepo();
    const stored = typeof repo.getSettings === 'function' ? await repo.getSettings('default') : null;
    return {
      ...normalizeSettings(stored),
      updatedAt: stored && stored.updatedAt ? stored.updatedAt : null,
      updatedBy: stored && stored.updatedBy ? stored.updatedBy : null,
    };
  }

  /** Returns full settings payload, rule catalog, live connection status, and permissions. */
  async function getSettings({ accountId } = {}) {
    if (!accountId) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to view settings.');
    }

    const [stored, mcpStatus, canEdit] = await Promise.all([
      getStoredSettings(),
      getMcpStatus({ accountId }),
      canUserEditSettings(),
    ]);

    return {
      settings: {
        roundCloses: stored.roundCloses,
        questionsPerRound: stored.questionsPerRound,
        suggestOnRiskyStories: stored.suggestOnRiskyStories,
        riskThreshold: stored.riskThreshold,
        pmApprovesChanges: stored.pmApprovesChanges,
        notificationWebhookUrl: stored.notificationWebhookUrl,
        enabledSignals: stored.enabledSignals,
      },
      options: {
        roundCloseOptions: ROUND_CLOSE_OPTIONS,
        questionCountOptions: QUESTION_COUNT_OPTIONS,
      },
      ruleCatalog: RISK_RULE_CATALOG,
      connections: {
        mcp: {
          status: mcpStatus && mcpStatus.connected ? 'CONNECTED' : 'READY',
          connected: Boolean(mcpStatus && mcpStatus.connected),
          firstCallAt: (mcpStatus && mcpStatus.firstCallAt) || null,
          lastCallAt: (mcpStatus && mcpStatus.lastCallAt) || null,
        },
        rovoAgent: { status: 'AVAILABLE' },
        teamworkGraph: { status: 'OPTIONAL' },
      },
      permissions: { canEdit },
      updatedAt: stored.updatedAt,
      updatedBy: stored.updatedBy,
    };
  }

  /** Validates and persists updated settings in KVS. */
  async function updateSettings({ accountId, patch } = {}) {
    if (!accountId) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to update settings.');
    }
    const allowed = await canUserEditSettings();
    if (!allowed) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'Only a PM or project administrator can update MindMerge settings.');
    }
    if (!patch || typeof patch !== 'object') {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Settings payload is required.');
    }

    const current = await getStoredSettings();
    const next = {
      roundCloses: current.roundCloses,
      questionsPerRound: current.questionsPerRound,
      suggestOnRiskyStories: current.suggestOnRiskyStories,
      riskThreshold: current.riskThreshold,
      pmApprovesChanges: true,
      notificationWebhookUrl: current.notificationWebhookUrl,
      enabledSignals: { ...current.enabledSignals },
    };

    if (patch.roundCloses !== undefined) {
      if (!VALID_CLOSE_VALUES.has(patch.roundCloses)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Invalid round close timing.');
      }
      next.roundCloses = patch.roundCloses;
    }

    if (patch.questionsPerRound !== undefined) {
      const count = Number(patch.questionsPerRound);
      if (!QUESTION_COUNT_OPTIONS.includes(count)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Questions per round must be between 2 and 5.');
      }
      next.questionsPerRound = count;
    }

    if (patch.suggestOnRiskyStories !== undefined) {
      if (typeof patch.suggestOnRiskyStories !== 'boolean') {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'suggestOnRiskyStories must be a boolean.');
      }
      next.suggestOnRiskyStories = patch.suggestOnRiskyStories;
    }

    if (patch.riskThreshold !== undefined) {
      const threshold = Number(patch.riskThreshold);
      if (!Number.isInteger(threshold) || threshold < 1 || threshold > MAX_RISK_SCORE) {
        throw new AppError(ErrorCodes.INVALID_INPUT, `Risk threshold must be an integer between 1 and ${MAX_RISK_SCORE}.`);
      }
      next.riskThreshold = threshold;
    }

    if (patch.notificationWebhookUrl !== undefined) {
      if (typeof patch.notificationWebhookUrl !== 'string' || !isValidWebhookUrl(patch.notificationWebhookUrl)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Notification webhook URL must be a valid public https:// URL.');
      }
      next.notificationWebhookUrl = patch.notificationWebhookUrl.trim();
    }

    if (patch.enabledSignals !== undefined) {
      if (!patch.enabledSignals || typeof patch.enabledSignals !== 'object') {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'enabledSignals must be an object.');
      }
      for (const [code, val] of Object.entries(patch.enabledSignals)) {
        if (!VALID_RULE_CODES.has(code)) {
          throw new AppError(ErrorCodes.INVALID_INPUT, `Unknown risk signal: ${code}`);
        }
        if (typeof val !== 'boolean') {
          throw new AppError(ErrorCodes.INVALID_INPUT, `Signal toggle for ${code} must be a boolean.`);
        }
        next.enabledSignals[code] = val;
      }
    }

    const timestamp = now();
    const record = {
      ...next,
      updatedAt: timestamp,
      updatedBy: accountId,
    };

    const repo = getRepo();
    if (typeof repo.saveSettings === 'function') {
      await repo.saveSettings(record, 'default');
    }

    await audit({
      action: AuditAction.SETTINGS_UPDATED || 'SETTINGS_UPDATED',
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: 'settings:default',
      mode: 'LIVE',
      detail: {
        roundCloses: next.roundCloses,
        questionsPerRound: next.questionsPerRound,
        suggestOnRiskyStories: next.suggestOnRiskyStories,
        riskThreshold: next.riskThreshold,
      },
      createdAt: timestamp,
    });

    return getSettings({ accountId });
  }

  /** Sends a test payload to the configured or supplied webhook URL (PM/admin only). */
  async function testNotificationWebhook({ accountId, webhookUrl } = {}) {
    if (!accountId) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to test webhook notifications.');
    }
    const allowed = await canUserEditSettings();
    if (!allowed) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'Only a PM or project administrator can test webhook notifications.');
    }
    if (webhookUrl !== undefined && !isValidWebhookUrl(webhookUrl)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Notification webhook URL must be a valid public https:// URL.');
    }
    const notifier = createNotificationService({ getStoredSettings, fetchImpl });
    const result = await notifier.sendTestNotification({ webhookUrl });
    if (!result.sent) {
      const reason = result.reason === 'NOT_CONFIGURED'
        ? 'Enter and save a webhook URL first.'
        : `Webhook test failed (${result.reason || `HTTP ${result.status || 'error'}`}).`;
      throw new AppError(ErrorCodes.UPSTREAM_ERROR, reason);
    }
    return { sent: true, status: result.status || 200 };
  }

  return { getStoredSettings, getSettings, updateSettings, testNotificationWebhook };
}

export const settingsService = createSettingsService();
