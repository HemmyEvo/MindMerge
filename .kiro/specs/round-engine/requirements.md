# Requirements: Round Engine (Spec 1 of 6)

Foundation for Symmetry for Jira. Provides storage, context gathering, risk checks, round lifecycle resolvers (with server-enforced blindness), and the Jira Issue Panel UI Kit views for starting a round, answering privately, and waiting.

**R-ID convention:** `R-RE-<requirement>.<criterion>`. Other specs use `R-QW`, `R-CE`, `R-MCP`, `R-JM`, `R-TB`.

**Round status lifecycle (shared by all specs):** `DRAFT -> OPEN -> CLOSED -> REVEALED -> RESOLVING -> DONE`.

## Glossary

- **Round:** One alignment session for one Jira story.
- **Player:** An invited participant (`PM`, `DEV`, `QA`, `AI`).
- **Mode:** `LIVE` (real Jira issue) or `JUDGE` (sandbox, never touches real Jira).
- **System:** The Symmetry Forge app.

## Requirement 1: Storage models

**User story:** As a developer, I want durable round data models, so that every later feature reads and writes one consistent store.

1. R-RE-1.1: THE SYSTEM SHALL persist `round`, `question`, `player`, `answer`, and `audit` records in Forge SQL (with `@forge/storage` key-value as the fallback behind the same repository interface).
2. R-RE-1.2: WHEN a round is created, THE SYSTEM SHALL store a `mode` of either `LIVE` or `JUDGE` and a `status` of `DRAFT`.
3. R-RE-1.3: WHEN a record is written, THE SYSTEM SHALL key it by a stable record ID so that retries and async workers can be idempotent.
4. R-RE-1.4: WHEN a round has `mode === 'JUDGE'`, THE SYSTEM SHALL store its records with a sandbox marker so they are never confused with `LIVE` records.
5. R-RE-1.5: WHEN a round status changes, THE SYSTEM SHALL only allow the transitions `DRAFT->OPEN`, `OPEN->CLOSED`, `CLOSED->REVEALED`, `REVEALED->RESOLVING`, `RESOLVING->DONE`, and SHALL reject any other transition.
6. R-RE-1.6: WHEN any state-changing action occurs, THE SYSTEM SHALL append an `audit` record containing the actor account ID, actor type (`HUMAN`, `AI`, `APP`), action, round ID, and timestamp.

## Requirement 2: Context service

**User story:** As a PM, I want story context gathered automatically, so that questions are grounded in real project facts.

1. R-RE-2.1: WHEN a round is started, THE SYSTEM SHALL fetch the Jira story summary, description, and acceptance criteria using `asUser()`.
2. R-RE-2.2: WHEN the story links to Confluence pages, THE SYSTEM SHALL fetch a summary of each linked page using `asUser()`.
3. R-RE-2.3: WHEN Teamwork Graph APIs are available, THE SYSTEM SHALL use them to find up to 10 related past bugs.
4. R-RE-2.4: IF Teamwork Graph APIs are unavailable or fail, THEN THE SYSTEM SHALL fall back to Jira issue links, shared components, and a JQL bug search, and SHALL return at most 10 bugs.
5. R-RE-2.5: WHEN context is gathered, THE SYSTEM SHALL return a single context object where every item carries a `source_ref` (issue key or page ID).
6. R-RE-2.6: IF the user lacks permission to a linked item, THEN THE SYSTEM SHALL omit that item and SHALL NOT fail the round.
7. R-RE-2.7: WHEN `mode === 'JUDGE'`, THE SYSTEM SHALL read context from bundled sample data and SHALL NOT call Jira or Confluence.

## Requirement 3: Risk check

**User story:** As a PM, I want to know if a story is risky before spending team time, so that vague stories get attention first.

1. R-RE-3.1: WHEN a round is started, THE SYSTEM SHALL run deterministic risk rules and store a `risk` result on the round.
2. R-RE-3.2: IF the story text contains vague words (for example "fast", "easy", "appropriate", "etc.", "as needed", "user-friendly"), THEN THE SYSTEM SHALL add a `VAGUE_WORDS` flag listing the matched words.
3. R-RE-3.3: IF the story has no acceptance criteria, THEN THE SYSTEM SHALL add a `MISSING_ACCEPTANCE_CRITERIA` flag.
4. R-RE-3.4: IF past bugs were found for the same component, THEN THE SYSTEM SHALL add a `PAST_BUGS_IN_COMPONENT` flag listing the bug keys.
5. R-RE-3.5: THE SYSTEM SHALL compute the risk level (`LOW`, `MEDIUM`, `HIGH`) without calling any AI model.

## Requirement 4: Round resolvers

**User story:** As a team member, I want fast, safe resolvers, so that the panel stays responsive and answers stay private.

1. R-RE-4.1: WHEN `startRound` is called, THE SYSTEM SHALL create a `DRAFT` round, record the caller as the PM player, save context and risk, and return the round ID in under 2 seconds.
2. R-RE-4.2: WHEN `startRound` is called, THE SYSTEM SHALL enqueue the question-generation job through `@forge/events` and SHALL NOT call any AI model inside the resolver.
3. R-RE-4.3: WHEN `startRound` is called for a story that already has an active round (status not `DONE`), THE SYSTEM SHALL return the existing round instead of creating a duplicate.
4. R-RE-4.4: WHEN the PM invites players, THE SYSTEM SHALL store each invitee account ID with a role of `PM`, `DEV`, `QA`, or `AI`, keyed by `(round, account, role)`, and SHALL reject invitations beyond 5 players per round (the A to E anonymization limit in `comparison-engine`).
5. R-RE-4.5: WHEN `getRoundState` is called, THE SYSTEM SHALL return the round status, questions, the caller's own answers, and per-player submitted/not-submitted flags.
6. R-RE-4.6: WHILE `round.status` is `DRAFT`, `OPEN`, or `CLOSED`, THE SYSTEM SHALL NOT return any other player's answer content from any resolver, and SHALL return other players' answers only once `round.status` has reached `REVEALED` or later.
7. R-RE-4.7: WHEN `submitAnswer` is called by an invited player on an `OPEN` round, THE SYSTEM SHALL save or overwrite that player's answer for that question.
8. R-RE-4.8: IF `submitAnswer` is called by a non-invited user or on a round that is not `OPEN`, THEN THE SYSTEM SHALL reject the call and write an `audit` record.
9. R-RE-4.9: WHEN every invited player has answered every question, THE SYSTEM SHALL close the round automatically.
10. R-RE-4.10: WHEN `closeRound` is called by the PM, or the round timer expires, THE SYSTEM SHALL move the round from `OPEN` to `CLOSED` and enqueue the comparison job.
11. R-RE-4.11: IF `closeRound` is called by a user who is not the PM, THEN THE SYSTEM SHALL reject the call.
12. R-RE-4.12: WHEN a resolver verifies the caller, THE SYSTEM SHALL use the Forge invocation context account ID and SHALL NOT trust an account ID sent in the payload.

## Requirement 5: Issue Panel UI

**User story:** As a team member, I want a native-looking issue panel, so that I can join a round without leaving Jira.

1. R-RE-5.1: THE SYSTEM SHALL build the panel with `@forge/react` UI Kit components only and SHALL call backend code only through `invoke` from `@forge/bridge`.
2. R-RE-5.2: WHEN no round exists for the issue, THE SYSTEM SHALL show the risk summary and a "Start round" button for the PM.
3. R-RE-5.3: WHEN the round is `DRAFT`, THE SYSTEM SHALL show a "Generating questions" state to non-PM users.
4. R-RE-5.4: WHEN the round is `OPEN` and the viewer has not finished, THE SYSTEM SHALL show one private text area per question and a submit button.
5. R-RE-5.5: WHEN the viewer has finished answering, THE SYSTEM SHALL show a waiting view with "X of Y players done" and SHALL NOT show anyone's answer text.
6. R-RE-5.6: WHEN a resolver call fails, THE SYSTEM SHALL show an error message with a retry action and SHALL NOT leave an endless spinner.
7. R-RE-5.7: THE SYSTEM SHALL NOT use raw HTML tags or the non-existent `Table` component (use `DynamicTable`).

## Non-functional

- R-RE-6.1: THE SYSTEM SHALL keep every resolver response under 2 seconds by offloading slow work to `@forge/events`.
- R-RE-6.2: THE SYSTEM SHALL request the minimum Forge scopes needed and SHALL run `forge lint` after each manifest change.

## Requirement 7: Dev-only simulated teammates

**User story:** As a developer testing Symmetry with a single Jira account, I want to add simulated teammates and fill in their answers, so that I can run full multi-player rounds (including auto-close, comparison, and reveal) without other people.

1. R-RE-7.1: THE SYSTEM SHALL enable the simulated-teammates helper only WHEN the Forge environment variable `SYMMETRY_DEV_TOOLS` equals `true` AND the invocation context `environmentType` is not `PRODUCTION`.
2. R-RE-7.2: IF either condition in R-RE-7.1 is not met, or `environmentType` reports `PRODUCTION`, THEN THE SYSTEM SHALL reject every dev-helper resolver with `FORBIDDEN`, and the panel SHALL NOT render any dev-helper control.
3. R-RE-7.3: WHEN the PM of a `LIVE` round in `DRAFT` or `OPEN` status clicks "Add simulated teammates", THE SYSTEM SHALL create simulated players with roles `DEV` and `QA` (and optionally `AI`), each with a synthetic account ID prefixed `sim:` and a `simulated: true` flag.
4. R-RE-7.4: THE SYSTEM SHALL count simulated players toward the 5-player limit in R-RE-4.4, and SHALL NOT add a simulated player for a role that already has one in the round.
5. R-RE-7.5: WHEN the PM clicks "Simulate teammate answers" on an `OPEN` round, THE SYSTEM SHALL write an answer for every simulated player and every question that player has not yet answered, using deterministic persona templates and no AI call.
6. R-RE-7.6: THE SYSTEM SHALL write persona answers that differ by role (for example, `DEV` reads the story literally, `QA` expects strict error handling), so a typical round produces at least one `DIFFERENT` outcome.
7. R-RE-7.7: WHILE the dev helper is enabled, THE SYSTEM SHALL let the PM pick "Answer as: <simulated player>" and type a custom answer for that player, to script specific agreements or disagreements.
8. R-RE-7.8: WHEN the helper writes an answer, THE SYSTEM SHALL save it through the same `submitAnswer` service path as real players, so auto-close (R-RE-4.9) and the comparison job (R-RE-4.10) behave exactly as in a real round.
9. R-RE-7.9: WHEN the helper writes answers, THE SYSTEM SHALL return only `{ written, remainingPlayers }` counts, and SHALL apply the normal blindness rule (R-RE-4.6) to simulated answers.
10. R-RE-7.10: WHEN the helper acts, THE SYSTEM SHALL write an audit record with actor type `APP`, the PM's account ID as the requester, and `detail.simulated = true`.
11. R-RE-7.11: WHEN a round has `mode === 'JUDGE'`, THE SYSTEM SHALL reject the helper; Judge Mode has its own scripted teammates.
12. R-RE-7.12: WHEN a round includes simulated players, THE SYSTEM SHALL label them "(simulated)" in the waiting and reveal views and in any revealed MCP or Rovo result, and SHALL NOT expose the helper itself through MCP tools or Rovo actions.
13. R-RE-7.13: WHEN the PM approves examples on a round that includes simulated players, THE SYSTEM SHALL show a warning that the round used simulated answers before the Jira write-back.
