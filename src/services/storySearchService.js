/**
 * Story search service (global-page-ui, requirement R-GP-22, design section B).
 *
 * Lets the PM find a story to start a round on, instead of typing the key.
 *
 * Why asUser(): the search goes through `jiraClient.searchJql`, which calls
 * Jira with the caller's own permissions. The caller therefore sees only the
 * issues Jira would show them. No scope is added: the same endpoint is already
 * used by contextService under `read:jira-work`.
 *
 * Why the story-level filter is done in code: `issuetype = Story` is a JQL
 * error on sites that have no issue type called "Story" (for example
 * team-managed projects that only use Task). So the query asks for every
 * non-sub-task type (`standardIssueTypes()`), and this file keeps the ones
 * with `hierarchyLevel` 0 (drops epics) that are not named "Bug".
 *
 * Why everything is whitelisted: summaries are untrusted Jira text, and the
 * browser should get only what the picker shows (R-GP-22.9). No AI call here.
 */
import { createJiraClient } from './jiraClient';
import { getRepository } from '../storage/repository';
import { AppError, ErrorCodes } from '../lib/errors';

/** Jira project key. Same rule as roundService (kept local so that file is untouched). */
export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}$/;

/** Jira issue key, uppercase only (same rule as the frontend ISSUE_KEY_PATTERN). */
const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}-[1-9][0-9]{0,9}$/;

export const MAX_TEXT_LENGTH = 100;
export const MAX_CURSOR_LENGTH = 2000;
export const PAGE_SIZE = 20;
export const MAX_SUMMARY_LENGTH = 255;

/** Allowed values of the optional `issueType` input. STORY is the default. */
export const ISSUE_TYPES = ['STORY', 'BUG'];

/** Only these fields are requested from Jira (no description, comments, assignee). */
export const STORY_FIELDS = ['summary', 'status', 'issuetype', 'project', 'updated'];

/** Characters that mean something in JQL text search. They become spaces. */
const TEXT_SPECIAL_CHARS = /[+\-&|!(){}[\]^~*?:/]/g;
/** ASCII control characters (tabs, newlines, NUL...). They become spaces too. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

/**
 * Checks the caller input before anything is sent to Jira (R-GP-22.8).
 * Throws AppError(INVALID_INPUT). Returns the cleaned values.
 *
 * @param {{ text?: any, projectKey?: any, cursor?: any, issueType?: any }} [input]
 * @returns {{ text: string, projectKey: string, cursor: string, issueType: string }} empty string = not given
 */
export function validateStorySearchInput(input) {
  const { text, projectKey, cursor, issueType } = input || {};

  // issueType: only STORY (default) or BUG. Anything else is rejected before Jira is called.
  let cleanType = 'STORY';
  if (issueType !== undefined && issueType !== null) {
    if (typeof issueType !== 'string' || !ISSUE_TYPES.includes(issueType)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'The issue type must be STORY or BUG.');
    }
    cleanType = issueType;
  }

  let cleanText = '';
  if (text !== undefined && text !== null) {
    if (typeof text !== 'string') throw new AppError(ErrorCodes.INVALID_INPUT, 'Search text must be text.');
    cleanText = text.trim();
    if (cleanText.length > MAX_TEXT_LENGTH) {
      throw new AppError(ErrorCodes.INVALID_INPUT, `Search text can be at most ${MAX_TEXT_LENGTH} characters.`);
    }
  }

  let cleanProject = '';
  if (projectKey !== undefined && projectKey !== null && projectKey !== '') {
    if (typeof projectKey !== 'string' || !PROJECT_KEY_PATTERN.test(projectKey)) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'A valid project key is required.');
    }
    cleanProject = projectKey;
  }

  let cleanCursor = '';
  if (cursor !== undefined && cursor !== null) {
    if (typeof cursor !== 'string' || cursor.length > MAX_CURSOR_LENGTH) {
      throw new AppError(ErrorCodes.INVALID_INPUT, 'The page cursor is not valid.');
    }
    cleanCursor = cursor;
  }

  return { text: cleanText, projectKey: cleanProject, cursor: cleanCursor, issueType: cleanType };
}

/**
 * Builds the JQL string. Pure function. Caller input only ever appears inside
 * double quotes, after escaping (R-GP-22.7).
 *
 * @param {{ text?: string, projectKey?: string, issueType?: string }} [parts] already validated
 * @returns {string}
 */
export function buildStoryJql({ text, projectKey, issueType } = {}) {
  // BUG asks Jira for bugs directly, because a mixed page of 20 could hold none.
  const clauses = [issueType === 'BUG' ? 'issuetype = "Bug"' : 'issuetype in standardIssueTypes()'];

  // Project: the key matched PROJECT_KEY_PATTERN, so it holds no quote or space.
  if (typeof projectKey === 'string' && PROJECT_KEY_PATTERN.test(projectKey)) {
    clauses.push(`project = "${projectKey}"`);
  }

  const trimmed = typeof text === 'string' ? text.trim() : '';
  const searchText = trimmed
    .replace(CONTROL_CHARS, ' ')
    .replace(/\\/g, '\\\\') // backslash first, so the quote escape below is not doubled
    .replace(/"/g, '\\"')
    .replace(TEXT_SPECIAL_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const alternatives = [];
  if (searchText) alternatives.push(`summary ~ "${searchText}*"`);
  // A full issue key also matches by key, whatever the summary says.
  if (ISSUE_KEY_PATTERN.test(trimmed)) alternatives.push(`key = "${trimmed}"`);
  if (alternatives.length > 0) clauses.push(`(${alternatives.join(' OR ')})`);

  return `${clauses.join(' AND ')} ORDER BY updated DESC`;
}

/** True for an issue that counts as a story: hierarchy level 0 and not a Bug. */
function isStoryLevel(issue) {
  const type = issue && issue.fields && issue.fields.issuetype;
  if (!type || type.hierarchyLevel !== 0) return false;
  return typeof type.name === 'string' && type.name.trim().toLowerCase() !== 'bug';
}

/** True for an issue whose type name is exactly `Bug` (what bugCheckService.startManual accepts). */
function isBugType(issue) {
  const type = issue && issue.fields && issue.fields.issuetype;
  return Boolean(type) && type.name === 'Bug';
}

/**
 * Round chip state of a story: null (no LIVE round), 'DONE' or 'ACTIVE'.
 * Pure. Sandbox (JUDGE) rounds never show a chip.
 *
 * @param {object|null|undefined} round
 * @returns {'ACTIVE'|'DONE'|null}
 */
export function roundStateOf(round) {
  if (!round || round.mode !== 'LIVE') return null;
  return round.status === 'DONE' ? 'DONE' : 'ACTIVE';
}

/**
 * Converts one Jira issue into the whitelisted story shape (R-GP-22.9).
 * Built field by field, so nothing else from Jira can leak through.
 *
 * @param {object} issue Jira issue from the enhanced search
 * @param {Map<string, string|null>} [roundStates] issue key -> 'ACTIVE' | 'DONE' | null
 * @returns {object|null} null when the issue has no usable key
 */
export function toStory(issue, roundStates) {
  if (!issue || typeof issue.key !== 'string' || !issue.key) return null;
  const fields = issue.fields || {};
  const roundState = (roundStates && roundStates.get(issue.key)) || null;
  const summary = typeof fields.summary === 'string' ? fields.summary : '';
  return {
    issueKey: issue.key,
    summary: summary.length > MAX_SUMMARY_LENGTH ? summary.slice(0, MAX_SUMMARY_LENGTH) : summary,
    projectKey: typeof (fields.project && fields.project.key) === 'string' ? fields.project.key : '',
    status: typeof (fields.status && fields.status.name) === 'string' ? fields.status.name : '',
    issueType: typeof (fields.issuetype && fields.issuetype.name) === 'string' ? fields.issuetype.name : '',
    updatedAt: typeof fields.updated === 'string' ? fields.updated : null,
    hasActiveRound: roundState === 'ACTIVE',
    roundState,
  };
}

/** Maps a failed Jira result to a safe AppError (no upstream body is exposed). */
function toUpstreamError(status) {
  if (status === 401 || status === 403) {
    return new AppError(ErrorCodes.FORBIDDEN, 'You do not have permission to search stories.');
  }
  // 400 (bad JQL), 429, 5xx, and anything else: the generic code.
  return new AppError(ErrorCodes.INTERNAL, 'Could not search stories right now. Please try again.');
}

/**
 * @param {object} [options]
 * @param {object} [options.client] needs searchJql(jql, fields, maxResults, nextPageToken)
 * @param {object} [options.repo]   needs getActiveRoundId(mode, key) and getRound(id)
 */
export function createStorySearchService({ client, repo } = {}) {
  // Created lazily so importing this module (and the default instance below)
  // never touches @forge/api or storage. Tests inject fakes instead.
  const getClient = () => client || createJiraClient();
  const getRepo = () => repo || getRepository();
  /**
   * Reads the round of each story by exact key (no capped listing query).
   * Reads run in parallel (at most one per returned story, so at most 20).
   * A failed read gives null, which means "no chip". Only the phase is kept,
   * never players or answers.
   */
  async function loadRoundStates(keys) {
    const repository = getRepo();
    const entries = await Promise.all(
      keys.map(async (key) => {
        try {
          const roundId = await repository.getActiveRoundId('LIVE', key);
          if (!roundId) return [key, null];
          return [key, roundStateOf(await repository.getRound(roundId))];
        } catch {
          return [key, null];
        }
      })
    );
    return new Map(entries);
  }

  /**
   * @param {{ text?: string, projectKey?: string, cursor?: string, issueType?: string }} [input]
   * @returns {Promise<{ stories: object[], nextPageToken: string|null }>}
   * @throws {AppError} INVALID_INPUT, FORBIDDEN, or INTERNAL
   */
  async function searchStories(input) {
    const clean = validateStorySearchInput(input); // throws before Jira is called
    const jql = buildStoryJql(clean);

    let result;
    try {
      result = await getClient().searchJql(jql, STORY_FIELDS, PAGE_SIZE, clean.cursor || undefined);
    } catch {
      throw toUpstreamError(0); // network failure: generic error
    }
    // A site with no issue type called Bug answers 400 to the BUG clause: show an empty list.
    if (clean.issueType === 'BUG' && result && result.status === 400) {
      return { stories: [], nextPageToken: null };
    }
    if (!result || !result.ok || !result.data) throw toUpstreamError(result && result.status);

    const issues = Array.isArray(result.data.issues) ? result.data.issues : [];
    const kept = issues.filter(clean.issueType === 'BUG' ? isBugType : isStoryLevel);
    const keys = kept.map((i) => i && i.key).filter((k) => typeof k === 'string');
    const roundStates = await loadRoundStates(keys);
    const stories = kept.map((issue) => toStory(issue, roundStates)).filter(Boolean);

    const token = result.data.nextPageToken;
    return { stories, nextPageToken: typeof token === 'string' && token ? token : null };
  }

  return { searchStories };
}

/** Default wiring with the real Jira client and repository, used by resolvers. */
export const storySearchService = createStorySearchService();
