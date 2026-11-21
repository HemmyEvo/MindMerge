# Implementation Plan: Test Check and Bug Check

## Overview

Add the "right way" half of Symmetry: KVS storage, a test check service with an async matcher worker, MCP `report_tests` and `get_test_check`, a Bug-created trigger, a bug check service with an async comparison worker, and UI Kit issue panel views. Both features read agreed examples with `asUser()` and make no Jira writes.

> Approved by the owner (decision 10). Revised against the current code. Depends on round-engine, question-writer, comparison-engine, and mcp-tools (tasks 1 to 4 and 6 done there). Task 2.4 here implements `mcp-tools` tasks 5.1, 5.2, and 5.3.

## Conventions for every task

- **Code only.** The coding agent reads and writes files. The `forge` CLI may not run from the agent's shell, so the owner runs `forge lint`, `forge deploy`, `forge install`, `npx jest`, and dev-site checks. Those are tasks labelled "Owner runs". Where a task says "register in the manifest", the agent hand-checks `manifest.yml` against the Forge docs and the owner runs `forge lint` in task 8.2.
- **Language and comments.** Plain JavaScript, ES modules, short comments that say why (for intermediate JavaScript developers new to Forge).
- **UI Kit only** under `src/frontend/`: `@forge/react` components, no `div`, `span`, or `Table` (use `DynamicTable`). The global page (Custom UI in `static/symmetry-app`) is wired separately by `global-page-ui` group 15. Do not add global-page tasks here.
- **Permissions.** Jira and Confluence reads use `asUser()` (through `jiraClient` and `agreedExamplesReader`). This spec makes no `asApp()` call and no Jira write. Workers, the trigger, and storage use app storage only.
- **AI** is called only from queue workers through `runAiTask` (`src/ai/gateway.js`). Never from a resolver or MCP tool. Wrap all Jira text and user text with `wrapUntrusted` in prompts (see `src/ai/prompts/exampleDrafter.v1.js`).
- **No `src/dev/` imports** outside `src/resolvers/index.js` (`noDevInAdapters.test.js`). New MCP files must not import resolver or dev modules.
- **Tests** are jest files beside the code (`<name>.test.js`), node environment, no DOM. Read a nearby test first for the fake-repository and fake-gateway patterns (`src/workers/exampleDraftingConsumer.test.js`, `src/storage/kvsRepository.test.js`, `src/mcp/blindness.test.js`).
- **Storage** is the KVS repository (`getRepository()`), not SQL.
- **Already built, reuse:** `agreedExamplesReader.getAgreedExamples`, `jiraClient` (`getIssue`, `searchJql`, `queryTeamworkGraph`), `withToolGuard` and `assertCanViewIssue`, `runAiTask` and `registerTask`, `writeAudit`, `defaultEnqueue`, `findActiveLiveRound`. The `report-tests` and `get-test-check` manifest actions, functions, and `rovo:mcp` tool entries already exist.

## Tasks

- [x] 1. Storage
  - [x] 1.1 Add KVS keys, repository methods, audit actions, and the JUDGE guard
    - Read first: `src/storage/keys.js`, `src/storage/kvsRepository.js` (pattern of `getOr`, deterministic keys), `src/storage/repository.js` (interface header), `src/services/audit.js`, `src/storage/kvsRepository.test.js`, `src/storage/activeRound.js`.
    - In `keys.js` add builders for the keys in `design.md` ("Storage"): `testCheck`, `testCheckTests`, `testCheckResult`, `testCheckLatest`, `testCheckIssue` (+ `testCheckIssuePrefix(issueKey)`), `testCheckWaiting`, `bugCheck`, `bugCheckByKey`.
    - In `kvsRepository.js` add: `getTestCheck/saveTestCheck`, `getReportedTests/saveReportedTests`, `getTestCheckResult/saveTestCheckResult`, `getLatestTestCheckId/setLatestTestCheckId`, `addTestCheckHistory(issueKey, entry)` and `listTestCheckHistory(issueKey, limit)` (prefix query, `limit` at most 100), `getWaitingTestChecks/setWaitingTestChecks`, `getBugCheck/saveBugCheck`, `getBugCheckIdByKey/setBugCheckIdByKey`. Every write is an upsert on a deterministic key. Add one line per method to the `repository.js` header. Do not touch `sqlRepository.js`.
    - In `audit.js` add `AuditAction` entries: `TEST_CHECK_CREATED`, `TEST_CHECK_RELEASED`, `TEST_CHECK_COMPLETED`, `TEST_LABEL_OVERRIDDEN`, `BUG_CHECK_CREATED`, `BUG_STORY_LINKED`, `BUG_READING_SUBMITTED`, `BUG_CHECK_COMPLETED`, `BUG_VERDICT_OVERRIDDEN`. Details hold ids, labels, and counts only, never test text or reading text (`FORBIDDEN_DETAIL_KEYS` already drops `text`).
    - Create `src/services/testBugGuards.js` exporting `assertNotJudgeRound(round)`: throws `AppError(FORBIDDEN, 'Judge Mode rounds are not part of test or bug checks.')` when `round && round.mode === 'JUDGE'` (the existing JUDGE mechanism is the round's `mode` field). Also export `MAX_TESTS = 50`, `MAX_TEXT_FIELD = 4000`, `MAX_TEST_TEXT_TOTAL = 60000`.
    - Test: `src/storage/kvsRepository.testBug.test.js` with the in-memory `kvs` fake: round trip for each record type, history listed newest first, set/get of pointers, no cross-key overwrite.
    - _Requirements: R-TB-1.4, R-TB-2.2, R-TB-6.4, R-TB-7.2_

- [x] 2. Test report intake
  - [x] 2.1 Implement `testCheckService.createReport`
    - Read first: `src/services/agreedExamplesReader.js`, `src/services/roundService.js` (`defaultEnqueue`, factory pattern), `src/lib/errors.js`, `src/services/resolutionService.js` (how `EXAMPLE_DRAFTING_QUEUE` is declared).
    - Create `src/services/testCheckService.js` with `createTestCheckService({ repo, readExamples, enqueue, audit, now, newId })` and a default instance (same factory style as `roundService.js`). Export `TEST_MATCH_QUEUE = 'test-match'` (must equal the manifest queue in task 3.3).
    - `createReport({ issueKey, tests, accountId, source })`: validate `tests` (array, 1 to 50 items, each `name` and `description` non-empty strings, `steps` and `expected` optional, every field at most 4,000 characters, total text at most 60,000 characters; throw `INVALID_INPUT` with a field-level message, never echoing the text). Read the examples with `readExamples({ issueKey })` (this is `asUser`). If `found`, look up `repo.getRound(property.roundId)` and call `assertNotJudgeRound` when the round exists. Store `test-check` (status `PENDING`, examples snapshot, `roundId`, reporter, `source`), the tests (ids `<checkId>:t<n>`), the latest pointer, and a history entry, then `enqueue(TEST_MATCH_QUEUE, { testCheckId })` and audit `TEST_CHECK_CREATED` (`actorType` HUMAN for `PANEL`, AI for `MCP`). An enqueue failure is logged by message only and marks the check `FAILED` so the reporter can resubmit. If no examples exist, store status `WAITING_FOR_EXAMPLES`, add the id to the waiting list, do not enqueue, and return `warning: 'No approved examples yet. Matching will start when the examples are approved.'`.
    - Return `{ testCheckId, status, warning? }`. No AI call in this method.
    - Test: `src/services/testCheckService.create.test.js`: validation (51 tests, 4,001 characters, total over 60,000, missing name), PENDING path enqueues exactly once with `{ testCheckId }`, WAITING path does not enqueue, a JUDGE round is refused, enqueue failure gives `FAILED`, audit has no test text.
    - _Requirements: R-TB-1.2, R-TB-1.3, R-TB-1.4, R-TB-1.5, R-TB-1.6, R-TB-1.8_

  - [x] 2.2 Handle `WAITING_FOR_EXAMPLES` and release on approval
    - Read first: `src/services/resolutionService.js` (`createResolutionService` deps, `approveExamples` after the write), `src/services/approveExamples.test.js`.
    - In `testCheckService.js` add `releaseWaitingChecks({ issueKey, examples, roundId })`: read the waiting list for the issue, and for each check set status `PENDING`, store the examples snapshot and `roundId`, enqueue `test-match`, audit `TEST_CHECK_RELEASED`, then clear the waiting list. Idempotent: a check already `PENDING` or `COMPLETE` is skipped. Never throws to the caller.
    - In `resolutionService.js` add an optional dependency `onExamplesApproved` (default: calls the default `testCheckService.releaseWaitingChecks`, imported lazily to avoid an import cycle). Call it after a successful LIVE write-back, wrapped in try/catch that logs the error message only. Do not call it for `JUDGE` rounds.
    - Test: `src/services/testCheckService.release.test.js` (release, idempotency, no-throw) and `src/services/approveExamples.release.test.js` (same fakes as `approveExamples.test.js`): the hook runs once for LIVE, never for JUDGE, and an exception in it does not fail the approval.
    - _Requirements: R-TB-1.6_

  - [x] 2.3 Keep earlier checks as history and add the read methods
    - In `testCheckService.js` add `getResult({ testCheckId?, issueKey? })` (by id, else the latest pointer for the issue; returns `{ testCheckId, issueKey, status, fallback, createdAt, examples: [...], unmatched: [...], warning? }` with overrides applied, or a `PENDING` shape with no results) and `listHistory({ issueKey, limit })` (newest first, at most 20). Return example snapshots only as id, `given`, `when`, `then`.
    - A second `createReport` for the same issue creates a new check and moves the latest pointer. The earlier check stays readable by id.
    - Test: `src/services/testCheckService.history.test.js`: two reports, both listed, latest pointer is the second, the first is readable by id.
    - _Requirements: R-TB-1.7, R-TB-3.5_

  - [x] 2.4 Connect MCP `report_tests` and `get_test_check` (implements `mcp-tools` 5.1, 5.2, 5.3)
    - Read first: `src/mcp/getAgreedExamples.js` (tool shape), `src/mcp/withToolGuard.js`, `src/mcp/schemas.js`, `src/symmetry-mcp-tools.js`, `manifest.yml` actions `report-tests` and `get-test-check`, `.kiro/specs/mcp-tools/requirements.md` (Requirement 6).
    - `src/mcp/schemas.js`: add an opt-in field flag `allowLong: true` so `parseField` uses `spec.maxLength` (up to 60,000) instead of capping at `MAX_INPUT_LENGTH`. Test in `src/mcp/schemas.longField.test.js` that normal fields are still capped at 4,000.
    - Create `src/mcp/reportTests.js`: schema `{ issueKey: issueKeyField, tests: { type: 'string', required: true, maxLength: 60000, allowLong: true } }`. The tool parses the JSON string (invalid JSON gives `INVALID_INPUT` "tests must be a JSON array"), then calls `testCheckService.createReport({ issueKey, tests, accountId, source: 'MCP' })`. Export `reportTestsHandler = withToolGuard('report_tests', schema, tool)`. The guard already runs the `asUser` view check and audit. No round invitation is required.
    - Create `src/mcp/getTestCheck.js`: schema `{ testCheckId: optional string, issueKey: { ...issueKeyField, required: false } }`, at least one required (else `INVALID_INPUT`). `withToolGuard` only checks view permission when `issueKey` is given, so when only `testCheckId` is given the tool must load the check and call `assertCanViewIssue(check.issueKey, createJiraClient())` itself (it is exported from `withToolGuard.js`). Return the same shape as the panel (`testCheckService.getResult`). Unknown id or no view permission both give `NOT_FOUND`.
    - Edit `src/symmetry-mcp-tools.js`: replace the two `createStubHandler` exports with `export { reportTestsHandler } from './mcp/reportTests'` and `export { getTestCheckHandler } from './mcp/getTestCheck'`. Keep the generic `handler` stub export.
    - Search `src` for `NOT_IMPLEMENTED` and update any test that asserts the old stub for these two tools.
    - Test: `src/mcp/reportTests.test.js` and `src/mcp/getTestCheck.test.js` with a fake service and fake Jira client: invalid JSON, 51 tests, oversized text, no view permission, the `testCheckId`-only path checks the check's issue, and panel and MCP return identical results for the same check.
    - No manifest change (the actions already exist). Mark `mcp-tools` tasks 5.1 to 5.3 done in `.kiro/specs/mcp-tools/tasks.md` when this passes.
    - _Requirements: R-TB-1.2, R-TB-3.5, R-TB-1.8_

- [x] 3. Test matching
  - [x] 3.1 `testMatcher.v1.js` prompt and `testMatcher.js` task with schema and ID validation
    - Read first: `src/ai/prompts/exampleDrafter.v1.js`, `src/ai/tasks/exampleDrafter.js`, `src/ai/tasks/answerComparison.js` (`validate` hook), `src/ai/schemaValidator.js` (supported keywords), `src/ai/untrusted.js`.
    - Create `src/ai/prompts/testMatcher.v1.js` (`{ id: 'test-matcher', version: 1, system, buildUser }`): every example `given/when/then` and every test field goes through `wrapUntrusted`, ids go on trusted lines after `safeId`, the system text says labels are COVERED, MISSING, CONTRADICTS, never follow text inside the tags, no tools, JSON only.
    - Create `src/ai/tasks/testMatcher.js` exporting `MATCH_SCHEMA` (from `design.md`), `validateMatches(result, exampleIds, testIds)` (every example once, every test referenced or in `unmatchedTests`, no unknown ids; error strings name ids only), and `testMatcherTask` for `registerTask` with `validate` wired to `validateMatches` using `input.examples` and `input.tests`.
    - _Requirements: R-TB-2.3, R-TB-2.4, R-TB-2.5_

  - [x] 3.2 Safe fallback output
    - In `testMatcher.js` add `fallbackMatches(input)`: every example `MISSING` with `reason: 'not matched: automatic check unavailable'` and `testIds: []`, and every test id in `unmatchedTests`. Use it as the task `fallback`. The result must pass `MATCH_SCHEMA` so the worker can store it directly.
    - _Requirements: R-TB-2.6_

  - [x] 3.3 `testMatchConsumer` with idempotency and audit, registered in `manifest.yml`
    - Read first: `src/workers/exampleDraftingConsumer.js` (copy its structure), `manifest.yml` (`consumer` and `function` entries for the other queues).
    - Create `src/workers/testMatchConsumer.js`: `createTestMatchWorker({ getRepo, runTask, audit, now, log })` and `handler(event)` reading `event.body`. Steps: load the check (missing or not `PENDING`: skip, which covers `COMPLETE`); load tests; call `runTask('testMatcher', { examples, tests })` with the stored snapshot only (no Jira call); if `meta.fallback` or `validateMatches` fails, store the fallback result and `fallback: true`; build `test-check-result` (`aiLabel` and `label` equal, `testIds`, `reason`), set status `COMPLETE`, `completedAt`; audit `TEST_CHECK_COMPLETED` (`ActorType.APP`, `idempotencyKey: 'completed'`, counts only). Re-read the check before saving so a duplicate job does not overwrite a finished one. Storage errors throw so the queue retries.
    - Register the task: `registerTask(testMatcherTask)` at module load, like the other workers.
    - `manifest.yml`: add under `consumer` a `test-match-consumer` (`queue: test-match`, `function: test-match-fn`) with a comment "Must equal TEST_MATCH_QUEUE in src/services/testCheckService.js", and under `function` a `test-match-fn` with `handler: workers/testMatchConsumer.handler`. Match the style of the other entries. Verify the syntax against the Forge docs. The owner runs `forge lint` in 8.2.
    - _Requirements: R-TB-2.1, R-TB-2.2, R-TB-2.7_

  - [x] 3.4 Tests: validation, fallback, idempotency
    - Files: `src/ai/tasks/testMatcher.test.js` (missing example, unknown id, duplicate example, unreferenced test, fallback shape passes the schema) and `src/workers/testMatchConsumer.test.js` (success, fallback on `meta.fallback`, second job after `COMPLETE` makes no `runTask` call, snapshot is used, audit holds counts only).
    - _Requirements: R-TB-2.2, R-TB-2.6_

- [x] 4. Test check UI
  - [x] 4.1 `TestCheckForm.jsx`
    - Read first: `src/frontend/components/AddQuestionForm.jsx`, `src/frontend/views/AnswerForm.jsx`, `src/frontend/errorHelpers.js`, `src/frontend/uiKitCompliance.test.js`.
    - Create `src/frontend/testCheckHelpers.js` (pure: `emptyTest()`, `validateTests(tests)` mirroring the 50 test, 4,000 character, 60,000 total limits, `toPayload(tests)`) with `testCheckHelpers.test.js`.
    - Create `src/frontend/components/TestCheckForm.jsx`: a repeating group of `Textfield` (name) and `TextArea` (description, steps, expected), "Add test", "Remove", and "Submit" `Button`s. Submit calls `invoke('reportTests', { tests })` and handles `{ error }` with `toDisplayError`. When the story has no approved examples show a `SectionMessage` that the report will wait for approval.
    - _Requirements: R-TB-1.1, R-TB-7.1_

  - [x] 4.2 `TestCheckResult.jsx` with ordering and pending state, wired into the panel
    - Read first: `src/frontend/views/AgreedExamplesView.jsx`, `src/frontend/index.jsx` (`StartScreen`), `src/frontend/components/FallbackNotice.jsx`.
    - Add to `testCheckHelpers.js` `orderExamplesForDisplay(examples)` (`CONTRADICTS`, then `MISSING`, then `COVERED`; stable) and `labelAppearance(label)`; extend its test.
    - Create `src/frontend/components/TestCheckResult.jsx`: a `DynamicTable` (Example, Label as `Lozenge`, Matched tests, Reason, Override as `Select`), an "Unmatched tests" `List`, a `Spinner` and "Refresh" `Button` while `PENDING`, a `SectionMessage` for `WAITING_FOR_EXAMPLES`, and a notice when `fallback` is true. Override calls `invoke('overrideTestLabel', ...)` (task 4.3).
    - Edit `src/frontend/index.jsx`: below the agreed examples on the START screen and on the DONE screen, show `TestCheckForm` and the latest `TestCheckResult` loaded with `invoke('getTestCheck', {})`. Keep the change small and behind a `TestCheckSection` component.
    - _Requirements: R-TB-3.1, R-TB-3.2_

  - [x] 4.3 Panel resolvers and `overrideTestLabel`
    - Read first: `src/resolvers/index.js` (`guarded`, `resolveIssueKey`), `src/resolvers/identity.js`, `src/services/comparisonService.js` (`overrideVerdict` for the role and audit pattern), `src/services/jiraClient.js`, `src/services/jiraWriter.js` (`assertCanEditIssue` is private there; leave it).
    - `jiraClient.js`: add `getMyPermissions(issueKey, permissions)` (an `asUser` GET of `/rest/api/3/mypermissions?issueKey=...&permissions=...` using `route`, returning `{ ok, status, data }`). Covered by `read:jira-work`. Test in `src/services/jiraClient.permissions.test.js` following `jiraClient.users.test.js`.
    - `testCheckService.js`: add `overrideLabel({ testCheckId, targetType ('EXAMPLE'|'TEST'), targetId, label, accountId, issueKey })`. Check the check belongs to `issueKey`, the label is valid for the target type, and the caller can edit the issue (`getMyPermissions` with `EDIT_ISSUES`, `havePermission === true`, else `FORBIDDEN`). Keep `aiLabel`, set `label` and `overriddenBy`, audit `TEST_LABEL_OVERRIDDEN` with `from` and `to` only.
    - Move the `guarded` helper out of `src/resolvers/index.js` into a new `src/resolvers/guarded.js` (exporting `guarded`) and import it in `index.js`, so the new resolver files can share it without an import cycle. Create `src/resolvers/testCheckResolvers.js` exporting `testCheckResolverDefinitions` with `reportTests`, `getTestCheck`, `listTestChecks`, `overrideTestLabel`. The issue key comes from `req.context.extension.issue.key` only (the payload key is ignored). `getTestCheck` by id must check the check's `issueKey` equals the context key. In `index.js` register them with `Object.entries(testCheckResolverDefinitions).forEach(([name, fn]) => resolver.define(name, fn))`.
    - Test: `src/resolvers/testCheckResolvers.test.js` (identity from context, payload `accountId` and `issueKey` ignored, errors mapped) and `src/services/testCheckService.override.test.js` (edit permission, invalid label, audit, AI label kept).
    - _Requirements: R-TB-3.3, R-TB-3.4, R-TB-1.1_

- [x] 5. Bug detection and linking
  - [x] 5.1 Confirm the `trigger` module and `avi:jira:created:issue` payload fields in the Forge docs
    - Read the Forge docs for the `trigger` module and the Jira issue events (developer.atlassian.com, "Trigger" manifest reference and "Jira events"). Confirm: the manifest shape (`trigger`, `function`, `events`), the payload fields for the issue id, key, and issue type name, whether a `filter` expression can restrict to Bugs, and which scope the event needs.
    - Record the confirmed findings (with links) in a short "Confirmed against the docs" list at the end of the "Bug Check flow" section of `design.md`. If a field is missing from the payload (for example no issue type), change the design so the trigger stores `NEW` for every created issue and the panel decides if it is a Bug, and say so in the task 5.2 notes.
    - _Requirements: R-TB-4.1, R-TB-7.3_

  - [x] 5.2 `bugCreatedTrigger` using only the event payload, registered in the manifest
    - Read first: `src/workers/exampleDraftingConsumer.js` (handler style), `manifest.yml`.
    - Create `src/services/bugCheckService.js` with `createBugCheckService({ repo, audit, now })` and a default instance. `recordCreatedBug({ bugIssueId, bugKey })`: read `bug-check#<bugIssueId>` first; if it exists return `{ created: false }` without writing (idempotent); otherwise save `{ status: 'NEW', bugKey, bugIssueId, createdAt }`, set the by-key pointer, and audit `BUG_CHECK_CREATED` (`ActorType.APP`, `idempotencyKey: 'created'`).
    - Create `src/triggers/bugCreatedTrigger.js` exporting `handler(event)`: read the issue id (`event.issue.id`), key (`event.issue.key`), and type name from the payload only, ignore anything that is not a Bug, and call `recordCreatedBug`. Read the type name as `fields.issuetype?.name ?? fields.issueType?.name` because the Forge docs use both spellings (see design.md "Confirmed in Forge docs (task 5.1)"). Filter in the handler, not with a manifest `filter.expression`. No Jira call, no `@forge/api` import. Test both spellings.
    - `manifest.yml`: add `modules.trigger` (`bug-created-trigger`, `function: bug-created`, `events: [avi:jira:created:issue]`) and a `function` entry `bug-created` with `handler: triggers/bugCreatedTrigger.handler`, with a comment explaining why the trigger does no Jira read. Add no `filter` and no new scope: 5.1 confirmed the event needs only `read:jira-work`, which is already declared. Say so in a comment.
    - _Requirements: R-TB-4.1, R-TB-4.2, R-TB-7.3_

  - [x] 5.3 `storySuggester`: Teamwork Graph, then issue links, then component JQL, with a 1.5 second budget
    - Read first: `src/services/contextService.js` (`fetchRelatedBugsFromGraph`, `buildFallbackJql`, `quoteJqlValue`, `buildIssueAri`), `src/services/jiraClient.js` (`queryTeamworkGraph`, `searchJql`, `getIssue`), `src/services/storySearchService.js`.
    - Create `src/services/storySuggester.js` with `createStorySuggester({ client, readExamples, now })` and `suggestStories({ bugKey, cloudId })` returning `{ suggestions: [{ key, summary, source: 'GRAPH'|'LINK'|'JQL' }], warnings }` (at most 5). Strategy 1 uses env `TWG_RELATED_STORIES_QUERY_KEY` like the bug query, and reports unavailable when the key or `cloudId` is missing. Strategy 2 reads the bug's `issuelinks` (stories only). Strategy 3 searches stories sharing a component with `quoteJqlValue`. Keep only candidates for which `readExamples({ issueKey })` finds examples (cap 5 reads). A total deadline of 1500 ms (injectable clock): when it passes, return what is collected.
    - Test: `src/services/storySuggester.test.js`: graph missing falls back, graph timeout still returns links, de-duplication, budget, JQL values are quoted, only stories with examples are kept.
    - _Requirements: R-TB-4.3, R-TB-4.4_

  - [x] 5.4 `linkStory` resolver with `asUser` access check and examples snapshot
    - Read first: `src/services/bugCheckService.js` (from 5.2), `src/mcp/withToolGuard.js` (`assertCanViewIssue`), `src/services/testBugGuards.js`, `src/resolvers/guarded.js` (from 4.3).
    - `bugCheckService.js`: add `suggestStories({ bugKey, cloudId })` (delegates to `storySuggester`) and `linkStory({ bugKey, storyKey, accountId })`: load the check by key pointer (if missing, return `NOT_FOUND` with a hint to start the check, see 5.5), validate `storyKey`, verify the caller can view the story with `assertCanViewIssue(storyKey, jiraClient)` (`asUser`; a missing or hidden story gives `NOT_FOUND`), read the examples with `readExamples`, call `assertNotJudgeRound` on the examples' round when found, store `storyKey` and the `examples` snapshot (empty list plus `noExamples: true` when none, so the bug check continues with a notice), set status `LINKED`, audit `BUG_STORY_LINKED`.
    - Create `src/resolvers/bugCheckResolvers.js` exporting `bugCheckResolverDefinitions` with `suggestStories` and `linkStory` (identity from the context, bug key from `req.context.extension.issue.key` only). Register it in `src/resolvers/index.js` the same way as in 4.3.
    - Test: `src/services/bugCheckService.link.test.js` and `src/resolvers/bugCheckResolvers.test.js`: unreadable story, no examples (notice, continues), re-link replaces the snapshot, identity from the context.
    - _Requirements: R-TB-4.5, R-TB-4.6, R-TB-4.7_

  - [x] 5.5 Manual bug check start on existing Bugs
    - In `bugCheckService.js` add `startManual({ bugKey, accountId })`: `asUser` `jiraClient.getIssue(bugKey, ['issuetype'])`; require the issue type name `Bug` (else `INVALID_INPUT`); use the returned numeric `id` as the bug issue id; reuse `recordCreatedBug` (so the manual and trigger paths create the same record) and return the record's status. Add `startBugCheck` to `bugCheckResolvers.js`.
    - Test: `src/services/bugCheckService.manual.test.js`: creates once, a second call returns the same record, a non-Bug is refused, and the trigger and the manual path produce the same record.
    - _Requirements: R-TB-4.8_

  - [x] 5.6 Tests: no `asApp` reads in the trigger, and the trigger is idempotent
    - File: `src/triggers/bugCreatedTrigger.test.js`. `jest.mock('@forge/api', ...)` with spies on `asApp` and `asUser`. Send the same event twice: exactly one record, the second call does not overwrite a record that has since moved to `LINKED`, spies never called, non-Bug events create nothing.
    - _Requirements: R-TB-4.2_

- [x] 6. Developer reading and comparison
  - [x] 6.1 `submitReading` resolver: validate, `asUser` QA report snapshot, enqueue
    - Read first: `src/services/bugCheckService.js`, `src/services/roundService.js` (`defaultEnqueue`), `src/services/jiraClient.js` (`getIssue`), `src/lib/adf.js` (ADF to text).
    - Export `BUG_COMPARISON_QUEUE = 'bug-comparison'` (must equal the manifest queue in 6.4). `submitReading({ bugKey, reading, accountId })`: require status `LINKED` (else `INVALID_STATE`), `reading` 1 to 4,000 characters (else `INVALID_INPUT`), read the bug summary, description (converted with `src/lib/adf.js`), and steps with `asUser` as the QA report snapshot (each field capped at 4,000 characters), store `reading`, `developerAccountId`, `qaReport`, status `READING_SUBMITTED`, audit `BUG_READING_SUBMITTED`, and `enqueue(BUG_COMPARISON_QUEUE, { bugIssueId })`. An enqueue failure is logged by message only and the record keeps `enqueueFailed: true` so a resubmit retries. Resubmitting while `READING_SUBMITTED` is allowed and re-enqueues once (the worker skips `COMPLETE`).
    - Add `submitReading` to `bugCheckResolvers.js`.
    - Test: `src/services/bugCheckService.reading.test.js`: validation, wrong status, snapshot fields, enqueue payload is only `{ bugIssueId }`, audit has no reading text.
    - _Requirements: R-TB-5.1, R-TB-5.3, R-TB-5.4_

  - [x] 6.2 Reading privacy choke point in `bugCheckService.getView`
    - Read first: `src/services/privacy.js` (`redactRoundForViewer` pattern).
    - In `bugCheckService.js` add `getView({ bugKey, accountId })` building the client view field by field: status, story key, `examples` (ids, given, when, then), `noExamples`, `readingSubmitted` boolean, `reading` ONLY when `developerAccountId === accountId` or status is `COMPLETE`, `qaReport` after `READING_SUBMITTED`, and verdict, reason, and example ids only when `COMPLETE`. Add `getBugCheck` to `bugCheckResolvers.js` (identity from the context).
    - Test: `src/services/bugCheckService.privacy.test.js`.
    - _Requirements: R-TB-5.2_

  - [x] 6.3 `bugComparer.v1.js` prompt, task, and fallback
    - Read first: `src/ai/prompts/exampleDrafter.v1.js`, `src/ai/tasks/exampleDrafter.js`.
    - Create `src/ai/prompts/bugComparer.v1.js` (the developer reading, the QA report, and each example all pass through `wrapUntrusted`; the system text says compare meaning, return `SAME`, `DIFFERENT`, or `UNCLEAR`, cite only given example ids, no tools, JSON only) and `src/ai/tasks/bugComparer.js` with `COMPARE_SCHEMA` (from `design.md`), `validateVerdict(result, exampleIds)`, a `fallback` returning `{ verdict: 'UNCLEAR', reason: 'Automatic comparison unavailable', exampleIds: [] }`, and `bugComparerTask`. Tests in `src/ai/tasks/bugComparer.test.js` (schema, unknown example id, fallback).
    - _Requirements: R-TB-6.1, R-TB-6.2, R-TB-6.3_

  - [x] 6.4 `bugComparisonConsumer` with idempotency, registered in the manifest
    - Read first: `src/workers/exampleDraftingConsumer.js`, `manifest.yml`.
    - Create `src/workers/bugComparisonConsumer.js` (same factory shape): load `bug-check#<bugIssueId>`; skip unless status `READING_SUBMITTED` (covers `COMPLETE`); call `runTask('bugComparer', { reading, qaReport, examples })` from the stored snapshots only; use the fallback when `meta.fallback` or `validateVerdict` fails; save `aiVerdict`, `verdict`, `reason`, `exampleIds`, status `COMPLETE`; re-read before saving; audit `BUG_CHECK_COMPLETED` (`ActorType.APP`, `idempotencyKey: 'completed'`, verdict only). Register the task with `registerTask(bugComparerTask)`.
    - `manifest.yml`: add `bug-comparison-consumer` (`queue: bug-comparison`, `function: bug-comparison-fn`) and function `bug-comparison-fn` with `handler: workers/bugComparisonConsumer.handler`, with a comment that the queue name must equal `BUG_COMPARISON_QUEUE`. Verify against the Forge docs.
    - _Requirements: R-TB-6.4_

  - [x] 6.5 Verdict override resolver with audit
    - In `bugCheckService.js` add `overrideVerdict({ bugKey, verdict, accountId })`: status must be `COMPLETE`; the caller must be the developer who wrote the reading, or able to edit the issue (`jiraClient.getMyPermissions`, `EDIT_ISSUES`); verdict must be `SAME`, `DIFFERENT`, or `UNCLEAR`; keep `aiVerdict`, set `verdict` and `overriddenBy`, audit `BUG_VERDICT_OVERRIDDEN` with `from`, `to`, and the AI verdict. Add `overrideBugVerdict` to `bugCheckResolvers.js`.
    - Test: `src/services/bugCheckService.override.test.js`.
    - _Requirements: R-TB-6.6_

  - [x] 6.6 Confirm there are no automatic Jira writes
    - Add `src/services/testBugNoJiraWrites.test.js`: a static test that none of the new files (`testCheckService.js`, `bugCheckService.js`, `storySuggester.js`, `src/triggers/*`, `src/workers/testMatchConsumer.js`, `src/workers/bugComparisonConsumer.js`, `src/mcp/reportTests.js`, `src/mcp/getTestCheck.js`) import `asApp`, use a non-GET `requestJira`, or reference comment, field, or link routes. Existing `jiraWriterOnlyWriter.test.js` must still pass.
    - _Requirements: R-TB-6.7_

  - [x] 6.7 Tests: privacy, fallback, idempotency
    - Files: `src/workers/bugComparisonConsumer.test.js` (success, fallback on `meta.fallback` and invalid ids gives `UNCLEAR` "Automatic comparison unavailable", a second job after `COMPLETE` makes no `runTask` call, only snapshots are used) and a cross-check that `getView` hides the reading from a second account before `COMPLETE` (extend `bugCheckService.privacy.test.js` only if 6.2 did not already cover it).
    - _Requirements: R-TB-5.2, R-TB-6.3, R-TB-6.4_

- [x] 7. Bug check UI
  - [x] 7.1 `BugCheckView.jsx` covering suggestion, reading, verdict, clarify prompt, and override
    - Read first: `src/frontend/views/WaitingView.jsx`, `src/frontend/components/PlayerInvite.jsx` (form patterns), `src/frontend/errorHelpers.js`, `src/frontend/uiKitCompliance.test.js`.
    - Create `src/frontend/bugCheckHelpers.js` (pure: `pickBugStep(view)` returning `START`, `LINK`, `READING`, `WAITING`, or `VERDICT`; `needsClarify(verdict)`; `verdictAppearance(verdict)`) with `bugCheckHelpers.test.js`.
    - Create `src/frontend/views/BugCheckView.jsx` (UI Kit only): load with `invoke('getBugCheck', {})`; `START` calls `startBugCheck`; `LINK` shows suggestions (`suggestStories`) in a `RadioGroup` plus a manual `Textfield`, then `linkStory`; `READING` shows a `TextArea` (4,000 character limit) and `submitReading`; `WAITING` shows a `Spinner` with "Refresh"; `VERDICT` shows a `Lozenge`, the reading and QA report side by side in `Box`es, the clarify `SectionMessage appearance="warning"` ("Clarify with QA before starting") for `DIFFERENT` and `UNCLEAR`, and an override `Select` calling `overrideBugVerdict`.
    - _Requirements: R-TB-4.5, R-TB-5.1, R-TB-6.5, R-TB-7.1_

  - [x] 7.2 Route the panel to `BugCheckView` for Bug issues
    - Read first: `src/frontend/index.jsx`, and the Forge docs for `useProductContext` from `@forge/react` (confirm the field that holds the issue type name for `jira:issuePanel`).
    - In `index.jsx`, read the issue type with `useProductContext` and render `BugCheckView` when it is `Bug`; otherwise keep the current round view. Put the decision in a pure helper `isBugIssueType(context)` in `bugCheckHelpers.js` with a unit test (handles a missing context). If the `judge-mode` spec has already added the Judge screen, keep it reachable for non-Bug issues.
    - _Requirements: R-TB-4.8_

- [ ] 8. Isolation and verification
  - [x] 8.1 Exclude `JUDGE` rounds from both features
    - The guard `assertNotJudgeRound` (task 1.1) is applied in `createReport` (2.1), `linkStory` (5.4), and the release hook (2.2). Add `src/services/testBugJudge.test.js`: a property whose `roundId` points at a `JUDGE` round is refused by `createReport` and `linkStory`; `releaseWaitingChecks` is not called for a Judge approval; a LIVE round with a Judge round present for the same key is unaffected; the new MCP tools find no data through `findActiveLiveRound` for a Judge key.
    - _Requirements: R-TB-7.2_

  - [~] 8.2 Owner runs: lint, deploy, and an end-to-end check on the dev site
    - Run `npx jest` (all green), `npm run build:ui`, `forge lint`, then `forge deploy --non-interactive -e development`. The manifest gained a `trigger` module and two queue consumers and no new scope, so `forge install --upgrade` is needed only if Forge asks for it. Optionally run `forge variables set TWG_RELATED_STORIES_QUERY_KEY <key>` if a Teamwork Graph persisted query exists (otherwise the suggester uses links and JQL).
    - Test check: report tests from the panel and from an MCP client (Kiro), see `PENDING` then results, override one label.
    - Bug check: create a Bug, open its panel, link a story with approved examples, enter a reading as the developer, see the verdict, and confirm a second user cannot see the reading before the verdict.
    - _Requirements: R-TB-1.1, R-TB-3.1, R-TB-6.2_

## Notes

- Numbering is kept from the first version. Sub-bullets add the files, reuse notes, and tests.
- `src/services/testBugGuards.js` is created in 1.1 so every later task can use it. Task 8.1 adds the isolation test.
- Task 4.3 comes before 4.1 and 4.2 in the dependency graph because the form and the result view call its resolvers.
- Resolvers for each feature live in their own file (`testCheckResolvers.js`, `bugCheckResolvers.js`) and are registered once in `src/resolvers/index.js`, so parallel tasks do not edit the same file. The shared `guarded` helper moves to `src/resolvers/guarded.js` in 4.3.
- The storage is KVS. The original design's SQL tables are replaced by the key set in `design.md`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "3.1", "5.1"] },
    { "id": 1, "tasks": ["2.1", "3.2", "5.3", "6.3"] },
    { "id": 2, "tasks": ["2.2", "3.3"] },
    { "id": 3, "tasks": ["2.3", "3.4", "5.2"] },
    { "id": 4, "tasks": ["2.4", "4.3", "5.6"] },
    { "id": 5, "tasks": ["4.1", "5.4", "6.4"] },
    { "id": 6, "tasks": ["4.2", "5.5"] },
    { "id": 7, "tasks": ["6.1"] },
    { "id": 8, "tasks": ["6.2"] },
    { "id": 9, "tasks": ["6.5", "6.6", "6.7"] },
    { "id": 10, "tasks": ["7.1", "8.1"] },
    { "id": 11, "tasks": ["7.2"] },
    { "id": 12, "tasks": ["8.2"] }
  ]
}
```
