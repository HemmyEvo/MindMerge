/**
 * Settings service: stores and reads MindMerge site/project settings in KVS,
 * checks Jira permissions with `asUser()`, and reports live connection status.
 */
import { getRepository } from '../storage/repository';
import { createJiraClient } from './jiraClient';
import { mcpConnectionService } from './mcpConnectionService';
import { writeAudit, ActorType, AuditAction } from './audit';
import { RISK_THRESHOLD, MAX_RISK_SCORE } from './riskService';
import { isValidWebhookUrl } from './notificationService';
import { AppError, ErrorCodes } from '../lib/errors';

export const ROUND_CLOSE_OPTIONS = Object.freeze([
  { value: 'BEFORE_ESTIMATION', label: 'Before estimation' },
  { value: 'BEFORE_SPRINT_PLANNING', label: 'Before sprint planning' },
]);

export const QUESTION_COUNT_OPTIONS = Object.freeze([2, 3, 4, 5]);

/**
 * Catalog of the 9 deterministic risk rules from riskService.js, in display
 * order. Points must match riskService.computeRisk; they add up to
 * MAX_RISK_SCORE (20). THIN_OR_MISSING_AC keeps its old code so on/off
 * choices saved before the rename still apply.
 */
export const RISK_RULE_CATALOG = Object.freeze([
  { code: 'THIN_OR_MISSING_AC', label: 'Ambiguous acceptance criteria', points: 3 },
  { code: 'MISSING_EDGE_CASES', label: 'Missing edge cases (empty input, limits, duplicates)', points: 3 },
  { code: 'MONEY_SECURITY_PII', label: 'Money, security or personal data', points: 3 },
  { code: 'PAST_BUGS', label: 'Linked to past bugs', points: 3 },
  { code: 'UNANSWERED_COMMENT', label: 'Unanswered question in comments', points: 2 },
  { code: 'UNHAPPY_PATH', label: 'Unhappy path with inadequate detail', points: 2 },
  { code: 'EXTERNAL_SYSTEM', label: 'Another system involved', points: 2 },
  { code: 'VAGUE_WORDS', label: 'Vague words (“fast”, “handle errors”)', points: 1 },
  { code: 'AI_ASSIGNEE', label: 'Assigned to an AI coding agent', points: 1 },
]);

const VALID_CLOSE_VALUES = new Set(ROUND_CLOSE_OPTIONS.map((o) => o.value));
const VALID_RULE_CODES = new Set(RISK_RULE_CATALOG.map((r) => r.code));
const VALID_HUMAN_ROLES = new Set(['PM', 'DEV', 'QA']);

const MAX_CUSTOM_ROLE_LENGTH = 40;

/**
 * Invite presets ("saved teams"): named lists of people the PM invites often,
 * each with how they take part (themselves, their AI agent, or both) and a
 * human role. Limits keep the settings record small and match the 26-player
 * round cap.
 */
const MAX_PRESETS = 20;
const MAX_PRESET_NAME_LENGTH = 40;
const MAX_PRESET_MEMBERS = 26;
const MAX_ACCOUNT_ID_LENGTH = 128;
const MAX_DISPLAY_NAME_LENGTH = 100;
const PRESET_PARTICIPATION = new Set(['PERSON', 'AGENT', 'BOTH']);

function isValidHumanRole(role) {
  if (typeof role !== 'string') return false;
  const trimmed = role.trim();
  if (!trimmed || trimmed.length > MAX_CUSTOM_ROLE_LENGTH) return false;
  const lower = trimmed.toLowerCase();
  return lower !== 'ai' && lower !== 'ai agent';
}

function normalizeCustomRoles(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const list = [];
  for (const item of raw) {
    if (!isValidHumanRole(item)) continue;
    const trimmed = item.trim();
    const key = trimmed.toLowerCase();
    if (key === 'pm' || key === 'dev' || key === 'qa' || seen.has(key)) continue;
    seen.add(key);
    list.push(trimmed);
  }
  return list;
}

function normalizeTeamRoles(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const list = [];
  for (const item of raw) {
    if (!item || typeof item.accountId !== 'string' || !item.accountId.trim()) continue;
    if (!isValidHumanRole(item.role)) continue;
    const accountId = item.accountId.trim();
    if (seen.has(accountId)) continue;
    seen.add(accountId);
    list.push({
      accountId,
      displayName: typeof item.displayName === 'string' && item.displayName.trim() ? item.displayName.trim() : accountId,
      role: item.role.trim(),
    });
  }
  return list;
}

/**
 * Cleans one preset member. Returns null for anything malformed, so bad data
 * in storage is dropped instead of breaking the settings page.
 * The role must be a known human role (PM/DEV/QA or a company role) unless
 * only the AI agent takes part, in which case no human role is stored.
 */
function normalizePresetMember(raw, allowedHumanRoles) {
  if (!raw || typeof raw.accountId !== 'string') return null;
  const accountId = raw.accountId.trim();
  if (!accountId || accountId.length > MAX_ACCOUNT_ID_LENGTH) return null;
  const participation = PRESET_PARTICIPATION.has(raw.participation) ? raw.participation : 'PERSON';
  const role = typeof raw.role === 'string' ? raw.role.trim() : '';
  if (participation !== 'AGENT' && !allowedHumanRoles.has(role)) return null;
  const displayName = typeof raw.displayName === 'string' && raw.displayName.trim()
    ? raw.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH)
    : accountId;
  return { accountId, displayName, role: participation === 'AGENT' ? '' : role, participation };
}

/** Cleans the preset list: valid names, unique ids, no duplicate members, size limits. */
function normalizeInvitePresets(raw, customRoles) {
  if (!Array.isArray(raw)) return [];
  const allowedHumanRoles = new Set(['PM', 'DEV', 'QA', ...customRoles]);
  const seenIds = new Set();
  const list = [];
  for (const item of raw) {
    if (list.length >= MAX_PRESETS) break;
    if (!item || typeof item.name !== 'string') continue;
    const name = item.name.trim();
    if (!name || name.length > MAX_PRESET_NAME_LENGTH) continue;
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 64) : '';
    if (!id || seenIds.has(id)) continue;
    const members = [];
    const seenMembers = new Set();
    for (const m of Array.isArray(item.members) ? item.members : []) {
      const clean = normalizePresetMember(m, allowedHumanRoles);
      if (!clean || seenMembers.has(clean.accountId)) continue;
      seenMembers.add(clean.accountId);
      members.push(clean);
      if (members.length >= MAX_PRESET_MEMBERS) break;
    }
    if (members.length === 0) continue;
    seenIds.add(id);
    list.push({ id, name, members });
  }
  return list;
}

function normalizeAllowedHosts(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const list = [];
  for (const item of raw) {
    if (!item || typeof item.accountId !== 'string' || !item.accountId.trim()) continue;
    const accountId = item.accountId.trim().slice(0, MAX_ACCOUNT_ID_LENGTH);
    if (seen.has(accountId)) continue;
    seen.add(accountId);
    const displayName =
      typeof item.displayName === 'string' && item.displayName.trim()
        ? item.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH)
        : accountId;
    list.push({ accountId, displayName });
    if (list.length >= 50) break;
  }
  return list;
}

export const DEFAULT_SETTINGS = Object.freeze({
  roundCloses: 'BEFORE_ESTIMATION',
  questionsPerRound: 3,
  suggestOnRiskyStories: true,
  riskThreshold: RISK_THRESHOLD,
  theme: 'light',
  // PM approval for Jira writes is always enforced by the backend.
  pmApprovesChanges: true,
  notificationWebhookUrl: '',
  customRoles: Object.freeze([]),
  teamRoles: Object.freeze([]),
  invitePresets: Object.freeze([]),
  allowedHosts: Object.freeze([]),
  enabledSignals: Object.freeze({
    PAST_BUGS: true,
    THIN_OR_MISSING_AC: true,
    MISSING_EDGE_CASES: true,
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

  const customRoles = normalizeCustomRoles(src.customRoles);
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
    theme: src.theme === 'dark' || src.theme === 'light' ? src.theme : DEFAULT_SETTINGS.theme,
    pmApprovesChanges: true,
    notificationWebhookUrl: isValidWebhookUrl(src.notificationWebhookUrl)
      ? String(src.notificationWebhookUrl || '').trim()
      : '',
    customRoles,
    teamRoles: normalizeTeamRoles(src.teamRoles),
    // Presets are cleaned against the company roles, so a removed company
    // role also drops preset members that used it as their human role.
    invitePresets: normalizeInvitePresets(src.invitePresets, customRoles),
    allowedHosts: normalizeAllowedHosts(src.allowedHosts),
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

  /**
   * Checks whether the signed-in user is a Jira administrator.
   *
   * Why a separate check: canUserEditSettings above is deliberately broad (anyone who can
   * edit issues may change team settings). Deleting every live alignment on the site is a
   * destructive, site-wide action, so it needs the global ADMINISTER permission instead.
   * The permission is read with the caller's own identity, so it cannot be spoofed.
   */
  async function canUserAdministerJira() {
    try {
      const res = await getJiraClient().getGlobalPermissions(['ADMINISTER']);
      const perms = res && res.ok && res.data && res.data.permissions ? res.data.permissions : {};
      return Boolean(perms.ADMINISTER && perms.ADMINISTER.havePermission);
    } catch (_err) {
      // If Jira cannot confirm the permission, fail closed.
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

    const [stored, mcpStatus, canEdit, canReset] = await Promise.all([
      getStoredSettings(),
      getMcpStatus({ accountId }),
      canUserEditSettings(),
      canUserAdministerJira(),
    ]);

    return {
      settings: {
        roundCloses: stored.roundCloses,
        questionsPerRound: stored.questionsPerRound,
        suggestOnRiskyStories: stored.suggestOnRiskyStories,
        riskThreshold: stored.riskThreshold,
        theme: stored.theme,
        pmApprovesChanges: stored.pmApprovesChanges,
        notificationWebhookUrl: stored.notificationWebhookUrl,
        customRoles: stored.customRoles,
        teamRoles: stored.teamRoles,
        invitePresets: stored.invitePresets,
        allowedHosts: stored.allowedHosts,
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
        teamworkGraph: {
          status: typeof process !== 'undefined' && process.env && process.env.TWG_RELATED_STORIES_QUERY_KEY
            ? 'CONFIGURED'
            : 'OPTIONAL',
        },
      },
      // canEdit: may change team settings. canReset: may delete all alignments (Jira administrators only).
      permissions: { canEdit, canReset },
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
      theme: current.theme,
      pmApprovesChanges: true,
      notificationWebhookUrl: current.notificationWebhookUrl,
      customRoles: current.customRoles,
      teamRoles: current.teamRoles,
      invitePresets: current.invitePresets,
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

    if (patch.theme !== undefined) {
      if (patch.theme !== 'light' && patch.theme !== 'dark') {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Theme must be "light" or "dark".');
      }
      next.theme = patch.theme;
    }

    if (patch.notificationWebhookUrl !== undefined) {
      if (typeof patch.notificationWebhookUrl !== 'string' || !isValidWebhookUrl(patch.notificationWebhookUrl)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'Notification webhook URL must be a valid public https:// URL.');
      }
      next.notificationWebhookUrl = patch.notificationWebhookUrl.trim();
    }

    if (patch.customRoles !== undefined) {
      if (!Array.isArray(patch.customRoles)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'customRoles must be an array.');
      }
      for (const roleName of patch.customRoles) {
        if (!isValidHumanRole(roleName)) {
          throw new AppError(ErrorCodes.INVALID_INPUT, 'Custom role names must be 1-40 characters and cannot be AI.');
        }
      }
      next.customRoles = normalizeCustomRoles(patch.customRoles);
    }

    if (patch.teamRoles !== undefined) {
      if (!Array.isArray(patch.teamRoles)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'teamRoles must be an array.');
      }
      for (const entry of patch.teamRoles) {
        if (!entry || typeof entry.accountId !== 'string' || !entry.accountId.trim()) {
          throw new AppError(ErrorCodes.INVALID_INPUT, 'Each team role entry requires an accountId.');
        }
        if (!isValidHumanRole(entry.role)) {
          throw new AppError(ErrorCodes.INVALID_INPUT, 'Human team roles must be valid non-AI role names.');
        }
      }
      next.teamRoles = normalizeTeamRoles(patch.teamRoles);
    }

    if (patch.invitePresets !== undefined) {
      if (!Array.isArray(patch.invitePresets)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'invitePresets must be an array.');
      }
      if (patch.invitePresets.length > MAX_PRESETS) {
        throw new AppError(ErrorCodes.INVALID_INPUT, `You can save at most ${MAX_PRESETS} team presets.`);
      }
      // Cleaned against the company roles that will be saved with this update.
      const cleaned = normalizeInvitePresets(patch.invitePresets, next.customRoles);
      // Reject instead of silently dropping, so the PM learns a preset was invalid.
      if (cleaned.length !== patch.invitePresets.length) {
        throw new AppError(
          ErrorCodes.INVALID_INPUT,
          `Each team preset needs a unique id, a name of 1-${MAX_PRESET_NAME_LENGTH} characters, and at least one person with a valid role.`
        );
      }
      next.invitePresets = cleaned;
    }

    if (patch.allowedHosts !== undefined) {
      if (!Array.isArray(patch.allowedHosts)) {
        throw new AppError(ErrorCodes.INVALID_INPUT, 'allowedHosts must be an array.');
      }
      next.allowedHosts = normalizeAllowedHosts(patch.allowedHosts);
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

  /**
   * Production administration action: deletes every LIVE round.
   * It requires a Jira project administrator and an exact one-time text
   * confirmation so a stale UI or accidental call cannot erase round data.
   */
  async function resetAllLiveRounds({ accountId, confirmation } = {}) {
    if (!accountId) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to reset production rounds.');
    }
    if (confirmation !== 'RESET PRODUCTION ROUNDS') {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'Exact reset confirmation is required.');
    }
    // Site-wide deletion: require the real Jira administrator permission, not just edit rights.
    const allowed = await canUserAdministerJira();
    if (!allowed) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'Only a Jira administrator can reset production rounds.');
    }

    const repo = getRepo();
    if (typeof repo.deleteAllLiveRounds !== 'function') {
      throw new AppError(ErrorCodes.INTERNAL_ERROR, 'This storage backend does not support a production round reset.');
    }

    const timestamp = now();
    const result = await repo.deleteAllLiveRounds();
    await audit({
      action: AuditAction.ALL_LIVE_ROUNDS_RESET,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: 'production-reset',
      mode: 'LIVE',
      detail: { deleted: result.deleted },
      createdAt: timestamp,
    });
    return { deleted: result.deleted };
  }

  /**
   * Checks whether the signed-in user may start and host a LIVE round.
   * Jira site administrators (organization owners) are always allowed initially,
   * plus any users explicitly listed in `settings.allowedHosts`.
   */
  async function canUserHostRound(accountId) {
    if (!accountId) return false;
    try {
      const res = await getJiraClient().getGlobalPermissions(['ADMINISTER']);
      const perms = res && res.ok && res.data && res.data.permissions ? res.data.permissions : {};
      if (perms.ADMINISTER && perms.ADMINISTER.havePermission) return true;
    } catch (_err) {
      // Fall through to explicit allowedHosts list.
    }
    const current = await getStoredSettings();
    return Array.isArray(current.allowedHosts) && current.allowedHosts.some((h) => h.accountId === accountId);
  }

  return { getStoredSettings, getSettings, updateSettings, resetAllLiveRounds, canUserHostRound };
}

export const settingsService = createSettingsService();
