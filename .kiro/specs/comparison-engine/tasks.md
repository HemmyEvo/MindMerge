# Tasks: Comparison Engine

> Do not start implementation until the spec set has been reviewed and approved. Depends on `round-engine` and `question-writer`.

- [x] 1. Storage
  - [x] 1.1 Add `comparison`, `decision`, and `example` tables and repository methods with deterministic IDs (R-CE-1.3)
  - [x] 1.2 Enforce a maximum of 5 players per round in invitations (R-CE-1.12)

- [x] 2. Anonymizer
  - [x] 2.1 Implement `anonymizer.js`: strip identity, shuffle, label A-E, server-side mapping (R-CE-1.4, R-CE-1.5)
  - [x] 2.2 Tests: no identity in payload, mapping round-trip (R-CE-1.4, R-CE-1.5)

- [x] 3. Comparison worker
  - [x] 3.1 Create `answerComparison.v1.js` prompt and `answerComparison.js` task with schema and label validation (R-CE-1.6, R-CE-1.7, R-CE-1.9)
  - [x] 3.2 Implement `answerComparisonConsumer` with `CLOSED` guard and per-question skip (R-CE-1.1, R-CE-1.2, R-CE-1.3)
  - [x] 3.3 Fallbacks for invalid output and fewer than two answers (R-CE-1.8, R-CE-1.10)
  - [x] 3.4 Transition to `REVEALED` with audit (R-CE-1.11)
  - [x] 3.5 Register the consumer in `manifest.yml` and run `forge lint` (R-CE-1.1)
  - [x] 3.6 Tests: idempotency, label validation, fallbacks, prompt-injection fixture inside an answer (R-CE-1.2, R-CE-1.8, R-CE-1.9)

- [x] 4. Reveal and overrides
  - [x] 4.1 Extend `redactRoundForViewer` to include comparisons only when revealed (R-CE-2.1)
  - [x] 4.2 Reveal view model: map labels to names and roles, order by verdict, summary counts (R-CE-2.3, R-CE-2.4, R-CE-2.5)
  - [x] 4.3 Implement `overrideVerdict` resolver with role rules and audit (R-CE-3.1 to R-CE-3.5)
  - [x] 4.4 `RevealView.jsx` (R-CE-2.2, R-CE-2.6, R-CE-3.3)
  - [x] 4.5 Tests: blindness before reveal, override permissions (R-CE-2.1, R-CE-3.5)
  - [x] 4.6 Confirm in the Forge docs the `jira:projectPage` properties and how a UI Kit project page receives a link parameter; record the finding in design.md (R-CE-2.7, R-CE-2.8)
  - [x] 4.7 Add the `jira:projectPage` module and `reveal-page` resource to `manifest.yml`, then run `forge lint` (R-CE-2.7)
  - [x] 4.8 `revealPage.jsx` entry reusing `RevealView`, `ResolutionView`, and `AgreedExamplesView` with a wide layout; read `?issue=` from the extension `location` (or `view.createHistory()`), fall back to a list of the project's visible rounds, and look up rounds through the existing resolvers (R-CE-2.7, R-CE-2.9)
  - [x] 4.9 "Open full view" link in the issue panel (`router.open({ target: 'module', moduleKey, projectKey, path: '/?issue=KEY' })`) for `REVEALED`, `RESOLVING`, and `DONE` rounds (R-CE-2.8, R-CE-2.10)
  - [x] 4.10 Tests: the page refuses uninvited users, returns no answers before `REVEALED`, and grants nothing from a payload issue key or round id (R-CE-2.9)

- [x] 5. Resolution
  - [x] 5.1 `startResolution` resolver `REVEALED -> RESOLVING` (R-CE-4.1, R-CE-4.7)
  - [x] 5.2 `saveDecisions` resolver enqueuing `example-drafting` (R-CE-4.2, R-CE-4.3)
  - [x] 5.3 `exampleDrafter.v1.js` prompt, task, and template fallback (R-CE-4.4, R-CE-4.5)
  - [x] 5.4 `exampleDraftingConsumer` with idempotency and manifest registration, then `forge lint` (R-CE-4.3, R-CE-4.4)
  - [x] 5.5 Example edit, add, and delete resolvers (R-CE-4.6, R-CE-4.7)
  - [x] 5.6 `ResolutionView.jsx` (R-CE-4.2, R-CE-4.6)

- [x] 6. Approval and write-back
  - [x] 6.1 Implement `jiraWriter.writeAgreedExamples` with `assertNotJudge` and permission check (R-CE-5.1, R-CE-5.7, R-CE-5.8)
  - [x] 6.2 `approveExamples` resolver: build versioned property with `supersedes`, size check, write, `RESOLVING -> DONE`, audit with approver (R-CE-5.2 to R-CE-5.6)
  - [x] 6.3 Add the `write:jira-work` scope (needed for issue properties) and run `forge lint` (R-CE-5.1)
  - [x] 6.4 Approval confirmation `Modal` and error retry state (R-CE-5.5)
  - [x] 6.5 Tests: JUDGE block, PM-only, approver logged, failure keeps `RESOLVING` (R-CE-5.2, R-CE-5.5, R-CE-5.7)

- [x] 7. Read-only summary
  - [x] 7.1 `getAgreedExamples` resolver reading the issue property with `asUser()` (R-CE-6.2)
  - [x] 7.2 `AgreedExamplesView.jsx` with `DynamicTable` (R-CE-6.1)
  - [x] 7.3 Confirm no code path edits the issue description (R-CE-6.3)

- [x] 8. Verification
  - [x] 8.1 Deploy, then redeploy and reinstall for the new scope; run a full round through `DONE` and inspect the property via REST (R-CE-5.1, R-CE-5.3)
  - [x] 8.2 Let the PM retry a stuck comparison: a PM-only `retryComparison` resolver that re-enqueues `answer-comparison` for a `CLOSED` round with missing results, plus a "Retry comparison" button on the waiting screen (found in 8.1: rounds closed before the worker was deployed never leave `CLOSED`) (R-CE-1.1, R-CE-1.2)
  - [x] 8.3 Write `COMPARISON-ENGINE-TESTING.md` with the manual end-to-end checklist, the REST property check, the logs to look for, and troubleshooting (R-CE-5.1, R-CE-5.3)
