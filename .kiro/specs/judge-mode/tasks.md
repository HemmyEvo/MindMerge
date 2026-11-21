# Implementation Plan: Judge Mode

## Overview

Build a sandbox round that reuses the real round engine: scripted data and fixtures, a `judgeService`, small additive changes to the existing services, Judge resolvers, and UI Kit issue panel views. Isolation from Jira is mostly already built (`jiraWriter`, `assertNotJudge`), so group 3 mostly verifies it.

> Approved by the owner (decision 10). Revised against the current code. Depends on round-engine, question-writer, and comparison-engine, which are implemented.

## Conventions for every task

- **Code only.** The coding agent reads and writes files. It does not run `forge` commands or deploy. Commands the owner runs are in tasks labelled "Owner runs": `npx jest`, `forge lint`, `forge deploy`, and walkthroughs on the dev site.
- **Language and comments.** Plain JavaScript, ES modules, short comments that say why (for intermediate JavaScript developers new to Forge).
- **UI Kit only.** Everything under `src/frontend/` uses `@forge/react` components only. No `div`, `span`, or `Table` (use `DynamicTable`). `uiKitCompliance.test.js` must keep passing.
- **No `src/dev/` imports** outside `src/resolvers/index.js` (`noDevInAdapters.test.js`). Judge code does not import `src/dev/`.
- **No AI call inside a resolver.** Judge code never imports `src/ai/`. The comparison worker runs inline only when every question already has a stored comparison, so it cannot reach a model.
- **Tests** are jest files beside the code (`<name>.test.js`), node environment, no DOM. Reuse the existing fake-repository patterns (read a nearby test such as `src/services/closeRound.test.js` or `src/workers/answerComparisonConsumer.e2e.test.js` before writing a new one).
- **Storage** is the KVS repository (`getRepository()`). Do not write SQL.
- **Global page.** The global page (Custom UI in `static/symmetry-app`) gets its Judge entry from `global-page-ui` group 15. Do not add global-page tasks here.
- **Already built, reuse:** `assertNotJudge` and `jiraWriter` (`src/services/jiraWriter.js`), the JUDGE branch of `resolutionService.approveExamples`, `getJudgeSampleContext` (`src/judge/sampleContext.js`), sandbox audit tagging in `audit.writeAudit`, `findActiveLiveRound` for MCP and Rovo, and the static test `jiraWriterOnlyWriter.test.js`.

## Tasks

- [x] 1. Sample data
  - [x] 1.1 Create `src/judge/sampleStory.js` and make `src/judge/sampleContext.js` reuse it
    - Read first: `src/judge/sampleContext.js`, `src/services/contextService.js` (`getContext`, shape of `story`, `pastBugs`), `src/services/riskService.js`.
    - Create `sampleStory.js` exporting `JUDGE_ISSUE_KEY = 'JUDGE-SAMPLE'`, the story ("As a shopper, I can apply a discount code at checkout."), thin acceptance criteria, 2 sample past bugs (with `source_ref` values), and the `source_refs` the scripted questions will cite.
    - Edit `sampleContext.js` so `getJudgeSampleContext()` builds from `sampleStory.js` and keeps the exact output shape `{ story, pages, pastBugs, warnings, source: 'SAMPLE', source_ref }`. Replace the old wallet story and the `JUDGE-1` key.
    - Test: `src/judge/sampleContext.test.js` checks the shape, `source === 'SAMPLE'`, key `JUDGE-SAMPLE`, and that `computeRisk(getJudgeSampleContext())` returns a risk object without throwing. Confirm `roundService.test.js` still passes (it uses `JUDGE-1` only as a round issue key, not from this file).
    - _Requirements: R-JM-1.2, R-JM-1.3, R-JM-6.6_

  - [x] 1.2 Create `src/judge/scriptedQuestions.js`
    - Read first: `src/workers/questionGenerationConsumer.js` (saved question fields), `src/frontend/answerFormHelpers.js`.
    - Export `SCRIPTED_QUESTIONS`: 4 questions with fixed ids `q1` to `q4`, `position`, `text`, `why_asked`, `source_refs` (only refs that exist in `sampleStory.js`), and `picks`: 2 to 3 options each `{ pickKey, label, answerText }`. `answerText` is what is stored as the viewer's answer (at most `MAX_ANSWER_LENGTH` characters from `roundService`). Add `buildJudgeQuestions(roundId)` returning rows with `origin: 'JUDGE'`, `generation: 1`.
    - Test: `scriptedQuestions.test.js`: 4 questions, unique ids, every `source_refs` entry exists in the sample context, every pick has a unique `pickKey` per question.
    - _Requirements: R-JM-1.3, R-JM-2.3_

  - [x] 1.3 Create `src/judge/simulatedAnswers.js`
    - Read first: `src/dev/personaTemplates.js` (do not import it), `src/services/anonymizer.js`.
    - Export `SIMULATED_PLAYERS` (roles PM, DEV, QA; account ids `sim:PM`, `sim:DEV`, `sim:QA`; display labels "Sim PM", "Sim Dev", "Sim QA") and `SIMULATED_ANSWERS[questionId][role]` with the scripted text for q1 to q4 so q1 is `AGREED`, q2 is `DIFFERENT`, q3 is `UNCLEAR`. Add `buildSimulatedPlayers(roundId)` using `playerId()` from `src/storage/keys.js`.
    - Test: `simulatedAnswers.test.js`: every question has an answer for each of the 3 roles, all texts are non-empty and shorter than `MAX_ANSWER_LENGTH`.
    - _Requirements: R-JM-2.1, R-JM-2.2_

  - [x] 1.4 Create `src/judge/fixtures.js`
    - Read first: `src/ai/tasks/answerComparison.js` (`COMPARISON_SCHEMA`, `validateComparison`), `src/storage/comparisonRecords.js`, `src/ai/tasks/exampleDrafter.js` (`EXAMPLES_SCHEMA`, length limits).
    - Export `comparisonFor(questionId, pickKey, players)` returning a record ready for `repo.saveComparison`: `{ roundId, questionId, aiVerdict, verdict, reason, groups, labelMap, templateVersion: 'judge-fixture', fallback: false }`. `groups` use labels `A` to `D` (4 players) exactly once. `labelMap` maps each label to the real player id. Different `pickKey`s may give different verdicts (for example q4: `AGREED` or `DIFFERENT`).
    - Export `draftsFor(questionIds)` returning `[{ questionId, position, given, when, then, origin: 'TEMPLATE' }]`, 1 to 2 per question, within the drafter length limits.
    - Do not import `src/ai/` at runtime from `fixtures.js` (only the test imports the schema).
    - Test: see 1.5.
    - _Requirements: R-JM-3.1, R-JM-4.1_

  - [x] 1.5 Test the fixtures
    - File: `src/judge/fixtures.test.js`.
    - For every question and pick: `validateComparison({ verdict, groups, reason }, labels).valid === true`. Across the default picks, the verdicts include at least one `AGREED`, one `DIFFERENT`, and one `UNCLEAR`. Drafts pass `validateAgainstSchema(EXAMPLES_SCHEMA, { examples })` after mapping to `question_id`. All fixture text is static strings.
    - _Requirements: R-JM-2.2_

- [x] 2. Sandbox service
  - [x] 2.1 Implement `judgeService.startJudgeRound`
    - Read first: `src/services/roundService.js` (`startRound`, `MAX_PLAYERS`), `src/storage/keys.js`, `src/storage/kvsRepository.js`, `src/services/audit.js`, `src/storage/stateMachine.js`.
    - Add to `keys.js`: `judgeRound: (accountId) => ['judge-round', accountId].join(SEP)`. Add repository methods `getJudgeRoundId(accountId)` and `setJudgeRoundId(accountId, roundId)` to `kvsRepository.js` (read and write that key) and list them in the `repository.js` header comment. Do not touch `sqlRepository.js` (it is not wired).
    - Add `AuditAction.JUDGE_ROUND_STARTED` and `AuditAction.JUDGE_ROUND_RESET` to `audit.js`.
    - Create `src/services/judgeService.js` as `createJudgeService({ repo, audit, now, ... })` plus a default instance (same factory pattern as `roundService.js`). `startJudgeRound({ accountId })`: if `getJudgeRoundId` points to a round that still exists, return `{ roundId, status, reused: true }`. Otherwise write, in this order, the round (`id: 'judge:<accountId>'`, `issueKey: 'JUDGE-SAMPLE'`, `mode: 'JUDGE'`, `status: 'OPEN'`, `pmAccountId`, `context`, `risk`, `timerEndsAt: null`, `generation: { state: 'READY' }`), players (viewer role `PM` with `displayLabel: 'You'`, plus the 3 simulated rows with `done: true`), questions, the simulated answers (`repo.saveAnswer`), then `setJudgeRoundId`, then the `JUDGE_ROUND_STARTED` audit row (`mode: 'JUDGE'`, `idempotencyKey: 'started'`). The writes are idempotent upserts, so a retry is safe. Import nothing from `src/ai/`, `src/dev/`, or `@forge/api`.
    - _Requirements: R-JM-1.1, R-JM-1.2, R-JM-1.3, R-JM-1.4, R-JM-1.6_

  - [x] 2.2 Test: no AI, Jira, or Confluence call on start
    - File: `src/services/judgeService.start.test.js`. Use an in-memory repository fake. Assert the stored round has `mode === 'JUDGE'`, `sandbox === true`, 4 players, 4 questions, 12 simulated answers, and the audit row is `sandbox: true`. Add a source check that `judgeService.js` does not import `@forge/api`, `../ai/`, or `../dev/`.
    - _Requirements: R-JM-1.3, R-JM-1.6_

  - [x] 2.3 Test: an existing sandbox round is returned, not duplicated
    - File: `src/services/judgeService.dedupe.test.js`. Call `startJudgeRound` twice for one account: same `roundId`, `reused: true` the second time, record counts unchanged. A second account gets a different round id.
    - _Requirements: R-JM-1.5_

  - [x] 2.4 Implement `judgeService.submitJudgeAnswers`
    - Read first: `roundService.submitAnswer` and `saveAnswerFor`, `src/services/privacy.js`.
    - `submitJudgeAnswers({ roundId, accountId, answers })` with `answers = [{ questionId, pickKey?, text? }]`. Load the round, require `mode === 'JUDGE'` and `pmAccountId === accountId` (else `FORBIDDEN`), and require one entry per question with exactly one of `pickKey` or non-empty `text`. A `pickKey` is looked up in `SCRIPTED_QUESTIONS` (unknown key gives `INVALID_INPUT`); its `answerText` becomes the answer. Save each answer by calling `roundService.submitAnswer({ roundId, questionId, text, accountId })` (reuses validation, audit, and auto-close). The simulated players already answered, so nothing is revealed before this call.
    - Return only `{ saved: true, status }`. Never return other players' answers.
    - Test: `judgeService.submit.test.js`: validation errors, a non-owner gets `FORBIDDEN`, answers are stored with the viewer's player id, the round is `CLOSED` after all 4 answers.
    - _Requirements: R-JM-2.3, R-JM-2.4_

  - [x] 2.5 Quick-pick path: fixture comparison and instant reveal
    - Read first: `src/workers/answerComparisonConsumer.js` (`createAnswerComparisonWorker`, `process`, per-question skip, `revealRound`), `src/storage/stateMachine.js`.
    - In `answerComparisonConsumer.js`, export a small helper `processComparison(payload)` that calls the existing default worker's `process`. Do not change worker behavior.
    - In `submitJudgeAnswers`: if every answer is a quick-pick, call `repo.saveComparison(fixtures.comparisonFor(...))` for each question BEFORE submitting the answers (comparisons are read only after reveal, so blindness holds). After the last answer closes the round, call `processComparison({ roundId })`. Because every question already has a comparison, the worker makes no AI call and reveals. Run it only when every question has a stored comparison. The queued `answer-comparison` job that `roundService` pushed later exits with `not-closed`.
    - Test: extend `judgeService.submit.test.js`: with a spy `runTask` that throws if called, quick-picks end in status `REVEALED` with 4 comparisons whose `verdict` matches the fixtures, and `getRoundState` then returns the reveal with the viewer's answer and the 3 simulated answers.
    - _Requirements: R-JM-3.1, R-JM-3.2_

  - [x] 2.6 Free-text path with a 15 second fallback
    - In `submitJudgeAnswers`: for a free-text answer store no fixture comparison for that question. If every question has a stored comparison, run the worker as in 2.5. Otherwise leave the work to the queue job already enqueued by the auto-close (the real worker compares with AI, asynchronously, never in the resolver).
    - Add `settleJudgeRound({ roundId })` and `getJudgeRoundState({ accountId })` to `judgeService`. `getJudgeRoundState` resolves the round from `getJudgeRoundId(accountId)` (returns `{ round: null, canStart: true, mode: 'JUDGE' }` if none), calls `settleJudgeRound`, then returns `roundService.getRoundState({ roundId, mode: 'JUDGE', accountId })`. `settleJudgeRound`: if the round is `CLOSED` and `closedAt` is more than 15 seconds old, save `UNCLEAR` comparisons (reason "Automatic comparison timed out", `fallback: true`, groups with every label in one group, `labelMap` from the players) for each question without one, then call `processComparison`. Every question now has a comparison, so the worker makes no AI call. Use an injectable `now` and `JUDGE_COMPARISON_TIMEOUT_MS = 15000`.
    - Test: `judgeService.timeout.test.js` with a fake clock: before 15 s the round stays `CLOSED`; after 15 s it is `REVEALED` with `UNCLEAR` for the free-text question and the fixture verdicts for the others; repeating the call changes nothing.
    - _Requirements: R-JM-3.3_

  - [x] 2.7 Resolution inside the sandbox
    - Read first: `src/services/resolutionService.js` (`saveDecisions`, `approveExamples`, `DraftingState`), `src/storage/exampleRecords.js`.
    - Edit `saveDecisions`: after the decisions are saved and `draft_generation` is bumped, if `round.mode === 'JUDGE'`, do not enqueue. Save `fixtures.draftsFor(decisionQuestionIds)` with `repo.saveExamples`, set `round.drafting = { state: 'READY', origin: 'TEMPLATE', generation }`, and return `drafting: 'READY'`. LIVE behavior is unchanged. Import `draftsFor` from `src/judge/fixtures.js`.
    - Do not touch `approveExamples`: its JUDGE branch already skips the Jira write.
    - Test: add `src/services/judgeResolution.test.js` using the same fakes as `saveDecisions.test.js`: a JUDGE round gets READY examples and the `enqueue` spy is never called; a LIVE round still enqueues; `approveExamples` on the JUDGE round returns `sandbox: true`, sets `DONE`, and the writer spy is never called.
    - _Requirements: R-JM-4.1, R-JM-4.2, R-JM-4.3, R-JM-3.5_

  - [x] 2.8 Implement `resetJudgeRound`
    - Read first: `src/storage/kvsRepository.js` (keys written per record), `src/storage/keys.js`.
    - Add `deleteJudgeRound(roundId)` to `kvsRepository.js`: load the round, throw if it is missing or `mode !== 'JUDGE'` (never delete LIVE data), then `kvs.delete` the round, players, questions, examples keys, every answer, comparison, and decision key (build them from the stored question and player lists), and every audit key under `keys.auditPrefix(roundId)` (page with `.cursor()`, limit 100). List it in the `repository.js` header.
    - `judgeService.resetJudgeRound({ accountId })`: load `getJudgeRoundId`, call `deleteJudgeRound`, delete the `judge-round` key, write a `JUDGE_ROUND_RESET` audit row for the new round, then call `startJudgeRound`.
    - Test: `judgeService.reset.test.js`: after answers and reveal, reset returns a fresh `OPEN` round; no key of the old round remains; a LIVE round and another viewer's Judge round are untouched; `deleteJudgeRound` on a LIVE round id rejects.
    - _Requirements: R-JM-5.1, R-JM-5.2, R-JM-5.3_

- [x] 3. Isolation
  - [x] 3.1 Verify `assertNotJudge` is the first line of every Jira write path
    - Already built in `src/services/jiraWriter.js` and covered by `jiraWriter.test.js` ("JUDGE round is blocked before any request"). Read both. Only add a test if a write function exists that has no JUDGE test; the only write today is `writeAgreedExamples`.
    - _Requirements: R-JM-6.1, R-JM-6.2_

  - [x] 3.2 Verify `jiraWriter` is the only module that writes to Jira
    - Already built: `src/services/jiraWriter.js` and the static test `jiraWriterOnlyWriter.test.js`. Read the test and make sure it scans all of `src/`, including `src/judge/` and `src/services/judgeService.js` (extend its file glob only if it does not).
    - _Requirements: R-JM-6.2_

  - [x] 3.3 Test: MCP and Rovo cannot see JUDGE rounds
    - Read first: `src/mcp/getOpenQuestions.js`, `src/mcp/submitAnswer.js`, `src/mcp/getAgreedExamples.js`, `src/rovo/getRoundResult.js`, `src/rovo/startRound.js`, `src/mcp/blindness.test.js`.
    - Add `src/judge/judgeIsolation.mcp.test.js`: start a Judge round with `judgeService`, then call `findActiveLiveRound('JUDGE-SAMPLE')` and the tool functions for that key and assert they find no round (`NOT_FOUND` or `roundStatus: 'NONE'`). Also assert a LIVE round for a real key with a JUDGE round present still resolves to the LIVE round.
    - _Requirements: R-JM-6.4_

  - [x] 3.4 Test: LIVE queries exclude JUDGE and Judge rounds are viewer-scoped
    - Add `src/judge/judgeIsolation.scope.test.js` with the in-memory repository: `listActiveRounds('LIVE', 'JUDGE')`, `listAllActiveRounds('LIVE')`, `roundService.listMyRounds` and `listAllMyRounds` never return a Judge round. A second account calling `roundService.getRoundState({ roundId: 'judge:<other>', mode: 'JUDGE' })` gets `FORBIDDEN`.
    - _Requirements: R-JM-6.3_

  - [x] 3.5 Test: a full Judge flow makes no Jira write and no `asApp` call
    - File: `src/judge/judgeIsolation.flow.test.js`. `jest.mock('@forge/api', ...)` with spies on `asApp`, `asUser`, `requestJira`, `requestConfluence`. Run start, quick-pick submit (reveal), startResolution, saveDecisions, approveExamples through the real services with an in-memory repository and a `writer` spy. Assert zero calls on every spy and a `DONE` round.
    - _Requirements: R-JM-6.1_

  - [x] 3.6 Test: only `jiraWriter` can reach Jira write routes
    - Covered by the existing `jiraWriterOnlyWriter.test.js` (see 3.2). Add one assertion there only if it does not already fail on any non-GET `requestJira` call outside `jiraWriter.js`.
    - _Requirements: R-JM-6.2_

  - [x] 3.7 Verify audit rows are tagged `sandbox`
    - `writeAudit` already sets `sandbox: mode === 'JUDGE'` and `appendAudit` stores it. Add one assertion in `judgeService.start.test.js` and `judgeService.reset.test.js` that every audit row of a Judge round has `sandbox === true`.
    - _Requirements: R-JM-6.5_

  - [x] 3.8 Stop the generic resolvers from creating or reading JUDGE rounds
    - Read first: `src/resolvers/index.js` (`resolveMode`, `startRound`, `getRiskPreview`, `getRoundState`), `src/resolvers/identity.js`, any `src/resolvers/*.test.js`.
    - Change `resolveMode(input)` to always return `'LIVE'` (keep the function so the call sites stay unchanged) and update its comment: Judge Mode now uses its own resolvers. Check with a search that no frontend or static file sends `mode: 'JUDGE'` (none does today).
    - Test: `src/resolvers/resolveMode.test.js`: `startRound`, `getRiskPreview`, and `getRoundState` called with `payload.mode = 'JUDGE'` still use `LIVE` (spy on the service call).
    - _Requirements: R-JM-6.3, R-JM-6.6_

- [x] 4. Resolvers and UI (UI Kit issue panel)
  - [x] 4.1 Add the Judge resolvers
    - Read first: `src/resolvers/index.js` (`guarded`, `getCallerAccountId`).
    - Add `startJudgeRound`, `getJudgeRoundState`, `submitJudgeAnswers`, and `resetJudgeRound`, each `guarded(...)` and each passing only `accountId` from `req.context` plus the cleaned payload (`roundId`, `answers`) to `judgeService`. Register them with `resolver.define(...)`. Do NOT add `approveJudgeExamples`: the existing `approveExamples` resolver already handles Judge rounds by `roundId`. No manifest change: they run in the existing `resolver` function.
    - Test: `src/resolvers/judgeResolvers.test.js`: identity comes from the context, a payload `accountId` is ignored, errors map to `{ error }`.
    - _Requirements: R-JM-1.1, R-JM-5.1_

  - [x] 4.2 "Try Judge Mode" entry and Judge screen routing
    - Read first: `src/frontend/index.jsx` (`StartScreen`, `renderView`), `src/frontend/useRoundState.js`, `src/frontend/pickView.js`, `src/frontend/components/FullViewLink.jsx`, `src/frontend/views/StartRound.jsx`.
    - Create `src/frontend/components/JudgeEntry.jsx` (UI Kit `Button` "Try Judge Mode", helper `Text` "No setup, no Jira changes", "Continue Judge Mode" when a sandbox round exists). Clicking it calls `invoke('startJudgeRound', {})` using the `toDisplayError` pattern from `StartRound.jsx`.
    - Create `src/frontend/judgeRoutingHelpers.js` with a pure `pickRoundResolver(options)` returning `'getJudgeRoundState'` when `options.judge === true`, else `'getRoundState'`. Extend `useRoundState(issueKey, options)` to invoke that resolver name.
    - In `index.jsx`, add `JudgeScreen` (calls `useRoundState(undefined, { judge: true })`, renders `JudgeBanner` (task 4.3) above `renderView(data, reload)`, and swaps `AnswerForm` for `JudgeAnswerForm` (task 4.4)). `StartScreen` shows `JudgeEntry` below `StartRound`; choosing it switches the panel to `JudgeScreen` (local `useState`).
    - Test: `src/frontend/judgeRoutingHelpers.test.js`. `uiKitCompliance.test.js` must pass.
    - _Requirements: R-JM-1.1, R-JM-1.6_

  - [x] 4.3 Persistent sandbox banner
    - Create `src/frontend/judgeBannerHelpers.js` (constants `SANDBOX_BANNER_TEXT = 'Sandbox, nothing is written to Jira'`, `RESET_LABEL`) and `src/frontend/components/JudgeBanner.jsx`: `SectionMessage appearance="information"` titled "Sandbox" with that text, and a "Reset" `Button` that calls `invoke('resetJudgeRound', {})`, then the `onRefresh` prop. Used on every Judge view including the final one (wired in 4.2).
    - Test: `src/frontend/judgeBannerHelpers.test.js` asserts the constants.
    - _Requirements: R-JM-1.7, R-JM-5.1_

  - [x] 4.4 Answer view with quick-pick buttons and free text
    - Read first: `src/frontend/views/AnswerForm.jsx`, `src/frontend/answerFormHelpers.js`.
    - In `judgeService.getJudgeRoundState`, add `judgePicks` to the result: `{ [questionId]: [{ pickKey, label }] }` built from `scriptedQuestions.js` (labels only, never answers or fixture verdicts).
    - Create `src/frontend/judgeAnswerHelpers.js` (`isReadyToSubmit(choices)`, `buildAnswersPayload(choices)`) and `src/frontend/views/JudgeAnswerForm.jsx`: per question, an `Inline` of `Button`s (one per quick-pick; selecting marks it) and an optional `TextArea` for custom text, plus one "Submit my answers" `LoadingButton` enabled when all 4 questions have a pick or text. It calls `invoke('submitJudgeAnswers', { roundId, answers })`, handles `{ error }` with `toDisplayError`, then `onRefresh`.
    - Test: `src/frontend/judgeAnswerHelpers.test.js`.
    - _Requirements: R-JM-2.3, R-JM-7.2_

  - [x] 4.5 "Your reading" next to the simulated teammates
    - Read first: `src/frontend/views/RevealView.jsx`, `src/frontend/revealHelpers.js`, and search `src/services/` for `buildRevealView`.
    - Reuse `RevealView` for the reveal. Confirm it shows the viewer's own answer labelled "You" next to "Sim PM", "Sim Dev", "Sim QA" (names come from player `displayLabel`). If the view labels by role only, add the display label through the existing reveal view model without exposing account ids, with a unit test next to the code you change.
    - Verify the "Actually the same" override (`overrideVerdict`) works on a Judge round (it takes a `roundId`) and add a test case in the style of `src/services/overrideVerdict.test.js` with `mode: 'JUDGE'`.
    - _Requirements: R-JM-3.4, R-JM-3.5_

  - [x] 4.6 Final view and Reset
    - Read first: `src/frontend/views/DoneScreen.jsx`, `src/frontend/components/ApproveExamplesControl.jsx`, `src/frontend/approveExamplesHelpers.js`.
    - Create `src/frontend/judgeDoneHelpers.js` with `judgeDoneMessage(round)` returning "In a real round, this would be saved to the Jira Issue Property" for `mode === 'JUDGE'` and `null` otherwise, and `src/frontend/components/JudgeDoneNotice.jsx` (`SectionMessage`) that uses it. In `JudgeScreen`, show it with `DoneScreen` when the round is `DONE`. Check `pickView` returns `DONE` for a loaded Judge round and that `getJudgeRoundState` returns the DONE round, not "no round" (it loads by round id).
    - Test: `src/frontend/judgeDoneHelpers.test.js`.
    - _Requirements: R-JM-4.3, R-JM-5.1_

- [ ] 5. Verification
  - [~] 5.1 Owner runs: automated checks, then a timed walkthrough on the dev site
    - Run `npx jest` (all green), `forge lint`, `npm run build:ui`, `forge deploy --non-interactive -e development`. The agent may not be able to run the `forge` CLI from its shell, so the owner runs these. No manifest change is expected, so `forge install --upgrade` is not needed.
    - Open a blank issue, click "Try Judge Mode", answer with quick-picks, reveal, resolve, approve. Check it finishes in under 60 seconds with at most 10 clicks, and that Reset restores a fresh round.
    - _Requirements: R-JM-7.1, R-JM-7.2_

  - [~] 5.2 Owner runs: real issue unchanged after a Judge run
    - On a real issue, note its properties (`GET /rest/api/3/issue/{key}/properties`), description, and comments. Run a full Judge round from that issue's panel. Check all three are unchanged and no `symmetry.agreedExamples` property was added.
    - _Requirements: R-JM-6.1_

## Notes

- Existing numbering is kept. Tasks 3.1, 3.2, 3.6, and 3.7 are mostly "verify the existing mechanism". They add a test only where the check names a gap.
- Task 4.1 does not add `approveJudgeExamples` because `approveExamples` already works for Judge rounds.
- There is no manifest, scope, or queue change in this spec.
- Task 1.1 changes the sample story key from `JUDGE-1` to `JUDGE-SAMPLE`. The round engine's `JUDGE-1` test keys are unaffected.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "3.8"] },
    { "id": 1, "tasks": ["1.3", "1.4"] },
    { "id": 2, "tasks": ["1.5", "2.1", "2.7"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.4", "3.1", "3.2"] },
    { "id": 4, "tasks": ["2.5", "3.3", "3.4"] },
    { "id": 5, "tasks": ["2.6"] },
    { "id": 6, "tasks": ["2.8"] },
    { "id": 7, "tasks": ["3.5", "3.6", "3.7", "4.1"] },
    { "id": 8, "tasks": ["4.3", "4.4", "4.5", "4.6"] },
    { "id": 9, "tasks": ["4.2"] },
    { "id": 10, "tasks": ["5.1", "5.2"] }
  ]
}
```
