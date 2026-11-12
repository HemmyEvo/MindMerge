# Requirements: MCP Tools and Rovo Agent (Spec 4 of 6)

Replaces the placeholder "Log a message" MCP action with five production MCP tools for external AI coding agents (Kiro, Claude Code, and others), and adds a Rovo agent with `start_round` and `get_round_result` actions. Every tool reuses the same service layer as the issue panel, so permissions, blindness, and audit rules are identical for humans and agents.

**R-ID convention:** `R-MCP-<requirement>.<criterion>`.

**Depends on:** `round-engine`, `question-writer`, `comparison-engine`. `report_tests` and `get_test_check` share storage and workers with `test-and-bug-check`, which owns the matching logic.

## Requirement 1: Replace the placeholder

**User story:** As a maintainer, I want the scaffold placeholder removed, so that only production tools are exposed.

1. R-MCP-1.1: THE SYSTEM SHALL remove the `symmetry-mcp-tools-logger` action and the `messageLogger` handler from `manifest.yml` and `src/symmetry-mcp-tools.js`.
2. R-MCP-1.2: THE SYSTEM SHALL list exactly these tools in the `rovo:mcp` module: `get_open_questions`, `submit_answer`, `get_agreed_examples`, `report_tests`, `get_test_check`.
3. R-MCP-1.3: THE SYSTEM SHALL define each tool as an `action` module with typed `inputs` and a description that tells an AI agent when to use it.
4. R-MCP-1.4: WHEN `manifest.yml` changes, THE SYSTEM SHALL pass `forge lint` before deployment.

## Requirement 2: Shared security for every MCP and Rovo call

**User story:** As a site admin, I want AI agents held to the same rules as people, so that adding agents does not weaken privacy.

1. R-MCP-2.1: WHEN any tool runs, THE SYSTEM SHALL identify the caller from the Forge invocation context account ID and SHALL NOT accept an account ID from tool inputs.
2. R-MCP-2.2: WHEN any tool reads Jira data, THE SYSTEM SHALL use `asUser()` so the agent only sees what its user can see.
3. R-MCP-2.3: IF the caller cannot view the Jira issue, THEN THE SYSTEM SHALL return a `FORBIDDEN` error and SHALL NOT reveal whether a round exists.
4. R-MCP-2.4: WHEN a tool acts on a round, THE SYSTEM SHALL apply the same invitation checks as the issue panel resolvers.
5. R-MCP-2.5: WHEN any tool or Rovo action is called, THE SYSTEM SHALL write an audit record with the caller account ID, actor type `AI`, tool name, issue key, round ID, and outcome (`OK` or error code).
6. R-MCP-2.6: THE SYSTEM SHALL NOT return any other player's answer from any tool or Rovo action while the round status is `DRAFT`, `OPEN`, or `CLOSED`.
7. R-MCP-2.7: THE SYSTEM SHALL NOT expose rounds with `mode === 'JUDGE'` through any tool or Rovo action.
8. R-MCP-2.8: WHEN a tool fails, THE SYSTEM SHALL return a structured error `{ error: { code, message } }` with codes `FORBIDDEN`, `NOT_FOUND`, `INVALID_STATE`, or `INVALID_INPUT`, and SHALL NOT return stack traces.
9. R-MCP-2.9: WHEN a tool receives text inputs, THE SYSTEM SHALL validate types and lengths (maximum 4,000 characters per text field) before processing.
10. R-MCP-2.10: THE SYSTEM SHALL respond to every tool call in under 2 seconds and SHALL enqueue any AI work through `@forge/events`.

## Requirement 3: `get_open_questions`

**User story:** As an AI coding agent, I want to fetch the questions I've been invited to answer, so that I can take part in the blind round.

1. R-MCP-3.1: WHEN `get_open_questions` is called with an `issueKey`, THE SYSTEM SHALL return the active round ID, status, timer end, and the questions with IDs, text, `why_asked`, and `source_refs`.
2. R-MCP-3.2: WHEN the round is `OPEN`, THE SYSTEM SHALL include the caller's own existing answers, if any.
3. R-MCP-3.3: IF the caller is not invited as a player with role `AI`, THEN THE SYSTEM SHALL return `FORBIDDEN`.
4. R-MCP-3.4: IF no round is `OPEN` for the issue, THEN THE SYSTEM SHALL return an empty question list and the current status.

## Requirement 4: `submit_answer`

**User story:** As an AI coding agent, I want to submit my reading of each scenario, so that my assumptions are checked against the team's.

1. R-MCP-4.1: WHEN `submit_answer` is called with `issueKey`, `questionId`, and `answer`, THE SYSTEM SHALL save the answer through the same service used by the panel and record the player role as `AI`.
2. R-MCP-4.2: IF the round is not `OPEN`, THEN THE SYSTEM SHALL return `INVALID_STATE`.
3. R-MCP-4.3: IF the caller is not invited with role `AI`, THEN THE SYSTEM SHALL return `FORBIDDEN`.
4. R-MCP-4.4: WHEN the answer is saved, THE SYSTEM SHALL return `{ saved: true, remainingQuestions }` and SHALL NOT include any other player's answer or progress detail beyond counts.
5. R-MCP-4.5: WHEN this submission completes every invited player's answers, THE SYSTEM SHALL trigger the same automatic close as the panel.

## Requirement 5: `get_agreed_examples`

**User story:** As an AI coding agent, I want the approved examples before I write code, so that I build what the team agreed.

1. R-MCP-5.1: WHEN `get_agreed_examples` is called with an `issueKey`, THE SYSTEM SHALL read the `symmetry.agreedExamples` Jira Issue Property using `asUser()` and return the examples, `approvedBy`, `approvedAt`, and `roundId`.
2. R-MCP-5.2: IF the latest round for the issue is not `DONE`, THEN THE SYSTEM SHALL include `warning: "Round is not DONE. Examples may be missing or out of date."` and the current round status.
3. R-MCP-5.3: IF no approved examples exist, THEN THE SYSTEM SHALL return an empty list with a warning that the story has not been aligned yet.
4. R-MCP-5.4: THE SYSTEM SHALL return the examples exactly as stored, in the versioned schema, without AI rewriting.

## Requirement 6: `report_tests` and `get_test_check`

**User story:** As an AI coding agent, I want to report my tests and see whether they cover the agreement, so that I can close gaps before review.

1. R-MCP-6.1: WHEN `report_tests` is called with an `issueKey` and a list of tests (`name`, `description`, optional `steps`, optional `expected`), THE SYSTEM SHALL store the report and enqueue a test-match job, then return a `testCheckId` with status `PENDING`.
2. R-MCP-6.2: THE SYSTEM SHALL accept at most 50 tests per call.
3. R-MCP-6.3: IF the issue has no approved examples, THEN THE SYSTEM SHALL store the report and return a warning that matching will wait until examples are approved.
4. R-MCP-6.4: WHEN `get_test_check` is called with a `testCheckId` or `issueKey`, THE SYSTEM SHALL return the status (`PENDING`, `COMPLETE`, `FAILED`) and, when complete, each example's `COVERED`, `MISSING`, or `CONTRADICTS` result and each unmatched test flagged `UNMATCHED`, with reasons and any human overrides.
5. R-MCP-6.5: THE SYSTEM SHALL require the caller to be able to view the issue, and SHALL NOT require round invitation for `report_tests` and `get_test_check`.

## Requirement 7: Rovo agent

**User story:** As a Rovo Chat user, I want to start a round and see results from chat, so that I don't have to open the issue panel.

1. R-MCP-7.1: THE SYSTEM SHALL define a `rovo:agent` module named "Symmetry" with the actions `start_round` and `get_round_result`.
2. R-MCP-7.2: WHEN `start_round` is called with an `issueKey`, THE SYSTEM SHALL call the same `startRound` service as the panel, making the caller the PM, and return the round ID, status, risk summary, and a link to the issue.
3. R-MCP-7.3: WHEN `get_round_result` is called with an `issueKey`, THE SYSTEM SHALL return the round status and, only if the status is `REVEALED`, `RESOLVING`, or `DONE`, the per-question verdicts, reasons, and agreed examples.
4. R-MCP-7.4: WHILE the round is not yet revealed, THE SYSTEM SHALL return only status and "X of Y players done" from `get_round_result`.
5. R-MCP-7.5: THE SYSTEM SHALL keep the Jira issue panel fully functional without the Rovo agent.
6. R-MCP-7.6: THE SYSTEM SHALL NOT let the Rovo agent approve examples or write to Jira; approval stays in the issue panel.
