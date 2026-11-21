# Design: Judge Mode

## Overview

Judge Mode is a self-contained sandbox that reuses the real round engine, reveal UI, and resolution UI but swaps every external dependency (Jira, Confluence, AI) for bundled fixtures. The goal is a full run in under 60 seconds with no setup and no side effects on real issues.

Approved by the owner (decision 10). This design was revised against the code as it exists now (round-engine, question-writer, comparison-engine, mcp-tools and global-page-ui are implemented).

## What already exists (reuse, do not rebuild)

| Piece | Where | Notes |
|---|---|---|
| `mode` on rounds, mode-aware active index | `roundService.js`, `kvsRepository.js` (`active-round#<mode>#<issueKey>`) | `JUDGE` rounds are tagged `sandbox: true` by `saveRound`; child records copy the flag. |
| `assertNotJudge(round)` and the single Jira writer | `src/services/jiraWriter.js`, `jiraWriter.test.js`, `jiraWriterOnlyWriter.test.js` | Already the first line of `writeAgreedExamples`. The static "only jiraWriter writes" test exists. |
| JUDGE branch in approval | `resolutionService.approveExamples` | Skips the write, stores `writeBack: { state: 'SKIPPED_SANDBOX' }`, returns `sandbox: true`. |
| Sandbox context | `src/judge/sampleContext.js` (`getJudgeSampleContext`), called from `contextService.getContext` when `mode === 'JUDGE'` | Content is replaced here (wallet story becomes the discount-code story). Shape stays the same. |
| Sandbox audit tag | `audit.writeAudit({ mode: 'JUDGE' })` sets `sandbox: true` | Nothing to build. |
| MCP and Rovo exclusion | `kvsRepository.findActiveLiveRound`, `mcp/getAgreedExamples.js` re-check `mode === 'LIVE'` | Judge rounds are not reachable through the `LIVE` index. |
| Simulated players | `src/dev/simulatedTeammates.js` | DEV tool for LIVE rounds only. Judge Mode does NOT import `src/dev/` (`noDevInAdapters.test.js`). It writes its own scripted answers. |
| Comparison worker | `src/workers/answerComparisonConsumer.js` | Skips any question that already has a stored comparison, then reveals the round. This is the hook for the fixture path. |
| Reveal, resolution, approval resolvers | `overrideVerdict`, `startResolution`, `saveDecisions`, `updateExample`, `addExample`, `removeExample`, `approveExamples`, `submitAnswer`, `closeRound` in `src/resolvers/index.js` | All take a `roundId` and check membership, so they work on a Judge round unchanged. |

## Key decisions

1. **Reuse, do not fork.** A Judge round is a normal round record with `mode = 'JUDGE'`. The same state machine, privacy choke point (`redactRoundForViewer`), `getRoundState`, and reveal and resolution views run unchanged.
2. **Fixtures instead of AI on the fast path.** Quick-pick answers map to precomputed comparison fixtures. `judgeService` stores them as normal comparison records before the round closes. The existing comparison worker then finds every question already compared, makes no AI call, and reveals. `judgeService` runs that worker function directly (inside the request) only when every question has a stored comparison, so no model call can happen in a resolver. In every other case it leaves the work to the queue.
3. **Isolation by construction.** `jiraWriter` is the only module that writes to Jira and refuses `JUDGE` rounds (already built). Tests prove no Jira call happens during a Judge run.
4. **Entry point is the issue panel (UI Kit).** It works on any issue, including a blank one. The Judge round is not attached to that issue: it uses the sandbox issue key `JUDGE-SAMPLE`. The global page (Custom UI) entry is wired separately by `global-page-ui` group 15 and is not part of this spec.
5. **One sandbox round per viewer, found by a per-viewer index.** The generic `active-round#JUDGE#<issueKey>` index is keyed by issue, so two viewers would share `JUDGE-SAMPLE`. Judge Mode adds its own key `judge-round#<accountId>` that holds `{ roundId }`. The round ID is deterministic: `judge:<accountId>`. The generic `startRound` resolver stops accepting `mode: 'JUDGE'` (task 3.8), so the only way to create a Judge round is `startJudgeRound`.
6. **Storage is the Forge Key-Value Store** through `getRepository()`, the same as the rest of the app. There are no SQL tables or `created_by` columns. Viewer scoping comes from the per-viewer key and the existing membership check in `getRoundState` (the viewer is the round's PM).

## File layout

```
src/
  judge/
    sampleContext.js        EXISTS. Rewritten to reuse sampleStory.js (same exported shape)
    sampleStory.js          story, AC, past bugs, source refs, key JUDGE-SAMPLE
    scriptedQuestions.js    4 questions + quick-pick options (fixed ids q1..q4)
    simulatedAnswers.js     PM / DEV / QA scripted answers per question
    fixtures.js             comparison fixtures per (question, pick) + drafted examples
  services/
    judgeService.js         startJudgeRound, submitJudgeAnswers, settleJudgeRound, getJudgeRoundState, resetJudgeRound
    jiraWriter.js           EXISTS. Not changed by this spec
  frontend/
    judgeHelpers.js         pure helpers (quick-pick state, banner text), jest-tested
    components/JudgeEntry.jsx     "Try Judge Mode" button (UI Kit)
    components/JudgeBanner.jsx    sandbox banner + Reset (UI Kit)
    views/JudgeAnswerForm.jsx     quick-picks + free text (UI Kit)
```

Reveal, resolution, and the done screen reuse `RevealView`, `ResolvingScreen`, `ApproveExamplesControl`, and `DoneScreen` from the issue panel.

## Sample scenario

Story: "As a shopper, I can apply a discount code at checkout." Acceptance criteria are intentionally thin. Question ids are fixed (`q1` to `q4`) so fixtures can refer to them.

| # | Question | Scripted outcome |
|---|---|---|
| q1 | What happens if the code is expired? | `AGREED` (all show an error and keep the cart) |
| q2 | What happens if the cart already has a sale item? | `DIFFERENT` (PM: stack, Dev: exclude, QA: unspecified) |
| q3 | What happens if the user applies two codes? | `UNCLEAR` (answers are vague or incomplete) |
| q4 | What happens if the order total drops below zero? | `DIFFERENT` or `AGREED` depending on quick-pick |

Each question has 2 to 3 quick-pick options, for example "Stack with sale price" or "Exclude sale items". Each quick-pick has a `pickKey`, and `fixtures.comparisonFor(questionId, pickKey, players)` returns the result for it.

## Seeded round

`startJudgeRound({ accountId })` writes these records directly through the repository (no `roundService.startRound`, because that enqueues the AI question writer):

- round: `id = judge:<accountId>`, `issueKey = 'JUDGE-SAMPLE'`, `mode = 'JUDGE'`, `status = 'OPEN'`, `pmAccountId = accountId`, `context = getJudgeSampleContext()`, `risk` from `riskService.computeRisk(context)`, `timerEndsAt = null` (no timer in the sandbox), `generation: { state: 'READY' }`.
- players: the viewer (`role: 'PM'`, `displayLabel: 'You'`, real account ID) plus three simulated rows with account IDs `sim:PM`, `sim:DEV`, `sim:QA` (`simulated: true`, `done: true`). Four players is under `MAX_PLAYERS` (5).
- questions: the 4 scripted questions with `origin: 'JUDGE'`, `generation: 1`, `why_asked`, `source_refs`.
- answers: scripted simulated answers saved with `repo.saveAnswer` (the same record shape the real flow writes).
- index: only the new `judge-round#<accountId>` key is written. The generic `active-round#JUDGE#...` index is not used.
- audit: `ROUND_CREATED` with `mode: 'JUDGE'` (the writer tags it `sandbox`).

No AI, Jira, or Confluence call happens during start.

## Data flow

```mermaid
flowchart TD
  A[Try Judge Mode] --> B[startJudgeRound: seed round, players, simulated answers]
  B --> C[Viewer answers: quick-picks or free text]
  C --> D{Free text used?}
  D -- no --> E[Store fixture comparisons, submit answers, run comparison worker: no AI, REVEALED]
  D -- yes --> F[Submit answers: round closes, answer-comparison job queued]
  F --> G{Result within 15s?}
  G -- yes --> H[Queue worker reveals]
  G -- no --> I[settleJudgeRound writes UNCLEAR timed out comparisons, then reveals]
  E --> J[Reveal: Your reading vs PM/Dev/QA]
  H --> J
  I --> J
  J --> K[startResolution + saveDecisions: fixture Given/When/Then drafts, no queue]
  K --> L[approveExamples: JUDGE branch, no Jira write]
  L --> M[DONE + Reset]
```

## Simulated players and blindness

Simulated answers are stored as normal answer records from simulated player rows. `redactRoundForViewer` hides them until `REVEALED`, exactly like real players. `getRoundState` reads comparison records only after reveal, so the fixture comparisons stored earlier stay hidden too. Because the viewer is the round's PM, the membership check passes for them, and any other account gets `FORBIDDEN`.

## Comparison for Judge

- **Quick-pick only.** `submitJudgeAnswers` first saves one comparison per question with `repo.saveComparison`, built by `fixtures.comparisonFor(...)`. The record has the real shape: `aiVerdict`, `verdict`, `reason`, `groups`, a `labelMap` (label to real player ID, server-only), `templateVersion: 'judge-fixture'`, `fallback: false`. It then submits the viewer's answers through `roundService.submitAnswer`. The last answer auto-closes the round and queues an `answer-comparison` job. Because all questions already have a comparison, `judgeService` then calls the comparison worker's `process({ roundId })` directly. The worker skips AI and reveals. The queued job later exits because the round is no longer `CLOSED`.
- **Free text.** No fixture is stored for that question. The normal queue worker compares it with AI (async, never in a resolver). `getJudgeRoundState` calls `settleJudgeRound`: if the round has been `CLOSED` for more than 15 seconds, it saves `UNCLEAR` comparisons ("Automatic comparison timed out") for questions that have none. Now every question has a comparison, so it can run the worker with no AI call and reveal.

## Resolution inside the sandbox

`resolutionService.saveDecisions` gets a JUDGE branch: it skips the `example-drafting` enqueue, saves the fixture drafts with `repo.saveExamples`, and sets `round.drafting = { state: 'READY', origin: 'TEMPLATE', generation }`. All other resolution calls and `approveExamples` work as they do now (`approveExamples` already skips the Jira write for JUDGE).

## Isolation design

- `jiraWriter.js` is the only module that sends non-GET requests to Jira (static test exists). `assertNotJudge` is the first line of every write function (exists).
- `contextService.getContext` returns sample context for `JUDGE` before any API call (exists).
- `judgeService` imports no `@forge/api` module and never calls Jira.
- Judge rounds are found only through `judge-round#<accountId>`. `LIVE` queries read `active-round#LIVE#...`, so they never see Judge rounds, and `listMyRounds`, `listAllMyRounds` skip non-`LIVE` rounds.
- MCP and Rovo handlers use `findActiveLiveRound`, which excludes `JUDGE`.
- The generic `startRound`, `getRiskPreview`, and `getRoundState` resolvers force `mode: 'LIVE'`.

## Reset

`resetJudgeRound({ accountId })` loads `judge-round#<accountId>`, calls `repo.deleteJudgeRound(roundId)` (new, KVS only), which refuses any round whose `mode` is not `JUDGE`, then calls `startJudgeRound`. It deletes the round, players, questions, every answer, comparison, and decision key, the examples key, the audit entries under `audit#<roundId>#`, and the `judge-round#<accountId>` key. It never touches `LIVE` data.

## Manifest

No manifest change. Judge Mode uses the existing issue panel, resolver function, and queues, and needs no new scope.

## UI (UI Kit issue panel)

- `JudgeEntry`: shown on the "no round yet" screen (`Button` "Try Judge Mode" with helper text "No setup, no Jira changes"). Shows "Continue Judge Mode" if the viewer already has a sandbox round.
- `JudgeBanner`: `SectionMessage appearance="information"` plus a Reset `Button`, shown above every Judge view.
- `JudgeAnswerForm`: per question, an `Inline` of `Button`s for quick-picks and a `TextArea` for custom text, then one submit.
- Final: `DoneScreen` plus a `SectionMessage` stating the sandbox write was skipped.

## Testing

All tests are jest files next to the code.

- Fixture tests: outcome mix, and fixture comparisons pass the same validation as the real comparison output.
- `judgeService` tests with an in-memory repository: start, dedupe, quick-pick reveal with a spy proving no AI call, free-text timeout, reset.
- Isolation test with a mocked `@forge/api`: run the whole flow and assert `asApp` and every `requestJira` call were never made.
- Static tests that already exist (`jiraWriterOnlyWriter.test.js`, `noDevInAdapters.test.js`, `uiKitCompliance.test.js`) must keep passing.
- Manual timed run on the dev site (owner).
