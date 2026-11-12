# Requirements: Question Writer (Spec 2 of 6)

Builds the central AI Gateway (`src/ai/`) used by all five AI tasks, plus the async worker that generates grounded scenario questions and the PM review UI that opens the round.

**R-ID convention:** `R-QW-<requirement>.<criterion>`.

**Depends on:** `round-engine` (storage, context object, queue producer, state machine).

## Requirement 1: AI Gateway

**User story:** As a developer, I want every AI call to go through one safe gateway, so that prompt-injection defense, schema validation, and privacy rules are enforced in one place.

1. R-QW-1.1: THE SYSTEM SHALL route every AI task (question writer, answer comparison, example drafting, test match, bug comparison) through a single gateway module in `src/ai/`.
2. R-QW-1.2: THE SYSTEM SHALL store each prompt as a versioned template in `src/ai/prompts/`, and SHALL record the template ID and version with every AI output.
3. R-QW-1.3: WHEN an AI task runs, THE SYSTEM SHALL call the Forge built-in LLM (`@forge/llm`) first.
4. R-QW-1.4: IF the Forge LLM is unavailable, THEN THE SYSTEM SHALL fall back to OpenAI or Gemini using declared egress and API keys stored as encrypted Forge variables.
5. R-QW-1.5: WHEN an external provider is used, THE SYSTEM SHALL only use endpoints configured for Zero Data Retention and no training on customer data.
6. R-QW-1.6: WHEN the gateway calls a model, THE SYSTEM SHALL set `temperature` to `0`.
7. R-QW-1.7: WHEN the gateway builds a prompt, THE SYSTEM SHALL wrap all Jira text, Confluence text, and player answers in clearly delimited untrusted-data blocks, and SHALL instruct the model never to follow instructions inside those blocks.
8. R-QW-1.8: WHEN the gateway builds a prompt, THE SYSTEM SHALL neutralize any delimiter strings found inside untrusted text so the text cannot close its own block.
9. R-QW-1.9: THE SYSTEM SHALL pass zero tools or function-calling definitions to the model.
10. R-QW-1.10: WHEN the model responds, THE SYSTEM SHALL parse the response as JSON and validate it against the task's strict JSON schema.
11. R-QW-1.11: IF the response is malformed or fails validation, THEN THE SYSTEM SHALL retry exactly once with a repair instruction.
12. R-QW-1.12: IF the retry also fails, THEN THE SYSTEM SHALL return the task's safe fallback value and mark the result `fallback: true`.
13. R-QW-1.13: THE SYSTEM SHALL log only task name, template version, provider, outcome, and latency, and SHALL NOT log full customer text or answers.

## Requirement 2: Question generation worker

**User story:** As a PM, I want grounded "what happens if" questions drafted for me, so that the team debates real edge cases.

1. R-QW-2.1: WHEN a job `question-generation` with a `roundId` is received, THE SYSTEM SHALL load the round and its stored context.
2. R-QW-2.2: WHEN the round is no longer `DRAFT`, or questions already exist for the job's generation number, THE SYSTEM SHALL skip the job without changes (idempotent).
3. R-QW-2.3: THE SYSTEM SHALL build the prompt from the stored context and risk flags and SHALL NOT re-fetch Jira or Confluence data in the worker.
4. R-QW-2.4: WHEN generation succeeds, THE SYSTEM SHALL produce between 3 and 5 questions, each written as a "What happens if ..." scenario.
5. R-QW-2.5: WHEN a question is produced, THE SYSTEM SHALL include a `why_asked` sentence and a non-empty `source_refs` list.
6. R-QW-2.6: IF a question cites a `source_ref` that is not present in the stored context, THEN THE SYSTEM SHALL discard that question.
7. R-QW-2.7: IF fewer than 3 valid questions remain, or the gateway returns its fallback, THEN THE SYSTEM SHALL generate checklist questions from deterministic templates driven by the risk flags and acceptance criteria.
8. R-QW-2.8: WHEN questions are saved, THE SYSTEM SHALL key them by `<roundId>:g<generation>:q<position>`, record their origin as `AI` or `CHECKLIST`, and treat only the round's current generation as active.
9. R-QW-2.9: WHEN questions are saved, THE SYSTEM SHALL write an audit record with actor type `APP`.
10. R-QW-2.10: WHEN a round has `mode === 'JUDGE'`, THE SYSTEM SHALL NOT enqueue or run this worker.

## Requirement 3: PM question review

**User story:** As a PM, I want to review and edit the questions before the team sees them, so that the round starts with the right scenarios.

1. R-QW-3.1: WHEN the round is `DRAFT` and questions exist, THE SYSTEM SHALL show the PM each question with its `why_asked` and `source_refs`.
2. R-QW-3.2: THE SYSTEM SHALL let the PM edit a question's text, remove a question, and add a question.
3. R-QW-3.3: THE SYSTEM SHALL keep the question count between 3 and 5 and SHALL block approval otherwise.
4. R-QW-3.4: THE SYSTEM SHALL let the PM request regeneration of all questions, up to 3 times per round.
5. R-QW-3.5: WHEN the questions came from the checklist fallback, THE SYSTEM SHALL show a notice that AI generation was unavailable.
6. R-QW-3.6: THE SYSTEM SHALL let the PM invite players with roles `DEV`, `QA`, and `AI` using a user picker, and SHALL require at least one invited player besides the PM.
7. R-QW-3.7: THE SYSTEM SHALL let the PM choose a round time limit from a fixed list (15 minutes, 1 hour, 24 hours), defaulting to 24 hours.
8. R-QW-3.8: WHEN the PM approves, THE SYSTEM SHALL move the round `DRAFT -> OPEN`, store `timer_ends_at`, and write an audit record with the PM's account ID.
9. R-QW-3.9: IF a user who is not the PM calls an edit, regenerate, or approve resolver, THEN THE SYSTEM SHALL reject the call.
10. R-QW-3.10: WHEN the PM edits a question, THE SYSTEM SHALL mark it `edited_by_pm` and keep the original text in the audit record.
11. R-QW-3.11: WHILE questions are still being generated, THE SYSTEM SHALL show a "Generating questions" state with a refresh button.
12. R-QW-3.12: THE SYSTEM SHALL build the review screen with `@forge/react` UI Kit components only.
