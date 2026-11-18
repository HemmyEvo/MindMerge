# Tasks: MCP Tools and Rovo Agent

> Do not start implementation until the spec set has been reviewed and approved. Depends on specs 1 to 3. Tasks 5.x need storage from `test-and-bug-check` task 1.

- [x] 1. Verify Forge module details
  - [x] 1.1 Confirm in the Forge docs: `rovo:mcp` tool references, `action` input types, `rovo:agent` prompt and actions format, and the invocation context field holding the caller account ID (R-MCP-1.3, R-MCP-2.1)

- [ ] 2. Remove the placeholder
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

- [ ] 5. Test tools
  - [~] 5.1 `report_tests`: parse and validate the `tests` JSON (max 50), store, enqueue `test-match`, return `testCheckId` (R-MCP-6.1, R-MCP-6.2, R-MCP-6.3, R-MCP-2.10)
  - [~] 5.2 `get_test_check` returning status and results (R-MCP-6.4)
  - [~] 5.3 View-permission check without invitation requirement (R-MCP-6.5)

- [x] 6. Rovo agent
  - [x] 6.1 Add the `rovo:agent` module, prompt, and the `start-round` and `get-round-result` actions, then run `forge lint` (R-MCP-7.1)
  - [x] 6.2 `start_round` handler via `roundService.startRound` (R-MCP-7.2)
  - [x] 6.3 `get_round_result` handler with reveal-gated detail (R-MCP-7.3, R-MCP-7.4)
  - [x] 6.4 Confirm there is no approval or write path from Rovo (R-MCP-7.6)
  - [x] 6.5 Confirm the issue panel works with the agent module removed (R-MCP-7.5)

- [ ] 7. Verification
  - [x] 7.1 Deploy, connect an MCP client (Kiro) to the dev site, and run: get questions, submit answers, wait for reveal, get examples (R-MCP-3.1, R-MCP-4.1, R-MCP-5.1)
  - [~] 7.2 In Rovo Chat, start a round and read its result (R-MCP-7.2, R-MCP-7.3)
  - [~] 7.3 Check the audit log contains every agent call (R-MCP-2.5)
