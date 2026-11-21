# Design: Test Check and Bug Check

## Overview

Both features hold downstream work to the agreed examples stored in the `symmetry.agreedExamples` issue property. They follow the same pattern as the round engine. A fast resolver (or MCP tool) collects input and snapshots context with `asUser()`. It enqueues an AI job. An idempotent worker writes a result. The panel shows the result with a human override.

Approved by the owner (decision 10). This design was revised against the code as it exists now.

## What already exists (reuse, do not rebuild)

| Piece | Where | How this spec uses it |
|---|---|---|
| Storage | Forge Key-Value Store through `getRepository()` (`src/storage/repository.js`, `kvsRepository.js`, `keys.js`). `get` is strictly consistent. `query` is eventually consistent and `limit` is at most 100 with `.cursor()` paging | New record types are new KVS keys plus new repository methods. There are no SQL tables. `sqlRepository.js` exists but is not wired. |
| Agreed examples read | `src/services/agreedExamplesReader.js` (`getAgreedExamples({ issueKey })`, client-safe shape with `found`, `roundId`, `examples[{ id, questionId, given, when, then }]`) over `jiraWriter.readAgreedExamples` (`asUser` GET) | The only way examples are read. Test check and bug check snapshot its result. |
| Issue view check | `assertCanViewIssue` in `src/mcp/withToolGuard.js`, `jiraClient.getIssue` (`asUser`) | MCP tools get it from `withToolGuard`. Panel resolvers call it directly. |
| MCP wrapper and schema | `withToolGuard(toolName, schema, fn)`, `defineSchema`, `parseInput`, `MAX_INPUT_LENGTH` (4,000) in `src/mcp/` | `report_tests` and `get_test_check` are built the same way as `get_agreed_examples`. |
| MCP stubs and manifest entries | `src/symmetry-mcp-tools.js` exports `reportTestsHandler` and `getTestCheckHandler` as `NOT_IMPLEMENTED` stubs. `manifest.yml` already has the `report-tests` and `get-test-check` actions, `mcp-report-tests` and `mcp-get-test-check` functions, and both in `rovo:mcp.tools` | Tasks replace the stubs. No new manifest action. |
| AI gateway | `src/ai/gateway.js` (`runAiTask`, `registerTask`), task files in `src/ai/tasks/`, prompts in `src/ai/prompts/<name>.v1.js`, `wrapUntrusted` in `src/ai/untrusted.js`, `validateAgainstSchema` | Two new tasks: `testMatcher`, `bugComparer`. Same shape as `exampleDrafter`. |
| Queues and workers | `new Queue({ key }).push({ body })` through `defaultEnqueue` in `roundService.js`. Workers in `src/workers/*Consumer.js` use the `createXWorker({ getRepo, runTask, audit, now })` factory and `handler(event)` reading `event.body`. `manifest.yml` has `consumer` and `function` entries per queue | Two new queues: `test-match`, `bug-comparison`. |
| Audit | `writeAudit` in `src/services/audit.js` (`AuditAction` constants, `ActorType`, `idempotencyKey`) | New action names are added. `roundId` is optional. |
| Reading privacy pattern | `redactRoundForViewer` in `src/services/privacy.js` | `bugCheckService.getView` follows the same choke-point idea. |
| Story search and context | `contextService.fetchRelatedBugsFromGraph` (Teamwork Graph persisted query via env `TWG_RELATED_BUGS_QUERY_KEY`), `jiraClient.searchJql`, `buildFallbackJql`, `quoteJqlValue` | `storySuggester` follows the same graph-then-fallback approach. |
| Judge exclusion | A Judge round is a round record with `mode: 'JUDGE'` and is never in the `LIVE` index. Judge Mode never writes an issue property | Both features read only the issue property and the `LIVE` round index. They also reject a round whose `mode` is `JUDGE` (task 8.1). |

## File layout

```
src/
  services/
    testCheckService.js       createReport, getResult, listHistory, overrideLabel, releaseWaitingChecks
    bugCheckService.js        recordCreatedBug, getView, suggestStories, linkStory, startManual, submitReading, overrideVerdict
    storySuggester.js         Teamwork Graph, then issue links, then component JQL
    testBugGuards.js          assertNotJudgeRound, canEditIssue helper (asUser)
  ai/tasks/
    testMatcher.js            schema + validation + fallback
    bugComparer.js            schema + validation + fallback
  ai/prompts/
    testMatcher.v1.js
    bugComparer.v1.js
  workers/
    testMatchConsumer.js
    bugComparisonConsumer.js
  triggers/
    bugCreatedTrigger.js      product event handler
  mcp/
    reportTests.js            report_tests tool logic
    getTestCheck.js           get_test_check tool logic
  frontend/
    components/TestCheckForm.jsx
    components/TestCheckResult.jsx
    views/BugCheckView.jsx
    testCheckHelpers.js       pure helpers (ordering, validation, labels)
    bugCheckHelpers.js        pure helpers
```

Existing files edited: `src/storage/keys.js`, `src/storage/kvsRepository.js`, `src/storage/repository.js` (header only), `src/services/audit.js`, `src/services/jiraClient.js`, `src/services/resolutionService.js`, `src/mcp/schemas.js`, `src/symmetry-mcp-tools.js`, `src/resolvers/index.js`, `src/frontend/index.jsx`, `manifest.yml`.

## Storage (KVS keys)

Every record is read by exact key (strictly consistent). Deterministic keys make a worker retry an overwrite, not a duplicate.

| Key | Value |
|---|---|
| `test-check#<checkId>` | `{ id, issueKey, roundId, reporterAccountId, source ('PANEL'/'MCP'), status ('WAITING_FOR_EXAMPLES'/'PENDING'/'COMPLETE'/'FAILED'), examples (snapshot), testCount, fallback, createdAt, completedAt }` |
| `test-check-tests#<checkId>` | array of `{ id: '<checkId>:t<n>', name, description, steps, expected }` (at most 50, at most 60,000 characters total, so one record) |
| `test-check-result#<checkId>` | `{ examples: [{ exampleId, aiLabel, label, testIds, reason, overriddenBy }], unmatched: [{ testId, aiLabel: 'UNMATCHED', label, overriddenBy }] }` |
| `test-check-latest#<issueKey>` | `{ checkId }` pointer for `get_test_check` by issue key |
| `test-check-issue#<issueKey>#<createdAt>#<checkId>` | `{ checkId, createdAt, status }` history entry, listed by prefix (display only) |
| `test-check-waiting#<issueKey>` | array of check ids in `WAITING_FOR_EXAMPLES` (read by exact key when examples are approved) |
| `bug-check#<bugIssueId>` | `{ id, bugKey, bugIssueId, storyKey, status ('NEW'/'LINKED'/'READING_SUBMITTED'/'COMPLETE'), developerAccountId, reading, qaReport (snapshot), examples (snapshot), aiVerdict, verdict, reason, exampleIds, overriddenBy, createdAt, updatedAt }` |
| `bug-check-key#<bugKey>` | `{ bugIssueId }` pointer so the panel (which knows the key) can find the record by exact key |

Keying `bug-check` by the bug issue ID makes trigger retries idempotent. A second event for the same bug is a no-op (the handler reads first and does not overwrite).

A check id is `<issueKey>-tc-<random>` using `randomUUID()`. The matching result rows are keyed by the example or test id inside the single result record.

## Test Check flow

```mermaid
sequenceDiagram
  participant C as Panel form / MCP report_tests
  participant S as testCheckService
  participant Q as test-match queue
  participant W as testMatchConsumer
  participant G as AI Gateway
  C->>S: createReport(issueKey, tests)
  S->>S: asUser read agreed examples (agreedExamplesReader)
  alt examples exist
    S->>S: store report + examples snapshot (PENDING)
    S->>Q: push {testCheckId}
  else none
    S->>S: store WAITING_FOR_EXAMPLES, add to test-check-waiting
  end
  Q->>W: event
  W->>W: skip if COMPLETE
  W->>G: runAiTask('testMatcher', {examples, tests})
  G-->>W: labels or fallback
  W->>W: validate IDs, save test-check-result, COMPLETE + audit
```

When examples are approved (`resolutionService.approveExamples`), a new injectable dependency `onExamplesApproved({ round, issueKey, examples })` runs after the property is written (LIVE rounds only). Its default calls `testCheckService.releaseWaitingChecks(issueKey, examples)`. It snapshots the new examples into each waiting check, sets `PENDING`, and enqueues `test-match`. It is best effort: a failure is logged and never fails the approval.

### Test matcher schema

```json
{
  "type": "object",
  "required": ["examples", "unmatchedTests"],
  "additionalProperties": false,
  "properties": {
    "examples": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["exampleId", "label", "testIds", "reason"],
        "additionalProperties": false,
        "properties": {
          "exampleId": { "type": "string" },
          "label": { "enum": ["COVERED", "MISSING", "CONTRADICTS"] },
          "testIds": { "type": "array", "items": { "type": "string" } },
          "reason": { "type": "string", "maxLength": 200 }
        }
      }
    },
    "unmatchedTests": { "type": "array", "items": { "type": "string" } }
  }
}
```

Read `src/ai/schemaValidator.js` first and use only the keywords it supports (the existing task schemas in `src/ai/tasks/` show which ones).

Post-validation (`validateMatches`, passed as the task's `validate` hook so the gateway gives it the one repair retry): every example ID appears exactly once. Every test ID is either referenced by an example or listed in `unmatchedTests`. No unknown IDs are allowed. Failing that, after the retry, the safe fallback applies (all `MISSING`/`UNMATCHED`, reason "not matched: automatic check unavailable", `fallback: true`).

## Bug Check flow

```mermaid
flowchart TD
  A[Bug created event] --> B[bugCreatedTrigger: upsert bug_check NEW from payload only]
  B --> C[User opens bug panel]
  C --> D[asUser: suggest stories - Teamwork Graph, else links, else component JQL]
  D --> E[User confirms or enters story key]
  E --> F[asUser: check story access, snapshot agreed examples - LINKED]
  F --> G[Developer submits private reading]
  G --> H[asUser: snapshot bug summary/description/steps as QA report]
  H --> I[Enqueue bug-comparison]
  I --> J[Worker: AI Gateway -> SAME / DIFFERENT / UNCLEAR]
  J --> K[Panel: verdict, side-by-side, clarify prompt, override]
```

Why the trigger does almost nothing: product event triggers run without a user, so any Jira read there would need `asApp()`. That breaks the rule that context reads respect user permissions. The trigger only records that a bug exists. All reads happen later, `asUser()`, in the panel resolvers.

Manifest sketch (the module shape matches the Forge `product-trigger` template; confirm the payload fields and any `filter` option in the Forge docs and run `forge lint`):

```yaml
modules:
  trigger:
    - key: bug-created-trigger
      function: bug-created
      events:
        - avi:jira:created:issue
  function:
    - key: bug-created
      handler: triggers/bugCreatedTrigger.handler
  consumer:
    - key: test-match-consumer
      queue: test-match
      function: test-match-fn
    - key: bug-comparison-consumer
      queue: bug-comparison
      function: bug-comparison-fn
```

The handler filters on the issue type name `Bug` from the event payload (the payload carries the issue id, key, and fields; confirm which fields in the docs). It needs no new scope: the event needs `read:jira-work` (already declared) and the record is stored with `storage:app` (already declared). Confirm this in the docs too.

#### Confirmed in Forge docs (task 5.1)

- **Manifest shape.** `modules.trigger[]` takes `key`, `function`, `events` (required list), and optional `filter` and `payload`. `filter` accepts `appIsLicensed`, `ignoreSelf`, `expression`, and `onError`. The handler signature is `(event, context)`. Source: [Trigger module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/). The sketch above matches this.
- **Scope.** `avi:jira:created:issue` requires `read:jira-work`, which the app already declares. No new scope. Source: [Jira events, Issue created](https://developer.atlassian.com/platform/forge/events-reference/jira/).
- **Payload fields.** The event has `eventType`, `selfGenerated`, `issue`, optional `atlassianId` (user who caused the event), optional `associatedUsers`, optional `clonedFrom`, and optional `customFields`. `issue` is `{ id, key, fields }`. `fields` holds the issue type (`.name`, `.id`) and `project` (`.id`, `.key`) in the REST shape. Sources: [Jira events](https://developer.atlassian.com/platform/forge/events-reference/jira/), [Atlassian app events (example payload)](https://developer.atlassian.com/platform/forge/events-reference/product_events/), and a [real payload posted in the Forge community](https://community.developer.atlassian.com/t/jira-forge-trigger-event-description-does-not-match-jira-ticket-description/57843).
- **Docs inconsistency on the issue type key.** The example payload and real payloads use `issue.fields.issuetype.name`. The type reference and the sample filter expression on the app events page use `issueType`. The handler must read `fields.issuetype?.name ?? fields.issueType?.name` and compare to `Bug`. This was not run against a live event, so check the first deployed event in the logs.
- **`issuelinks` is not documented** for this event. Do not rely on `fields.issuelinks` in the payload. Story links are read later with `asUser()` (the suggester). A link has its own event, `avi:jira:created:issuelink`, which this design does not use.
- **Filter option.** `filter.expression` can restrict to Bugs (the docs use `event.issue.fields?.issueType.name == 'Bug'`). Because of the key inconsistency above, the manifest does not use it. The handler filters, so a wrong key name cannot silently drop every event. By default an expression error skips the invocation and logs (`onError: IGNORE_AND_LOG`). `ignoreSelf` is not needed: the app never creates issues.
- **Runs as the app.** Product event triggers carry no user context, so `asUser()` is unavailable and only `asApp()` works. This confirms the "use only the event payload" rule. Source: [Forge community, Atlassian staff answer](https://community.developer.atlassian.com/t/asuser-in-async-event-function/60529) (2022, so re-check if Atlassian ships user impersonation). `atlassianId` and `context.principal` identify the creator but grant no permission.
- **Delivery delay.** Events can reach the app up to 3 minutes after the action. The panel must show "bug check not ready yet" when no record exists. Source: [Trigger module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/). Idempotency stays in place as a safety measure.

### Story suggestion within 2 seconds

`storySuggester` runs the strategies in order with a total budget of about 1.5 seconds and returns whatever it has when the budget runs out:

1. Teamwork Graph, `asUser`, through `jiraClient.queryTeamworkGraph`, using a persisted query key from env `TWG_RELATED_STORIES_QUERY_KEY` (same pattern as `TWG_RELATED_BUGS_QUERY_KEY`). If the key or `cloudId` is missing, or the call fails or returns nothing, this step reports unavailable and the next one runs.
2. The bug's issue links (stories linked to it).
3. Stories in the same component found by JQL (`quoteJqlValue`). Keep a candidate only if it has agreed examples: check it with `readAgreedExamples` (JQL on app properties needs an indexed entity property module, which this app does not have), at most 5 candidates.

Up to 5 suggestions are returned. If Teamwork Graph times out, the panel shows the link and JQL suggestions plus manual entry.

### Bug comparer schema

```json
{
  "type": "object",
  "required": ["verdict", "reason", "exampleIds"],
  "additionalProperties": false,
  "properties": {
    "verdict": { "enum": ["SAME", "DIFFERENT", "UNCLEAR"] },
    "reason": { "type": "string", "maxLength": 200 },
    "exampleIds": { "type": "array", "items": { "type": "string" } }
  }
}
```

Post-validation: every `exampleIds` entry must be an example ID from the snapshot.

### Reading privacy

`bugCheckService.getView(viewer)` returns `reading` only to the developer who wrote it, until status is `COMPLETE`. Others see "Developer reading submitted" only. This is the same choke-point pattern as `redactRoundForViewer`. The queue worker and MCP never return the reading before `COMPLETE`.

## Permissions

- Read story, bug, and examples: `asUser()` only (`jiraClient`, `agreedExamplesReader`).
- Override a test label or a verdict: the caller must be able to edit the issue. Add `jiraClient.getMyPermissions(issueKey, permissions)` (an `asUser` GET of `/rest/api/3/mypermissions`, covered by `read:jira-work`). `jiraWriter.js` keeps its own private check for write-back. No `asApp()` Jira call is made by this spec.
- No Jira writes: no comments, fields, or links (R-TB-6.7). `jiraWriterOnlyWriter.test.js` must keep passing.
- The trigger and the workers use app storage only.

## UI (UI Kit issue panel only)

- `TestCheckForm`: a repeating group of `Textfield` (name) and `TextArea` (description, steps, expected), with "Add test" and "Submit" `Button`s.
- `TestCheckResult`: a `DynamicTable` with columns Example, Label (`Lozenge`), Matched tests, Reason, Override (`Select`), then an "Unmatched tests" list. `Spinner` and a refresh `Button` while `PENDING`.
- `BugCheckView`: a suggestion `RadioGroup` plus a manual `Textfield`; a reading `TextArea`; then the verdict `Lozenge`, side-by-side `Box`es, a `SectionMessage appearance="warning"` reading "Clarify with QA before starting" for `DIFFERENT`/`UNCLEAR`, and an override `Select`.
- The issue panel picks `BugCheckView` when the issue type is Bug (the issue type comes from the Forge product context, `useProductContext()` from `@forge/react`; confirm the field name in the docs). Otherwise it shows the round and test check views.
- The global page (Custom UI) is wired separately by `global-page-ui` and is not part of this spec.

## Testing

All tests are jest files next to the code.

- Matcher and comparer validation: missing example, unknown ID, duplicate example. Fallback output.
- Worker idempotency for both workers (second job after `COMPLETE` makes no model call).
- Trigger idempotency (same bug twice) and no Jira call in the trigger (mocked `@forge/api`, assert no `asApp` or `asUser`).
- Reading privacy before `COMPLETE`.
- `WAITING_FOR_EXAMPLES` checks are released on approval, and not for a `JUDGE` round.
- Panel and MCP return identical results for the same test check.
- Repository tests with the in-memory `kvs` fake used by `kvsRepository.test.js`.
- Static tests that already exist (`uiKitCompliance.test.js`, `noDevInAdapters.test.js`, `jiraWriterOnlyWriter.test.js`) must keep passing.
- Manual (owner): create a Bug on the dev site, link it, submit a reading, and see the verdict.
