# Design: Comparison Engine

## Overview

Runs after a round closes. It anonymizes answers, asks the AI judge to group them by expected outcome, reveals results with evidence, supports human overrides, and drives PM resolution through to an approved Jira Issue Property.

## File layout

```
src/ai/tasks/
  answerComparison.js        schema, fallback, input builder
  exampleDrafter.js          schema, fallback, input builder
src/ai/prompts/
  answerComparison.v1.js
  exampleDrafter.v1.js
src/workers/
  answerComparisonConsumer.js
  exampleDraftingConsumer.js
src/services/
  anonymizer.js              labels A-E, shuffle, mapping
  comparisonService.js       overrides, reveal view
  resolutionService.js       decisions, drafts, approval
  jiraWriter.js              ONLY module that writes to Jira (asApp)
src/frontend/views/
  RevealView.jsx
  ResolutionView.jsx
  AgreedExamplesView.jsx
```

## New storage

| Table | Fields |
|---|---|
| `comparison` | `id` (`<roundId>:<questionId>`), `round_id`, `question_id`, `ai_verdict`, `verdict`, `reason`, `groups_json`, `label_map_json`, `overridden_by`, `template_version`, `fallback` |
| `decision` | `id` (`<roundId>:<questionId>`), `round_id`, `question_id`, `chosen_answer_id`, `custom_text` |
| `example` | `id`, `round_id`, `question_id`, `given`, `when`, `then`, `position`, `origin` (`AI`/`TEMPLATE`/`PM`) |

`label_map_json` never leaves the server. After `REVEALED`, the reveal service uses it to map labels back to names.

## Comparison flow

```mermaid
sequenceDiagram
  participant R as roundService
  participant Q as answer-comparison queue
  participant W as comparison worker
  participant G as AI Gateway
  R->>Q: push {roundId} on CLOSED
  Q->>W: event
  W->>W: skip if status != CLOSED
  loop each question without a result
    W->>W: anonymize answers (shuffle, A-E)
    W->>G: runAiTask('answerComparison', {question, answers})
    G-->>W: {verdict, groups, reason} or fallback
    W->>W: validate labels, upsert comparison row
  end
  W->>R: transition CLOSED -> REVEALED + audit
```

The worker reads every answer, but it runs server-side and returns nothing to clients. Blindness governs what clients receive. The reveal view still goes through `redactRoundForViewer`.

## Comparison schema

```json
{
  "type": "object",
  "required": ["verdict", "groups", "reason"],
  "additionalProperties": false,
  "properties": {
    "verdict": { "enum": ["AGREED", "DIFFERENT", "UNCLEAR"] },
    "groups": {
      "type": "array", "minItems": 1,
      "items": {
        "type": "object",
        "required": ["outcome", "labels"],
        "additionalProperties": false,
        "properties": {
          "outcome": { "type": "string", "maxLength": 200 },
          "labels": { "type": "array", "items": { "enum": ["A", "B", "C", "D", "E"] } }
        }
      }
    },
    "reason": { "type": "string", "maxLength": 200 }
  }
}
```

Post-validation: the labels across all groups must match the input labels exactly, with none missing, extra, or duplicated. If not, the result is invalid and goes to retry, then fallback.

The prompt tells the judge to compare expected outcomes rather than wording. It picks `UNCLEAR` when an answer states no outcome.

## Overrides

`overrideVerdict({ roundId, questionId, newVerdict })`:
- Any invited player may set `AGREED` on a non-agreed question ("Actually the same").
- Only the PM may set any verdict.
- `ai_verdict` never changes. `verdict` holds the current value.

## Resolution and drafting

```mermaid
stateDiagram-v2
  REVEALED --> RESOLVING: PM clicks Resolve
  RESOLVING --> RESOLVING: decisions saved, drafts generated, PM edits
  RESOLVING --> DONE: PM approves and the property write succeeds
```

The drafting worker is idempotent by `round_id` plus a `draft_generation` counter, the same pattern as the question writer. The fallback template takes `given` and `when` from the question and `then` from the PM's decision.

## Write-back

The approval resolver runs in a user context. It first checks permission with `asUser()`, then calls `jiraWriter`.

```js
// src/services/resolutionService.js (sketch)
// Why asUser: confirm the approving PM really can edit this issue,
// so the asApp() write below never exceeds the PM's own rights.
const res = await api.asUser().requestJira(
  route`/rest/api/3/mypermissions?issueKey=${round.issue_key}&permissions=EDIT_ISSUES`
);
// ...throw FORBIDDEN unless permissions.EDIT_ISSUES.havePermission is true
await writeAgreedExamples(round, property, approverAccountId);
```

```js
// src/services/jiraWriter.js (sketch)
// Why asApp: the issue property is app-owned data written once, after
// explicit PM approval. The approver's account ID is stored in the
// property and in the audit log.
export async function writeAgreedExamples(round, property, approverAccountId) {
  assertNotJudge(round); // must stay the first line
  return api.asApp().requestJira(
    route`/rest/api/3/issue/${round.issue_key}/properties/symmetry.agreedExamples`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(property) }
  );
}
```

Property shape:

```json
{
  "schemaVersion": 1,
  "roundId": "r_123",
  "status": "DONE",
  "approvedBy": "<accountId>",
  "approvedAt": "2026-11-12T10:00:00Z",
  "supersedes": "r_099",
  "examples": [
    { "id": "e1", "questionId": "q1", "given": "...", "when": "...", "then": "..." }
  ]
}
```

Issue properties have a size limit of about 32 KB each. v1 example sets are small (at most 5 questions), so this fits. The service rejects payloads over 30 KB with a clear error. Confirm the exact limit in the Jira REST docs during implementation.

## UI

- `RevealView`: a summary `Inline` of `Lozenge`s with counts. Each question gets a `Stack` with a `Heading`, a verdict `Lozenge` (`success`, `removed`, or `moved`), the reason as `Text`, and grouped answers in `Box` cards with `User` and a role `Tag`. Buttons: "Actually the same" and a PM-only "Override" `Select`.
- `ResolutionView`: each question gets a `RadioGroup` of answers plus a "Write my own" `TextArea`. Drafted examples follow in editable `Textfield`s. The "Approve and save to Jira" `Button` opens a confirmation `Modal`.
- `AgreedExamplesView`: a `DynamicTable` of Given/When/Then, plus the approver `User` and the date.

## Testing

- Anonymizer: no name, account ID, or role in the prompt payload. Labels shuffle. The mapping round-trips.
- Label validation rejects missing or extra labels.
- Worker idempotency and the `CLOSED`-only guard.
- Blindness: no comparison results are returned before `REVEALED`.
- Write-back: blocked for JUDGE, blocked without approval, permission check called, approver logged.
