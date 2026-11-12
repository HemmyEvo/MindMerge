# Requirements: Judge Mode (Spec 5 of 6)

A built-in sandbox round so hackathon judges and evaluators can experience the full blind-round workflow in under 60 seconds, with zero Jira setup, and with no effect on real Jira issues.

**R-ID convention:** `R-JM-<requirement>.<criterion>`.

**Depends on:** `round-engine` (storage, `mode`), `question-writer` (question schema), `comparison-engine` (reveal, resolution, write-back guard).

## Requirement 1: Pre-seeded sandbox round

**User story:** As a judge, I want to start a ready-made round in one click, so that I can see the product without configuring anything.

1. R-JM-1.1: WHEN a user clicks "Try Judge Mode" in the issue panel, THE SYSTEM SHALL create a sandbox round with `mode === 'JUDGE'` and open it in under 2 seconds.
2. R-JM-1.2: THE SYSTEM SHALL seed the sandbox round from bundled sample data containing a sample story, acceptance criteria, and sample past bugs.
3. R-JM-1.3: WHEN a Judge round is created, THE SYSTEM SHALL use pre-written questions with `why_asked` and `source_refs`, and SHALL NOT call any AI model, Jira API, or Confluence API.
4. R-JM-1.4: WHEN a Judge round is created, THE SYSTEM SHALL create simulated players with roles `PM`, `DEV`, and `QA`, plus the real viewer as the participant "You".
5. R-JM-1.5: WHEN a user already has a sandbox round, THE SYSTEM SHALL return it instead of creating another one.
6. R-JM-1.6: THE SYSTEM SHALL NOT require any invitation, configuration, installation setting, or Confluence page to start Judge Mode.
7. R-JM-1.7: WHILE a Judge round is displayed, THE SYSTEM SHALL show a visible "Sandbox, nothing is written to Jira" banner.

## Requirement 2: Simulated teammates

**User story:** As a judge, I want realistic teammate answers, so that a meaningful disagreement appears without waiting for real people.

1. R-JM-2.1: WHEN a Judge round is created, THE SYSTEM SHALL store scripted simulated answers for the PM, Dev, and QA for every question.
2. R-JM-2.2: THE SYSTEM SHALL script the answers so the set of questions contains at least one `AGREED`, one `DIFFERENT`, and one `UNCLEAR` outcome.
3. R-JM-2.3: WHEN the viewer answers, THE SYSTEM SHALL offer quick-pick buttons for each question and a free-text box.
4. R-JM-2.4: WHILE the viewer has not submitted all answers, THE SYSTEM SHALL NOT show the simulated teammates' answers, using the same blindness rule as `LIVE` rounds.

## Requirement 3: Instant reveal

**User story:** As a judge, I want the reveal to happen immediately, so that the demo stays under 60 seconds.

1. R-JM-3.1: WHEN the viewer submits answers using quick-picks only, THE SYSTEM SHALL produce comparison results from precomputed fixtures and move the round to `REVEALED` without any AI call.
2. R-JM-3.2: WHEN the round is revealed, THE SYSTEM SHALL complete the reveal in under 2 seconds after the last submission for the quick-pick path.
3. R-JM-3.3: WHEN the viewer submits free text, THE SYSTEM SHALL enqueue the sandbox comparison through `@forge/events`, and IF no result arrives within 15 seconds, THEN THE SYSTEM SHALL show the verdict `UNCLEAR` with a note that automatic comparison timed out.
4. R-JM-3.4: WHEN the round is revealed, THE SYSTEM SHALL show "Your reading" next to the simulated PM, Dev, and QA answers, grouped by outcome with a one-line reason.
5. R-JM-3.5: THE SYSTEM SHALL support the same human override ("Actually the same") in Judge Mode as in `LIVE` mode, applied to the sandbox record only.

## Requirement 4: Resolution inside the sandbox

**User story:** As a judge, I want to see the approval step, so that I understand the PM write-back without risking real data.

1. R-JM-4.1: WHEN the viewer starts resolution, THE SYSTEM SHALL show pre-drafted `Given / When / Then` examples from fixtures.
2. R-JM-4.2: WHEN the viewer approves the examples, THE SYSTEM SHALL save them to the sandbox record and move the round to `DONE`.
3. R-JM-4.3: WHEN a Judge round reaches `DONE`, THE SYSTEM SHALL show the message "In a real round, this would be saved to the Jira Issue Property" and SHALL NOT write any issue property.

## Requirement 5: One-click reset

**User story:** As a judge, I want to restart the demo, so that I can run it again or show it to someone else.

1. R-JM-5.1: THE SYSTEM SHALL show a "Reset" button on every Judge view.
2. R-JM-5.2: WHEN the viewer clicks Reset, THE SYSTEM SHALL delete only that viewer's `JUDGE` records and recreate a fresh seeded round.
3. R-JM-5.3: WHEN Reset runs, THE SYSTEM SHALL NOT delete or modify any `LIVE` record.

## Requirement 6: Strict isolation

**User story:** As a site admin, I want a guarantee that the demo cannot change real issues, so that I can leave it enabled in production.

1. R-JM-6.1: WHEN a round has `mode === 'JUDGE'`, THE SYSTEM SHALL NOT call any Jira or Confluence write API, including issue properties, comments, fields, and links.
2. R-JM-6.2: THE SYSTEM SHALL route every Jira write through one `jiraWriter` module whose functions throw immediately if the round has `mode === 'JUDGE'`.
3. R-JM-6.3: THE SYSTEM SHALL scope Judge records to the viewer who created them, and `LIVE` queries SHALL exclude all `JUDGE` records.
4. R-JM-6.4: THE SYSTEM SHALL NOT expose Judge rounds, answers, or examples through MCP tools or Rovo actions.
5. R-JM-6.5: WHEN a Judge action is audited, THE SYSTEM SHALL tag the audit record as `sandbox`.
6. R-JM-6.6: THE SYSTEM SHALL use a sandbox issue key (for example `JUDGE-SAMPLE`) and SHALL NOT attach the Judge round to the issue the panel is shown on.

## Requirement 7: Time budget

1. R-JM-7.1: THE SYSTEM SHALL allow a user to complete the full Judge flow (start, answer, reveal, resolve, approve) in under 60 seconds.
2. R-JM-7.2: THE SYSTEM SHALL require no more than 10 clicks to complete the Judge flow using quick-picks.
