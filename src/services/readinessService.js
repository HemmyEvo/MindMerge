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
import { hashStoryText, visibleSuggestionsFromRecord } from './riskSuggestionService';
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

/**
 * Most issues one Rounds page load reads from Jira. The table pages through
 * them in the browser, so the risk ranking is correct across ALL pages (Jira
 * can only sort by its own fields, not by our score). Each story costs a few
 * storage reads, so this stays well inside the resolver time limit. The UI
 * says so when the list is cut off (`truncated`).
 */
const MAX_RISKY_STORIES = 200;
/** Issues per Jira search request (the enhanced search page size). */
const JIRA_PAGE_SIZE = 100;
/** Stories scored at the same time, so storage is not hit with 200 reads at once. */
const SCORING_BATCH_SIZE = 100;

/** Runs `fn` over `items` in batches of `size`, keeping the input order. */
async function mapInBatches(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return out;
}

/**
 * Same story test as the Story Check picker (storySearchService.isStoryLevel):
 * hierarchy level 0 (so no epics or sub-tasks) and not a Bug. This is why the
 * JQL asks for standardIssueTypes() instead of `issuetype = Story`: many
 * team-managed and business projects use "Task" for stories, and a site with
 * no type named "Story" makes `issuetype = Story` a JQL error.
 */
function isStoryLevel(issue) {
  const type = issue && issue.fields && issue.fields.issuetype;
  if (!type || type.hierarchyLevel !== 0) return false;
  return typeof type.name === 'string' && type.name.trim().toLowerCase() !== 'bug';
}

/**
 * Latest LIVE round of a story, INCLUDING a finished (DONE) one.
 *
 * Why not repo.findActiveLiveRound: that one hides DONE rounds on purpose (MCP
 * tools must only see rounds people can still answer). Readiness needs the
 * finished round too, or an agreed story would look like it never had a round.
 * The active-round index keeps pointing at the round after it is DONE, which
 * is the same lookup roundService.getStoryRoundSummary uses.
 */
async function findLatestLiveRound(repo, issueKey) {
  // Repositories without the index lookup (e.g. simple test fakes) fall back
  // to the active-only lookup: still correct, just without DONE rounds.
  if (typeof repo.getActiveRoundId !== 'function' || typeof repo.getRound !== 'function') {
    return repo.findActiveLiveRound(issueKey);
  }
  const roundId = await repo.getActiveRoundId('LIVE', issueKey);
  if (!roundId) return null;
  const round = await repo.getRound(roundId);
  // Re-check the mode so a JUDGE sandbox round can never leak into real data.
  return round && round.mode === 'LIVE' ? round : null;
}

/**
 * Sprint membership for a set of story keys (flow step 8).
 *
 * Uses JQL's openSprints()/futureSprints() functions, so it needs only the
 * existing read:jira-work scope and asUser() search, with no Jira Software API
 * calls or new scopes. The query is limited to the keys we already listed, so
 * it costs at most 2 searches. Projects without Jira Software boards make the
 * sprint functions fail; we then report `available: false` and the UI shows a
 * note instead of breaking the whole list.
 *
 * @returns {Promise<{ available: boolean, active: Set<string>, future: Set<string> }>}
 */
async function findSprintMembership(client, issueKeys) {
  const empty = { available: true, active: new Set(), future: new Set() };
  if (!issueKeys.length) return empty;
  // Chunks of JIRA_PAGE_SIZE keys: each answer then fits in one result page.
  const chunks = [];
  for (let i = 0; i < issueKeys.length; i += JIRA_PAGE_SIZE) chunks.push(issueKeys.slice(i, i + JIRA_PAGE_SIZE));
  const run = async (sprintFunction) => {
    const pages = await Promise.all(
      chunks.map((chunk) => {
        const keyList = chunk.map((k) => quoteJqlValue(k)).join(', ');
        return client.searchJql(`key in (${keyList}) AND sprint in ${sprintFunction}`, ['summary'], chunk.length);
      }),
    );
    const found = new Set();
    for (const res of pages) {
      if (!res || !res.ok || !res.data) return null;
      for (const issue of Array.isArray(res.data.issues) ? res.data.issues : []) found.add(issue.key);
    }
    return found;
  };
  try {
    const [active, future] = await Promise.all([run('openSprints()'), run('futureSprints()')]);
    if (!active || !future) return { available: false, active: new Set(), future: new Set() };
    return { available: true, active, future };
  } catch (_err) {
    return { available: false, active: new Set(), future: new Set() };
  }
}
const STORY_JQL_FIELDS = ['summary', 'description', 'components', 'labels', 'issuelinks', 'issuetype', 'status'];

/**
 * Definition of Ready (flow step 7): a story may go into a sprint when the
 * team agreed on it, the risk check said no round was needed, or the PM
 * skipped the round with a reason. Every other status still needs work.
 */
const READY_STATUSES = new Set([ReadinessStatus.AGREED, ReadinessStatus.NOT_NEEDED, ReadinessStatus.SKIPPED]);

/** True when a readiness status meets the Definition of Ready. */
export function isReady(status) {
  return READY_STATUSES.has(status);
}

/** Derive the Ready check status for one story from round, skip, and risk. */
export function computeReadiness({ round, skip, risk }) {
  // A round the PM threw away and restarted (abandonedReason) is closed as
  // DONE but never reached agreement, so it counts as "no round".
  if (round && round.status === RoundStatus.DONE && round.abandonedReason) {
    round = null;
  }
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

  /** PM dismisses one AI risk suggestion on an issue (CR-1). */
  async function dismissAiSuggestion({ issueKey, index, accountId } = {}) {
    await assertCanEdit(issueKey, accountId);
    if (!Number.isInteger(index) || index < 0 || index > 1) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'A valid suggestion index (0 or 1) is required.');
    }

    const repo = getRepo();
    const key = issueKey.trim();
    const cached = typeof repo.getAiSuggestions === 'function' ? await repo.getAiSuggestions(key) : null;
    if (!cached || !Array.isArray(cached.suggestions) || index >= cached.suggestions.length) {
      return { issueKey: key, aiSuggestions: [] };
    }

    const existingDismissed = Array.isArray(cached.dismissedIndices) ? cached.dismissedIndices : [];
    const nextDismissed = existingDismissed.includes(index) ? existingDismissed : [...existingDismissed, index];
    const updated = {
      ...cached,
      dismissedIndices: nextDismissed,
      dismissedBy: accountId,
      dismissedAt: now(),
    };
    if (typeof repo.saveAiSuggestions === 'function') {
      await repo.saveAiSuggestions(key, updated);
    }

    await audit({
      action: AuditAction.AI_SUGGESTION_DISMISSED,
      actorType: ActorType.HUMAN,
      actorAccountId: accountId,
      roundId: `ai-suggestion:${key}`,
      mode: 'LIVE',
      detail: { issueKey: key, index },
      createdAt: updated.dismissedAt,
    });

    return {
      issueKey: key,
      aiSuggestions: visibleSuggestionsFromRecord(updated, updated.hash),
    };
  }

  /**
   * Single-JQL ranked list of stories for "Stories worth a round" (M8).
   * Pure rule-based scoring, no AI calls.
   * When `limit` is provided (e.g. 25), fetches only that single batch and
   * returns `nextPageToken` so the UI can load stories 25 at a time.
   */
  async function listRiskyStories({ projectKey, accountId, pageToken: startToken, limit } = {}) {
    if (!accountId) {
      throw new AppError(ErrorCodes.FORBIDDEN, 'You must be signed in to view stories.');
    }
    const client = getJiraClient();
    const repo = getRepo();
    const storedSettings = typeof repo.getSettings === 'function' ? await repo.getSettings('default') : null;
    const settings = normalizeSettings(storedSettings);

    const cleanProject = typeof projectKey === 'string' ? projectKey.trim() : '';
    const projectClause = cleanProject ? `project = ${quoteJqlValue(cleanProject)} AND ` : '';
    // Done work needs no round, so finished issues are left out on purpose.
    const jql = `${projectClause}issuetype in standardIssueTypes() AND statusCategory != Done ORDER BY updated DESC`;

    const singleBatch = Number.isInteger(limit) && limit > 0;
    const batchSize = singleBatch ? Math.min(limit, JIRA_PAGE_SIZE) : JIRA_PAGE_SIZE;

    // Follow Jira's page token until we have MAX_RISKY_STORIES issues (or one
    // batch when `limit` is given). First page failing is an error; a later
    // page failing keeps what we have and reports the list as cut off.
    const rawIssues = [];
    let pageToken = typeof startToken === 'string' && startToken ? startToken : undefined;
    let truncated = false;
    do {
      const res = await client.searchJql(jql, STORY_JQL_FIELDS, batchSize, pageToken);
      if (!res || !res.ok || !res.data) {
        if (rawIssues.length === 0) {
          throw new AppError(ErrorCodes.UPSTREAM_ERROR, 'Could not load stories from Jira.');
        }
        truncated = true;
        break;
      }
      const page = Array.isArray(res.data.issues) ? res.data.issues : [];
      rawIssues.push(...page);
      pageToken = typeof res.data.nextPageToken === 'string' && res.data.nextPageToken ? res.data.nextPageToken : undefined;
      if (page.length === 0) pageToken = undefined; // defensive: never loop on empty pages
      if (singleBatch) break;
    } while (pageToken && rawIssues.length < MAX_RISKY_STORIES);
    if (!singleBatch && pageToken) truncated = true; // stopped at the cap with more left in Jira

    const issues = rawIssues.slice(0, MAX_RISKY_STORIES).filter(isStoryLevel);
    const issueKeys = issues.map((i) => i.key);

    // Run per-story KVS reads, sprint membership JQL, and PM permission check in parallel.
    const permPromise =
      issues.length > 0 && typeof client.getMyPermissions === 'function'
        ? client
            .getMyPermissions(issues[0].key, ['EDIT_ISSUES'])
            .then((permRes) =>
              Boolean(
                permRes &&
                  permRes.ok &&
                  permRes.data &&
                  permRes.data.permissions &&
                  permRes.data.permissions.EDIT_ISSUES &&
                  permRes.data.permissions.EDIT_ISSUES.havePermission,
              ),
            )
            .catch(() => false)
        : Promise.resolve(false);

    const [stories, sprints, canDismiss] = await Promise.all([
      mapInBatches(issues, SCORING_BATCH_SIZE, async (issue) => {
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
        // Fetch round, skip, and cached AI suggestions in parallel.
        const [latestRound, skip, cachedAi] = await Promise.all([
          findLatestLiveRound(repo, issue.key),
          typeof repo.getRoundSkip === 'function' ? repo.getRoundSkip(issue.key) : Promise.resolve(null),
          typeof repo.getAiSuggestions === 'function' ? repo.getAiSuggestions(issue.key) : Promise.resolve(null),
        ]);
        // A thrown-away (abandoned) round does not count as this story's round.
        const round =
          latestRound && !(latestRound.status === RoundStatus.DONE && latestRound.abandonedReason) ? latestRound : null;
        const readiness = computeReadiness({ round, skip, risk });
        const aiSuggestions = visibleSuggestionsFromRecord(cachedAi, hashStoryText(story));

        return {
          key: issue.key,
          title: story.summary,
          status: (fields.status && fields.status.name) || '',
          score: risk.score,
          threshold: risk.threshold,
          needsRound: risk.needsRound,
          reasons: risk.reasons,
          aiSuggestions,
          readiness,
          // Definition of Ready (step 7), computed once here so every screen agrees.
          ready: isReady(readiness.status),
          roundId: round ? round.id : null,
          roundStatus: round ? round.status : null,
        };
      }),
      findSprintMembership(client, issueKeys),
      permPromise,
    ]);

    for (const story of stories) {
      // An active sprint wins if Jira reports both (a story carried over).
      story.sprint = sprints.active.has(story.key) ? 'ACTIVE' : sprints.future.has(story.key) ? 'FUTURE' : null;
    }

    // Highest risk score first, then key.
    stories.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
    return {
      stories,
      threshold: settings.riskThreshold || RISK_THRESHOLD,
      roundCloses: settings.roundCloses,
      sprintsAvailable: sprints.available,
      canDismiss,
      truncated,
      nextPageToken: singleBatch ? pageToken || null : null,
      limit: singleBatch ? batchSize : MAX_RISKY_STORIES,
    };
  }

  return { skipRound, unskipRound, dismissAiSuggestion, listRiskyStories };
}

export const readinessService = createReadinessService();
