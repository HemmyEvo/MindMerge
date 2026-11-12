# Design: Test Check and Bug Check

## Overview

Both features hold downstream work to the agreed examples stored in `symmetry.agreedExamples`. They follow the same pattern as the round engine. A fast resolver (or MCP tool) collects input and snapshots context with `asUser()`. It enqueues an AI job. An idempotent worker writes a result. The panel shows the result with a human override.

## File layout

```
src/
  services/
    testCheckService.js       createReport, getResult, overrideLabel
    bugCheckService.js        suggestStories, linkStory, submitReading, overrideVerdict
    storySuggester.js         Teamwork Graph, then links, then component JQL
  ai/tasks/
    testMatcher.js            schema + fallback
    bugComparer.js            schema + fallback
  ai/prompts/
    testMatcher.v1.js
    bugComparer.v1.js
  workers/
    testMatchConsumer.js
    bugComparisonConsumer.js
  triggers/
    bugCreatedTrigger.js      product event handler
  frontend/views/
    TestCheckForm.jsx
    TestCheckResult.jsx
    BugCheckView.jsx
```

## Storage

| Table | Fields |
|---|---|
| `test_check` | `id`, `issue_key`, `round_id`, `reporter_account_id`, `source` (`PANEL`/`MCP`), `status` (`WAITING_FOR_EXAMPLES`/`PENDING`/`COMPLETE`/`FAILED`), `examples_snapshot_json`, `fallback`, `created_at` |
| `reported_test` | `id` (`<checkId>:t<n>`), `test_check_id`, `name`, `description`, `steps`, `expected` |
| `test_match` | `id` (`<checkId>:<exampleId or testId>`), `test_check_id`, `target_type` (`EXAMPLE`/`TEST`), `target_id`, `ai_label`, `label`, `reason`, `matched_ids_json`, `overridden_by` |
| `bug_check` | `id` (`bug:<bugIssueId>`), `bug_key`, `story_key`, `status` (`NEW`/`LINKED`/`READING_SUBMITTED`/`COMPLETE`), `developer_account_id`, `reading`, `qa_report_snapshot_json`, `examples_snapshot_json`, `ai_verdict`, `verdict`, `reason`, `example_ids_json`, `overridden_by` |

Keying `bug_check` by the bug issue ID makes trigger retries idempotent. A second event for the same bug is a no-op.

## Test Check flow

```mermaid
sequenceDiagram
  participant C as Panel form / MCP report_tests
  participant S as testCheckService
  participant Q as test-match queue
  participant W as testMatchConsumer
  participant G as AI Gateway
  C->>S: createReport(issueKey, tests)
  S->>S: asUser GET symmetry.agreedExamples
  alt examples exist
    S->>S: store report + examples snapshot (PENDING)
    S->>Q: push {testCheckId}
  else none
    S->>S: store WAITING_FOR_EXAMPLES
  end
  Q->>W: event
  W->>W: skip if COMPLETE
  W->>G: runAiTask('testMatcher', {examples, tests})
  G-->>W: labels or fallback
  W->>W: validate IDs, upsert test_match rows, COMPLETE + audit
```

When examples are approved later (`comparison-engine` approval), `approveExamples` also calls `testCheckService.releaseWaitingChecks(issueKey)`. This snapshots the new examples and enqueues any `WAITING_FOR_EXAMPLES` checks.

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

Post-validation: every example ID appears exactly once. Every test ID is either referenced by an example or listed in `unmatchedTests`. No unknown IDs are allowed. Failing that triggers retry, then the safe fallback (all `MISSING`/`UNMATCHED`, "not matched").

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

Manifest sketch (verify against the Forge docs and run `forge lint`):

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
```

The handler filters on `issue.fields.issuetype.name === 'Bug'` (or the issue type hierarchy, configurable later) from the event payload. Confirm which fields the event payload includes in the docs.

### Story suggestion within 2 seconds

`storySuggester` runs the strategies in order with a total budget of about 1.5 seconds. It returns whatever it has when the budget runs out. If Teamwork Graph times out, the panel shows the link and JQL suggestions plus manual entry.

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

### Reading privacy

`bugCheckService.getView(viewer)` returns `reading` only to the developer who wrote it, until status is `COMPLETE`. Others see "Developer reading submitted" only. The same choke-point pattern as `redactRoundForViewer`.

## UI

- `TestCheckForm`: a repeating group of `Textfield` (name) and `TextArea` (description, steps, expected), with "Add test" and "Submit" `Button`s.
- `TestCheckResult`: a `DynamicTable` with columns Example, Label (`Lozenge`), Matched tests, Reason, Override (`Select`), then an "Unmatched tests" list. `Spinner` and a refresh `Button` while `PENDING`.
- `BugCheckView`: a suggestion `RadioGroup` plus a manual `Textfield`; a reading `TextArea`; then the verdict `Lozenge`, side-by-side `Box`es, a `SectionMessage appearance="warning"` reading "Clarify with QA before starting" for `DIFFERENT`/`UNCLEAR`, and an override `Select`.
- The issue panel picks `BugCheckView` when the issue type is Bug. Otherwise it shows the round and test check views.

## Testing

- Matcher validation: missing example, unknown ID, duplicate example. Fallback output.
- Worker idempotency for both workers.
- Trigger idempotency (same bug twice) and no `asApp` reads in the trigger (mocked `@forge/api`).
- Reading privacy before `COMPLETE`.
- `WAITING_FOR_EXAMPLES` checks are released on approval.
- Panel and MCP return identical results for the same test check.
- Manual: create a Bug on the dev site, link it, submit a reading, and see the verdict.
