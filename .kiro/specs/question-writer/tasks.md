# Tasks: Question Writer and AI Gateway

> Do not start implementation until the spec set has been reviewed and approved. Depends on `round-engine`.

- [ ] 1. AI Gateway core
  - [x] 1.1 Create `src/ai/untrusted.js` with `wrapUntrusted` and `neutralizeDelimiters` (R-QW-1.7, R-QW-1.8)
  - [x] 1.2 Create `src/ai/schemaValidator.js` for strict JSON-schema checks (R-QW-1.10)
  - [x] 1.3 Create prompt template format and `src/ai/prompts/questionWriter.v1.js` (R-QW-1.2)
  - [x] 1.4 Implement `providers/forgeLlm.js` after confirming the `@forge/llm` module and import shape in the Forge docs (R-QW-1.3, R-QW-1.9)
  - [x] 1.5 Implement `providers/openai.js` and `providers/gemini.js` with declared egress and encrypted variables (R-QW-1.4, R-QW-1.5)
  - [x] 1.6 Implement `gateway.runAiTask` with temperature 0, no tools, retry once, fallback, and meta (R-QW-1.1, R-QW-1.6, R-QW-1.9, R-QW-1.11, R-QW-1.12)
  - [x] 1.7 Safe logging helper that excludes customer text (R-QW-1.13)
  - [x] 1.8 Unit tests: delimiter injection, malformed JSON retry, fallback, provider fallthrough (R-QW-1.8, R-QW-1.11, R-QW-1.12)
  - [x] 1.9 Update `manifest.yml` for LLM module and egress, then run `forge lint` (R-QW-1.3, R-QW-1.4)

- [ ] 2. Question generation task and worker
  - [x] 2.1 Create `src/ai/tasks/questionWriter.js` with schema, input builder, and grounding check (R-QW-2.4, R-QW-2.5, R-QW-2.6)
  - [x] 2.2 Create `checklistQuestions.js` deterministic fallback (R-QW-2.7)
  - [x] 2.3 Implement `questionGenerationConsumer` with idempotency and generation counter (R-QW-2.1, R-QW-2.2, R-QW-2.3, R-QW-2.8)
  - [x] 2.4 Write audit record with actor type `APP` (R-QW-2.9)
  - [x] 2.5 Skip `JUDGE` rounds (R-QW-2.10)
  - [x] 2.6 Register the consumer in `manifest.yml` and run `forge lint` (R-QW-2.1)
  - [x] 2.7 Tests: worker idempotency, grounding filter drop, fallback below 3 questions, prompt-injection fixture (R-QW-2.2, R-QW-2.6, R-QW-2.7)

- [x] 3. PM review resolvers
  - [x] 3.1 Implement `updateQuestion`, `addQuestion`, `removeQuestion` with audit of originals (R-QW-3.2, R-QW-3.3, R-QW-3.10)
  - [x] 3.2 Implement `regenerateQuestions` with a max of 3 (R-QW-3.4)
  - [x] 3.3 Implement `invitePlayers` (R-QW-3.6)
  - [x] 3.4 Implement `approveQuestions` with validation, timer, `DRAFT -> OPEN`, audit (R-QW-3.3, R-QW-3.6, R-QW-3.7, R-QW-3.8)
  - [x] 3.5 Enforce PM-only checks on every resolver (R-QW-3.9)
  - [x] 3.6 Authorization and validation tests (R-QW-3.3, R-QW-3.9)

- [x] 4. Review UI
  - [x] 4.1 `QuestionReview.jsx` list with `why_asked` and source tags (R-QW-3.1, R-QW-3.12)
  - [x] 4.2 Edit, add, remove, and regenerate controls (R-QW-3.2, R-QW-3.4)
  - [x] 4.3 Fallback notice for checklist questions (R-QW-3.5)
  - [x] 4.4 `PlayerInvite.jsx` with `UserPicker`, role select, and time-limit select (R-QW-3.6, R-QW-3.7)
  - [x] 4.5 Generating state with refresh button (R-QW-3.11)
  - [x] 4.6 Approve button with validation messages (R-QW-3.3, R-QW-3.8)

- [x] 5. Verification
  - [x] 5.1 Deploy to development and run end-to-end: start round, review, approve, round is `OPEN` (R-QW-2.4, R-QW-3.8)
  - [x] 5.2 Manually test with the Forge LLM disabled to confirm the checklist fallback (R-QW-1.12, R-QW-2.7)

- [x] 6. Fixes found during E2E testing
  - [x] 6.1 Send `roundId` from `AnswerForm.jsx` to `submitAnswer` so answers can be saved; add a test that the payload includes `roundId` and never includes identity fields (R-RE-5.4, found in 5.1)
