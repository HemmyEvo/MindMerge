# Design: Judge Mode

## Overview

Judge Mode is a self-contained sandbox that reuses the real round engine, reveal UI, and resolution UI but swaps every external dependency (Jira, Confluence, AI) for bundled fixtures. The goal is a full run in under 60 seconds with no setup and no side effects on real issues.

## Key decisions

1. **Reuse, do not fork.** A Judge round is a normal `round` row with `mode = 'JUDGE'`. The same state machine, privacy choke point (`redactRoundForViewer`), and reveal UI run unchanged. This proves the real product, not a mock.
2. **Fixtures instead of AI on the fast path.** Quick-pick answers map to precomputed comparison fixtures, so reveal is instant and cannot fail on a model outage.
3. **Isolation by construction.** A single `jiraWriter` module owns every Jira write and refuses `JUDGE` rounds. Tests prove no Jira write happens.
4. **Entry point is the issue panel.** It works on any issue, including a blank one, so judges need no prepared data. The Judge round is not attached to that issue (it uses `JUDGE-SAMPLE`). A global page entry is a possible later addition, not needed for v1.

## File layout

```
src/
  judge/
    sampleStory.js          story, AC, past bugs, source refs
    scriptedQuestions.js    4 questions + quick-pick options
    simulatedAnswers.js     PM / DEV / QA scripted answers
    fixtures.js             comparison results + drafted examples
  services/
    judgeService.js         start, submit, approve, reset
    jiraWriter.js           ONLY module allowed to write to Jira; assertNotJudge()
  frontend/views/
    JudgeEntry.jsx          "Try Judge Mode" button
    JudgeBanner.jsx         sandbox banner + Reset
```

Reveal and resolution reuse the views from `comparison-engine`.

## Sample scenario

Story: "As a shopper, I can apply a discount code at checkout." Acceptance criteria are intentionally thin. Four questions, for example:

| # | Question | Scripted outcome |
|---|---|---|
| 1 | What happens if the code is expired? | `AGREED` (all show an error and keep the cart) |
| 2 | What happens if the cart already has a sale item? | `DIFFERENT` (PM: stack, Dev: exclude, QA: unspecified) |
| 3 | What happens if the user applies two codes? | `UNCLEAR` (answers are vague or incomplete) |
| 4 | What happens if the order total drops below zero? | `DIFFERENT` or `AGREED` depending on quick-pick |

Each question has 2 to 3 quick-pick options, for example "Stack with sale price" or "Exclude sale items". Each quick-pick maps to a fixture key.

## Data flow

```mermaid
flowchart TD
  A[Try Judge Mode] --> B[startJudgeRound: seed round, players, simulated answers]
  B --> C[Viewer answers: quick-picks or free text]
  C --> D{Free text used?}
  D -- no --> E[Fixture comparison -> REVEALED instantly]
  D -- yes --> F[Enqueue sandbox comparison, 15s timeout]
  F --> E
  E --> G[Reveal: Your reading vs PM/Dev/QA]
  G --> H[Resolve: fixture Given/When/Then drafts]
  H --> I[Approve: save to sandbox record only]
  I --> J[DONE + Reset]
```

## Simulated players and blindness

Simulated answers are stored as normal `answer` rows from simulated `player` rows (`account_id` like `sim-pm`). `redactRoundForViewer` hides them until `REVEALED`, exactly like real players. This keeps Judge Mode honest and avoids a special code path in the UI.

## Comparison for Judge

- Quick-pick only: `fixtures.comparisonFor(questionId, pickKey)` returns a result in the same schema as the real comparison worker (verdict, reason, groups). It is stored and the round moves `CLOSED -> REVEALED` synchronously (this is cheap and not an AI call, so it is allowed in a resolver).
- Free text: a normal `answer-comparison` job is enqueued with the sandbox round ID. `getRoundState` checks `created_at`; after 15 seconds without a result it writes `UNCLEAR` with the note "Automatic comparison timed out" for that question and continues.

## Isolation design

```js
// src/services/jiraWriter.js (sketch)
// Why: one choke point makes the "Judge never writes to Jira" rule testable.
export function assertNotJudge(round) {
  if (round.mode === 'JUDGE') {
    throw new Error('JUDGE_WRITE_BLOCKED');
  }
}

export async function writeAgreedExamples(round, payload, approver) {
  assertNotJudge(round); // must be the first line
  // ... asApp() PUT /rest/api/3/issue/{key}/properties/symmetry.agreedExamples
}
```

Rules:
- `jiraWriter` is the only module that imports `api.asApp().requestJira` for writes (static test greps the source tree).
- `contextService` returns sample context for `JUDGE` before any API call.
- Repository: `LIVE` queries add `mode = 'LIVE'`; `JUDGE` queries add `created_by = <viewer>`.
- MCP/Rovo handlers load rounds through a function that rejects `mode = 'JUDGE'`.

## Reset

`resetJudgeRound(viewer)` deletes `answer`, `question`, `player`, `audit`, and `round` rows where `mode = 'JUDGE' AND created_by = viewer`, then calls `startJudgeRound`. It never touches `LIVE` rows.

## UI

- `JudgeEntry`: shown in the empty state (`Button` "Try Judge Mode" with helper text "No setup, no Jira changes").
- `JudgeBanner`: `SectionMessage appearance="information"` plus a Reset button.
- Answer view: per question, `Inline` of `Button`s for quick-picks and a `TextArea` for custom text.
- Final: `SectionMessage` stating the sandbox write was skipped.

## Testing

- Fixture schema test (same schema as the real comparison output).
- Isolation test with a mocked `@forge/api`: run the whole flow and assert `asApp` and all write routes were never called.
- Static test: only `jiraWriter.js` references write routes.
- Manual timed run on the dev site.
