# Implementation Plan: Global Page Improvements

## Overview

The plan builds the server pieces first (time limit, check issue key, story search, round summary, MCP connection record), then the image script, then the pure Global_Page libraries, then the screens, then compliance checks and the final owner checkpoint. All code is JavaScript (ES modules, plus one CommonJS script), following the existing repo conventions and verbose comments for intermediate developers.

Workspace notes that apply to every task:

- `npx` is blocked by the PowerShell execution policy. Run jest with `npx.cmd jest <file>` or `node node_modules/jest/bin/jest.js <file>`. Run one-off package binaries with `npx.cmd`.
- The `test-and-bug-check`, `judge-mode`, `mcp-tools`, `round-engine` and `global-page-ui` specs have work in the same codebase. Do not reimplement their resolvers or services. Tasks 3.2, 16.1, 16.2 and 16.3 only call the existing resolvers `reportTests`, `getTestCheck`, `listTestChecks`, `overrideTestLabel`, `suggestStories`, `linkStory`, `startBugCheck`, `submitReading`, `getBugCheck`, `overrideBugVerdict`, `startJudgeRound`, `getJudgeRoundState`, `submitJudgeAnswers` and `resetJudgeRound`. Before editing, read the current files and keep any in-progress changes from those specs intact.
- Property tests use `fast-check` with at least 100 runs. Each property sits in its own `*.property.test.js` file next to the code it tests, with a header comment `// Feature: global-page-improvements, Property N: <title>`.
- Do not modify `requirements.md`, `design.md` or `.config.kiro`.

## Tasks

- [x] 1. Project setup
  - [x] 1.1 Add `fast-check` and the image script commands
    - Run `npm install --save-dev fast-check` and keep `package-lock.json` in sync
    - Add the npm scripts `guide:images` (`node scripts/generate-kiro-guide-images.js`) and `guide:images:check` (same with `--check`) to the root `package.json`
    - Check the jest `testMatch` or `roots` setting. Make sure `scripts/**/*.test.js` and `*.property.test.js` files are picked up, and change the jest config only if they are not
    - _Requirements: 10.21, 14.10_

- [x] 2. Custom time limit (server, helpers, approval screen)
  - [x] 2.1 Widen the time limit on the server
    - In `src/services/questionService.js` add `MIN_TIME_LIMIT_MINUTES` (5), `MAX_TIME_LIMIT_MINUTES` (43200) and the pure `isValidTimeLimitMinutes(v)`. Keep `DEFAULT_TIME_LIMIT_MINUTES` at 1440 and update the comment of `TIME_LIMIT_OPTIONS_MINUTES` to "quick choices"
    - Change `approveQuestions` to use `isValidTimeLimitMinutes` with the reason "The time limit must be a whole number of minutes from 5 to 43200 (30 days)." Keep the INVALID_INPUT flow, the rejection audit and the DRAFT status. Keep the default of 1440 when no value is sent
    - Mirror the new constants in `src/frontend/constants.js`
    - Update the existing `questionService.test.js` cases for the new message and range, and add example cases for 15, 60 and 1440
    - _Requirements: 7.4, 7.5, 7.7, 7.8, 7.9, 7.10, 7.11_
  - [x] 2.2 Add the entry helpers and the parity test
    - In `src/frontend/playerInviteHelpers.js` add `toMinutes`, `timeLimitFromEntry` and `describeDuration`
    - Re-export the new constants and helpers from `static/symmetry-app/src/shared/helpers.js`
    - Extend `playerInviteHelpers.test.js` so the server and frontend min, max and default values must be equal, and add example cases for the three helpers
    - _Requirements: 7.1, 7.3, 7.6, 7.11_
  - [x] 2.3 Update the approval screen
    - In `static/symmetry-app/src/components/ApprovePanel.jsx` add a number field, a unit select (minutes, hours, days) and the quick buttons 15 minutes, 1 hour and 24 hours, with 24 hours as the default
    - Show `Players will have <describeDuration>` and the allowed range as the field hint. Disable the approve button when `timeLimitFromEntry` is not ok
    - Send the resulting minutes in `approveQuestions`. Leave the issue panel `PlayerInvite.jsx` unchanged
    - _Requirements: 7.1, 7.2, 7.3, 7.6, 7.10_
  - [ ]* 2.4 Write property test for time limit validity
    - **Property 1: Time limit validity**
    - File: `src/services/questionService.timeLimit.property.test.js`
    - **Validates: Requirements 7.4, 7.8, 7.10**
  - [ ]* 2.5 Write property test for time limit entry conversion
    - **Property 2: Time limit entry conversion**
    - File: `src/frontend/playerInviteHelpers.entry.property.test.js`
    - **Validates: Requirements 7.1, 7.6**
  - [ ]* 2.6 Write property test for duration words
    - **Property 3: Duration words are lossless**
    - File: `src/frontend/playerInviteHelpers.duration.property.test.js`
    - **Validates: Requirements 7.3**
  - [ ]* 2.7 Write property test for the approval outcome
    - **Property 4: Approval outcome for any limit**
    - File: `src/services/questionService.approve.property.test.js`, using the existing fake repository style
    - **Validates: Requirements 7.5, 7.7, 7.9**

- [x] 3. Explicit issue key for the check resolvers
  - [x] 3.1 Create the issue key resolver helper
    - Create `src/resolvers/checkIssueKey.js` with the pure `chooseIssueKey(contextKey, payloadKey)` and the effectful `resolveCheckIssueKey(req, input, { jiraClient })`
    - Use the same `ISSUE_KEY_PATTERN` as `storySearchService`. Without a context key and with a bad payload key throw INVALID_INPUT before any Jira call. With a valid payload key call `assertCanViewIssue` (`asUser()`) before any storage call. Map 401, 403 and 404 to one NOT_FOUND message
    - Comment why `asUser()` is used and why the caller identity is read only from the signed context
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_
  - [x] 3.2 Wire the helper into the existing check resolvers
    - In `src/resolvers/testCheckResolvers.js` and `src/resolvers/bugCheckResolvers.js` replace the private `contextIssueKey` with `resolveCheckIssueKey`. These resolvers belong to the `test-and-bug-check` spec. Only change the key source and keep their other behavior
    - Add the `includeTestNames` option to `testCheckService.getResult` (names only) and pass it from the `getTestCheck` resolver only. The MCP `getTestCheck` output must not change
    - Update `testCheckResolvers.test.js`, `bugCheckResolvers.test.js` and `testCheckService` tests: the no-context case now falls back to the payload key, and a forged `accountId` in the payload is still ignored
    - _Requirements: 1.5, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 14.7_
  - [ ]* 3.3 Write property test for issue key choice
    - **Property 5: Issue key choice**
    - File: `src/resolvers/checkIssueKey.choose.property.test.js`
    - **Validates: Requirements 3.1, 3.2, 3.5**
  - [ ]* 3.4 Write property test for Jira before storage
    - **Property 6: Check resolvers read Jira before storage**
    - File: `src/resolvers/checkIssueKey.order.property.test.js`, with a fake Jira client and a fake repository that record call order
    - **Validates: Requirements 3.3, 3.4, 3.5**
  - [ ]* 3.5 Write property test for bug check view visibility
    - **Property 29: Bug check view visibility**
    - File: `src/services/bugCheckService.view.property.test.js`
    - **Validates: Requirements 2.7**

- [x] 4. Story search: type filter and round chips
  - [x] 4.1 Add `issueType` and `roundState` to the story search
    - In `src/services/storySearchService.js` add the pure `roundStateOf(round)`, the optional `issueType` (`STORY` default, `BUG`), the BUG JQL clause `issuetype = "Bug"` and the exact `Bug` code filter. Treat a Jira 400 on a BUG search as an empty list
    - Read each returned story's round by exact key (`getActiveRoundId('LIVE', key)` then `getRound`, in parallel, at most 20) and set `roundState` and `hasActiveRound`. Remove the use of the capped `listAllActiveRounds` query
    - Validate `issueType` in the `searchStories` resolver in `src/resolvers/index.js` (INVALID_INPUT for other values). Keep `asUser()` for every Jira call
    - Update `storySearchService.test.js` for the new fields and for the removed query
    - _Requirements: 6.2, 6.3, 6.9, 6.10, 6.12, 6.14, 2.1_
  - [ ]* 4.2 Write property test for issue type filters
    - **Property 7: Issue type filters partition the issues**
    - File: `src/services/storySearchService.filter.property.test.js`
    - **Validates: Requirements 2.1, 6.14**
  - [ ]* 4.3 Write property test for injection-safe JQL
    - **Property 8: Search JQL is injection safe**
    - File: `src/services/storySearchService.jql.property.test.js`
    - **Validates: Requirements 6.14**
  - [ ]* 4.4 Write property test for round state of a story
    - **Property 9: Round state for a story**
    - File: `src/services/storySearchService.roundState.property.test.js`
    - **Validates: Requirements 6.9**

- [x] 5. Story round summary for the Start page
  - [x] 5.1 Add `getStoryRoundSummary`
    - In `src/services/roundService.js` add the pure `summarizeStoryRound(round, accountId, players)` and `getStoryRoundSummary({ issueKey, accountId })`. Return only `{ phase, status, isMember }` and treat a JUDGE round as `NONE`
    - Add the resolver `getStoryRoundSummary` in `src/resolvers/index.js`: validate the key pattern, call `assertCanViewIssue` with `asUser()`, then the service. Take the caller from the signed context only
    - Keep `startRound` returning the existing round for an active round (add a test, do not change the behavior)
    - _Requirements: 13.1, 13.7, 13.10, 13.13, 14.1, 14.6_
  - [ ]* 5.2 Write property test for the summary shape
    - **Property 12: Story round summary is minimal and ignores sandbox rounds**
    - File: `src/services/roundService.summary.property.test.js`
    - **Validates: Requirements 13.13, 14.1**
  - [ ]* 5.3 Write property test for round reuse
    - **Property 14: An active round is reused**
    - File: `src/services/roundService.reuse.property.test.js`
    - **Validates: Requirements 13.10**

- [x] 6. MCP connection record and AI invitee gate (server)
  - [x] 6.1 Add storage and the connection service
    - Add `mcpConnection(accountId)` to `src/storage/keys.js`, the methods `getMcpConnection` and `saveMcpConnection` to `src/storage/kvsRepository.js`, and update the interface comment in `src/storage/repository.js`
    - Create `src/services/mcpConnectionService.js` with the pure `nextConnectionRecord`, plus `recordCall`, `getStatus` and `isConnected`. The record holds only `accountId`, `firstCallAt` and `lastCallAt`
    - Extend `kvsRepository.test.js` for the two new methods and add `mcpConnectionService.test.js` examples
    - _Requirements: 8.1, 8.2, 8.3_
  - [x] 6.2 Record MCP calls in the five tools only
    - Add the optional `deps.onCall({ accountId })` to `src/mcp/withToolGuard.js`. Call it before input validation and swallow its failure
    - Create `src/mcp/withMcpGuard.js` and use it in the five MCP tools. Leave the Rovo handlers on `withToolGuard`, so Rovo Chat never marks an account as connected
    - Add tests: `onCall` runs for a rejected call, a failing `onCall` does not break the tool, and a text scan confirms the five tools use `withMcpGuard` and the Rovo files do not
    - _Requirements: 8.1, 14.7_
  - [x] 6.3 Gate AI invitees and add `getMcpStatus`
    - In `src/services/roundService.js` give `invitePlayers` the dependency `isMcpConnected(accountId)` and reject the whole batch with INVALID_STATE (audit reason `AI_NOT_CONNECTED`) when any AI invitee is not connected. Never check PM, DEV or QA invitees
    - Add the resolver `getMcpStatus` in `src/resolvers/index.js`. It takes no account ID from the payload
    - Update existing tests that invite an AI player (for example in `roundService.test.js`) to inject a connected fake
    - _Requirements: 8.3, 8.7, 8.8, 8.12, 14.6_
  - [ ]* 6.4 Write property test for the connection record fold
    - **Property 15: Connection record fold**
    - File: `src/services/mcpConnectionService.fold.property.test.js`
    - **Validates: Requirements 8.1, 8.2**
  - [ ]* 6.5 Write property test for AI invitees
    - **Property 16: AI invitees must be connected**
    - File: `src/services/roundService.aiInvite.property.test.js`
    - **Validates: Requirements 8.7, 8.8, 8.12**

- [x] 7. Checkpoint - server work complete
  - Ensure all tests pass, ask the user if questions arise. Run `node node_modules/jest/bin/jest.js src` and fix failures before the screens start.

- [x] 8. Guide image script
  - [x] 8.1 Create `scripts/generate-kiro-guide-images.js`
    - CommonJS, only `node:fs` and `node:path`. Export `parseAppId`, `buildMcpUrl`, `buildConfigSnippet`, `escapeXml`, `wrapText`, `renderSvg`, `renderAll`, `GUIDE_FILES` and `main`. Run `main` only when `require.main === module`
    - Write seven SVGs with the fixed names `step-1-enable-tools.svg` to `step-7-try-tool.svg` into `static/symmetry-app/public/kiro-guide/`, resolved from `__dirname`. Render all seven before writing any file
    - Build the scenes as in the design (generic windows, integer coordinates, fixed palette, "Illustration" badge, `title` and `desc`). Escape every interpolated string. No `script`, `image`, `href`, `style`, `foreignObject`, `Date`, `Math.random`, `process.env` or `os`. Read only `manifest.yml`
    - Add the `--check` mode that compares in memory and exits with code 1 when a file differs, writing nothing
    - _Requirements: 10.14, 10.20, 10.21, 10.22, 10.23, 10.25_
  - [x] 8.2 Generate and keep the seven SVG files
    - Run `npm run guide:images` and keep the seven generated files in `static/symmetry-app/public/kiro-guide/`
    - Run `npm run guide:images:check` and confirm it exits with code 0
    - _Requirements: 10.24, 10.27_
  - [ ]* 8.3 Write property test for script determinism
    - **Property 33: Image script determinism**
    - File: `scripts/generate-kiro-guide-images.determinism.property.test.js`
    - **Validates: Requirements 10.20, 10.22**
  - [ ]* 8.4 Write property test for escaping and well-formed SVG
    - **Property 34: Escaped values give well-formed SVG**
    - File: `scripts/generate-kiro-guide-images.svg.property.test.js`, with a small well-formedness checker helper in the test file
    - **Validates: Requirements 10.14, 10.20, 10.21**
  - [ ]* 8.5 Write property test for secrets and tokens
    - **Property 35: No secrets or tokens in the images**
    - File: `scripts/generate-kiro-guide-images.secrets.property.test.js`
    - **Validates: Requirements 10.23**

- [x] 9. Global page pure libraries
  - [x] 9.1 Update capabilities and resolver wrappers
    - In `static/symmetry-app/src/lib/capabilities.js` set `testCheck`, `bugCheck` and `judgeMode` to `true`, replace the three `REQUIRED_RESOLVERS` lists with the lists from the design (remove `approveJudgeExamples`) and add the pure `missingResolvers(flags, required, defined)`
    - In `static/symmetry-app/src/api/resolvers.js` add one function per new call using `callResolver('<string literal>', ...)`: `searchStories` (with `issueType`), `getStoryRoundSummary`, `getMcpStatus`, the test check, bug check and Judge Mode resolvers. Judge Mode calls send no `issueKey` and no `mode`
    - Update `capabilities.test.js` and the resolver wrapper tests for the new flags and lists
    - _Requirements: 4.5, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_
  - [x] 9.2 Create the story combobox logic
    - Create `lib/storyCombobox.js` with `promoteExactKey` and the pure `comboboxReducer`
    - Remove `projectOptionsFromStories` from `lib/storyPicker.js` and its tests in `storyPicker.test.js`. Keep `DEBOUNCE_MS`, `mergePages`, `isStaleResponse` and `normalizeSearchText`
    - _Requirements: 6.3, 6.4, 6.5, 6.6, 6.8_
  - [x] 9.3 Create the Start page control logic
    - Create `lib/startControl.js` with `startControls({ summary, start })` as described in the design
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8_
  - [x] 9.4 Create the route effect logic
    - Create `lib/routeEffects.js` with `routeKey`, `routeChangeEffect` and `titleFor` (reuse the existing title source if one exists)
    - Add example tests to `router.test.js` for the Connections `?section=` handling
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_
  - [x] 9.5 Create the Tour_Engine logic and progress store
    - Create `lib/tourEngine.js` with `tourReducer`, `controlsFor`, `progressLabel`, `keyToAction`, `validateSteps`, `nextFocusIndex` and `pickDock`
    - Create `lib/tourProgress.js` with `encodeProgress`, `decodeProgress` and `createProgressStore` (probe write, no-op mode, per-call `try/catch`)
    - _Requirements: 10.2, 10.3, 10.5, 10.6, 10.8, 10.9, 10.10, 11.2, 11.6, 11.7, 11.8, 11.9, 11.10, 11.15, 11.17_
  - [x] 9.6 Create the small guide and tour libraries
    - Create `lib/mcpUrl.js` (`buildMcpUrl`, `buildConfigSnippet`), `lib/clipboard.js` (`copyToClipboard` with the `execCommand` fallback), `lib/kiroGuide.js` (the seven `KIRO_GUIDE_STEPS` from the design, plus `isLocalAssetPath`), `lib/buildBudget.js` (`evaluateBuild`), `lib/mcpGate.js` (`mcpGate`) and `lib/tourSteps.js` (the 11 Help tour steps)
    - Add example tests: both step lists pass `validateSteps`, the seven walkthrough steps are in the required order with text and alt text, the image file names equal `GUIDE_FILES`, and the tour ids are unique and each route parses back
    - _Requirements: 8.4, 8.11, 10.4, 10.12, 10.14, 10.15, 10.16, 10.26, 10.27, 11.3_
  - [x] 9.7 Create the Test Check and Bug Check models
    - Create `lib/testCheckModel.js` (`validateTestRows`, `nextCheckPollDelayMs`, `groupTestResult`, `overrideOptions`) and `lib/bugCheckModel.js` (`bugCheckStep`)
    - Add a parity test that `overrideOptions` labels equal `ALLOWED_OVERRIDE_LABELS` in `testCheckService.js`
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 2.2, 2.4, 2.5_
  - [ ]* 9.8 Write property test for exact key promotion
    - **Property 10: Exact key goes first**
    - File: `static/symmetry-app/src/lib/storyCombobox.promote.property.test.js`
    - **Validates: Requirements 6.4**
  - [ ]* 9.9 Write property test for combobox state
    - **Property 11: Combobox state stays valid**
    - File: `static/symmetry-app/src/lib/storyCombobox.reducer.property.test.js`
    - **Validates: Requirements 6.6, 6.8**
  - [ ]* 9.10 Write property test for start controls
    - **Property 13: Start controls follow the round summary**
    - File: `static/symmetry-app/src/lib/startControl.property.test.js`
    - **Validates: Requirements 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8**
  - [ ]* 9.11 Write property test for the AI gate
    - **Property 17: AI gate in the invite form**
    - File: `static/symmetry-app/src/lib/mcpGate.property.test.js`
    - **Validates: Requirements 8.4, 8.11**
  - [ ]* 9.12 Write property test for the route change effect
    - **Property 18: Route change effect**
    - File: `static/symmetry-app/src/lib/routeEffects.property.test.js`
    - **Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5**
  - [ ]* 9.13 Write property test for the route round trip
    - **Property 19: Route round trip**
    - File: `static/symmetry-app/src/lib/router.roundtrip.property.test.js`
    - **Validates: Requirements 9.6**
  - [ ]* 9.14 Write property test for Tour_Engine navigation
    - **Property 20: Tour_Engine navigation invariants**
    - File: `static/symmetry-app/src/lib/tourEngine.reducer.property.test.js`
    - **Validates: Requirements 10.2, 10.3, 11.2, 11.6, 11.7, 11.8, 11.9, 11.17**
  - [ ]* 9.15 Write property test for tour card placement
    - **Property 21: Tour card placement**
    - File: `static/symmetry-app/src/lib/tourEngine.dock.property.test.js`
    - **Validates: Requirements 11.15**
  - [ ]* 9.16 Write property test for the focus trap
    - **Property 22: Focus trap cycles**
    - File: `static/symmetry-app/src/lib/tourEngine.focus.property.test.js`
    - **Validates: Requirements 11.10**
  - [ ]* 9.17 Write property test for local asset paths
    - **Property 23: Local asset paths only**
    - File: `static/symmetry-app/src/lib/kiroGuide.assets.property.test.js`
    - **Validates: Requirements 10.16**
  - [ ]* 9.18 Write property test for the build budget
    - **Property 24: Build budget**
    - File: `static/symmetry-app/src/lib/buildBudget.property.test.js`
    - **Validates: Requirements 10.26, 10.27**
  - [ ]* 9.19 Write property test for capability compliance
    - **Property 25: Capability compliance**
    - File: `static/symmetry-app/src/lib/capabilities.property.test.js`, including the check against the real `src/resolvers/index.js`
    - **Validates: Requirements 5.3, 5.5**
  - [ ]* 9.20 Write property test for test row validation
    - **Property 26: Test row validation**
    - File: `static/symmetry-app/src/lib/testCheckModel.rows.property.test.js`
    - **Validates: Requirements 1.3**
  - [ ]* 9.21 Write property test for the polling window
    - **Property 27: Polling window**
    - File: `static/symmetry-app/src/lib/testCheckModel.poll.property.test.js`
    - **Validates: Requirements 1.4, 2.4**
  - [ ]* 9.22 Write property test for test result grouping
    - **Property 28: Test result grouping**
    - File: `static/symmetry-app/src/lib/testCheckModel.group.property.test.js`
    - **Validates: Requirements 1.5, 1.6**
  - [ ]* 9.23 Write property test for Judge Mode payloads
    - **Property 30: Judge calls carry no issue key or mode**
    - File: `static/symmetry-app/src/api/resolvers.judge.property.test.js`
    - **Validates: Requirements 4.5**
  - [ ]* 9.24 Write property test for the progress round trip
    - **Property 31: Progress round trip**
    - File: `static/symmetry-app/src/lib/tourProgress.roundtrip.property.test.js`
    - **Validates: Requirements 10.6, 10.8, 10.9**
  - [ ]* 9.25 Write property test for corrupted or unavailable progress
    - **Property 32: Corrupted or unavailable progress is tolerated**
    - File: `static/symmetry-app/src/lib/tourProgress.tolerant.property.test.js`
    - **Validates: Requirements 10.8, 10.10**
  - [ ]* 9.26 Write property test for the app id and MCP URL
    - **Property 36: App id and MCP URL**
    - File: `static/symmetry-app/src/lib/mcpUrl.property.test.js`, comparing `lib/mcpUrl.js` with the script output
    - **Validates: Requirements 10.12, 10.23**

- [x] 10. Story dropdown and Start page
  - [x] 10.1 Build the story combobox component
    - Create `components/StoryCombobox.jsx` and its CSS using `comboboxReducer`, `promoteExactKey`, `mergePages`, `isStaleResponse` and a 300 ms debounce. Use `role="combobox"`, `listbox` and `option`, a "Load more" option, round chips with text ("Round running", "Round done"), an empty message, an error panel with Retry, and announcements through `useAnnounce`. Add `data-tour="story-dropdown"` on the root
    - Props: `{ label, issueType, selectedKey, onSelect, id }`. Show a valid `?issue=` key as selected
    - Delete `components/StoryPicker.jsx` and `styles/StoryPicker.css`. Use theme tokens only and no inline styles
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 14.8_
  - [x] 10.2 Rebuild the Start page around the round summary
    - In `views/StartRoundView.jsx` replace the picker and the typed key box with `StoryCombobox`. On select call `getStoryRoundSummary` first, and use `startControls` to show the Start, Open round and View agreed examples controls, loading and error states
    - Hide the Start button as soon as `startRound` is called and keep it hidden on success. Open the existing round when `startRound` returns one. Make the embedded start block in `views/RoundDetailView.jsx` use the same summary. Confirm `RoundsView.jsx` and `HomeView.jsx` cards have no Start button
    - _Requirements: 6.1, 6.7, 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.11, 13.12, 13.13_

- [x] 11. Scroll to top on navigation
  - [x] 11.1 Add route effects to the app
    - Create `components/RouteEffects.jsx` (renders nothing). On a route change scroll to the top (window, `scrollingElement` and `.sy-app` `scrollIntoView`, never smooth), focus the first `h1` in `#content` with `preventScroll`, and announce the page title. For a valid Connections `?section=` skip the scroll and focus but still announce
    - Render it from `App.jsx` inside the announcer provider. Polling and data changes must not trigger it
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7_

- [x] 12. Tour_Engine component
  - [x] 12.1 Build the shared engine UI
    - Create `hooks/useTourEngine.js`, `components/TourEngine.jsx`, `components/TourCard.jsx` and `styles/TourEngine.css`. Support `mode="inline"` and `mode="overlay"`, the progress store through an optional `progressKey`, keyboard handling through `keyToAction`, step announcements, a focus trap in overlay mode, and the dock classes from `pickDock`. Use classes and `data-` attributes only, no inline styles. Honor reduced motion
    - Overlay mode: navigate to the step route, wait up to 1.5 s for the target, scroll it into view, mark it with `data-tour-active` (and `data-tour-lift` on a sidebar or top bar ancestor), and show the step centered with no highlight if the target never appears. Clean the `data-tour-*` attributes on every step change and on close
    - _Requirements: 10.1, 10.2, 10.3, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 11.4, 11.5, 11.7, 11.10, 11.11, 11.12, 11.13, 11.15, 11.16, 11.17, 14.8_

- [x] 13. MCP connection status and Kiro walkthrough
  - [x] 13.1 Add the MCP status hook
    - Create `hooks/useMcpStatus.js` returning `{ state, lastCallAt, refresh }` with the states `loading`, `connected`, `not-connected` and `error`, through the `getMcpStatus` wrapper
    - _Requirements: 8.3, 8.9, 8.10, 8.11_
  - [x] 13.2 Build the Kiro walkthrough
    - Create `components/KiroGuide.jsx`, `components/ImageDialog.jsx` and `styles/KiroGuide.css`. Run the seven `KIRO_GUIDE_STEPS` through `TourEngine` in inline mode with `progressKey="symmetry.tour.mcp.v1"`
    - Add the "Show all steps" list and the way back, a Restart button, "Copy URL" and "Copy config" buttons with a "Copied" confirmation and a manual-copy fallback note, the Config_Snippet block, "Done" chips on the steps marked `doneWhenConnected` while connected, the visible "Illustration" label, alt text, a native `dialog` for the full-size image (Escape closes, focus returns), and the image-failed note. Load images only from `./kiro-guide/`. The walkthrough makes no resolver call for its progress
    - Hide the copy buttons and the JSON block when the app id (`__APP_ID__`) is empty, and show a note
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11, 10.12, 10.13, 10.14, 10.15, 10.16, 10.17, 10.18, 10.19, 10.25_
  - [x] 13.3 Update the Connections page
    - In `views/ConnectionsView.jsx` add the status chip ("Connected" with the latest call time, or "Not connected yet"), the "Check again" button while not connected, and the `KiroGuide` in the MCP section. Add `data-tour="connections-mcp"` to the MCP card. Keep the `?section=mcp` scroll behavior
    - _Requirements: 8.9, 8.10, 9.4, 10.1_

- [x] 14. Invite form AI gate
  - [x] 14.1 Gate the AI role in the invite form
    - In `components/InviteForm.jsx` use `useMcpStatus` and `mcpGate`. Disable the AI role option and "Invite me as my AI agent" until connected, show the message and a button that calls `navigate('connections', { section: 'mcp' })`, and show a load error with Retry. Never gate PM, DEV or QA
    - Pass a `navigate` prop down from `RoundDetailView.jsx` through `QuestionReviewView.jsx`
    - _Requirements: 8.4, 8.5, 8.6, 8.11, 8.12_

- [x] 15. Help page guided tour
  - [x] 15.1 Add the Guided_Tour to Help
    - Create `hooks/useTour.jsx` (context to open the overlay tour and a one-shot `returnFocus` flag). Wrap the app with it in `App.jsx`
    - Add `data-tour` attributes: `sidebar` on the sidebar in `AppShell.jsx`, `page-head` in `PageHead.jsx`, and `round-phases` and `help-start` in `views/HelpView.jsx`. Add the "Start the tour" button, the "Tour finished" message with "Restart tour", and focus return to `help-start` on close
    - Run `TOUR_STEPS` through `TourEngine` in overlay mode with no `progressKey`. The tour code calls no resolver and writes nothing. The sidebar is always visible, so no menu opens
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.9, 11.10, 11.11, 11.12, 11.13, 11.14, 11.15, 11.16, 11.17_

- [x] 16. Test Check, Bug Check and Judge Mode pages
  - [x] 16.1 Rebuild the Test Check page
    - Rewrite `views/TestCheckView.jsx` as a Test Check only page: `StoryCombobox` (STORY), the report form with `validateTestRows`, the latest result with `groupTestResult` (labels, evidence, test names, "Overridden" chip), label override through `overrideTestLabel`, history from `listTestChecks`, polling every 5 s for up to 3 minutes with a Refresh button, and a message with a link to the round when the story has no agreed examples
    - Keep entered tests on error and show Retry. Remove `ChecksScreen`, the static tables and the matching `ComingSoon.css` rules. Show no tab or link to Bug Check, and no "Soon", "Coming soon" or "Example, not real data" text
    - Call only the existing `test-and-bug-check` resolvers through the wrappers
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 12.1, 12.3, 12.4, 12.5, 12.6, 6.13_
  - [x] 16.2 Rebuild the Bug Check page
    - Rewrite `views/BugCheckView.jsx` as a Bug Check only page with `StoryCombobox` (`issueType="BUG"`) and the steps from `bugCheckStep`: start (treat NOT_FOUND on read as "not started"), suggest and link a story, private reading form, pending with polling, and the result with verdict, reading, QA report, examples used, evidence and verdict override with the "Overridden" marker
    - Render only what `getBugCheck` returns, keep the typed reading on error and show Retry. Remove the import of `ChecksScreen`. Show no link to Test Check and no placeholder banners
    - Call only the existing `test-and-bug-check` resolvers through the wrappers
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 12.2, 12.3, 12.4, 12.6, 6.13, 14.1_
  - [x] 16.3 Rebuild the Judge Mode page
    - Rewrite `views/JudgeView.jsx` to load `getJudgeRoundState`, offer `startJudgeRound`, show the answer form and `submitJudgeAnswers`, a comparing state with polling, and the read-only reveal. Add a `readOnly` prop to `RevealView.jsx` that hides the override select and the "Start resolution" action. Add a reset confirmation dialog that calls `resetJudgeRound`
    - Pass `onRoundMode` from `App.jsx` so the Sandbox tag shows. Send no issue key and no `mode`. Make no `approveExamples` call and no Jira write. Show errors with Retry and no placeholder banners
    - Depends on the existing `judge-mode` spec resolvers
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 5.2_

- [x] 17. Compliance checks and testing guide
  - [x] 17.1 Extend the static compliance tests
    - In `customUiCompliance.test.js` add `kiro.dev` to `ALLOWED_HOSTS` and add these checks: the three page views name only resolvers in their `REQUIRED_RESOLVERS` lists and call `missingResolvers` on the real files; no "Soon", "Coming soon" or "Example, not real data" in the three pages; no `ChecksScreen` anywhere; no `<input` or `FindByKey` in `StartRoundView.jsx`; tour files import nothing from `api/resolvers`; `RouteEffects.jsx` has no `smooth`; `RoundsView.jsx` and `HomeView.jsx` cards have no Start button
    - Add the "committed images are current" test (renders in memory with the real manifest and compares the seven files byte for byte), the test that `public/kiro-guide/` holds exactly the seven expected files, and the build budget test over `static/symmetry-app/build` that skips with a warning when the folder does not exist
    - _Requirements: 1.10, 2.9, 4.9, 5.4, 5.5, 5.6, 6.1, 10.24, 10.26, 10.27, 11.14, 12.5, 13.12, 14.10_
  - [x] 17.2 Write the manual testing guide
    - Create `GLOBAL-PAGE-IMPROVEMENTS-TESTING.md` in the repo root with the eight manual checks from the design (scroll with both iframe heights, combobox with a screen reader at 360 px, the tour at four widths in light and dark mode with reduced motion, the full MCP walkthrough including blocked `localStorage` and a missing image, the invite form before and after an MCP call, a real Test Check, Bug Check and Judge run, build and jest and `forge lint` steps, and no horizontal scroll at 360, 720, 1050 and 1440 px)
    - Use `npx.cmd` and `node node_modules/jest/bin/jest.js` in every command
    - _Requirements: 9.1, 10.8, 10.10, 14.5, 14.9, 14.10_

- [-] 18. Final checkpoint - owner verification
  - Ensure all tests pass, ask the user if questions arise. The owner runs these steps in the repo root (PowerShell, use `npx.cmd`):
    - `node node_modules/jest/bin/jest.js` and confirm every suite passes
    - `npm run guide:images:check` and confirm it exits with code 0
    - `npm run build:ui`, then run jest again so the build budget test runs against `static/symmetry-app/build`
    - `forge lint`, then `forge deploy --non-interactive -e development`, and `forge install --non-interactive --upgrade` only if the design's "no manifest change" claim turned out wrong
    - Work through `GLOBAL-PAGE-IMPROVEMENTS-TESTING.md` on the development site

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. The pure logic they cover is still exercised by the example tests inside the implementation tasks.
- Each property test lives in its own file, so property tasks can run in parallel without editing the same file.
- Each task references the requirement numbers it satisfies. Property tasks reference the design property number.
- Deployment and manual checks belong to the owner in task 18 and are not coding work.
- Open design items for the owner (second round after DONE, no mobile menu, tour screens loading data, project filter removed) are recorded in `design.md` and do not need code decisions here.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "4.1", "6.1", "8.1"] },
    { "id": 2, "tasks": ["2.2", "2.4", "3.2", "3.3", "3.4", "4.2", "4.3", "4.4", "5.1", "6.2", "8.2", "8.3", "8.4", "8.5"] },
    { "id": 3, "tasks": ["2.3", "2.5", "2.6", "2.7", "3.5", "5.2", "5.3", "6.3"] },
    { "id": 4, "tasks": ["6.4", "6.5"] },
    { "id": 5, "tasks": ["7"] },
    { "id": 6, "tasks": ["9.1", "9.2", "9.3", "9.4", "9.5", "9.6", "9.7"] },
    { "id": 7, "tasks": ["9.8", "9.9", "9.10", "9.11", "9.12", "9.13", "9.14", "9.15", "9.16", "9.17", "9.18", "9.19", "9.20", "9.21", "9.22", "9.23", "9.24", "9.25", "9.26", "10.1", "11.1", "12.1", "13.1"] },
    { "id": 8, "tasks": ["10.2", "13.2", "16.1", "16.2", "16.3"] },
    { "id": 9, "tasks": ["13.3", "14.1", "15.1"] },
    { "id": 10, "tasks": ["17.1", "17.2"] },
    { "id": 11, "tasks": ["18"] }
  ]
}
```

- [x] 19. Demo walkthrough with guide avatar
  - [x] 19.1 Phase content library
    - Create `lib/walkthroughPhases.js` (6 phases, 3 to 5 beats each, friendly first-person narration, labels "Phase N of 6 · Step M of K") and the pure `lib/typing.js` (`revealedText`). Beats pass `validateSteps`
    - _Requirements: 15.2, 15.3, 15.4, 15.5, 15.6, 15.10_
  - [x] 19.2 Demo scenes
    - Create `components/demo/` with `DemoScene` and the static scenes built from classes, with the badge "Demo data, not your Jira" and a toggled highlight class. No props from the app, no resolver, no URL
    - _Requirements: 15.7, 15.8_
  - [x] 19.3 Avatar guide component and typing effect
    - Create `components/GuideAvatar.jsx` (inline SVG, five states, speech bubble), `hooks/useTyping.js`, with Skip typing, click to complete, reduced motion and one live announcement per step
    - _Requirements: 15.9, 15.10, 15.11, 15.16_
  - [x] 19.4 Help integration and removal of the old highlight tour
    - Create `components/WalkthroughHost.jsx`, `hooks/useWalkthrough.js`, `styles/Walkthrough.css`. Wire the "Start the guided walkthrough" button in `HelpView.jsx` with focus return. Remove `TourHost.jsx`, `useTour.jsx`, `tourSteps.js` and the provider in `App.jsx`. Keep the inline `TourEngine` for the Kiro guide
    - _Requirements: 15.1, 15.3, 15.12, 15.13, 15.14, 15.15, 15.17_
  - [x] 19.5 Tests
    - Add example tests for the phase library and `revealedText`, update `guideLibs.test.js` and `customUiCompliance.test.js`, and add compliance scans (no resolver import, no inline style, no storage in the walkthrough and demo files). Add a short manual check to `GLOBAL-PAGE-IMPROVEMENTS-TESTING.md`
    - _Requirements: 15.2, 15.8, 15.10, 15.16_
