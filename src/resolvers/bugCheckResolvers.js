/**
 * Bug check resolvers for the issue panel (test-and-bug-check, task 5.4).
 *
 * Thin wrappers: identity comes from the signed `req.context` and the bug key
 * from `req.context.extension.issue.key` only, so a payload cannot point the
 * panel at another issue. The story key is the one user-chosen value and is
 * validated and permission-checked (asUser) in the service.
 */
import { guarded } from './guarded';
import { bugCheckService } from '../services/bugCheckService';
import { AppError, ErrorCodes } from '../lib/errors';

/** Bug key from the signed Forge context. The payload key is ignored. */
function contextIssueKey(req) {
  const ext = req && req.context && req.context.extension;
  const key = ext && ext.issue ? ext.issue.key : undefined;
  if (typeof key !== 'string' || key === '') {
    throw new AppError(ErrorCodes.INVALID_INPUT, 'This action needs an issue.');
  }
  return key;
}

/** Stories this bug may belong to (only stories that have agreed examples). */
const suggestStories = guarded(({ req }) =>
  bugCheckService.suggestStories({ bugKey: contextIssueKey(req), cloudId: req.context.cloudId })
);

/** Links a chosen story to this bug check. */
const linkStory = guarded(({ req, accountId, input }) =>
  bugCheckService.linkStory({ bugKey: contextIssueKey(req), storyKey: input.storyKey, accountId })
);

/** Starts the bug check by hand on an existing Bug (task 5.5). */
const startBugCheck = guarded(({ req, accountId }) =>
  bugCheckService.startManual({ bugKey: contextIssueKey(req), accountId })
);

/** Saves the developer's private reading and queues the comparison (task 6.1). */
const submitReading = guarded(({ req, accountId, input }) =>
  bugCheckService.submitReading({ bugKey: contextIssueKey(req), reading: input.reading, accountId })
);

/** Privacy-safe view of this bug check. Identity comes from the signed context. */
const getBugCheck = guarded(({ req, accountId }) =>
  bugCheckService.getView({ bugKey: contextIssueKey(req), accountId })
);

/** Human override of the AI verdict (task 6.5). Permission checks live in the service. */
const overrideBugVerdict = guarded(({ req, accountId, input }) =>
  bugCheckService.overrideVerdict({ bugKey: contextIssueKey(req), verdict: input.verdict, accountId })
);

export const bugCheckResolverDefinitions = {
  suggestStories, linkStory, startBugCheck, submitReading, getBugCheck, overrideBugVerdict,
};
