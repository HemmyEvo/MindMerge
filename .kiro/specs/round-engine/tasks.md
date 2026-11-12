# Tasks: Round Engine

> Do not start implementation until the spec set has been reviewed and approved.

- [x] 0. Dev seed data
  - [x] 0.1 Add `scripts/seed-jira.js` to seed 2 payment/wallet bugs and 2 ambiguous stories into `KAN`, with `Relates` links, an idempotent label check and `--dry-run` (supports R-RE-2.3, R-RE-2.4, R-RE-3.2, R-RE-3.3, R-RE-3.4)
  - [x] 0.2 Run it against your dev site: `node scripts/seed-jira.js --dry-run`, then without the flag

- [x] 1. Storage foundation
  - [x] 1.1 Create `src/storage/stateMachine.js` with allowed transitions and `assertTransition` (R-RE-1.5)
  - [x] 1.2 Create `src/storage/repository.js` interface and factory (R-RE-1.1, R-RE-1.3)
  - [x] 1.3 Implement `sqlRepository.js` with migrations for the 5 tables, `mode` column and sandbox marker (R-RE-1.1, R-RE-1.2, R-RE-1.4)
  - [x] 1.4 Implement `kvsRepository.js` fallback behind the same interface (R-RE-1.1)
  - [x] 1.5 Implement `src/services/audit.js` and call it from every state change (R-RE-1.6)
  - [x] 1.6 Unit tests for the state machine and idempotent upserts (R-RE-1.3, R-RE-1.5)

- [x] 2. Context service
  - [x] 2.1 Fetch the Jira story with `asUser()` (R-RE-2.1)
  - [x] 2.2 Fetch linked Confluence page summaries with `asUser()` (R-RE-2.2, R-RE-2.6)
  - [x] 2.3 Teamwork Graph related-bugs lookup, max 10 (R-RE-2.3)
  - [x] 2.4 Fallback to issue links, component, and JQL bug search (R-RE-2.4)
  - [x] 2.5 Build the context object with `source_ref` on every item and a `warnings` list (R-RE-2.5)
  - [x] 2.6 Add the JUDGE-mode hook point returning sample context (R-RE-2.7)

- [x] 3. Risk check
  - [x] 3.1 Implement `riskService.computeRisk` with the three flags and level (R-RE-3.1 to R-RE-3.5)
  - [x] 3.2 Unit tests for each flag and level thresholds (R-RE-3.2, R-RE-3.3, R-RE-3.4)

- [x] 4. Privacy and services
  - [x] 4.1 Implement `privacy.redactRoundForViewer` (R-RE-4.6)
  - [x] 4.2 Test: no foreign answer text in any non-revealed output (R-RE-4.6)
  - [x] 4.3 Implement `roundService.startRound` with duplicate-round reuse and producer enqueue (R-RE-4.1, R-RE-4.2, R-RE-4.3)
  - [x] 4.4 Implement invitations with roles (R-RE-4.4)
  - [x] 4.5 Implement `getRoundState` including lazy timer close (R-RE-4.5, R-RE-4.9)
  - [x] 4.6 Implement `submitAnswer` with invitation and status checks plus audit on rejection (R-RE-4.7, R-RE-4.8)
  - [x] 4.7 Implement `closeRound` (PM only) and enqueue comparison job (R-RE-4.10, R-RE-4.11)
  - [x] 4.8 Use `req.context.accountId` for identity everywhere (R-RE-4.12)
  - [x] 4.9 Authorisation matrix tests (R-RE-4.8, R-RE-4.11)

- [x] 5. Resolvers and manifest
  - [x] 5.1 Wire `startRound`, `getRoundState`, `submitAnswer`, `closeRound` in `src/resolvers/index.js` (R-RE-4.1 to R-RE-4.11, R-RE-6.1)
  - [x] 5.2 Update `manifest.yml`: sql/storage, queue consumer stub, minimal scopes (R-RE-6.2)
  - [x] 5.3 Run `forge lint` and fix findings (R-RE-6.2)

- [x] 6. Issue panel UI
  - [x] 6.1 `index.jsx` state router calling `getRoundState` (R-RE-5.1)
  - [x] 6.2 `StartRound` and `RiskSummary` views (R-RE-5.2)
  - [x] 6.3 Draft "generating" state (R-RE-5.3)
  - [x] 6.4 `AnswerForm` view with private text areas (R-RE-5.4)
  - [x] 6.5 `WaitingView` with progress and no answer text (R-RE-5.5)
  - [x] 6.6 Error and retry handling (R-RE-5.6)
  - [x] 6.7 Audit the UI for raw HTML tags and `Table` (R-RE-5.7)

- [x] 7. Dev-only simulated teammates
  - [x] 7.1 Implement `src/dev/devGate.js` (`SYMMETRY_DEV_TOOLS` plus `environmentType`, fails closed) and tests for every combination (R-RE-7.1, R-RE-7.2)
  - [x] 7.2 Add a `simulated` flag to `player` and support `sim:<role>` players within the 5-player cap (R-RE-7.3, R-RE-7.4)
  - [x] 7.3 Implement `personaTemplates.js` with deterministic, role-divergent answers (R-RE-7.5, R-RE-7.6)
  - [x] 7.4 Implement `devAddSimulatedPlayers`, `devSimulateAnswers`, and `devAnswerAs` resolvers. PM only, `LIVE` only, writes through `submitAnswer`, counts-only responses, audit `simulated: true` (R-RE-7.3, R-RE-7.5, R-RE-7.7 to R-RE-7.11)
  - [x] 7.5 Return `devTools` from `getRoundState`, and add `DevToolsPanel.jsx` plus "(simulated)" labels (R-RE-7.2, R-RE-7.12)
  - [x] 7.6 Static test: MCP and Rovo adapters never import `src/dev/` (R-RE-7.12)
  - [x] 7.7 Make the JQL fallback and `PAST_BUGS_IN_COMPONENT` match on shared labels when there are no components, so the seeded `KAN` data is detected (R-RE-2.4, R-RE-3.4)

- [ ] 8. Verification
  - [~] 8.1 Set `forge variables set --environment development SYMMETRY_DEV_TOOLS true`, deploy to development, and run a full round on a seeded story with your single account plus simulated DEV and QA, through auto-close (R-RE-4.5, R-RE-4.6, R-RE-4.9, R-RE-5.4, R-RE-5.5, R-RE-7.8)
  - [~] 8.2 Confirm the dev tools are hidden and rejected when the variable is unset (R-RE-7.2)
