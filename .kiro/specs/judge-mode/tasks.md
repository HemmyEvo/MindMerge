# Tasks: Judge Mode

> Do not start implementation until the spec set has been reviewed and approved. Depends on specs 1 to 3 (and the write-back guard in spec 3).

- [ ] 1. Sample data
  - [ ] 1.1 Create `src/judge/sampleStory.js` (checkout discount-code story, AC, past bugs, source refs) (R-JM-1.2, R-JM-1.3)
  - [ ] 1.2 Create `src/judge/scriptedQuestions.js` with 4 questions, `why_asked`, `source_refs`, and quick-pick options (R-JM-1.3, R-JM-2.3)
  - [ ] 1.3 Create `src/judge/simulatedAnswers.js` for PM, Dev, QA, with one `AGREED`, one `DIFFERENT`, one `UNCLEAR` outcome (R-JM-2.1, R-JM-2.2)
  - [ ] 1.4 Create `src/judge/fixtures.js` with precomputed comparison results per quick-pick and drafted `Given / When / Then` examples (R-JM-3.1, R-JM-4.1)
  - [ ] 1.5 Unit test that the fixtures satisfy the outcome mix and the comparison schema (R-JM-2.2)

- [ ] 2. Sandbox service
  - [ ] 2.1 Implement `judgeService.startJudgeRound` creating one `JUDGE` round per viewer with simulated players and answers (R-JM-1.1, R-JM-1.4, R-JM-1.5)
  - [ ] 2.2 Ensure no AI call and no Jira or Confluence call on start (R-JM-1.3, R-JM-1.6)
  - [ ] 2.3 Return an existing sandbox round instead of creating a duplicate (R-JM-1.5)
  - [ ] 2.4 Implement `submitJudgeAnswers` that stores "Your reading" and closes the round (R-JM-2.3, R-JM-2.4)
  - [ ] 2.5 Quick-pick path: instant fixture-based comparison and transition to `REVEALED` (R-JM-3.1, R-JM-3.2)
  - [ ] 2.6 Free-text path: enqueue the sandbox comparison with a 15 second fallback to `UNCLEAR` (R-JM-3.3)
  - [ ] 2.7 Judge resolution and approval using fixture drafts, saving only to the sandbox record (R-JM-4.1, R-JM-4.2, R-JM-4.3)
  - [ ] 2.8 Implement `resetJudgeRound` deleting only the caller's `JUDGE` records and re-seeding (R-JM-5.1, R-JM-5.2, R-JM-5.3)

- [ ] 3. Isolation
  - [ ] 3.1 Add `assertNotJudge(round)` and call it as the first line of every Jira write function (R-JM-6.1, R-JM-6.2)
  - [ ] 3.2 Add the `jiraWriter` wrapper as the only module that calls `asApp()` writes (R-JM-6.2)
  - [ ] 3.3 Ensure MCP and Rovo tools cannot see `JUDGE` rounds (R-JM-6.4)
  - [ ] 3.4 Ensure `LIVE` queries filter `mode = 'LIVE'` and `JUDGE` queries filter by caller (R-JM-6.3)
  - [ ] 3.5 Test: full Judge flow with a mocked Forge API asserts zero `asApp` and zero Jira write calls (R-JM-6.1)
  - [ ] 3.6 Test: static check that only `jiraWriter` imports Jira write routes (R-JM-6.2)
  - [ ] 3.7 Audit rows tagged `sandbox` (R-JM-6.5)

- [ ] 4. Resolvers and UI
  - [ ] 4.1 Add resolvers `startJudgeRound`, `submitJudgeAnswers`, `approveJudgeExamples`, `resetJudgeRound` (R-JM-1.1, R-JM-5.1)
  - [ ] 4.2 "Try Judge Mode" entry on the empty-state panel (R-JM-1.1)
  - [ ] 4.3 Persistent "Sandbox" banner on every Judge view (R-JM-1.7)
  - [ ] 4.4 Answer view with quick-pick buttons and free text (R-JM-2.3)
  - [ ] 4.5 "Your reading" vs simulated teammates reveal view (R-JM-3.4)
  - [ ] 4.6 Final view showing "Would be saved to Jira Issue Property" and the Reset button (R-JM-4.3, R-JM-5.1)

- [ ] 5. Verification
  - [ ] 5.1 Timed walkthrough on the dev site: full flow under 60 seconds with at most 10 clicks (R-JM-7.1, R-JM-7.2)
  - [ ] 5.2 Verify on a real issue that its properties, description, and comments are unchanged after a Judge run (R-JM-6.1)
