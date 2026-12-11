/**
 * Story Readiness & Ranked Risky Stories service (M8 & M9).
 *
 * Implements:
 *   - `computeReadiness({ round, skip, risk })`:
 *       NEEDS_ROUND | ROUND_OPEN | AGREED | NOT_NEEDED | SKIPPED | OUT_OF_DATE
 *   - `skipRound({ issueKey, reason, accountId })`: PM-only, audited.
 *   - `unskipRound({ issueKey, accountId })`: PM-only, audited.
 *   - `listRiskyStories({ projectKey, accountId })`: single JQL search for
 *     Ready/open stories in a project (or accessible projects), scored purely
 *     with `computeRisk` (no AI), sorted highest score first.
 *
 * Why KVS for skips (not a Jira issue property): `noDescriptionEdits.test.js`
 * enforces that `jiraWriter.js` is the only module that writes to Jira, and
 * only to `symmetry.agreedExamples`. Storing PM skips in KVS keeps that
 * boundary intact while preserving full auditability.
 */
import { createJiraClient } from './jiraClient';
import { computeRisk, RISK_THRESHOLD } from './riskService';
import { normalizeSettings } from './settingsService';
import { quoteJqlValue } from './contextService';
import { writeAudit, ActorType, AuditAction } from './audit';
import { getRepository } from '../storage/repository';
import { RoundStatus } from '../storage/stateMachine';
import { adfToText, splitAcceptanceCriteria } from '../lib/adf';
import { AppError, ErrorCodes } from '../lib/errors';

export const ReadinessStatus = Object.freeze({
  NEEDS_ROUND: 'NEEDS_ROUND',
  ROUND_OPEN: 'ROUND_OPEN',
  AGREED: 'AGREED',
  NOT_NEEDED: 'NOT_NEEDED',
  SKIPPED: 'SKIPPED',
  OUT_OF_DATE: 'OUT_OF_DATE',
});

const MAX_RISKY_STORIES = 25;
const STORY_JQL_FIELDS = ['summary', 'description', 'components', 'labels', 'issuelinks', 'issuetype', 'status'];

/** Derive the Ready check status for one story from round, skip, and risk. */
export function computeReadiness({ round, skip, risk }) {
  if (round && round.stale && round.stale.state === 'STALE') {
    return { status: ReadinessStatus.OUT_OF_DATE, reason: 'Story changed after agreement.' };
  }
  if (round && round.status === RoundStatus.DONE) {
    return { status: ReadinessStatus.AGREED, reason: null };
  }
  if (round && round.status) {
    return { status: ReadinessStatus.ROUND_OPEN, reason: null };
  }
  if (skip && skip.reason) {
    return { status: ReadinessStatus.SKIPPED, reason: skip.reason };
  }
  const score = risk && typeof risk.score === 'number' ? risk.score : 0;
  const threshold = risk && typeof risk.threshold === 'number' ? risk.threshold : RISK_THRESHOLD;
  if (score >= threshold) {
    return { status: ReadinessStatus.NEEDS_ROUND, reason: null };
  }
  return { status: ReadinessStatus.NOT_NEEDED, reason: null };
}

/** Extract linked Bug items from a Jira issue's `issuelinks` without extra calls. */
function linkedBugsFromIssue(fields) {
  const links = Array.isArray(fields && fields.issuelinks) ? fields.issuelinks : [];
  const bugs = [];
  for (const link of links) {
    const target = (link && (link.inwardIssue || link.outwardIssue)) || null;
    const typeName = target && target.fields && target.fields.issuetype && target.fields.issuetype.name;
    if (target && target.key && typeName === 'Bug') {
      bugs.push({
        key: target.key,
        source_ref: target.key,
        summary: (target.fields && target.fields.summary) || '',
        components: (fields.components || []).map((c) => c && c.name).filter(Boolean),
        labels: Array.isArray(fields.labels) ? fields.labels : [],
        source: 'jira-search',
      });
    }
  }
  return bugs;
}

export function createReadinessService({
  getRepo = getRepository,
  getJiraClient = createJiraClient,
  audit = writeAudit,
  now = () => new Date().toISOString(),
} = {}) {
  /** Confirm the caller has EDIT_ISSUES on `issueKey` (PM-level check). */
  async function assertCanEdit(issueKey, accountId) {
    if (!accountId) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to manage story readiness.');
    }
    if (!issueKey || typeof issueKey !== 'string') {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'An issue key is required.');
    }
    const client = getJiraClient();
    const res = await client.getMyPermissions(issueKey.trim(), ['EDIT_ISSUES']);
    const canEdit = Boolean(res && res.ok && res.data && res.data.permissions && res.data.permissions.EDIT_ISSUES && res.data.permissions.EDIT_ISSUES.havePermission);
    if (!canEdit) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'Only a PM with edit permission on this issue can skip a round.');
    }
  }

  /** PM skips a recommended round on an issue with a required reason (M9). */
  async function skipRound({ issueKey, reason, accountId } = {}) {
    await assertCanEdit(issueKey, accountId);
    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    if (!cleanReason) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'A reason is required to skip a round.');
    }

    const repo = getRepo();
    const key = issueKey.trim();
    const existingRound = await repo.findActiveLiveRound(key);
    if (existingRound) {
      throw new AppError(ErrorCodes.INVALID_STATE, 'Cannot skip an issue that already has a round.');
    }

    const record = {
      issueKey: key,
      reason: cleanReason.slice(0, 200),
      skippedBy: accountId,
      skippedAt: now(),
    };
    if (typeof repo.saveRoundSkip === 'function') {
      await repo.saveRoundSkip(key, record);
    }

    await audit({
      action: AuditAction.ROUND_SKIPPED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: `skip:${key}`,
      mode: 'LIVE',
      detail: { issueKey: key, reason: record.reason },
      createdAt: record.skippedAt,
    });

    return { issueKey: key, readiness: { status: ReadinessStatus.SKIPPED, reason: record.reason } };
  }

  /** PM clears a previous skip on an issue (M9). */
  async function unskipRound({ issueKey, accountId } = {}) {
    await assertCanEdit(issueKey, accountId);
    const repo = getRepo();
    const key = issueKey.trim();
    if (typeof repo.deleteRoundSkip === 'function') {
      await repo.deleteRoundSkip(key);
    }

    await audit({
      action: AuditAction.ROUND_UNSKIPPED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: `skip:${key}`,
      mode: 'LIVE',
      detail: { issueKey: key },
      createdAt: now(),
    });

    return { issueKey: key, cleared: true };
  }

  /**
   * Single-JQL ranked list of stories for "Stories worth a round" (M8).
   * Pure rule-based scoring, no AI calls.
   */
  async function listRiskyStories({ projectKey, accountId } = {}) {
    if (!accountId) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to view stories.');
    }
    const client = getJiraClient();
    const repo = getRepo();
    const storedSettings = typeof repo.getSettings === 'function' ? await repo.getSettings('default') : null;
    const settings = normalizeSettings(storedSettings);

    const cleanProject = typeof projectKey === 'string' ? projectKey.trim() : '';
    const projectClause = cleanProject ? `project = ${quoteJqlValue(cleanProject)} AND ` : '';
    const jql = `${projectClause}issuetype = Story AND statusCategory != Done ORDER BY updated DESC`;

    const res = await client.searchJql(jql, STORY_JQL_FIELDS, MAX_RISKY_STORIES);
    if (!res || !res.ok || !res.data) {
      throw new AppError(ErrorCodes.UPSTREAM_ERROR, 'Could not load stories from Jira.');
    }

    const issues = Array.isArray(res.data.issues) ? res.data.issues : [];
    const stories = await Promise.all(
      issues.map(async (issue) => {
        const fields = issue.fields || {};
        const { description: rawDesc, summary } = fields;
        const plainDesc = typeof rawDesc === 'string' ? rawDesc : adfToText(rawDesc);
        const split = splitAcceptanceCriteria(plainDesc);
        const story = {
          key: issue.key,
          source_ref: issue.key,
          summary: summary || '',
          text: split.body || plainDesc,
          acceptanceCriteria: split.acceptanceCriteria || '',
          components: (fields.components || []).map((c) => c && c.name).filter(Boolean),
          labels: Array.isArray(fields.labels) ? fields.labels : [],
        };
        const pastBugs = linkedBugsFromIssue(fields);
        const risk = computeRisk(
          { story, pastBugs },
          {
            threshold: settings.riskThreshold,
            enabledSignals: settings.enabledSignals,
            suggestOnRiskyStories: settings.suggestOnRiskyStories,
          },
        );
        const round = await repo.findActiveLiveRound(issue.key);
        const skip = typeof repo.getRoundSkip === 'function' ? await repo.getRoundSkip(issue.key) : null;
        const readiness = computeReadiness({ round, skip, risk });

        return {
          key: issue.key,
          title: story.summary,
          status: (fields.status && fields.status.name) || '',
          score: risk.score,
          threshold: risk.threshold,
          needsRound: risk.needsRound,
          reasons: risk.reasons,
          readiness,
          roundId: round ? round.id : null,
          roundStatus: round ? round.status : null,
        };
      }),
    );

    // Highest risk score first, then key.
    stories.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
    return { stories, threshold: settings.riskThreshold || RISK_THRESHOLD, roundCloses: settings.roundCloses };
  }

  return { skipRound, unskipRound, listRiskyStories };
}

export const readinessService = createReadinessService();
