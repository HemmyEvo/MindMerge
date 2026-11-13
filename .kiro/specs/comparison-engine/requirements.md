# Requirements: Comparison Engine (Spec 3 of 6)

Compares blind answers once a round closes, reveals grouped results with evidence, lets humans override AI verdicts, runs the PM resolution flow (AI-drafted `Given / When / Then` examples), and writes approved examples to a Jira Issue Property as the single source of truth.

**R-ID convention:** `R-CE-<requirement>.<criterion>`.

**Depends on:** `round-engine` (storage, state machine, privacy choke point), `question-writer` (AI Gateway).

## Requirement 1: Answer comparison worker

**User story:** As a team, we want our answers compared fairly and automatically, so that hidden disagreements surface without bias.

1. R-CE-1.1: WHEN a round moves to `CLOSED`, THE SYSTEM SHALL enqueue one `answer-comparison` job for that round through `@forge/events`.
2. R-CE-1.2: WHEN the worker receives a job for a round that is not `CLOSED`, THE SYSTEM SHALL skip the job without changes (idempotent).
3. R-CE-1.3: WHEN a comparison result already exists for a question, THE SYSTEM SHALL skip that question so that retries do not create duplicates.
4. R-CE-1.4: WHEN the worker prepares answers, THE SYSTEM SHALL remove every player name, account ID, and role, and SHALL label the answers only as `A`, `B`, `C`, `D`, `E`.
5. R-CE-1.5: WHEN anonymizing, THE SYSTEM SHALL shuffle the label assignment per question and store the label-to-player mapping server-side only.
6. R-CE-1.6: WHEN the worker builds the prompt, THE SYSTEM SHALL pass the question text and answers as untrusted data through the AI Gateway.
7. R-CE-1.7: WHEN the model responds, THE SYSTEM SHALL require one verdict per question of `AGREED`, `DIFFERENT`, or `UNCLEAR`, outcome groups listing answer labels, and a one-line reason of at most 200 characters.
8. R-CE-1.8: IF the response fails schema validation after one retry, THEN THE SYSTEM SHALL record `UNCLEAR` with the reason "Automatic comparison unavailable" for that question.
9. R-CE-1.9: IF the response references an answer label that does not exist or omits a label, THEN THE SYSTEM SHALL treat the response as invalid.
10. R-CE-1.10: IF a question has fewer than two answers, THEN THE SYSTEM SHALL record `UNCLEAR` with the reason "Not enough answers to compare" without calling the model.
11. R-CE-1.11: WHEN every question has a result, THE SYSTEM SHALL move the round `CLOSED -> REVEALED` and write an audit record with actor type `APP`.
12. R-CE-1.12: THE SYSTEM SHALL accept at most 5 players per round so that labels `A` to `E` always cover every answer.

## Requirement 2: Reveal screen

**User story:** As a team member, I want to see where we agree and differ, so that we can discuss only what matters.

1. R-CE-2.1: WHILE `round.status` is not `REVEALED`, `RESOLVING`, or `DONE`, THE SYSTEM SHALL NOT return any comparison result or other player's answer to any caller.
2. R-CE-2.2: WHEN the round is `REVEALED`, THE SYSTEM SHALL show, for each question, the verdict as a lozenge, the one-line reason, and the answers grouped by outcome side by side.
3. R-CE-2.3: WHEN the round is `REVEALED`, THE SYSTEM SHALL show each answer with the player's name and role, mapped from the stored label mapping.
4. R-CE-2.4: THE SYSTEM SHALL show `DIFFERENT` and `UNCLEAR` questions before `AGREED` questions.
5. R-CE-2.5: THE SYSTEM SHALL show a summary count of `AGREED`, `DIFFERENT`, and `UNCLEAR` questions.
6. R-CE-2.6: THE SYSTEM SHALL build the reveal screen with `@forge/react` UI Kit components only.
7. R-CE-2.7: THE SYSTEM SHALL provide a full-page reveal view as a `jira:projectPage` UI Kit module that shows the same reveal content as the issue panel, with room for answers side by side.
8. R-CE-2.8: WHEN a round is `REVEALED`, `RESOLVING`, or `DONE`, THE SYSTEM SHALL show an "Open full view" link in the issue panel that opens the full-page view for that round.
9. R-CE-2.9: THE SYSTEM SHALL apply the same server-side checks to the full-page view as to the issue panel: the caller must be the PM or an invited player, and R-CE-2.1 blindness applies.
10. R-CE-2.10: THE SYSTEM SHALL keep the issue panel as the primary surface; every reveal, override, and resolution action SHALL remain available in the issue panel without the full-page view.

## Requirement 3: Human override

**User story:** As a team member, I want to correct the AI judge, so that a wrong verdict does not drive the decision.

1. R-CE-3.1: WHEN the round is `REVEALED` or `RESOLVING`, THE SYSTEM SHALL let any invited player mark a `DIFFERENT` or `UNCLEAR` question "Actually the same", which sets the verdict to `AGREED`.
2. R-CE-3.2: WHEN the round is `REVEALED` or `RESOLVING`, THE SYSTEM SHALL let the PM set any question's verdict to `AGREED`, `DIFFERENT`, or `UNCLEAR`.
3. R-CE-3.3: WHEN a verdict is overridden, THE SYSTEM SHALL keep the original AI verdict, store the new verdict and the overriding account ID, and show an "Overridden by <name>" label.
4. R-CE-3.4: WHEN a verdict is overridden, THE SYSTEM SHALL write an audit record containing the old verdict, new verdict, and actor.
5. R-CE-3.5: IF a non-invited user attempts an override, THEN THE SYSTEM SHALL reject the call.

## Requirement 4: PM resolution

**User story:** As a PM, I want to pick the agreed behaviour and get drafted examples, so that the team leaves with concrete, testable rules.

1. R-CE-4.1: WHEN the PM clicks "Resolve", THE SYSTEM SHALL move the round `REVEALED -> RESOLVING`.
2. R-CE-4.2: WHILE the round is `RESOLVING`, THE SYSTEM SHALL let the PM select, for each question, an existing answer or write the agreed behaviour in their own words.
3. R-CE-4.3: WHEN the PM submits the decisions, THE SYSTEM SHALL enqueue an `example-drafting` job through `@forge/events` and SHALL NOT call the model inside the resolver.
4. R-CE-4.4: WHEN the drafting worker runs, THE SYSTEM SHALL produce one or more `Given / When / Then` examples per question through the AI Gateway, each with `given`, `when`, `then`, and `question_id` fields.
5. R-CE-4.5: IF drafting fails after one retry, THEN THE SYSTEM SHALL create a template example with the `given` and `when` derived from the question and the `then` set to the PM's chosen behaviour.
6. R-CE-4.6: WHEN drafts are ready, THE SYSTEM SHALL let the PM edit, delete, and add examples before approval.
7. R-CE-4.7: IF a user other than the round's PM calls any resolution resolver, THEN THE SYSTEM SHALL reject the call.

## Requirement 5: Approval and write-back

**User story:** As an AI agent or developer, I want the agreed examples saved in one clean machine-readable place, so that I build from the real agreement.

1. R-CE-5.1: WHEN the PM approves the examples, THE SYSTEM SHALL write them to the Jira Issue Property `symmetry.agreedExamples` using `asApp()`.
2. R-CE-5.2: THE SYSTEM SHALL write `asApp()` to Jira only after explicit PM approval, and SHALL record the approver's account ID and timestamp in the property and in the audit log.
3. R-CE-5.3: WHEN writing the property, THE SYSTEM SHALL use a versioned JSON schema containing `schemaVersion`, `roundId`, `status`, `approvedBy`, `approvedAt`, and `examples`.
4. R-CE-5.4: IF the write succeeds, THEN THE SYSTEM SHALL move the round `RESOLVING -> DONE`.
5. R-CE-5.5: IF the write fails, THEN THE SYSTEM SHALL keep the round in `RESOLVING`, show the error, and allow retry.
6. R-CE-5.6: WHEN a later round on the same issue is approved, THE SYSTEM SHALL replace the property and keep the previous version's round ID in a `supersedes` field.
7. R-CE-5.7: WHEN `round.mode === 'JUDGE'`, THE SYSTEM SHALL NOT write any issue property and SHALL route all writes through the `jiraWriter` guard.
8. R-CE-5.8: WHEN the PM approves, THE SYSTEM SHALL confirm through the Jira permissions API (called `asUser()`) that the PM can edit the issue before writing with `asApp()`.

## Requirement 6: Read-only summary

**User story:** As a team member, I want to read the agreed examples on the issue, so that I know what was decided.

1. R-CE-6.1: WHEN the round is `DONE`, THE SYSTEM SHALL show a read-only list of the approved examples, the approver, and the approval date in the issue panel.
2. R-CE-6.2: THE SYSTEM SHALL read the summary from the issue property and SHALL NOT parse the issue description.
3. R-CE-6.3: THE SYSTEM SHALL NOT edit the issue description in v1, so manual description edits can never corrupt the machine-readable data.
