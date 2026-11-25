# Implementation Plan: MCP Tools and Rovo Agent

## Overview

> Do not start implementation until the spec set has been reviewed and approved. Depends on specs 1 to 3. Tasks 5.x need storage from `test-and-bug-check` task 1.

## Tasks

- [x] 1. Verify Forge module details
  - [x] 1.1 Confirm in the Forge docs: `rovo:mcp` tool references, `action` input types, `rovo:agent` prompt and actions format, and the invocation context field holding the caller account ID (R-MCP-1.3, R-MCP-2.1)

- [x] 2. Remove the placeholder
  - [x] 2.1 Delete the `symmetry-mcp-tools-logger` action, the `resolver-2` function, and `messageLogger` (R-MCP-1.1)
  - [x] 2.2 Add the five MCP `action` modules with typed inputs and agent-facing descriptions (R-MCP-1.2, R-MCP-1.3)
  - [x] 2.3 Run `forge lint` and fix findings (R-MCP-1.4)

- [x] 3. Shared guard
  - [x] 3.1 Implement `withToolGuard`: context identity, input validation, `asUser` issue view check, structured errors, audit (R-MCP-2.1, R-MCP-2.2, R-MCP-2.3, R-MCP-2.5, R-MCP-2.8, R-MCP-2.9)
  - [x] 3.2 Add `findActiveLiveRound` that excludes `JUDGE` rounds (R-MCP-2.7)
  - [x] 3.3 Unit tests for the guard (R-MCP-2.1, R-MCP-2.5, R-MCP-2.8)

- [x] 4. Round tools
  - [x] 4.1 `get_open_questions` with `AI`-role check (R-MCP-3.1 to R-MCP-3.4, R-MCP-2.4)
  - [x] 4.2 Support `(round_id, account_id, role)` player rows so one account can hold a human and an `AI` role (R-MCP-4.1)
  - [x] 4.3 `submit_answer` via `roundService.submitAnswer` with role `AI`, counts-only response, auto-close (R-MCP-4.1 to R-MCP-4.5)
  - [x] 4.4 `get_agreed_examples` with `asUser` property read and not-DONE warning (R-MCP-5.1 to R-MCP-5.4)
  - [x] 4.5 Blindness tests across all round tools (R-MCP-2.6)

- [x] 5. Test tools
  - Note: this work is shared with `test-and-bug-check` task 2.4 (`.kiro/specs/test-and-bug-check/tasks.md`). Tasks 5.1 to 5.3 here and 2.4 there are the same code, so tick both checklists together. All prerequisites are done: storage (task 1), `testCheckService.createReport` (2.1), release on approval (2.2), the matcher plus `testMatchConsumer` (task 3), and `getResult` and `listHistory` (2.3, in `src/services/testCheckService.js`, tested in `testCheckService.history.test.js`).
  - In `src/symmetry-mcp-tools.js`, `reportTestsHandler` and `getTestCheckHandler` are still `createStubHandler` exports, and `src/mcp/` has no `reportTests.js` or `getTestCheck.js` yet. No manifest change is needed: the `report-tests` and `get-test-check` actions and their `rovo:mcp` tool entries already exist.
  - Follow `src/mcp/getAgreedExamples.js` for the new files (guard wrapping, dependency injection, error mapping). Its test file `getAgreedExamples.test.js` has an "exports ... from the mcp module, not the stub" source check; add the same kind of check for both new tools.
  - [x] 5.1 `report_tests`: create `src/mcp/reportTests.js` and replace the stub export in `src/symmetry-mcp-tools.js` (R-MCP-6.1, R-MCP-6.2, R-MCP-6.3, R-MCP-2.10)
    - Wrap the handler in `withToolGuard`.
    - The `tests` input is a JSON string, because the manifest action input type is string. Add an `allowLong` field option in `src/mcp/schemas.js` so this field accepts up to 60,000 chars while normal fields stay capped at 4,000.
    - Parse the JSON. A parse failure returns `INVALID_INPUT` (reason `INVALID_JSON`). Reject more than 50 tests.
    - Call `testCheckService.createReport` with source `'MCP'`.
    - Return `testCheckId`, `status`, and the warning when the story has no agreed examples.
  - [x] 5.2 `get_test_check`: create `src/mcp/getTestCheck.js` and replace the stub export (R-MCP-6.4)
    - Accept `testCheckId` or `issueKey`; at least one is required, otherwise `INVALID_INPUT`.
    - Make `issueKey` optional in this tool's schema in `src/mcp/schemas.js`. When only `testCheckId` is given, `withToolGuard` has no issue key for its view check, so the tool must load the check and call `assertCanViewIssue` (exported from `withToolGuard.js`) itself, using the check's `issueKey`.
    - Return the same shape as `testCheckService.getResult`: status, labels, `UNMATCHED` tests, and overrides. Status values are `PENDING`, `COMPLETE`, `FAILED`, and `WAITING_FOR_EXAMPLES`. The design extends R-MCP-6.4's `PENDING`/`COMPLETE`/`FAILED` with `WAITING_FOR_EXAMPLES`.
  - [x] 5.3 View-permission check without invitation requirement, plus tests (R-MCP-6.5, R-MCP-2.5)
    - An unknown id and a missing view permission both return `NOT_FOUND`. No round invitation is needed.
    - Add unit tests for `reportTests` and `getTestCheck` using a fake service and a fake Jira client (invalid JSON, over 50 tests, long-field limit, no-examples warning, both lookup modes, NOT_FOUND cases).
    - Cover the cross-issue case: a `testCheckId` that belongs to an issue the caller cannot view returns `NOT_FOUND`, not `FORBIDDEN`.
    - Assert that audit rows are written for both tools, on success and on error (R-MCP-2.5).
    - Update any existing test that asserts the old `NOT_IMPLEMENTED` stub behavior.
  - [x] 5.4 Blindness and Judge isolation tests for the test tools (R-MCP-2.6, R-MCP-2.7)
    - Extend `src/mcp/blindness.test.js` (or add a new test file) to confirm `report_tests` and `get_test_check` responses never contain round answers.
    - Confirm Judge rounds are refused through `createReport`.

- [x] 6. Rovo agent
  - [x] 6.1 Add the `rovo:agent` module, prompt, and the `start-round` and `get-round-result` actions, then run `forge lint` (R-MCP-7.1)
  - [x] 6.2 `start_round` handler via `roundService.startRound` (R-MCP-7.2)
  - [x] 6.3 `get_round_result` handler with reveal-gated detail (R-MCP-7.3, R-MCP-7.4)
  - [x] 6.4 Confirm there is no approval or write path from Rovo (R-MCP-7.6)
  - [x] 6.5 Confirm the issue panel works with the agent module removed (R-MCP-7.5)

- [x] 7. Verification
  - [x] 7.1 Deploy, connect an MCP client (Kiro) to the dev site, and run: get questions, submit answers, wait for reveal, get examples (R-MCP-3.1, R-MCP-4.1, R-MCP-5.1)
  - [x] 7.2 Owner runs: in Rovo Chat, start a round and read its result (R-MCP-7.2, R-MCP-7.3)
  - [x] 7.3 Owner runs: check the audit log contains every agent call (R-MCP-2.5). Once task 5 is done, the log must also include `report_tests` and `get_test_check` calls
  - [x] 7.4 Owner runs: after an admin enables the tools in Connected apps, connect Kiro, call `report_tests` then `get_test_check` on a story with approved examples, and confirm the result (R-MCP-6.1, R-MCP-6.4)

## Notes

- Tasks 7.2, 7.3 and 7.4 are owner-run items. They need a live Jira site, Rovo Chat, an admin enabling the tools in Connected apps, and a connected MCP client (Kiro), so a coding agent cannot complete them.
- Tasks 5.1 to 5.3 share code with `test-and-bug-check` task 2.4. Tick both checklists together.
- Task 7.3 must also cover `report_tests` and `get_test_check` calls once task 5 is done.

## Task Dependency Graph

Order: 1 -> 2 -> 3 -> 4 and 6. Task 5 depends on 3 and on `test-and-bug-check` 2.4 (shared code, tracked in that spec). Task 7 depends on 4, 5 and 6. Tasks that edit `src/symmetry-mcp-tools.js` are kept in different waves.

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2"] },
    { "id": 3, "tasks": ["2.3"] },
    { "id": 4, "tasks": ["3.1"] },
    { "id": 5, "tasks": ["3.2"] },
    { "id": 6, "tasks": ["3.3"] },
    { "id": 7, "tasks": ["4.1", "4.2", "6.1"] },
    { "id": 8, "tasks": ["4.3", "6.2"] },
    { "id": 9, "tasks": ["4.4", "6.3"] },
    { "id": 10, "tasks": ["4.5", "5.1", "6.4"] },
    { "id": 11, "tasks": ["5.2", "6.5"] },
    { "id": 12, "tasks": ["5.3"] },
    { "id": 13, "tasks": ["5.4"] },
    { "id": 14, "tasks": ["7.1", "7.2", "7.3", "7.4"] }
  ]
}
```
