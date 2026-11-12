# Tasks: Test Check and Bug Check

> Do not start implementation until the spec set has been reviewed and approved. Depends on specs 1 to 4.

- [ ] 1. Storage
  - [ ] 1.1 Add `test_check`, `reported_test`, `test_match`, and `bug_check` tables with deterministic IDs (R-TB-1.4, R-TB-2.2, R-TB-6.4)

- [ ] 2. Test report intake
  - [ ] 2.1 Implement `testCheckService.createReport` with validation (50 tests, 4,000 characters), `asUser` examples snapshot, and enqueue (R-TB-1.2 to R-TB-1.5)
  - [ ] 2.2 Handle `WAITING_FOR_EXAMPLES` and `releaseWaitingChecks` called from the comparison-engine approval (R-TB-1.6)
  - [ ] 2.3 Keep earlier checks as history (R-TB-1.7)
  - [ ] 2.4 Connect MCP `report_tests` and `get_test_check` to this service (R-TB-1.2, R-TB-3.5)

- [ ] 3. Test matching
  - [ ] 3.1 `testMatcher.v1.js` prompt and `testMatcher.js` task with schema and ID validation (R-TB-2.3, R-TB-2.4, R-TB-2.5)
  - [ ] 3.2 Safe fallback output (R-TB-2.6)
  - [ ] 3.3 `testMatchConsumer` with idempotency and audit, registered in `manifest.yml`, then `forge lint` (R-TB-2.1, R-TB-2.2, R-TB-2.7)
  - [ ] 3.4 Tests: validation, fallback, idempotency (R-TB-2.2, R-TB-2.6)

- [ ] 4. Test check UI
  - [ ] 4.1 `TestCheckForm.jsx` (R-TB-1.1, R-TB-7.1)
  - [ ] 4.2 `TestCheckResult.jsx` with ordering and pending state (R-TB-3.1, R-TB-3.2)
  - [ ] 4.3 `overrideTestLabel` resolver with edit-permission check and audit (R-TB-3.3, R-TB-3.4)

- [ ] 5. Bug detection and linking
  - [ ] 5.1 Confirm the `trigger` module and `avi:jira:created:issue` payload fields in the Forge docs (R-TB-4.1)
  - [ ] 5.2 `bugCreatedTrigger` using only the event payload, with idempotent upsert, registered in the manifest, then `forge lint` (R-TB-4.1, R-TB-4.2, R-TB-7.3)
  - [ ] 5.3 `storySuggester`: Teamwork Graph, then issue links, then component JQL, with a 1.5 second budget (R-TB-4.3, R-TB-4.4)
  - [ ] 5.4 `linkStory` resolver with `asUser` access check and examples snapshot (R-TB-4.5, R-TB-4.6, R-TB-4.7)
  - [ ] 5.5 Manual bug check start on existing Bugs (R-TB-4.8)
  - [ ] 5.6 Test: no `asApp` reads in the trigger, and the trigger is idempotent (R-TB-4.2)

- [ ] 6. Developer reading and comparison
  - [ ] 6.1 `submitReading` resolver: validate, `asUser` QA report snapshot, enqueue (R-TB-5.1, R-TB-5.3, R-TB-5.4)
  - [ ] 6.2 Reading privacy choke point in `bugCheckService.getView` (R-TB-5.2)
  - [ ] 6.3 `bugComparer.v1.js` prompt, task, and fallback (R-TB-6.1, R-TB-6.2, R-TB-6.3)
  - [ ] 6.4 `bugComparisonConsumer` with idempotency, registered in the manifest, then `forge lint` (R-TB-6.4)
  - [ ] 6.5 Verdict override resolver with audit (R-TB-6.6)
  - [ ] 6.6 Confirm there are no automatic Jira writes (R-TB-6.7)
  - [ ] 6.7 Tests: privacy, fallback, idempotency (R-TB-5.2, R-TB-6.3, R-TB-6.4)

- [ ] 7. Bug check UI
  - [ ] 7.1 `BugCheckView.jsx` covering suggestion, reading, verdict, clarify prompt, and override (R-TB-4.5, R-TB-5.1, R-TB-6.5, R-TB-7.1)
  - [ ] 7.2 Route the panel to `BugCheckView` for Bug issues (R-TB-4.8)

- [ ] 8. Isolation and verification
  - [ ] 8.1 Exclude `JUDGE` rounds from both features (R-TB-7.2)
  - [ ] 8.2 Deploy, then reinstall if scopes changed. Test end to end on the dev site: report tests (panel and MCP), see results, create a Bug, link, read, see the verdict (R-TB-1.1, R-TB-3.1, R-TB-6.2)
