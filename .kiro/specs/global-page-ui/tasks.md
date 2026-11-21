# Implementation Plan: Global Page UI (Custom UI)

## Overview

Build a `jira:globalPage` Custom UI app (React + Vite) in `static/symmetry-app/` that calls the existing resolvers through `invoke`. The plan goes in this order: toolchain and a minimal page, test infrastructure and the static guard, pure logic with jest tests, small additive backend resolvers, UI foundation, then one group per screen, then documentation and a manual verification group. Every task is small enough for a coding agent that cannot run shell commands. Commands the owner must run are in tasks labelled "Owner runs".

> Do not start implementation until the owner has reviewed `requirements.md`, `design.md`, and this file, and has answered the open items D1 (cross-project list) and D2 (`read:jira-user` scope) in `design.md`.

## Conventions for every task

- **No shell commands.** The coding agent only reads and writes files. It hand-verifies by re-reading its own files against the listed requirements. The owner runs `npm install`, `npm run build:ui`, `npx jest`, `forge lint`, `forge deploy`, and `forge install`.
- **Custom UI exemption.** Files under `static/symmetry-app/` are Custom UI, approved by the owner for this module only (R-GP-1.3). The rule "UI Kit components only, no raw HTML tags" does not apply there. It still applies to everything under `src/frontend/`, which these tasks do not edit. If a workspace hook prints the UI-Kit-only checklist for a `static/symmetry-app/` file, the task is exempt and the agent continues.
- **Language and comments.** Plain JavaScript (`.js`, `.jsx`), ES modules, no TypeScript. Short comments that say why (for example why an API is used), for intermediate JavaScript developers.
- **Allowed imports in `static/symmetry-app/src/`:** `react`, `react-dom/client`, `@forge/bridge` (only `invoke`, `view`, `router`; `invoke` only in `api/client.js`), relative files inside the folder, and `shared/helpers.js` for anything from `src/frontend/`. No other package.
- **No inline styles.** No JSX `style=`, no `<style>`, no `dangerouslySetInnerHTML`. Use class names with the `sy-` prefix. A view or component that needs its own CSS creates `styles/<Name>.css` and imports it, so parallel tasks never edit the same CSS file.
- **Existing files stay as they are** unless a task names them. Never edit `src/frontend/**`, `uiKitCompliance.test.js`, or `noDevInAdapters.test.js`.
- **Tests** sit next to the file they test as `<name>.test.js`, use only `.js`, and need no DOM.

## Tasks

- [x] 1. Toolchain and a minimal page
  - [x] 1.1 Create the Custom UI project files and root scripts
    - Create `static/symmetry-app/package.json`: name `symmetry-app-ui`, `private: true`, `version: "0.1.0"`, scripts `build` (`vite build`) and `dev` (`vite build --watch`), empty `dependencies` and `devDependencies` objects (the owner installs packages in task 1.4), and NO `"type"` field (design, "Pitfalls recorded").
    - Create `static/symmetry-app/vite.config.mjs` as sketched in `design.md` ("Build configuration"): `base './'`, `outDir 'build'`, `assetsInlineLimit 0`, `cssCodeSplit false`, `sourcemap false`, `modulePreload false`, `define` for `__APP_ID__` (read from `../../manifest.yml`) and `__APP_VERSION__`, `server.fs.allow`.
    - Create `static/symmetry-app/index.html`: charset, viewport meta, title `Symmetry`, `<div id="root"></div>`, one `<script type="module" src="/src/main.jsx">`, a `<noscript>` line. No inline script or style, no external URL.
    - Edit root `package.json`: add scripts `install:ui`, `build:ui`, `dev:ui` as in `design.md`. Do not touch the `jest` block yet.
    - Edit root `.gitignore`: add `static/*/build/` (keep `node_modules/`).
    - _Requirements: R-GP-2.1, R-GP-2.2, R-GP-2.3, R-GP-2.4, R-GP-2.6, R-GP-2.8_

  - [x] 1.2 Create the minimal entry and shell
    - Create `static/symmetry-app/src/main.jsx`: import `view` from `@forge/bridge`, import `./styles/base.css`, then `view.theme.enable()` wrapped in try/catch (render anyway on failure), then `createRoot(document.getElementById('root')).render(<App />)`.
    - Create `static/symmetry-app/src/App.jsx`: for now render a `main` element with an `h1` "Symmetry" and one line "Global page is loading its screens." (replaced in task 5.5).
    - Create `static/symmetry-app/src/styles/base.css`: a tiny starter with `body` margin 0, `color` and `background` using `var(--ds-text, #172b4d)` and `var(--ds-surface, #ffffff)`, and the system font stack (replaced in task 5.1).
    - _Requirements: R-GP-4.5, R-GP-2.4_

  - [x] 1.3 Add the `jira:globalPage` module and the resource to `manifest.yml`
    - Add under `modules:` the `jira:globalPage` entry from `design.md` ("Manifest") and add the resource `symmetry-app` with path `static/symmetry-app/build` under `resources:`. Keep every existing module, function, resource, permission, and the app block byte-for-byte unchanged. Add a short comment that says Custom UI is approved for this module only.
    - Do not add `permissions.content` and do not add a scope in this task.
    - _Requirements: R-GP-1.1, R-GP-1.2, R-GP-1.3, R-GP-1.4, R-GP-1.7_

  - [x] 1.4 Owner runs: install, build, lint, deploy, and see the page
    - Owner runs `npm run install:ui`, then in `static/symmetry-app/`: `npm install react react-dom @forge/bridge` and `npm install -D vite @vitejs/plugin-react`. Note the installed `@forge/bridge` version in `GLOBAL-PAGE-UI-TESTING.md` later (open item D6).
    - Owner runs `npm run build:ui` and checks that `static/symmetry-app/build/index.html` exists and `assets/` holds one `.js` and one `.css` file.
    - Owner runs `forge lint`, then `forge deploy --non-interactive -e development`.
    - Open Jira, then Apps, then Symmetry. Expect the heading "Symmetry" with the theme colors. If the Apps entry is missing, run `forge install --non-interactive --upgrade --site <site-url> --product jira --environment development` (design, not confirmed item 3).
    - If the page is blank, open the browser console and report any CSP message (design, not confirmed item 4).
    - _Requirements: R-GP-1.7, R-GP-2.5, R-GP-19.6_

- [x] 2. Test infrastructure and the static guard
  - [x] 2.1 Extend the jest configuration in the root `package.json`
    - In the existing `jest` block add `testMatch` entry `<rootDir>/static/symmetry-app/src/**/*.test.js` (keep the existing `src` entry), `testPathIgnorePatterns` `["/node_modules/", "<rootDir>/static/symmetry-app/build/"]`, and `modulePathIgnorePatterns` `["<rootDir>/static/symmetry-app/build/"]`. Leave `testEnvironment` and `transform` as they are.
    - _Requirements: R-GP-19.2_

  - [x] 2.2 Create the shared helpers barrel and its test
    - Read the pure helper files listed in `design.md` ("Shared helpers (barrel)") and run a text search for duplicate export names across them. `answerFormHelpers.js` and `resolutionHelpers.js` both export `sortQuestions`: re-export one under an alias (for example `sortQuestionsForResolution`).
    - Create `static/symmetry-app/src/shared/helpers.js` with explicit named re-exports (`export { a, b } from '../../../../src/frontend/<file>'`), not `export *`, only for names the screens need. Use plain relative paths, no alias.
    - Create `static/symmetry-app/src/shared/helpers.test.js`: every exported name is defined, the barrel source imports only files in the allow-list, and no allow-listed helper file imports `@forge/*`, `react`, or a path outside `src/frontend/`.
    - _Requirements: R-GP-19.1, R-GP-3.11_

  - [x] 2.3 Create the static compliance test
    - Create `static/symmetry-app/src/static/customUiCompliance.test.js` implementing checks 1 to 8 in `design.md` ("Testing Strategy", static test). Read file text with `fs`, strip comments before scanning, scan `index.html` and every `.js` and `.jsx` file under `static/symmetry-app/src/` except `*.test.js`.
    - Check 7 (resolver names) parses `resolver.define('<name>'` from `src/resolvers/index.js` and checks the names called in `src/api/resolvers.js`. Skip check 7 only while `api/resolvers.js` does not exist yet (task 3.3 adds a test that the file exists).
    - Include the self-test with in-memory samples that violate each rule, as `noDevInAdapters.test.js` does.
    - _Requirements: R-GP-3.1, R-GP-3.3, R-GP-3.8, R-GP-3.9, R-GP-3.11, R-GP-1.5, R-GP-1.6, R-GP-2.4, R-GP-19.3_

  - [x] 2.4 Owner runs: the full jest suite
    - Owner runs `npx jest`. Expect all earlier tests (2,000+) plus the new tests to pass, and no "haste module naming collision" warning. Record the passing count.
    - Confirm `uiKitCompliance.test.js` and `noDevInAdapters.test.js` still pass without edits (design, "File layout").
    - _Requirements: R-GP-19.2, R-GP-19.4, R-GP-19.6_

- [x] 3. Pure logic with tests
  - [x] 3.1 Router: `lib/router.js` and `lib/router.test.js`
    - Export `ROUTES`, `parsePath(path)`, `buildPath(name, params)`, `titleFor(route)` per `design.md` ("Routes and router"). `parsePath` never throws, strips a trailing slash and query string (keeping `issue` for `/start`), validates the key with `isValidIssueKey` from the barrel, and returns `{ name: 'unknown' }` otherwise.
    - Tests: every route, bad keys, lowercase keys, trailing slashes, query on `/start`, and `buildPath(parsePath(p))` round trips.
    - _Requirements: R-GP-4.2, R-GP-4.4_

  - [x] 3.2 Capabilities: `lib/capabilities.js` and `lib/capabilities.test.js`
    - Export `CAPABILITIES` (all `false`), `REQUIRED_RESOLVERS`, and `isEnabled(name, flags = CAPABILITIES)` per `design.md`. Unknown names return `false`.
    - Tests: defaults are off; `isEnabled` with injected flags; for every capability that is `true` in the real `CAPABILITIES`, each `REQUIRED_RESOLVERS` name appears in the `resolver.define('...')` names parsed from `src/resolvers/index.js`.
    - _Requirements: R-GP-13.1, R-GP-13.3_

  - [x] 3.3 API layer: `api/client.js`, `api/resolvers.js`, and tests
    - First read `src/frontend/callResolver.js`, `resolutionHelpers.js`, `resolveHelpers.js`, `questionEditHelpers.js`, and `answerFormHelpers.js` (`buildSubmitPayload`) so payload shapes match what the UI Kit views send.
    - `client.js`: import `invoke` from `@forge/bridge`; `callResolver(name, payload)` never throws, returns `{ ok, result | error }`, and resolves a `TIMEOUT` error after 15 seconds (use a timer that is cleared on settle).
    - `resolvers.js`: one named function per row of the `design.md` "API layer" table, each calling `callResolver` with an explicit payload. Include `listAllMyRounds`, `searchUsers`, and `getUsers` (their resolvers are added in task 4.5; if the owner declined D1 or D2, leave those functions out).
    - Tests (`client.test.js`, `resolvers.test.js`, `invoke` mocked with `jest.mock('@forge/bridge', factory, { virtual: true })`): success, `{ error }`, rejection, timeout with fake timers; every function sends the documented resolver name and payload; no payload has `pmAccountId`, `actorAccountId`, `userId`, or a top-level `accountId`; `invitePlayers` and `getUsers` are the only functions carrying account IDs; `resolvers.js` exists (so check 7 of task 2.3 cannot be skipped).
    - _Requirements: R-GP-3.1, R-GP-3.2, R-GP-3.3, R-GP-3.7, R-GP-4.14_

  - [x] 3.4 Polling policy: `lib/pollPolicy.js` and test
    - Export `POLL_FAST_MS` (5000), `POLL_SLOW_MS` (30000), `FAST_WINDOW_MS` (180000), `nextPollDelayMs({ screen, elapsedMs, hidden })`, and `deadlineRefreshDelayMs(timerEndsAt, nowMs)`. Polled screens: `WAITING`, `GENERATING`, `PM_PREPARING`, `RESOLVE`. Other screens and hidden tabs return `null`. Never return `null` for a polled screen while visible. `deadlineRefreshDelayMs` returns the milliseconds to the deadline plus 1000, `null` when there is no deadline, and `1000` when the deadline has passed.
    - Tests: fast window boundary, slow after it, hidden, non-polled screens, missing or invalid deadline.
    - _Requirements: R-GP-9.6, R-GP-9.7, R-GP-8.7, R-GP-6.6_

  - [x] 3.5 Round list logic: `lib/roundList.js` and test
    - Export `STATUS_GROUPS`, `statusGroupOf(round)`, `filterRounds(rounds, filters)`, `sortRounds(rounds)`, `projectOptions(rounds)`, and `chipFor(round, nowMs)` per `design.md`. Reuse `statusLabel` and `formatRemaining` from the barrel. Filters: `{ group, role: 'ALL'|'PM'|'PLAYER', project, text }`. `chipFor` returns `{ label, tone, remainingText, yourTurn }` with "Time is up" for an `OPEN` round past its deadline.
    - Tests: grouping of each status, `needsMyAnswer` first then newest, each filter alone and combined, text match on the key case-insensitively, project list unique and sorted, chip text for each status.
    - _Requirements: R-GP-5.2, R-GP-5.3, R-GP-5.4, R-GP-5.5_

  - [x] 3.6 Round screen selection: `lib/roundScreen.js` and test
    - Read `src/frontend/questionReviewHelpers.js` (`shouldShowReview`) and `waitingHelpers.js` first. Export `selectScreen(state, error)`, `showCloseOnAnswer(state)`, `canRetryComparison(state, nowMs)`, `retryCooldownLeftMs(lastRetryMs, nowMs)`, and `answerCoverage(question, players)`.
    - `selectScreen` returns `NOT_PART` for a `FORBIDDEN` error, `START` for no round, `REVIEW`, `GENERATING`, or `PM_PREPARING` for `DRAFT`, `ANSWER` or `WAITING` for `OPEN`, `WAITING` for `CLOSED`, `REVEAL`, `RESOLVE`, `AGREED`, and `UNKNOWN` otherwise, using `pickView`, `shouldShowReview`, and `isViewerDone`. `canRetryComparison` is true for a PM, `CLOSED`, and at least 60 seconds since `closedAt` (use the constant from `waitingHelpers.js` if it exports one). `retryCooldownLeftMs` uses 30 seconds. `answerCoverage` returns `{ answered, total, partial }`.
    - Tests: every status and role combination in the `design.md` table, FORBIDDEN, PM close visibility, retry timing, coverage with fewer answers than players.
    - _Requirements: R-GP-7.1, R-GP-7.2, R-GP-7.5, R-GP-8.9, R-GP-9.4, R-GP-9.5, R-GP-10.7_

  - [x] 3.7 MCP info: `lib/mcpInfo.js` and test
    - Export `isAppId(value)` (UUID pattern), `buildMcpUrl(appId)` (returns the URL or `null` when the ID is invalid), and `MCP_TOOLS` (the five tools with a one-line purpose and `active` true for the first three, false for `report_tests` and `get_test_check`). Take purposes from the action descriptions in `manifest.yml`, shortened.
    - Tests: valid and invalid IDs, the exact URL `https://mcp.atlassian.com/forge/<id>`, tool list and active flags.
    - _Requirements: R-GP-17.2, R-GP-17.3, R-GP-17.5_

  - [x] 3.8 Examples to Markdown: `lib/examplesMarkdown.js` and test
    - Export `examplesToMarkdown(rows)` using the row shape from `buildRows` in `agreedExamplesHelpers.js` (`question`, `given`, `when`, `then`). Output one section per question with Given, When, Then lines. Empty input returns an empty string.
    - Tests: one row, several questions grouped, text with Markdown characters left as plain text, empty input.
    - _Requirements: R-GP-12.4_

  - [x] 3.9 User names: `lib/userNames.js` and test
    - Export `mergeUsers(cache, users)` (returns a new object keyed by account ID, never mutates) and `labelFor(author, cache)`. `author` is the result of `answerAuthor` from the barrel: for a user with a cached name return `"<name> (<Role>)"`, otherwise the role label; for text authors return their label; append " (you)" when `isYou`.
    - Tests: cached and uncached, simulated, you, cache immutability.
    - _Requirements: R-GP-10.3, R-GP-10.4, R-GP-18.8_

  - [x] 3.10 Owner runs: jest after groups 2 to 4.5
    - Run after task 4.5 is complete (or after removing the declined D1 or D2 functions from `api/resolvers.js`). Owner runs `npx jest` and expects every new test and every earlier test to pass.
    - _Requirements: R-GP-19.2, R-GP-19.6_

- [x] 4. Backend additions (gated on owner decisions D1 and D2)
  - [x] 4.1 Repository: `listAllActiveRounds` (needs D1)
    - Read `src/storage/kvsRepository.js` (`listActiveRounds`), `keys.js`, `repository.js`, and `sqlRepository.js`. Add `listAllActiveRounds(mode)` to `kvsRepository.js`: prefix `active-round#<mode>#` (build it in `keys.js` as a new helper `activeRoundModePrefix`), `limit(201)`, return `{ entries: [{ issueKey, roundId }], truncated }` with at most 200 entries. Add it to the interface comment in `repository.js`. Add the same method to `sqlRepository.js` only if that file implements the interface methods next to `listActiveRounds`.
    - Create `src/storage/kvsRepository.listAll.test.js` with a fake KVS (copy the fake used by the existing kvs repository test): prefix, cap, truncation, JUDGE entries not returned when mode is `LIVE`.
    - _Requirements: R-GP-18.1, R-GP-18.3, R-GP-20.1_

  - [x] 4.2 Service: `roundService.listAllMyRounds` (needs D1)
    - In `src/services/roundService.js` add `listAllMyRounds({ accountId })` inside `createRoundService` and return it with the other methods (this is the only edit to that file). Rules: require `accountId`; call `repo.listAllActiveRounds('LIVE')`; read rounds and players in batches of 25 with `Promise.all`; keep a round only if it is `LIVE`, not `DONE`, and the caller is the PM or a non-simulated Player; build each item field by field: `issueKey`, `projectKey` (the part before the last `-`), `status`, `mode`, `updatedAt`, `timerEndsAt`, `isPm`, `viewerRoles` (the caller's own non-simulated roles), `needsMyAnswer` (status `OPEN` and any own non-simulated row with `done !== true`); return `{ rounds, truncated }` sorted like `listMyRounds`.
    - Create `src/services/roundService.listAll.test.js` using the same fakes as the existing `roundService` tests: membership, simulated players ignored, JUDGE and DONE excluded, no round ID or answers in the output, field whitelist (compare keys), `truncated` passthrough, missing `accountId` is `FORBIDDEN`.
    - _Requirements: R-GP-18.1, R-GP-18.2, R-GP-18.3, R-GP-20.4_

  - [x] 4.3 Jira client: user reads (needs D2)
    - Read `src/services/jiraClient.js`. Add two GET-only functions using `api.asUser().requestJira`: `searchUsers(query)` (`GET /rest/api/3/user/search?query=...&maxResults=10`, URL-encoded) and `getUsersByIds(accountIds)` (one `accountId` query parameter per ID, up to 10, using the bulk user endpoint). Before coding, check the `GET /rest/api/3/user/bulk` operation in the Jira REST docs (design, not confirmed item 8) and note its scope in a code comment. Return raw arrays; whitelisting happens in the next task.
    - Add tests next to the existing jiraClient tests (new file `src/services/jiraClient.users.test.js`): encoded query, `maxResults`, ID list, only GET, error mapping like the other reads.
    - _Requirements: R-GP-18.4, R-GP-18.5, R-GP-18.6_

  - [x] 4.4 Service: `userDirectoryService` (needs D2)
    - Create `src/services/userDirectoryService.js` with `searchUsers({ query })` and `getUsers({ accountIds })`. Validate: query is a string of 2 to 100 characters after trimming; `accountIds` is an array of 1 to 10 strings that match the Atlassian account ID pattern used elsewhere in `src` (search for an existing pattern; if none, accept 1 to 128 characters of letters, digits, `:`, `-`, `_`); otherwise throw `AppError(INVALID_INPUT)`. Return only `{ users: [{ accountId, displayName, active }] }` (`getUsers` omits `active`). Never return email, avatar, or groups.
    - Create `src/services/userDirectoryService.test.js` with the Jira client injected or mocked: validation errors, whitelist (extra fields dropped), cap of 10, inactive users flagged.
    - _Requirements: R-GP-18.4, R-GP-18.5, R-GP-18.6_

  - [x] 4.5 Wire the resolvers
    - In `src/resolvers/index.js` add `listAllMyRounds`, `searchUsers`, and `getUsers` as `guarded(...)` resolvers (identity from `getCallerAccountId` via the wrapper, input from `stripIdentityFields`), export them like the others, and add three `resolver.define(...)` lines. Do not change any existing line. Skip the user resolvers if D2 was declined, and skip `listAllMyRounds` if D1 was declined.
    - Create `src/resolvers/globalPageResolvers.test.js`: each resolver passes the context `accountId` to the service and ignores an `accountId` in the payload, errors map through `toResolverError`, and the three names are defined.
    - _Requirements: R-GP-18.1, R-GP-18.4, R-GP-18.5, R-GP-18.6, R-GP-18.9_

  - [x] 4.6 Add the `read:jira-user` scope to `manifest.yml` (needs D2 and explicit owner approval)
    - Add `read:jira-user` to `permissions.scopes` with a comment that says it is used only by the user search and name lookup, with `asUser()`. Change nothing else. Skip this task if D2 was declined.
    - _Requirements: R-GP-18.7, R-GP-1.7_

  - [x] 4.7 Owner runs: deploy the backend additions
    - Owner runs `npx jest`, `forge lint`, `forge deploy --non-interactive -e development`, and, because a scope was added, `forge install --non-interactive --upgrade --site <site-url> --product jira --environment development`.
    - Nothing is called by hand here; the next groups exercise these resolvers. If `searchUsers` or `getUsers` fail with a scope error later, confirm the upgrade finished (`forge install list`).
    - _Requirements: R-GP-18.7, R-GP-19.6_

- [x] 5. UI foundation
  - [x] 5.1 Tokens and base styles
    - Replace `styles/base.css` and create `styles/tokens.css`. `tokens.css` defines `--sy-*` aliases once (surface, surface-raised, sunken, text, text-subtle, border, border-focus, brand, on-brand, success, warning, danger, info backgrounds and text, space 1 to 6, radius, font stack), each as `var(--ds-<token>, <fallback>)`. Confirm token names against the Atlassian design token list before writing and note any you could not confirm in a comment.
    - `base.css`: box-sizing reset, body font and colors, `h1` to `h3` sizes, `:focus-visible` outline using `--sy-border-focus`, `.sy-sr-only`, `.sy-skip-link`, the app shell grid (nav column from 900 px, top tab bar below), page container, `prefers-reduced-motion` handling, and `min-height: 100vh` on the root.
    - Import both from `main.jsx`.
    - _Requirements: R-GP-4.5, R-GP-4.7, R-GP-4.11, R-GP-4.12_

  - [x] 5.2 Primitive components
    - Create in `components/`: `Button.jsx` (variants primary, secondary, danger, subtle; `loading` and `disabled` states), `Chip.jsx` (text, tone, optional leading symbol), `Card.jsx`, `Spinner.jsx` (with a visible label), `EmptyState.jsx`, `Banner.jsx` (tones info, success, warning, error; `role="alert"` for error), `ErrorPanel.jsx` (takes any error, calls `toDisplayError` from the barrel, shows title, message, `details`, and "Try again" when `retryable`), `Field.jsx` (label, hint, error, wraps input or textarea with ids), `ProgressBar.jsx` (native `<progress>` with a text label). Create `styles/components.css` with the `sy-*` classes for all of them.
    - All text rendered as React text. No inline styles.
    - _Requirements: R-GP-3.7, R-GP-3.8, R-GP-4.9, R-GP-4.10, R-GP-4.14_

  - [x] 5.3 Dialog and tabs
    - Create `components/ConfirmDialog.jsx` wrapping `<dialog>` with `showModal()` and `close()` through a ref, props `open`, `title`, `children`, `confirmLabel`, `tone`, `onConfirm`, `onCancel`, `busy`. It focuses the first control on open, closes on Escape and Cancel, and restores focus to the element focused before opening. Create `components/Tabs.jsx` (roving tabindex, arrow keys, `role="tablist"`, `tab`, `tabpanel`). Create `styles/dialog.css`.
    - _Requirements: R-GP-4.7, R-GP-4.8, R-GP-4.9_

  - [x] 5.4 Hooks
    - Create in `hooks/`: `useRoute.js` (wraps `view.createHistory()`, falls back to in-memory history, exposes `route`, `navigate(name, params)`, `replace`, uses `parsePath` and `buildPath`), `useResolverCall.js` (runs an async function from `api/resolvers.js`, exposes `status`, `data`, `error`, `run`, `retry`, ignores late results), `useRound.js` (loads `getRoundState(issueKey)` with the shared `roundStateReducer`, quiet `reload` that keeps the screen visible, `retry`, 15-second spinner limit, reloads when the tab becomes visible), `usePolling.js` (calls a callback every `delay` ms, pauses while `document.hidden`, runs once on becoming visible, accepts `null` to stop), `useNow.js`, and `useAnnounce.js` (React context with `AnnounceProvider`, `useAnnounce()` returning `announce(message)`).
    - Hooks hold no business rules: they call the pure functions from `lib/`.
    - _Requirements: R-GP-4.2, R-GP-4.3, R-GP-4.14, R-GP-7.6, R-GP-9.6, R-GP-9.7_

  - [x] 5.5 App shell, routes, and view stubs
    - Create `components/AppShell.jsx`: skip link, left nav (or top tabs below 900 px) with Home, Start a round, Test Check, Bug Check, Judge Mode, Settings, "Soon" chips on the three placeholders (from `CAPABILITIES`), `<main id="content">`, the `AnnounceProvider` and a polite live region, and `view.changeWindowTitle(titleFor(route))` on route change. Replace `App.jsx` with a route switch using `useRoute`, passing the props below. Unknown routes render Home with the notice "That page does not exist.".
    - Create one stub file for each view with a default export that renders a heading and "This screen is not built yet.": `views/HomeView.jsx` (`{ navigate, notice }`), `StartRoundView.jsx` (`{ initialKey, navigate, embedded }`), `RoundDetailView.jsx` (`{ issueKey, navigate }`), `GeneratingView.jsx` (`{ state, reload, readOnly }`), `QuestionReviewView.jsx` (`{ state, reload }`), `AnswerView.jsx` (`{ state, reload }`), `WaitingView.jsx` (`{ state, reload }`), `RevealView.jsx` (`{ state, reload }`), `ResolveView.jsx` (`{ state, reload }`), `AgreedExamplesView.jsx` (`{ issueKey, state }`), `TestCheckView.jsx`, `BugCheckView.jsx`, `JudgeView.jsx`, `SettingsView.jsx` (no props). Later tasks replace the stubs and must keep these prop names.
    - _Requirements: R-GP-4.1, R-GP-4.2, R-GP-4.4, R-GP-4.9, R-GP-4.13, R-GP-13.5_

  - [x] 5.6 Owner runs: build and look at the shell
    - Owner runs `npm run build:ui`, `forge deploy --non-interactive -e development`, then opens the page. Check: left nav at wide width, top tabs when the window is below 900 px, "Soon" chips, the page title changes with the route, direct open of `/settings` from the URL (reload the page on that path), light and dark theme follow Jira.
    - _Requirements: R-GP-4.1, R-GP-4.2, R-GP-4.5, R-GP-4.6, R-GP-19.6_

- [x] 6. Home / My rounds
  - [x] 6.1 Filters component
    - Create `components/RoundFilters.jsx`: status group select, role select, project select (from `projectOptions`), text input, and a "Clear filters" button, all labelled. It is controlled: `{ filters, projects, onChange }`. Use `STATUS_GROUPS` from `lib/roundList.js` for the options.
    - _Requirements: R-GP-5.5_

  - [x] 6.2 Open-by-key component
    - Create `components/FindByKey.jsx`: a labelled input and "Open" button, normalizes with trim and uppercase, validates with `isValidIssueKey`, shows an inline error, and calls `onOpen(key)`. Props: `{ onOpen, label, hint }`. Also used by Start.
    - _Requirements: R-GP-5.9, R-GP-6.1_

  - [x] 6.3 Home view
    - Replace `views/HomeView.jsx`. Load with `useResolverCall(listAllMyRounds)`, reload when the tab becomes visible, tick `useNow(30000)` for countdowns. Show: optional `notice` banner, `RoundFilters`, a list of `Card` items built with `chipFor` (issue key as a button that calls `navigate('round', { issueKey })`, status `Chip`, role chips, remaining time, "Your turn" chip, last update), the truncation banner, `FindByKey`, and the empty state with a "Start a round" button. Loading, error (`ErrorPanel` with retry), and empty states per R-GP-4.14.
    - _Requirements: R-GP-5.1, R-GP-5.2, R-GP-5.3, R-GP-5.4, R-GP-5.6, R-GP-5.7, R-GP-5.8, R-GP-5.9, R-GP-5.10, R-GP-4.14_

  - [x] 6.4 Owner runs: build and check Home
    - Owner runs `npm run build:ui` and deploys. Check with a PM account that has a round and a player account that was invited: cards appear with the right chips, "Your turn" shows for the player, filters narrow the list, a card opens `/round/<KEY>` (stub for now), the open-by-key box rejects `abc`, and a user with no rounds sees the empty state.
    - _Requirements: R-GP-5.1, R-GP-5.5, R-GP-19.6_

- [x] 7. Start and prepare a round
  - [x] 7.1 Start round view
    - Replace `views/StartRoundView.jsx`. Key input (`FindByKey`-style normalization, prefill from `initialKey`), then on a valid key run `getRiskPreview` and `getAgreedExamples` in parallel, show the risk summary (reuse the shape `risk.level` and `risk.flags` as `src/frontend/views/RiskSummary.jsx` does; read that file first) and a compact list of saved agreed examples, then a "Start round" button that calls `startRound`. Handle `reused: true`, errors with `ErrorPanel` keeping the key, and navigate to the round on success. When `embedded` is true, hide the key input and use `initialKey`.
    - _Requirements: R-GP-6.1, R-GP-6.2, R-GP-6.3, R-GP-6.4, R-GP-6.5, R-GP-7.3_

  - [x] 7.2 Generating view
    - Replace `views/GeneratingView.jsx`. Show a spinner with "Writing questions", the elapsed time, and poll with `usePolling` and `nextPollDelayMs` calling `reload`. For `generation === 'ENQUEUE_FAILED'` stop and offer "Try again" (`retryAction(state)`: `regenerateQuestions` or `startRound`). When `readOnly` is true show "The PM is preparing this round" and no actions.
    - _Requirements: R-GP-6.6, R-GP-6.12_

  - [x] 7.3 Invite form and user search
    - Create `components/UserSearch.jsx`: a labelled combobox-style input (`role="combobox"` with a listbox), debounced `searchUsers` after 2 characters, keyboard selection, and on any failure switch to a plain "Account ID" text input with a one-line notice. Create `components/InviteForm.jsx`: current players by role (`summarizePlayers`), `UserSearch`, role select from `INVITE_ROLE_OPTIONS`, "Invite me as my AI agent" (account ID from `view.getContext()`), `inviteRule` messages, `invitePlayers` call, errors with `ErrorPanel`, reload on success. Create `styles/InviteForm.css`.
    - _Requirements: R-GP-6.8, R-GP-6.9, R-GP-18.8_

  - [x] 7.4 Approve panel
    - Create `components/ApprovePanel.jsx`: time limit select from `TIME_LIMIT_OPTIONS` (default `DEFAULT_TIME_LIMIT_MINUTES`), the reasons from `approvalReasons(state)` as a list, "Approve and open round" disabled until there are none, call `approveQuestions`, show `error.details` for `INVALID_INPUT`, reload on success. Props: `{ state, reload }`.
    - _Requirements: R-GP-6.10, R-GP-6.11_

  - [x] 7.5 Question review view
    - Replace `views/QuestionReviewView.jsx`. List questions (sorted, with `why_asked` and source references), per question edit (text area, length rules from `questionEditHelpers`), remove, an "Add a question" form, "Regenerate questions" with `regenerationsLeft` and `MAX_REGENERATIONS`, then `InviteForm` and `ApprovePanel`. Use `updateQuestion`, `addQuestion`, `removeQuestion`, `regenerateQuestions` from `api/resolvers.js`. Read `src/frontend/views/QuestionReview.jsx` and `components/QuestionActions.jsx` first and keep the same rules.
    - _Requirements: R-GP-6.7_

  - [x] 7.6 Owner runs: build and check the start flow
    - Owner runs `npm run build:ui` and deploys. As a PM: start a round from `/start`, watch generating, edit and add a question, invite a DEV and QA (and yourself as AI), pick a time limit, approve. Check the same on `/round/<KEY>` for a round started in the issue panel. As a second user: see "The PM is preparing this round" while in DRAFT. Also try a key you cannot read and a key that does not exist.
    - _Requirements: R-GP-6.3, R-GP-6.7, R-GP-6.8, R-GP-6.11, R-GP-19.6_

- [x] 8. Round detail: answer, wait, reveal, resolve, agreed
  - [x] 8.1 Round detail container and status stepper
    - Replace `views/RoundDetailView.jsx` and create `components/StatusStepper.jsx` (Preparing, Answering, Comparing, Revealed, Resolving, Done, current step marked with text and `aria-current="step"`). The container uses `useRound(issueKey)`, shows the header (issue key as `h1`, stepper, role chips, "Open issue in Jira" via `router.open({ target: 'issue', issueKey })`, "Refresh", sandbox banner when `mode === 'JUDGE'`), and switches on `selectScreen(state, error)` to the views in the `design.md` table, passing `{ state, reload }`. `START` renders `StartRoundView` with `embedded` plus the agreed examples view when examples exist. `NOT_PART` shows "You are not part of this round" with a link home. Announce status changes with `useAnnounce`.
    - _Requirements: R-GP-7.1, R-GP-7.2, R-GP-7.3, R-GP-7.4, R-GP-7.5, R-GP-7.6, R-GP-7.7, R-GP-9.8_

  - [x] 8.2 Answer view
    - Replace `views/AnswerView.jsx`. Read `src/frontend/views/AnswerForm.jsx` first. One card per question (sorted, `why_asked`, `sourceRefLabel` list), a textarea each with a counter against `MAX_ANSWER_LENGTH`, initial texts from `buildInitialTexts`, save with `validateAnswers`, `changedQuestionIds`, `buildSubmitPayload` through `submitAnswer`, a saved or error line per question, role picker when `viewerRoles` has more than one entry, the text "Only you can see your answers until the reveal.", the countdown from `formatRemaining` ticking with `useNow`, one reload at the deadline using `deadlineRefreshDelayMs`, `INVALID_STATE` handling (reload, then "This round is no longer accepting answers."), and for the PM "Close round now" (`showCloseOnAnswer`) with a `ConfirmDialog` that says unanswered Players are left out. No answer text is stored outside component state.
    - _Requirements: R-GP-8.1, R-GP-8.2, R-GP-8.3, R-GP-8.4, R-GP-8.5, R-GP-8.6, R-GP-8.7, R-GP-8.8, R-GP-8.9, R-GP-8.10, R-GP-3.4, R-GP-3.9_

  - [x] 8.3 Waiting view
    - Replace `views/WaitingView.jsx`. Read `src/frontend/views/WaitingView.jsx` and `waitingHelpers.js` first. Show "x of y players done" with `ProgressBar`, a done or waiting line per role (no names), "Comparing answers" and the time since `closedAt` for `CLOSED`, polling with `usePolling` and `nextPollDelayMs`, and for the PM: "Close round now" (`ConfirmDialog`) while `OPEN`, and "Retry comparison" (`canRetryComparison`, 30-second cooldown after success with an explanation) while `CLOSED`.
    - _Requirements: R-GP-9.1, R-GP-9.2, R-GP-9.3, R-GP-9.4, R-GP-9.5, R-GP-9.6, R-GP-9.7_

  - [x] 8.4 Reveal view
    - Replace `views/RevealView.jsx`. Read `src/frontend/views/RevealView.jsx` and `revealHelpers.js` first. Show the `summaryItems` row, one `Card` per question from `state.reveal.questions` with the verdict `Chip` (`verdictLabel`, `verdictAppearance` mapped to tones), the reason, "Automatic comparison unavailable" for `fallback`, "AI said X" (`aiSaidText`) with the overrider, answer groups in a grid (`groupTitle`, one block per answer with `labelFor`), "n of m players answered" and "based on partial answers" from `answerCoverage`, override controls from `overrideControls` calling `overrideVerdict` then `reload`, `getUsers` for real people's names (merge into a cache with `mergeUsers`; on failure keep role labels), and "Start resolution" for the PM (`startResolution`) or "Waiting for the PM to start resolution." for others. Create `styles/RevealView.css` for the grid.
    - Render answers only from `state.reveal` (never from other fields while `answersRevealed` is false).
    - _Requirements: R-GP-10.1, R-GP-10.2, R-GP-10.3, R-GP-10.4, R-GP-10.5, R-GP-10.6, R-GP-10.7, R-GP-10.8, R-GP-10.9, R-GP-10.10, R-GP-3.5_

  - [x] 8.5 Examples editor
    - Create `components/ExamplesEditor.jsx`: list examples grouped by question, edit Given, When, Then fields with the limits from `constants.js` and validation from `resolutionHelpers.js`, add an example per question (up to `MAX_EXAMPLES`), remove, calling `updateExample`, `addExample`, `removeExample` and reloading. Read-only mode when `readOnly` is true. Props: `{ state, examples, readOnly, reload }`.
    - _Requirements: R-GP-11.4, R-GP-11.7_

  - [x] 8.6 Resolve view
    - Replace `views/ResolveView.jsx`. Use `Tabs` with "Resolution" and "Results" (`RevealView`). In "Resolution": for the PM, per question the options from `answerOptions` plus "Write my own" (`CUSTOM_CHOICE`) with the length limit, initial values from `state.decisions`, "Save decisions" through `saveDecisions`; the drafting state (`state.drafting`), polling until ready and a note when the fallback drafted them; `ExamplesEditor`; and "Approve examples" with a `ConfirmDialog` built from `confirmationLines(state)`, disabled with `approveDisabledReason`, calling `approveExamples`, a "last save to Jira failed" banner from `lastSaveFailed`, and the sandbox texts for `JUDGE` rounds. Read `src/frontend/views/ResolutionView.jsx`, `ResolvingScreen.jsx`, and `components/ApproveExamplesControl.jsx` first and keep their rules. Non-PM users get the read-only examples.
    - _Requirements: R-GP-11.1, R-GP-11.2, R-GP-11.3, R-GP-11.5, R-GP-11.6, R-GP-11.7, R-GP-11.8, R-GP-11.9, R-GP-3.6_

  - [x] 8.7 Agreed examples view
    - Replace `views/AgreedExamplesView.jsx`. Use `state` when given, else call `getAgreedExamples(issueKey)`; render `buildViewModel` rows (given, when, then per question), approver, `formatApprovalDate`, `supersedes`, `READ_ONLY_NOTE`, the server `warning`, an empty state "This story has not been aligned yet", and "Copy as Markdown" using `examplesToMarkdown` and `navigator.clipboard.writeText` with an `aria-live` confirmation and a failure message. Read `src/frontend/views/AgreedExamplesView.jsx` first.
    - _Requirements: R-GP-12.1, R-GP-12.2, R-GP-12.3, R-GP-12.4, R-GP-12.5_

  - [x] 8.8 Owner runs: build and check the whole round
    - Owner runs `npm run build:ui` and deploys. With three accounts (PM, DEV, QA) run a round to DONE on the page, mixing the issue panel and the page: answer, check waiting counts and the PM close button on the answer screen, reveal, an override, resolution, drafted examples, approval, agreed examples, and "Copy as Markdown". Confirm in Jira that the issue property holds the examples.
    - _Requirements: R-GP-8.1, R-GP-9.1, R-GP-10.1, R-GP-11.5, R-GP-12.1, R-GP-19.6_

- [x] 9. Placeholder screens
  - [x] 9.1 Coming-soon component and Test Check screen
    - Create `components/ComingSoon.jsx` (page header slot, "Coming soon" chip, summary, bullet list, "What it needs" note, children for the example preview and the disabled form; the disabled controls use `aria-disabled="true"`, `tabIndex={-1}`, and are described by an "unavailable" text). Replace `views/TestCheckView.jsx` per R-GP-14: explanation, a static labelled example result using the final layout (examples sorted `CONTRADICTS`, `MISSING`, `COVERED`, then `UNMATCHED` tests), the disabled report form fields, and the `report_tests` and `get_test_check` note. Gate with `isEnabled('testCheck')` and keep a code comment that shows where the connected component will be rendered (design, "Placeholders and capability flags"); do not create the connected component now. Create `styles/ComingSoon.css`. No resolver call.
    - _Requirements: R-GP-13.2, R-GP-13.4, R-GP-14.1, R-GP-14.2, R-GP-14.3, R-GP-14.4_

  - [x] 9.2 Bug Check screen
    - Replace `views/BugCheckView.jsx` per R-GP-15 using `ComingSoon`: the explanation, a static labelled example (developer reading beside the QA report, verdict `DIFFERENT` with a clarify prompt), and the disabled reading form. Gate with `isEnabled('bugCheck')`. No resolver call.
    - _Requirements: R-GP-13.2, R-GP-13.4, R-GP-15.1, R-GP-15.2, R-GP-15.3_

  - [x] 9.3 Judge Mode screen
    - Replace `views/JudgeView.jsx` per R-GP-16 using `ComingSoon`: the explanation, the text "Sandbox, nothing is written to Jira", disabled "Start demo" and "Reset" actions, and a static labelled preview of the five steps. Gate with `isEnabled('judgeMode')`. Send no `mode: 'JUDGE'` and call no resolver.
    - _Requirements: R-GP-13.2, R-GP-13.4, R-GP-16.1, R-GP-16.2, R-GP-16.3, R-GP-3.10_

- [x] 10. Settings / About
  - [x] 10.1 Settings view
    - Replace `views/SettingsView.jsx` per R-GP-17: name, tagline, five-step description, the MCP URL from `buildMcpUrl(__APP_ID__)` with "Copy URL" (clipboard, `aria-live` confirmation) or the `<appId>` pattern when invalid, the admin step text, the tool list from `MCP_TOOLS` with "not active yet" on two, the Rovo agent text, plain privacy rules, the version from `__APP_VERSION__`, and documentation links opened with `router.open`. Guard the build constants with `typeof __APP_ID__ !== 'undefined'`. Read the Connected apps steps in `MCP-TOOLS-TESTING.md` section 2 and keep the wording consistent.
    - _Requirements: R-GP-17.1, R-GP-17.2, R-GP-17.3, R-GP-17.4, R-GP-17.5, R-GP-17.6, R-GP-17.7, R-GP-17.8, R-GP-17.9_

  - [x] 10.2 Owner runs: build and check placeholders and Settings
    - Owner runs `npm run build:ui` and deploys. Check the three placeholders (disabled controls are not focusable, the preview is labelled), Settings shows the real app ID in the MCP URL, "Copy URL" works, and links open with the confirmation prompt.
    - _Requirements: R-GP-14.3, R-GP-17.2, R-GP-19.6_

- [x] 11. Documentation and manual verification
  - [x] 11.1 Manual checklist file
    - Create `GLOBAL-PAGE-UI-TESTING.md` in the repository root in the style of `MCP-TOOLS-TESTING.md`: prerequisites, build and deploy order, tunnel steps (two terminals), the not-confirmed items from `design.md` each as a check box, and result check boxes for tasks 11.4 to 11.8. Include the installed `@forge/bridge` version line (open item D6).
    - _Requirements: R-GP-19.5, R-GP-2.7_

  - [x] 11.2 README section
    - Append a "Global page UI" section to `README.md`: what it is, the folder, `install:ui`, `build:ui`, `dev:ui`, "run `npm run build:ui` before `forge lint` and `forge deploy`", and a link to `GLOBAL-PAGE-UI-TESTING.md`.
    - _Requirements: R-GP-2.5, R-GP-2.7_

  - [x] 11.3 Owner runs: final automated checks
    - Owner runs `npx jest` (all green, compare with the count from task 2.4), `npm run build:ui`, `forge lint`, `forge deploy --non-interactive -e development`. Open `build/assets` and confirm there is no `.map` file and the folder is small (note total size and file count against the quotas in `design.md`).
    - _Requirements: R-GP-19.2, R-GP-2.3, R-GP-1.7, R-GP-19.6_

  - [x] 11.4 Manual check: theme, keyboard, responsive
    - Owner follows `GLOBAL-PAGE-UI-TESTING.md`: light and dark theme switch without reload, tab through every screen with no mouse (focus visible, dialogs trap and restore focus, Escape closes), widths 360, 768, 1280, and 1600 px with no horizontal scroll, reduced-motion setting, color contrast in both themes with the browser tools, screen reader announcements for save, status change, and copy.
    - _Requirements: R-GP-4.5, R-GP-4.6, R-GP-4.7, R-GP-4.8, R-GP-4.9, R-GP-4.10, R-GP-4.11, R-GP-4.12_

  - [x] 11.5 Manual check: privacy and roles
    - Owner uses two or three accounts: while a round is `OPEN` or `CLOSED`, no screen shows another Player's answer (also check the browser network tab responses for `getRoundState`), a non-PM sees no PM controls, a non-member opening `/round/<KEY>` sees "You are not part of this round", a user who cannot read an issue cannot start a round on it, changing the key in the URL grants nothing.
    - _Requirements: R-GP-3.4, R-GP-3.5, R-GP-3.6, R-GP-7.5_

  - [x] 11.6 Manual check: placeholders and capability flags
    - Owner confirms the three placeholder screens make no resolver call (network tab), the "Soon" chips show, and that setting a flag to `true` in `capabilities.js` without the resolvers makes `npx jest` fail (then reverts the change).
    - _Requirements: R-GP-13.2, R-GP-13.3, R-GP-13.5_

  - [x] 11.7 Manual check: existing modules unchanged
    - Owner opens the issue panel and the project page on a story with a round and confirms they work as before (answer, wait, reveal, resolve, full-view link), and that the Rovo agent and an MCP client still work.
    - _Requirements: R-GP-1.4, R-GP-20.1, R-GP-20.2_

  - [x] 11.8 Manual check: tunnel and a clean second site
    - Owner runs `npm run dev:ui` and `forge tunnel` in Chrome or Firefox, changes a heading, rebuilds, and sees the change after a refresh. Then installs the deployed app on a second site (or a fresh demo site) that never had dev tools enabled: Apps menu entry appears, Home loads, a round can be started and answered, and no dev-only control appears.
    - _Requirements: R-GP-2.7, R-GP-1.5, R-GP-1.6, R-GP-19.5_

- [x] 12. Owner-approved changes (decisions 5 to 8)

  Order: A (bug fix, runs first), C (font), D (responsive nav), B backend, B UI, then Owner-run checks. Design: "Owner-approved changes (decisions 5 to 8)" in `design.md`. Tasks 12.1 to 12.4 do not depend on any other group 12 task.

  - [x] 12.1 Fix `listAllActiveRounds` paging in the KVS repository
    - Read `src/storage/kvsRepository.js` (`listAllActiveRounds`, `MAX_ALL_ACTIVE_ROUNDS`, imports) first. Add a constant `KVS_PAGE_SIZE = 100` with a comment: the Forge `kvs.query().limit()` maximum is 100 (default 10), `.cursor(after)` continues a query, and `getMany()` returns `{ results, nextCursor }`. Replace the single `limit(MAX_ALL_ACTIVE_ROUNDS + 1)` call with a loop of at most 2 pages: each page is `kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(KVS_PAGE_SIZE)`, plus `.cursor(nextCursor)` from page 2 on, then `.getMany()`. Stop after page 1 when no `nextCursor` is returned. Keep the existing valid-entry filter, concatenate pages, return `entries.slice(0, MAX_ALL_ACTIVE_ROUNDS)` and `truncated: true` only when the last page read still has a `nextCursor`. Never return or store the cursor. Update the JSDoc and keep the return shape. Do not edit `sqlRepository.js` here.
    - _Requirements: R-GP-21.1, R-GP-21.2, R-GP-21.3, R-GP-21.4, R-GP-21.5_

  - [x] 12.2 Update the KVS test fake and add paging tests
    - In `src/storage/kvsRepository.listAll.test.js`, read the existing fake first. Make the fake query support `.limit(n)` (throw an `Error('limit exceeds 100')` when n is above 100; a missing limit means 10), `.cursor(after)` (resume after that key), and `getMany()` returning `{ results, nextCursor }` with `nextCursor` set only when more matching keys remain. Keep every existing test passing: the existing 200 and 205 entry tests now exercise two pages. Add tests: (a) the fake records every limit and the test asserts none is above 100; (b) under 100 entries makes exactly one query call; (c) 150 entries uses two pages, `truncated: false`; (d) exactly 200 entries gives 200 entries and `truncated: false`; (e) 201 entries gives 200 entries and `truncated: true`; (f) a cursor is never present in the returned object. Update the file header comment.
    - _Requirements: R-GP-21.1, R-GP-21.2, R-GP-21.3, R-GP-21.7_

  - [x] 12.3 Check the SQL repository equivalent
    - Read `src/storage/sqlRepository.js` `listAllActiveRounds` (around line 271): it runs `SELECT ... LIMIT 201` and returns 200 entries with `truncated`. Confirm that this is correct and leave the logic unchanged. Add one sentence to the existing comment saying the 100-value limit applies to KVS queries only.
    - _Requirements: R-GP-21.6_

  - [x] 12.4 Owner runs: jest, deploy, and reload Home
    - Owner runs `npx jest src/storage` (all green), then `npx jest` (full suite), `forge lint`, and `forge deploy --non-interactive -e development`. Then reloads Home in the Symmetry global page and confirms the round list loads with no error, and that `forge logs -e development -n 50 --since 15m` shows no KVS "limit" error. Record the jest count.
    - _Requirements: R-GP-21.1, R-GP-21.3, R-GP-19.6_

  - [x] 12.5 Owner runs: install the font package
    - Owner runs `npm --prefix static/symmetry-app install @fontsource-variable/bricolage-grotesque`, confirms the package appears under `dependencies` in `static/symmetry-app/package.json` and that `static/symmetry-app/node_modules/@fontsource-variable/bricolage-grotesque/wght.css` exists. This must happen before the build in task 12.21.
    - _Requirements: R-GP-2.10, R-GP-23.1, R-GP-19.6_

  - [x] 12.6 Font import and tokens
    - Read `static/symmetry-app/src/main.jsx`, `styles/tokens.css`, and `styles/base.css`. In `main.jsx`, add `import '@fontsource-variable/bricolage-grotesque/wght.css';` as the first import, with a comment citing owner decision 7 (OFL 1.1, same-origin files emitted by Vite). In `tokens.css`, set `--sy-font-sans` to `"Bricolage Grotesque Variable"` followed by the existing system stack, and add `--sy-font-body` holding the existing system stack. In `base.css`, set `body`, form fields, and long-text classes to `--sy-font-body`, and headings, nav, buttons, chips, and the brand to `--sy-font-sans`. Add a comment that records the decision (design, section C) and where to change it. Do not edit any file under `node_modules`.
    - _Requirements: R-GP-23.1, R-GP-23.2, R-GP-23.3_

  - [x] 12.7 Allow-list the font package and confirm the build settings
    - In `static/symmetry-app/src/static/customUiCompliance.test.js`, change `ALLOWED_PACKAGES` to also contain exactly `'@fontsource-variable/bricolage-grotesque/wght.css'`, with a comment: "Owner decision 7 (global-page-ui): bundled Bricolage Grotesque font, SIL OFL 1.1, served from the same origin." If the import scan treats `.css` specifiers differently from packages, read that code and make the smallest change so that this one specifier passes and any other CSS or package import still fails. Add a test case or assertion that a different `@fontsource` package is rejected. Read `static/symmetry-app/vite.config.mjs` and confirm `assetsInlineLimit: 0` and `base: './'`; do not change them. Add a comment in the test's CSS scan section that `node_modules` CSS (the font's relative `url()`) is not scanned and is same-origin after the build.
    - _Requirements: R-GP-23.4, R-GP-23.5, R-GP-23.6, R-GP-19.3_

  - [x] 12.8 Menu state helper and test
    - Create `static/symmetry-app/src/lib/menuState.js` exporting `MENU_EVENTS` (`toggle`, `escape`, `select`, `route-change`) and `nextMenuState(open, event)`: `toggle` flips the value, the other three return `false`, an unknown event returns the unchanged boolean. Create `menuState.test.js` as a table of cases, including an unknown event and a non-boolean `open` (treated as `false`).
    - _Requirements: R-GP-24.3, R-GP-24.4, R-GP-24.5_

  - [x] 12.9 AppShell: compact top bar and Menu toggle
    - Read `components/AppShell.jsx` and its CSS first. Add one `useState` value `menuOpen` (default false), updated only through `nextMenuState`. Render a top bar element with the brand and a `button` labelled "Menu" with `type="button"`, `aria-expanded={menuOpen}`, `aria-controls="symmetry-nav"`, and a ref. Give the nav list `id="symmetry-nav"` and set `data-open={menuOpen ? 'true' : 'false'}` on the `nav` element (no inline `style`). Add an `onKeyDown` handler on the nav wrapper: on Escape, when the menu is open, close it and call `buttonRef.current.focus()`. Selecting an item calls the existing navigate function and then closes the menu. Close the menu when the route changes. Keep the "Soon" chips, the skip link, `aria-current`, and the live region unchanged.
    - _Requirements: R-GP-24.1, R-GP-24.2, R-GP-24.3, R-GP-24.4, R-GP-24.5, R-GP-24.8, R-GP-24.9_

  - [x] 12.10 Shell CSS: three width ranges
    - In the shell stylesheet (read it first), replace the 900 px tab-bar rules with: below 900 px, show the top bar and Menu button, hide the nav list unless `[data-open='true']`, and show it as an absolutely positioned dropdown list under the top bar with a border, raised surface, and full-width items; 900 px to 1099 px, a `12rem` sticky left nav with smaller item padding, Menu button hidden; 1100 px and above, the `16rem` sticky left nav. Wrap any dropdown transition in `@media (prefers-reduced-motion: no-preference)`. Items need a visible `:focus-visible` outline and a minimum 40 px tap height. Check that `main` has `min-width: 0` and long words wrap (`overflow-wrap: anywhere`) so nothing scrolls horizontally at 360 px. Use only `--sy-*` tokens and no inline style.
    - _Requirements: R-GP-24.1, R-GP-24.6, R-GP-24.7, R-GP-24.8, R-GP-4.11, R-GP-4.12_

  - [x] 12.11 Visual hierarchy and card density polish
    - Read `styles/base.css` and the component stylesheets. Apply the polish from design section D: spacing only from `--sy-space-*`, page padding that is smaller below 900 px, one size per heading level (`h1` largest, one weight), card padding and gap of `--sy-space-4`, secondary text in `--sy-text-subtle`, and consistent chip height. Change CSS only. Do not change any text, route, class name used by a test, or component logic. Keep contrast token pairs unchanged.
    - _Requirements: R-GP-24.10, R-GP-4.5_

  - [x] 12.12 `jiraClient.searchJql`: optional page token
    - Read `src/services/jiraClient.js` and its test. Add an optional fourth parameter `nextPageToken` to `searchJql(jql, fields, maxResults, nextPageToken)`. Put it in the JSON body as `nextPageToken` only when it is a non-empty string. Add a test (in the existing client test file, or a new `jiraClient.searchJql.test.js` next to it) that checks: no token leaves the body unchanged, a token appears in the body, and an empty string is omitted. Existing callers (`contextService`) are not changed.
    - _Requirements: R-GP-22.2, R-GP-22.4_

  - [x] 12.13 Story search service
    - Create `src/services/storySearchService.js` with comments in the style of `roundService.js`. Export pure `buildStoryJql({ text, projectKey })`, `validateStorySearchInput(input)`, `toStory(issue, activeKeys)`, and `createStorySearchService({ client, repo })` returning `searchStories(input)`. Rules from design section B: validate first (text at most 100 characters, `projectKey` against `PROJECT_KEY_PATTERN`, `cursor` a string of at most 2,000 characters) and throw an `AppError` with the existing invalid-input code (read `errors.js` for its name); JQL base `issuetype in standardIssueTypes()`; escape or strip text as in the design table; never concatenate unescaped input; call `client.searchJql(jql, ['summary','status','issuetype','project','updated'], 20, cursor)`; filter issues to `hierarchyLevel === 0` and not named Bug (case-insensitive); read `repo.listAllActiveRounds('LIVE')` inside try/catch (on failure `hasActiveRound` is false for all); return only the whitelisted fields, with `summary` cut to 255 characters, and `nextPageToken` (string or `null`). If the client result is not ok, map the status to an `AppError` the way `contextService` or `roundService` does (401 and 403 to `FORBIDDEN`, others to the existing generic upstream code) and return no story data. Use `asUser` only (through the existing client). No AI call.
    - _Requirements: R-GP-22.1, R-GP-22.2, R-GP-22.3, R-GP-22.4, R-GP-22.5, R-GP-22.6, R-GP-22.7, R-GP-22.8, R-GP-22.9, R-GP-22.10, R-GP-22.11, R-GP-22.12_

  - [x] 12.14 Story search service tests
    - Create `src/services/storySearchService.test.js` with a fake client and fake repo. Cover: JQL for empty input; `project = "ABC"` added for a valid key and rejected for `abc"; DROP` and for lowercase; text with `"`, `\`, `*`, `(`, `)`, `~`, and emoji is escaped or stripped so the JQL has balanced quotes and none of the stripped characters; text that is only special characters omits the text clause; an issue-key-shaped text adds the `key = "ABC-12"` alternative; text of 101 characters returns the invalid-input error and the client is not called; the client receives max 20 and the cursor; epics (`hierarchyLevel` 1), `Bug`, and `bug` issues are dropped; the result has exactly the whitelisted keys (add a hostile issue with extra fields such as `description` and `assignee` and assert they are absent); `hasActiveRound` is true only for keys in the live index and the repo is called with `'LIVE'` only; a repo failure still returns stories with `hasActiveRound: false`; a failed client result returns an error and no stories; `nextPageToken` is passed through and is `null` when absent.
    - _Requirements: R-GP-22.3, R-GP-22.5, R-GP-22.6, R-GP-22.7, R-GP-22.8, R-GP-22.9, R-GP-22.10, R-GP-22.11, R-GP-22.12_

  - [x] 12.15 Resolver `searchStories` and its test
    - Read `src/resolvers/index.js` (how `listAllMyRounds` is built, error mapping, how the service dependencies are created) and add `resolver.define('searchStories', ...)` that builds the service with the existing Jira client and repository, passes `{ text, projectKey, cursor }` from the payload only (no caller identity from the payload), and returns the result or `{ error: { code, message } }` like the neighboring resolvers. Add a resolver test next to the existing resolver tests (follow the pattern of the `listAllMyRounds` resolver test): the resolver is defined, a service error becomes `{ error }`, extra payload fields are ignored, and a successful call returns only `stories` and `nextPageToken`. Do not edit `manifest.yml` (no new scope, no new function).
    - _Requirements: R-GP-22.1, R-GP-22.2, R-GP-22.8, R-GP-22.12, R-GP-22.19_

  - [x] 12.16 UI API function `searchStories` and test
    - In `static/symmetry-app/src/api/resolvers.js` add `searchStories({ text, projectKey, cursor })` that calls `callResolver('searchStories', payload)` and sends only the keys that are non-empty strings. Extend the existing api test (`api/resolvers.test.js`, read it first) with: the resolver name, an empty payload when nothing is given, and no extra keys. Confirm that `customUiCompliance.test.js` check 7 (resolver names must be defined) now needs `searchStories` defined in `src/resolvers/index.js`, which task 12.15 does.
    - _Requirements: R-GP-22.1, R-GP-22.19, R-GP-3.3_

  - [x] 12.17 Story picker pure logic and test
    - Create `static/symmetry-app/src/lib/storyPicker.js` exporting `DEBOUNCE_MS = 300`, `MAX_TEXT_LENGTH = 100`, `projectOptionsFromStories(stories)` (unique project keys from loaded results, sorted, as `{ value, label }`), `mergePages(previous, next)` (append, drop duplicate `issueKey`), `isStaleResponse(requestId, latestId)`, and `normalizeSearchText(text)` (trim, cut to 100 characters). Create `storyPicker.test.js` with table cases for each (duplicates, empty input, stale and fresh requests, text of 150 characters).
    - _Requirements: R-GP-22.13, R-GP-22.17_

  - [x] 12.18 Story picker component and styles
    - Create `components/StoryPicker.jsx` and `styles/StoryPicker.css`. Props: `{ onSelect, selectedKey }`. A labelled search `input` (debounce with `setTimeout` and a `useEffect` cleanup, `DEBOUNCE_MS`), an optional labelled project `select` built from `projectOptionsFromStories` (hidden when there are fewer than 2 projects), a `ul` of rows where each row is a `button` showing the issue key, the summary as plain text, a status chip with text, and a "Round running" chip when `hasActiveRound`, with `aria-pressed` for the selected row. Loading, empty ("No stories found"), and error states (with a retry button using `toDisplayError`) as the other screens do. "Load more" when `nextPageToken` exists, which appends with `mergePages`. Use a request counter and `isStaleResponse` to drop old responses. Announce the result count through the existing live region hook. Render all Jira text as React text children only. Use `--sy-*` tokens, no inline style.
    - _Requirements: R-GP-22.13, R-GP-22.16, R-GP-22.17, R-GP-22.18, R-GP-4.7, R-GP-4.14_

  - [x] 12.19 Start screen integration
    - Read `views/StartRoundView.jsx` (after task 7.1). Render `StoryPicker` above the manual key box when not `embedded`. `onSelect(issueKey)` sets the key field to that key and starts the existing risk preview and examples load, so the "Start round" button appears as it does for a typed key. Keep the manual key box, its validation, and its behavior unchanged and usable when the picker shows an error or no stories. Selecting a story whose `hasActiveRound` is true uses the existing `startRound` `reused: true` path (no new server call). Do not call `searchStories` when `embedded`.
    - _Requirements: R-GP-22.14, R-GP-22.15, R-GP-6.1, R-GP-6.2_

  - [x] 12.20 Extend the manual checklist
    - Append a section "Owner-approved changes" to `GLOBAL-PAGE-UI-TESTING.md` (if task 11.1 has not run yet, create the file with a title and this section only) with check boxes for: Home loads with no KVS limit error, and a note that the SQL repository was checked in task 12.3; the font loads from the build folder with no console CSP error, headings use it and body text uses the system font; the Menu button at 360, 768, 899, 900, 1099, 1100, and 1600 px (opens, Escape closes and returns focus, selecting an item closes, `aria-expanded` toggles, no horizontal scroll); the story picker (search, project filter, "Round running" chip, select fills the key and shows the risk preview, manual key still works, Load more, a story title containing `<b>` renders as text); `standardIssueTypes()` accepted by Jira and epics and bugs not listed; a user who cannot see a project does not see its stories.
    - _Requirements: R-GP-19.5, R-GP-21.6, R-GP-22.2, R-GP-23.7, R-GP-24.7_

  - [x] 12.21 Owner runs: jest, build, lint, deploy
    - Owner runs `npx jest` (all green; the new tests in tasks 12.2, 12.8, 12.12, 12.14, 12.15, 12.16, and 12.17 included), `npm run build:ui`, `forge lint`, and `forge deploy --non-interactive -e development`. After the build, open `static/symmetry-app/build/assets` and confirm the `.woff2` files are present as separate files, no `.map` file exists, and note the total size and file count against the quotas in `design.md`. No `forge install --upgrade` is needed (no scope change). Record the jest count.
    - _Requirements: R-GP-23.4, R-GP-23.5, R-GP-2.3, R-GP-1.7, R-GP-19.6_

  - [x] 12.22 Owner runs: check fonts and responsive navigation
    - Owner opens the deployed page in Jira, opens the browser console and the network tab: the `.woff2` request is served from the app's own origin with status 200 and no CSP error appears, headings, navigation, and buttons use Bricolage Grotesque, and long body text uses the system font. Then resizes the Jira window and the browser through the widths in the checklist (task 12.20), and checks the Menu button by keyboard only. Tick the boxes in `GLOBAL-PAGE-UI-TESTING.md`.
    - _Requirements: R-GP-23.7, R-GP-24.1, R-GP-24.2, R-GP-24.3, R-GP-24.4, R-GP-24.5, R-GP-24.6, R-GP-24.7, R-GP-24.8_

  - [x] 12.23 Owner runs: check the story picker
    - Owner opens `/start`: stories load (the `standardIssueTypes()` JQL is accepted; if Jira returns a JQL error, copy the `forge logs` line and report it), epics and bugs are not listed, search and the project filter narrow the list, "Load more" appends, a story with a running round shows "Round running", selecting a story shows the risk preview and "Start round", and typing a key still works. Test with a second account that cannot see one project and confirm its stories are absent. Tick the boxes in `GLOBAL-PAGE-UI-TESTING.md`.
    - _Requirements: R-GP-22.2, R-GP-22.3, R-GP-22.10, R-GP-22.13, R-GP-22.14, R-GP-22.15_

- [x] 13. Redesign to the v4 prototype (decision 9)

  Conventions for this group (in addition to "Conventions for every task"): files under `static/symmetry-app/` are exempt from the workspace "UI Kit components only" PreToolUse hook checklist (owner decisions 2 and 9). If the hook blocks a write, the coding agent notes the exemption and retries the same write. Every new component follows `design.md` "Redesign to the v4 prototype (decision 9)": no `style=`, `<style>`, `innerHTML`, `dangerouslySetInnerHTML`, inline handler attributes, external URL, `localStorage`, or `sessionStorage` (R-GP-25.15). No resolver, scope, or manifest change. Pure helpers go in `lib/` with a `.test.js` beside them.

  - [x] 13.1 Tokens, dark mode, typography, and shell grid CSS
    - Read first: `styles/tokens.css`, `styles/base.css`, design sections "Dark mode (decision)", "Token values and typography", "Shell".
    - In `tokens.css` set the light values of the existing `--sy-*` tokens to the prototype palette, using `var(--ds-<token>, <prototype value>)` for surface and text tokens, add `html[data-color-mode="dark"]` overrides for the fixed brand colors and tag tones, add the tag-tone pairs (blue, green, red, amber, ai, grey), radii, card shadow, `--sy-font-sans` (Inter Variable plus system stack), `--sy-font-body` as an alias, `--sy-font-mono`, `--sy-topbar-h: 64px`, `--sy-sidebar-w: 240px`, and `--sy-content-max: 1490px`. Add a comment for any Jira token name that is not confirmed.
    - In `base.css` set body, headings, and mono classes from the tokens, add the grid shell classes (`.sy-app`, `.sy-sidebar`, `.sy-topbar`, `.sy-content`, `.sy-footer`) with the content padding `32px 40px 56px`, and media queries: `max-width: 1050px` sets the sidebar to 74 px, `max-width: 720px` sets 56 px and a single column. No `prefers-color-scheme` rule. Keep every existing class name that a view uses.
    - The `data-color-mode` attribute name is checked in the browser in task 13.22; leave a comment that says so.
    - _Requirements: R-GP-25.1, R-GP-25.2, R-GP-25.3, R-GP-25.11, R-GP-25.13_

  - [x] 13.2 Font imports and allow-list
    - Read first: `main.jsx`, `static/customUiCompliance.test.js` (its `ALLOWED_PACKAGES` and font self-tests from task 12.7), design section "Fonts (supersedes section C)".
    - In `main.jsx` replace the Bricolage import with `@fontsource-variable/inter/wght.css` and `@fontsource-variable/jetbrains-mono/wght.css` (comment: owner decision 9, OFL 1.1, same-origin files). The packages are installed in task 13.3. If the agent can read `static/symmetry-app/node_modules/@fontsource-variable/*/package.json` and the CSS, it confirms the path and family names and corrects `tokens.css`. If not, it leaves a comment "confirm in task 13.3 / 13.21" and keeps the design values.
    - In `customUiCompliance.test.js` set `ALLOWED_PACKAGES` to exactly those two specifiers (Bricolage removed), update the comment to cite decision 9, and update the self-tests: the two new specifiers pass; the old Bricolage specifier and a different `@fontsource` package are rejected.
    - _Requirements: R-GP-25.4, R-GP-25.5, R-GP-23.4_

  - [x] 13.3 Owner runs: install the two font packages
    - Owner runs `npm --prefix static/symmetry-app install @fontsource-variable/inter @fontsource-variable/jetbrains-mono`, then `npm --prefix static/symmetry-app uninstall @fontsource-variable/bricolage-grotesque`. Confirm both new packages are under `dependencies` in `static/symmetry-app/package.json`, and that `node_modules/@fontsource-variable/inter/wght.css` and `.../jetbrains-mono/wght.css` exist. If a file name differs, tell the coding agent so it can fix task 13.2. This must happen before the build in task 13.21.
    - _Requirements: R-GP-25.4, R-GP-19.6_

  - [x] 13.4 Logo and AppShell rebuild
    - Read first: `components/AppShell.jsx`, `lib/capabilities.js`, `lib/menuState.js` (keep untouched), `hooks/useAnnounce.jsx`, `lib/router.js`, design section "Shell".
    - Create `components/Logo.jsx` (inline SVG circle, light left half, blue right half, `aria-hidden="true"`, `size` prop) and `styles/AppShell.css` for the new shell rules.
    - Rebuild `AppShell.jsx`: skip link first, top bar (64 px; "◈" mark; workspace label from `view.getContext()` `siteUrl` host, fallback "Jira", plus " / " and the project key on `/round/<KEY>`; amber "Sandbox" tag only when the open round has `mode === 'JUDGE'`; no user name or initials), dark sidebar with the Logo, the wordmark "Symmetry" and "for Jira", main items Home, Story Check, Test Check, Bug Check, Judge Mode, Rounds, a "CONNECTIONS" group with "Rovo agent" (`/settings?section=rovo`) and "MCP tools" (`/settings?section=mcp`), then Settings and Help (`/settings?section=help`) at the bottom. Each item is a native `button`, has an icon (inline SVG or plain symbol), `aria-label` and `title` equal to the label, `aria-current="page"` when active, and the "Soon" tag where the capability flag is off. The active item uses the `#23395B` background and the 3 px `#8DAEFF` inset bar through a CSS class. Footer bar: "Symmetry for Jira · <version>" with a `typeof __APP_VERSION__` guard. Keep `main`, the polite live region, and the heading focus behavior.
    - Stop importing `menuState` and remove the `menuOpen` state, the Menu button, and the dropdown. Leave `lib/menuState.js` and its test unchanged and passing.
    - Use the route names from `router.js` (task 13.5 adds `rounds` and `section`).
    - _Requirements: R-GP-25.6, R-GP-25.7, R-GP-25.8, R-GP-25.9, R-GP-25.10, R-GP-25.11, R-GP-25.12, R-GP-25.13, R-GP-25.15_

  - [x] 13.5 Router: `/rounds` and `/settings?section=`
    - Read first: `lib/router.js`, `lib/router.test.js`, design section "Router change".
    - Add the route `rounds` to `parsePath`, `buildPath`, and `titleFor`. Add the optional `section` param to `settings`, kept only for `rovo`, `mcp`, `help`, `about`, dropped otherwise, and round-tripping through `buildPath` and `parsePath`. Keep all existing routes and the `/start?issue=` handling.
    - Extend `router.test.js` with table cases: `/rounds`, `/rounds/` (trailing slash, same behavior as other routes), `/settings`, each valid section, `/settings?section=bad`, `/settings?section=` (empty), a round-trip for every route, and the title for `rounds`.
    - _Requirements: R-GP-25.32, R-GP-25.8_

  - [x] 13.6 Restyle shared primitives without prop changes
    - Read first: `components/Button.jsx`, `Chip.jsx`, `Card.jsx`, `Banner.jsx`, `EmptyState.jsx`, `ErrorPanel.jsx`, `Field.jsx`, `ProgressBar.jsx`, `ConfirmDialog.jsx`, `Tabs.jsx`, `styles/components.css`, `styles/dialog.css`.
    - Restyle with CSS and class names only. `Chip` gains the tones `ai` and `grey` (existing tones keep working), `Banner` gains the alert tones info, success, warning, and danger by class only. Button radius 8 px, card radius 14 px with the card shadow, tag radius 6 px, and a visible `:focus-visible` ring on every control. Do not change any component's props or exported names. Tag and banner text stay present (color is never the only signal).
    - _Requirements: R-GP-25.14, R-GP-25.30, R-GP-25.31, R-GP-25.26_

  - [x] 13.7 New presentational components, helpers, and the forbidden-API test
    - Read first: design sections "Component inventory", "Data mapping", "New pure helpers", "Accessibility and safety carried over"; `lib/roundList.js`, `lib/userNames.js`, `shared/helpers.js`.
    - Create in `components/` (each with a CSS file in `styles/`, named after the component group): `PageHead`, `Crumbs`, `Hero`, `FeatureCard`, `MetricTile`, `StoryBanner`, `PhaseStepper` (ordered list, `aria-current="step"`, check mark and text on done steps), `ReadingCard` and `Readings` (stack below 720 px, "vs" separator), `InsightBanner`, `StateStrip`, `EvidenceBox`, `CodeBlock`, `ChoiceCard` (native radio inside a `label`, `:has(:checked)` plus `:focus-visible`), `SideCard`, `ParticipantList`. Props as in the design table; all text as React text; no data fetching.
    - Create pure helpers with table tests: `lib/phaseSteps.js` (`PHASE_STEPS`, `stepFor`, `stepStates`), `lib/homeMetrics.js` (`computeHomeMetrics`, `recentRounds`), `lib/readings.js` (`buildReadings`, `alignmentScore`), `lib/participants.js` (`buildParticipants`). Cover unknown status, non-array input, empty lists, more than five groups, and that no helper returns answer text it was not given.
    - Create `lib/redesignCompliance.test.js`: scan every `.jsx` in `components/` and every file in `styles/` for `style=`, `<style`, `innerHTML`, `dangerouslySetInnerHTML`, `localStorage`, `sessionStorage`, `http://`, `https://`, inline `on...=` attributes, and `url(` values that are not relative. Include a self-test with a hostile string for each pattern so the test proves it can fail. Strip comments before scanning.
    - _Requirements: R-GP-25.14, R-GP-25.15, R-GP-25.17, R-GP-25.20, R-GP-25.21, R-GP-25.23, R-GP-25.30, R-GP-25.31, R-GP-25.33_

  - [x] 13.8 Home dashboard
    - Read first: `views/HomeView.jsx`, `styles/HomeView.css`, `lib/homeMetrics.js`, `api/resolvers.js` (`listAllMyRounds`). Needs task 13.9 done first (the list and filters move to Rounds).
    - Rebuild Home: `Hero` ("Symmetry for Jira", "Align intent. Verify execution."), three `FeatureCard`s that navigate to Story Check (Start), Test Check, and Judge Mode, a "Team activity" row of four `MetricTile`s from `computeHomeMetrics` (in progress, needs my answer, ready to review, preparing), a "Recent rounds" list of at most 5 with a link to `/rounds`, and a "How it works" card. Keep the loading, error (with retry), and fallback states. No invented numbers; show "-" while loading or on error.
    - _Requirements: R-GP-25.16, R-GP-25.17, R-GP-25.18_

  - [x] 13.9 Rounds view and route wiring
    - Read first: `views/HomeView.jsx`, `components/RoundFilters.jsx`, `lib/roundList.js`, `App.jsx`, `lib/router.js`.
    - Create `views/RoundsView.jsx` (and `styles/RoundsView.css` if needed) by copying the full list, `RoundFilters`, loading, error, and empty states from Home, with a `PageHead`. Wire the route `rounds` in `App.jsx`. Behavior and resolver calls are unchanged. Task 13.8 then removes the list and filters from Home.
    - _Requirements: R-GP-25.18, R-GP-25.32_

  - [x] 13.10 Story Check layout in the round detail
    - Read first: `views/RoundDetailView.jsx`, `styles/RoundDetailView.css`, `components/StatusStepper.jsx`, `lib/roundScreen.js`, `lib/phaseSteps.js`, `hooks/useRound.js`, and the `getRoundState` resolver output in `src/resolvers/index.js` and its service (read only; no backend change).
    - Rebuild the layout: `Crumbs`, `StoryBanner` (issue key, status tags, and the summary only if `getRoundState` already returns one), `PhaseStepper` fed by `stepFor(status, screen)` (labels Prepare, Answer, Reveal, Agree, Verify; "Comparing" while `CLOSED`), the phase body in a two-column `sy-layout` with a 310 px side column holding "Why this needs a round" (round context or `getRiskPreview` data when present, hidden otherwise), `ParticipantList` (tags from `buildParticipants`, names through `getUsers` and `lib/userNames.js`), and the "Private until everyone answers" card. Reserve a slot where the Reveal phase can add cards (task 13.13). No answer text in the side column before `REVEALED`. Stop importing `StatusStepper`; leave its file and tests.
    - Record in a code comment what the agent found about the summary and risk context (design risk 4).
    - _Requirements: R-GP-25.19, R-GP-25.20, R-GP-25.21, R-GP-25.22, R-GP-25.6_

  - [x] 13.11 Prepare screens restyle
    - Read first: `views/GeneratingView.jsx`, `views/QuestionReviewView.jsx`, `components/InviteForm.jsx`, `components/ApprovePanel.jsx`, and their `styles/*.css`.
    - Restyle to the prototype question cards, form fields, alerts, and progress bar using the new classes and components. Do not change props, state, resolver calls, validation, or text that tests depend on.
    - _Requirements: R-GP-25.26, R-GP-25.14, R-GP-25.30_

  - [x] 13.12 Answer and Waiting restyle
    - Read first: `views/AnswerView.jsx`, `views/WaitingView.jsx`, `styles/AnswerView.css`, `styles/WaitingView.css`, `shared/helpers.js`.
    - Restyle to prototype question cards, `ProgressBar`, `StateStrip`, and `Banner`. Show only the Viewer's own answers. No behavior, prop, or resolver change.
    - _Requirements: R-GP-25.26, R-GP-25.22, R-GP-25.30_

  - [x] 13.13 Reveal restyle
    - Read first: `views/RevealView.jsx`, `styles/RevealView.css`, `lib/readings.js`, `components/ErrorPanel.jsx`, the Reveal slot in `views/RoundDetailView.jsx` (task 13.10), and the `reveal` response shape in `src/resolvers/index.js` (read only).
    - Render: `InsightBanner` for the first `DIFFERENT` question, `StateStrip`, `Readings` built by `buildReadings` (labels A, B, C), the "vs" separator, the Viewer's own answer block, `EvidenceBox`, and the resolve call to action. In the side column add an "Alignment score" `SideCard` ("N of M" from `alignmentScore`) and an AI agent card only when a player has role `AI`. Existing override and resolve controls keep working.
    - _Requirements: R-GP-25.23, R-GP-25.24, R-GP-25.30, R-GP-25.31_

  - [x] 13.14 Agree (Resolve) and ExamplesEditor restyle
    - Read first: `views/ResolveView.jsx`, `components/ExamplesEditor.jsx`, `styles/ResolveView.css`, `styles/ExamplesEditor.css`, `components/ApprovePanel.jsx` (approve control, no change).
    - Use `ChoiceCard` (native radios) for the agreed-behavior choice and an editable monospace box (`--sy-font-mono`) for the Given / When / Then text. The approve control and all payload builders stay unchanged.
    - _Requirements: R-GP-25.25, R-GP-25.30_

  - [x] 13.15 Verify (AgreedExamplesView) restyle
    - Read first: `views/AgreedExamplesView.jsx`, `styles/AgreedExamplesView.css`, `lib/examplesMarkdown.js`.
    - Show a success `Banner` "Agreement saved", a dark `CodeBlock` of the saved examples, and a link to Test Check. Keep the PM-only and warning-when-not-`DONE` behavior as is.
    - _Requirements: R-GP-25.25_

  - [x] 13.16 Start and StoryPicker restyle
    - Read first: `views/StartRoundView.jsx`, `components/StoryPicker.jsx`, `styles/StartRoundView.css`, `styles/StoryPicker.css`.
    - Restyle with `PageHead`, `Card`, and prototype list rows. Debounce, paging, request counter, manual key box, and `embedded` behavior stay unchanged.
    - _Requirements: R-GP-25.26, R-GP-22.13_

  - [x] 13.17 Test Check and Bug Check placeholders
    - Read first: `components/ComingSoon.jsx`, `styles/ComingSoon.css`, `views/BugCheckView.jsx`, `App.jsx` (how Test Check is rendered), `lib/capabilities.js`.
    - Render both in the prototype layouts: `PageHead`, `Tabs` (Test Check and Bug Check, so Bug Check stays reachable from Test Check), and a static example table or comparison with an "Example, not real data" `Banner`. Each tinted row carries a text tag. Call no resolver. If Test Check has no view file, create `views/TestCheckView.jsx` and change only that one route line in `App.jsx`.
    - _Requirements: R-GP-25.10, R-GP-25.27, R-GP-25.31_

  - [x] 13.18 Judge Mode placeholder (non-interactive)
    - Read first: `views/JudgeView.jsx`, `lib/capabilities.js`.
    - Render the prototype layout as a static preview: prompt card, option cards as disabled native radios, example readings, and a score, labelled "Example, not real data". No state, no resolver, no `mode: 'JUDGE'`.
    - _Requirements: R-GP-25.27, R-GP-25.28_

  - [x] 13.19 Settings restyle with section anchors
    - Read first: `views/SettingsView.jsx`, `styles/SettingsView.css`, `lib/mcpInfo.js`, `lib/router.js` (`section` param), `hooks/useRoute.js`.
    - Render the settings grid with one `Card` per section (Rovo agent, MCP tools, Help, About and privacy) with ids `settings-rovo`, `settings-mcp`, `settings-help`, `settings-about`. When the route has `section`, scroll that card into view and move focus to its heading. Read-only rows only (MCP URL, tool list, Rovo text, privacy rules, version); no toggle or button that does nothing. Links use `router.open`.
    - _Requirements: R-GP-25.8, R-GP-25.29_

  - [x] 13.20 Extend the manual checklist
    - Read first: `GLOBAL-PAGE-UI-TESTING.md`.
    - Append a section "Redesign (decision 9)" with check boxes for: the `data-color-mode` attribute on `html` in dark mode; light and dark readability on every screen; the sidebar (active state, `aria-current`, icon rail at 1050 px and 720 px with labels on hover and by screen reader); the topbar label and Sandbox tag; Home metrics match the Rounds list counts; `/rounds` filters; each Story Check phase (stepper, side column, no other player's answer before `REVEALED`); Reveal readings and the "vs" stack; Agree radios by keyboard; Verify code block; Settings anchors from the sidebar; placeholders labelled "Example, not real data"; fonts load from the app origin with no CSP error; no horizontal scroll at 360, 720, 1050, and 1440 px in light and dark.
    - _Requirements: R-GP-19.5, R-GP-25.3, R-GP-25.34_

  - [x] 13.21 Owner runs: jest, build, lint, deploy
    - Owner runs `npx jest` (all green; the new tests from tasks 13.2, 13.5, and 13.7 included), `npm run build:ui`, `forge lint`, and `forge deploy --non-interactive -e development`. After the build, open `static/symmetry-app/build/assets` and confirm the Inter and JetBrains Mono `.woff2` files are separate files, no Bricolage file remains, and note the total size and file count against the quotas in `design.md`. No `forge install --upgrade` is needed (no scope change). Record the jest count.
    - _Requirements: R-GP-19.6, R-GP-25.4, R-GP-25.5, R-GP-25.33_

  - [x] 13.22 Owner checks the redesign at 360, 720, 1050, and 1440 px, light and dark
    - Owner opens the deployed page and goes through the "Redesign (decision 9)" section of `GLOBAL-PAGE-UI-TESTING.md` at 360, 720, 1050, and 1440 px, in Jira light and dark themes. Confirm in the browser that `html` has `data-color-mode="dark"` in dark mode (if the attribute has a different name, tell the coding agent so `tokens.css` can be fixed), that the workspace label shows the site or "Jira", and that tag text is readable in both themes. Report any screen that scrolls horizontally.
    - _Requirements: R-GP-25.3, R-GP-25.11, R-GP-25.34_

- [x] 14. Separate pages and Lucide icons (decision 10)

  - [x] 14.1 Owner runs: install lucide-react
    - Owner runs `npm --prefix static/symmetry-app install lucide-react`. The coding agent then reads the installed `lucide-react` `package.json` `peerDependencies` and reports whether React 19 (`^19.3.1`) is accepted. If not, stop and ask the owner.
    - _Requirements: R-GP-26.9, R-GP-26.12, R-GP-19.6_

  - [x] 14.2 Allow `lucide-react` in the compliance test
    - Read first: `static/symmetry-app/src/static/customUiCompliance.test.js`.
    - Add `lucide-react` to `ALLOWED_PACKAGES`. Add self-tests: `lucide-react` passes, an unlisted package still fails, and `import * as` from `lucide-react` is rejected (named imports only).
    - _Requirements: R-GP-26.11, R-GP-26.9_

  - [x] 14.3 Router: `/connections`, `/help`, and legacy section mapping
    - Read first: `lib/router.js`, `lib/router.test.js`, `hooks/useRoute.js`.
    - Add the two routes to `parsePath`, `buildPath`, and `titleFor`. Add the pure `resolveLegacyRoute` (`/settings?section=rovo|mcp` to `/connections`, `help` to `/help`, `about` to `/settings`) and call it inside `parsePath`. Tests: each section value, an unknown value, no value, and the `section` kept for Connections.
    - _Requirements: R-GP-26.4, R-GP-26.5, R-GP-26.6_

  - [x] 14.4 `ConnectionsView`
    - Read first: `views/SettingsView.jsx`, `lib/mcpInfo.js`, `styles/SettingsView.css`.
    - Create `views/ConnectionsView.jsx` with cards `connections-rovo` (Rovo text) and `connections-mcp` (MCP URL, copy button with the `aria-live` toast, admin step, tool list). Scroll the card named by `section` into view and focus its heading. Add a small CSS file with class names only.
    - _Requirements: R-GP-26.1, R-GP-26.4, R-GP-26.12_

  - [x] 14.5 `HelpView`
    - Read first: `views/SettingsView.jsx` (help section).
    - Create `views/HelpView.jsx` with the round steps and doc links (`router.open`) moved from Settings.
    - _Requirements: R-GP-26.2_

  - [x] 14.6 Trim `SettingsView` to "About and privacy"
    - Read first: `views/SettingsView.jsx`, `views/SettingsView.test.js` if present, `styles/SettingsView.css`.
    - Keep only tagline, privacy rules, and version as read-only rows. Remove the Rovo, MCP, and Help cards and the section-scroll code. No toggle or inert button. Update any test that expects the removed cards.
    - _Requirements: R-GP-26.3_

  - [x] 14.7 Wire the routes in `App.jsx`
    - Read first: `App.jsx`.
    - Render `ConnectionsView` for `connections` and `HelpView` for `help`. Change only those route lines.
    - _Requirements: R-GP-26.1, R-GP-26.2_

  - [x] 14.8 `AppShell` navigation and Lucide icons
    - Read first: `components/AppShell.jsx`, `components/Icon.jsx` if present, `styles/AppShell.css`.
    - Main items unchanged. CONNECTIONS group shows one "Connections" item (`/connections`); the two sub-items are removed. Bottom items "Settings" and "Help" are separate routes. Replace the nav symbols or inline SVGs with named `lucide-react` imports (`aria-hidden="true"`, `focusable="false"`). Exactly one item has `aria-current="page"`. Collapsed rail keeps `aria-label` and `title`.
    - _Requirements: R-GP-26.7, R-GP-26.8, R-GP-26.9_

  - [x] 14.9 Lucide icons in other components
    - Read first: `components/FeatureCard.jsx`, `components/MetricTile.jsx`, `components/PageHead.jsx`, `components/Chip.jsx`, `components/Banner.jsx`.
    - Replace decorative symbols with named `lucide-react` icons. Keep all Chip and Banner text. Icon-only buttons keep `aria-label` and `title`. Add no inline style.
    - _Requirements: R-GP-26.9, R-GP-26.10, R-GP-26.12_

  - [x] 14.10 Extend the manual checklist
    - Read first: `GLOBAL-PAGE-UI-TESTING.md`.
    - Append a section "Separate pages and icons (decision 10)": `/connections` cards and copy button; `/help`; `/settings` shows only About and privacy; old `/settings?section=rovo|mcp|help|about` links land correctly; one `aria-current` in the sidebar on each route; icons visible in light and dark, hidden from screen readers; no network request for icons.
    - _Requirements: R-GP-19.5, R-GP-26.1, R-GP-26.4, R-GP-26.8_

  - [x] 14.11 Owner runs: jest, build, lint
    - Owner runs `npx jest`, `npm run build:ui`, and `forge lint`. Note the `build/assets` size before and after the icons (R-GP-26.14) and that `redesignCompliance.test.js` passes. No scope change, so no `forge install --upgrade`.
    - _Requirements: R-GP-19.6, R-GP-26.13, R-GP-26.14_

- [ ] 15. Connected Test Check, Bug Check and Judge Mode (decision 10)

  > **Run this group only after the `test-and-bug-check` and `judge-mode` specs are implemented and deployed.** Read their `requirements.md`, `design.md`, and the resolvers in `src/resolvers/index.js` for the final names and payloads.

  - [~] 15.1 Resolver functions in `api/resolvers.js`
    - Read first: `api/resolvers.js`, `api/client.js`, `api/resolvers.test.js`, `src/resolvers/index.js`, `.kiro/specs/test-and-bug-check/design.md`, `.kiro/specs/judge-mode/design.md`.
    - Add one function per backend resolver, through `callResolver` only: test report and get test check, `overrideTestLabel`; bug check `submitReading`, `getView`, and verdict override (plus link or list if the backend adds them); `startJudgeRound`, `submitJudgeAnswers`, `approveJudgeExamples`, `resetJudgeRound`. Add tests for payload shape and error pass-through. Update the resolver allow-list so R-GP-19.3 passes.
    - _Requirements: R-GP-27.1, R-GP-27.2_

  - [~] 15.2 Test Check page
    - Read first: `views/TestCheckView.jsx`, `components/StoryPicker.jsx`, `lib/pollPolicy.js`, `components/ErrorPanel.jsx`.
    - Pick a story (`StoryPicker`); show agreed-examples status with a warning unless `DONE`; report form (max 50 tests, 4,000 chars each, validation helper in `lib/` with tests mirroring the backend); result table with text tags COVERED, MISSING, CONTRADICTS, UNMATCHED, reason, and matched tests; pending state polled with `lib/pollPolicy`; override control (server enforces edit permission; show its error text). All text as React text. Keep the Bug Check tab.
    - _Requirements: R-GP-27.4, R-GP-27.5, R-GP-27.6, R-GP-27.7, R-GP-27.8, R-GP-27.15, R-GP-27.17_

  - [~] 15.3 Bug Check page
    - Read first: `views/BugCheckView.jsx`, `components/StoryPicker.jsx`, `lib/pollPolicy.js`.
    - Pick a bug linked to a story, or open by key. Show the developer's private reading form, then the verdict tag (SAME, DIFFERENT, UNCLEAR), explanation, evidence, the "Clarify with QA before starting" prompt for DIFFERENT and UNCLEAR, and an override. Show another person's reading only when the server returns it; keep no copy after leaving the view.
    - _Requirements: R-GP-27.9, R-GP-27.10, R-GP-27.11, R-GP-27.15, R-GP-27.17_

  - [~] 15.4 Judge Mode page
    - Read first: `views/JudgeView.jsx`, `components/ChoiceCard.jsx`, `components/AppShell.jsx` (`roundMode`), `src/dev/`.
    - Real sandbox flow: Start demo (`startJudgeRound`), answer scripted questions with quick-pick `ChoiceCard`s (`submitJudgeAnswers`), reveal readings, approve examples with the text "Would be saved to Jira Issue Property" (`approveJudgeExamples`), and Reset (`resetJudgeRound`). Never pass a real issue key. Set `roundMode` to `JUDGE` so the topbar shows the Sandbox tag. Keep the flow within 10 clicks.
    - _Requirements: R-GP-27.12, R-GP-27.13, R-GP-27.14, R-GP-27.15, R-GP-27.17_

  - [~] 15.5 Flip capability flags and drop connected previews
    - Read first: `lib/capabilities.js`, `lib/capabilities.test.js`, the three view files.
    - Set `testCheck`, `bugCheck`, and `judgeMode` to `true`. Each view renders the connected page when its flag is on and the "Example, not real data" preview only when it is off. Update the capability tests.
    - _Requirements: R-GP-27.3, R-GP-27.16_

  - [~] 15.6 Extend the manual checklist
    - Read first: `GLOBAL-PAGE-UI-TESTING.md`.
    - Append "Connected checks (decision 10)": Test Check report, pending, labels, override as a user with and without edit permission; Bug Check reading privacy before the server allows it, verdict, clarify prompt, override; Judge flow in under 60 s and at most 10 clicks, Sandbox tag, no change to any real issue, Reset; no "Example, not real data" banner when connected.
    - _Requirements: R-GP-27.18_

  - [~] 15.7 Owner runs: jest, build, lint, deploy
    - Owner runs `npx jest`, `npm run build:ui`, `forge lint`, and `forge deploy --non-interactive -e development`. Run `forge install --non-interactive --upgrade ...` only if the backend specs added scopes. Then the owner works through the new checklist sections.
    - _Requirements: R-GP-19.6, R-GP-27.18_

## Notes

- Group 14 (decision 10, A and B): 14.1 (install) and 14.3 (router) come first; 14.2 needs 14.1; views 14.4 to 14.6 need 14.3; 14.7 and 14.8 need the views and 14.2.
- Group 15 (decision 10, C) must run after the `test-and-bug-check` and `judge-mode` specs are implemented. Order: API functions 15.1, the three pages 15.2 to 15.4, then flags 15.5, checklist 15.6, owner checks 15.7.
- Group 13 (owner decision 9, v4 redesign) order: foundations 13.1 to 13.7, then the screens 13.8 to 13.19, then the checks 13.20 to 13.22. Task 13.8 needs 13.9, and 13.13 needs 13.10.
- Group 12 (owner decisions 5 to 8) runs the KVS paging fix first (12.1 to 12.4), then the font (12.5 to 12.7), the responsive shell (12.8 to 12.11), the story picker backend (12.12 to 12.16) and UI (12.17 to 12.19), and the checks (12.20 to 12.23). Task 12.19 needs task 7.1; task 12.9 needs task 5.x.
- Tasks 4.1, 4.2, and 4.5 (the `listAllMyRounds` part) depend on owner decision D1. Tasks 4.3, 4.4, 4.5 (the user part), and 4.6 depend on D2. If D1 or D2 is declined, drop those tasks and the matching functions in task 3.3, and Home or the invite form use their fallbacks (R-GP-18.8).
- Task 4.6 is the only task that changes `permissions.scopes`. It needs `forge deploy` and `forge install --upgrade`, and an admin consent on sites that already have the app.
- Unit tests are part of the task that creates the code, because a coding agent cannot run shell commands and the owner runs `npx jest` at the Owner-runs tasks.
- JSX components have no automated render tests (design, "Testing Strategy"). Their logic is in `lib/` and the manual groups check the rest.
- The scheduled sweep that closes expired rounds is not part of this plan (R-GP-20.3).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "2.1", "2.2"] },
    { "id": 2, "tasks": ["1.4", "2.3"] },
    { "id": 3, "tasks": ["2.4"] },
    { "id": 4, "tasks": ["3.1", "3.2", "3.3", "3.4", "3.5", "3.6", "3.7", "3.8", "3.9", "4.1", "4.3"] },
    { "id": 5, "tasks": ["4.2", "4.4"] },
    { "id": 6, "tasks": ["4.5", "4.6"] },
    { "id": 7, "tasks": ["3.10", "4.7", "5.1"] },
    { "id": 8, "tasks": ["5.2", "5.3", "5.4"] },
    { "id": 9, "tasks": ["5.5"] },
    { "id": 10, "tasks": ["5.6"] },
    { "id": 11, "tasks": ["6.1", "6.2"] },
    { "id": 12, "tasks": ["6.3"] },
    { "id": 13, "tasks": ["6.4"] },
    { "id": 14, "tasks": ["7.1", "7.2", "7.3", "7.4"] },
    { "id": 15, "tasks": ["7.5"] },
    { "id": 16, "tasks": ["7.6"] },
    { "id": 17, "tasks": ["8.1", "8.2", "8.3", "8.4", "8.5", "8.7"] },
    { "id": 18, "tasks": ["8.6"] },
    { "id": 19, "tasks": ["8.8"] },
    { "id": 20, "tasks": ["9.1"] },
    { "id": 21, "tasks": ["9.2", "9.3", "10.1"] },
    { "id": 22, "tasks": ["10.2", "11.1", "11.2"] },
    { "id": 23, "tasks": ["11.3"] },
    { "id": 24, "tasks": ["11.4", "11.5", "11.6", "11.7", "11.8"] },
    { "id": 25, "tasks": ["12.1", "12.3"] },
    { "id": 26, "tasks": ["12.2"] },
    { "id": 27, "tasks": ["12.4", "12.5"] },
    { "id": 28, "tasks": ["12.6", "12.8", "12.12"] },
    { "id": 29, "tasks": ["12.7", "12.9", "12.13"] },
    { "id": 30, "tasks": ["12.10", "12.14", "12.15"] },
    { "id": 31, "tasks": ["12.11", "12.16", "12.17"] },
    { "id": 32, "tasks": ["12.18"] },
    { "id": 33, "tasks": ["12.19"] },
    { "id": 34, "tasks": ["12.20"] },
    { "id": 35, "tasks": ["12.21"] },
    { "id": 36, "tasks": ["12.22", "12.23"] },
    { "id": 37, "tasks": ["13.1", "13.2", "13.3", "13.5"] },
    { "id": 38, "tasks": ["13.4"] },
    { "id": 39, "tasks": ["13.6", "13.7"] },
    { "id": 40, "tasks": ["13.9", "13.10", "13.11", "13.12", "13.14", "13.15", "13.16", "13.18", "13.19"] },
    { "id": 41, "tasks": ["13.8", "13.13", "13.17"] },
    { "id": 42, "tasks": ["13.20"] },
    { "id": 43, "tasks": ["13.21"] },
    { "id": 44, "tasks": ["13.22"] },
    { "id": 45, "tasks": ["14.1", "14.3"] },
    { "id": 46, "tasks": ["14.2", "14.4", "14.5", "14.6"] },
    { "id": 47, "tasks": ["14.7", "14.8"] },
    { "id": 48, "tasks": ["14.9"] },
    { "id": 49, "tasks": ["14.10"] },
    { "id": 50, "tasks": ["14.11"] },
    { "id": 51, "tasks": ["15.1"] },
    { "id": 52, "tasks": ["15.2", "15.3", "15.4"] },
    { "id": 53, "tasks": ["15.5"] },
    { "id": 54, "tasks": ["15.6"] },
    { "id": 55, "tasks": ["15.7"] }
  ]
}
```
