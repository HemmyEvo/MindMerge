# Requirements: Test Check and Bug Check (Spec 6 of 6)

The "right way" half of Symmetry. **Test Check** matches reported tests against the story's agreed examples. **Bug Check** compares a developer's private reading of a new bug against QA's report and the agreed examples before work starts.

**R-ID convention:** `R-TB-<requirement>.<criterion>`.

**Depends on:** `round-engine` (storage, audit, context service), `question-writer` (AI Gateway), `comparison-engine` (agreed examples issue property), `mcp-tools` (`report_tests`, `get_test_check` adapters; `mcp-tools` tasks 5.1 to 5.3 are implemented by this spec's task 2.4).

**Approved by the owner (decision 10).** The specs it depends on are implemented, except `mcp-tools` tasks 5.1 to 5.3.

## Requirement 1: Test report intake

**User story:** As a QA engineer or AI agent, I want to report my tests, so that Symmetry can check them against the agreement.

1. R-TB-1.1: WHEN a story has approved examples, THE SYSTEM SHALL show a "Test check" form in the issue panel where QA can add tests with `name`, `description`, optional `steps`, and optional `expected` result.
2. R-TB-1.2: THE SYSTEM SHALL accept the same test structure from the panel form and from the MCP `report_tests` tool, and SHALL store both through one `testCheckService`.
3. R-TB-1.3: THE SYSTEM SHALL accept at most 50 tests per report and at most 4,000 characters per text field.
4. R-TB-1.4: WHEN a report is submitted, THE SYSTEM SHALL store it with the reporter's account ID, source (`PANEL` or `MCP`), and the `roundId` of the examples it will be matched against.
5. R-TB-1.5: WHEN a report is stored, THE SYSTEM SHALL enqueue a `test-match` job through `@forge/events` and return within 2 seconds with status `PENDING`.
6. R-TB-1.6: IF no approved examples exist, THEN THE SYSTEM SHALL store the report with status `WAITING_FOR_EXAMPLES` and SHALL enqueue matching when examples are approved.
7. R-TB-1.7: WHEN `report_tests` is called again for the same issue, THE SYSTEM SHALL create a new test check and keep earlier checks as history.
8. R-TB-1.8: THE SYSTEM SHALL accept at most 60,000 characters of test text in total per report, so one report fits in one storage record and one AI prompt. The MCP `tests` JSON string is allowed up to the same 60,000 characters (an explicit exception to the 4,000 character input limit in R-MCP-2.9, which still applies to each text field inside the parsed tests).

## Requirement 2: Test matching

**User story:** As a team, we want each agreed example checked against the tests, so that gaps and contradictions show up before release.

1. R-TB-2.1: WHEN the `test-match` worker runs, THE SYSTEM SHALL load the report and the agreed examples snapshot from the issue property stored at report time.
2. R-TB-2.2: WHEN a test check is already `COMPLETE`, THE SYSTEM SHALL skip the job (idempotent).
3. R-TB-2.3: THE SYSTEM SHALL send examples and tests through the AI Gateway as untrusted data and SHALL require strict JSON output.
4. R-TB-2.4: WHEN matching completes, THE SYSTEM SHALL label each agreed example `COVERED` (a test checks the same outcome), `MISSING` (no test checks it), or `CONTRADICTS` (a test expects a different outcome), and SHALL label each test that matches no example `UNMATCHED`.
5. R-TB-2.5: WHEN an example is labelled `COVERED` or `CONTRADICTS`, THE SYSTEM SHALL list the matching test IDs and a one-line reason.
6. R-TB-2.6: IF the response references unknown example or test IDs, or fails validation after one retry, THEN THE SYSTEM SHALL mark every example `MISSING` with the reason "not matched: automatic check unavailable" and every test `UNMATCHED`, and set the check status to `COMPLETE` with `fallback: true`.
7. R-TB-2.7: WHEN matching finishes, THE SYSTEM SHALL write an audit record with actor type `APP`.

## Requirement 3: Test check results and override

**User story:** As a QA engineer, I want to see and correct the result, so that a wrong match doesn't hide a real gap.

1. R-TB-3.1: WHEN a test check is `COMPLETE`, THE SYSTEM SHALL show each example with its label, reason, and matched tests, followed by the `UNMATCHED` tests.
2. R-TB-3.2: THE SYSTEM SHALL show `CONTRADICTS` first, then `MISSING`, then `COVERED`.
3. R-TB-3.3: THE SYSTEM SHALL let any user who can edit the issue override a label, and SHALL keep the AI label, the new label, and the overriding account ID.
4. R-TB-3.4: WHEN a label is overridden, THE SYSTEM SHALL write an audit record.
5. R-TB-3.5: THE SYSTEM SHALL return the same results, including overrides, from the panel and from MCP `get_test_check`.

## Requirement 4: Bug detection and story link

**User story:** As a developer, I want new bugs tied to the story they affect, so that the bug is judged against what we agreed.

1. R-TB-4.1: WHEN a Jira issue of type Bug is created, THE SYSTEM SHALL receive it through a Forge product event trigger and store a `bugCheck` record with status `NEW`.
2. R-TB-4.2: WHEN the trigger runs, THE SYSTEM SHALL use only the event payload, and SHALL NOT read Jira or Confluence content with `asApp()`.
3. R-TB-4.3: WHEN a user opens the bug's issue panel, THE SYSTEM SHALL suggest the related story using Teamwork Graph, read with `asUser()`.
4. R-TB-4.4: IF Teamwork Graph is unavailable, THEN THE SYSTEM SHALL suggest stories from the bug's issue links, then from stories in the same component with approved examples found by JQL, up to 5 suggestions.
5. R-TB-4.5: THE SYSTEM SHALL let the user confirm a suggestion or link a story manually by issue key.
6. R-TB-4.6: WHEN a story is linked, THE SYSTEM SHALL check that the user can view it, and SHALL store the story key and a snapshot of its agreed examples on the bug check.
7. R-TB-4.7: IF the linked story has no approved examples, THEN THE SYSTEM SHALL continue the bug check without examples and show a notice.
8. R-TB-4.8: THE SYSTEM SHALL also allow starting a bug check manually from the panel on any existing Bug issue.

## Requirement 5: Private developer reading

**User story:** As a developer, I want to write down my own reading of the bug before seeing anyone's interpretation, so that misunderstandings show up before I start work.

1. R-TB-5.1: WHEN a story is linked, THE SYSTEM SHALL ask the assigned developer (or any developer who opens the panel) for their reading of what is broken and what the correct behaviour should be.
2. R-TB-5.2: WHILE the comparison is not `COMPLETE`, THE SYSTEM SHALL NOT show the developer's reading to any other user.
3. R-TB-5.3: WHEN the developer submits their reading, THE SYSTEM SHALL snapshot the bug summary, description, and steps (read with `asUser()`) as the QA report, and enqueue a `bug-comparison` job.
4. R-TB-5.4: THE SYSTEM SHALL limit the reading to 4,000 characters and SHALL record the developer's account ID.

## Requirement 6: Bug comparison

**User story:** As a team, we want to know if the developer and QA read the bug the same way, so that we avoid fixing the wrong thing.

1. R-TB-6.1: WHEN the `bug-comparison` worker runs, THE SYSTEM SHALL compare the developer's reading, the QA report snapshot, and the agreed examples snapshot through the AI Gateway, with all three passed as untrusted data.
2. R-TB-6.2: WHEN the comparison completes, THE SYSTEM SHALL record a verdict of `SAME`, `DIFFERENT`, or `UNCLEAR`, a one-line reason, and the agreed example IDs it relied on.
3. R-TB-6.3: IF the response fails validation after one retry, THEN THE SYSTEM SHALL record `UNCLEAR` with the reason "Automatic comparison unavailable".
4. R-TB-6.4: WHEN the bug check is already `COMPLETE`, THE SYSTEM SHALL skip the job (idempotent).
5. R-TB-6.5: WHEN the verdict is `DIFFERENT` or `UNCLEAR`, THE SYSTEM SHALL show a prompt to clarify with QA before starting work, with the reading and QA report side by side.
6. R-TB-6.6: THE SYSTEM SHALL let the developer or QA override the verdict, and SHALL keep the AI verdict and the overriding account ID in the audit log.
7. R-TB-6.7: THE SYSTEM SHALL NOT write comments, fields, or links to the bug or story automatically.

## Requirement 7: Shared constraints

1. R-TB-7.1: THE SYSTEM SHALL build all test check and bug check screens with `@forge/react` UI Kit components only.
2. R-TB-7.2: THE SYSTEM SHALL keep test check and bug check records out of `JUDGE` mode and SHALL NOT run them on sandbox rounds.
3. R-TB-7.3: WHEN the product event trigger is added, THE SYSTEM SHALL pass `forge lint` and use the minimum scopes needed.
