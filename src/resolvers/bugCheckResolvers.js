/**
 * Bug check resolvers for the issue panel and the global page
 * (test-and-bug-check, task 5.4; global-page-improvements D1).
 *
 * Thin wrappers: identity comes from the signed `req.context`. The bug key
 * comes from the signed issue context when there is one (issue panel). Without
 * it (global page) the payload `issueKey` holds the bug key, used only after
 * an asUser() check that the caller can view it (`resolveCheckIssueKey`).
 * The story key is the other user-chosen value and is validated and
 * permission-checked (asUser) in the service.
 */
import { guarded } from './guarded';
import { bugCheckService } from '../services/bugCheckService';
import { resolveCheckIssueKey } from './checkIssueKey';

/** Stories this bug may belong to (only stories that have agreed examples). */
const suggestStories = guarded(async ({ req, input }) =>
  bugCheckService.suggestStories({ bugKey: await resolveCheckIssueKey(req, input), cloudId: req.context.cloudId })
);

/** Links a chosen story to this bug check. */
const linkStory = guarded(async ({ req, accountId, input }) =>
  bugCheckService.linkStory({ bugKey: await resolveCheckIssueKey(req, input), storyKey: input.storyKey, accountId })
);

/** Starts the bug check by hand on an existing Bug (task 5.5). */
const startBugCheck = guarded(async ({ req, accountId, input }) =>
  bugCheckService.startManual({ bugKey: await resolveCheckIssueKey(req, input), accountId })
);

/** Saves the developer's private reading and queues the comparison (task 6.1). */
const submitReading = guarded(async ({ req, accountId, input }) =>
  bugCheckService.submitReading({ bugKey: await resolveCheckIssueKey(req, input), reading: input.reading, accountId })
);

/** Privacy-safe view of this bug check. Identity comes from the signed context. */
const getBugCheck = guarded(async ({ req, accountId, input }) =>
  bugCheckService.getView({ bugKey: await resolveCheckIssueKey(req, input), accountId })
);

/** Human override of the AI verdict (task 6.5). Permission checks live in the service. */
const overrideBugVerdict = guarded(async ({ req, accountId, input }) =>
  bugCheckService.overrideVerdict({ bugKey: await resolveCheckIssueKey(req, input), verdict: input.verdict, accountId })
);

export const bugCheckResolverDefinitions = {
  suggestStories, linkStory, startBugCheck, submitReading, getBugCheck, overrideBugVerdict,
};
