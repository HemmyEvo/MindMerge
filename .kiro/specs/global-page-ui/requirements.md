# Requirements Document

## Introduction

A full-page Symmetry app in Jira's Apps menu. It is a new `jira:globalPage` module rendered with Forge **Custom UI** (React + Vite). It gives every user one place to see their rounds, start a round, answer, wait, review the reveal, resolve, and read agreed examples. It calls the existing resolvers through `@forge/bridge` `invoke` and changes none of the server-side rules. The Test Check, Bug Check, and Judge Mode screens ship as labelled "coming soon" placeholders that can be connected later without a redesign.

**R-ID convention:** `R-GP-<requirement>.<criterion>`.

**Depends on:** `round-engine`, `question-writer`, `comparison-engine`, `mcp-tools` (all complete or verified). The placeholder screens connect later to `test-and-bug-check` and `judge-mode`, which are not started.

## Owner decisions (fixed, not open for re-discussion)

1. Add a new `jira:globalPage` module rendered with Forge Custom UI (React + Vite build folder as a Forge resource, `@forge/bridge` `invoke` to the existing resolvers).
2. **Approval record:** the owner explicitly approves Custom UI for this one module. `AGENTS.md` normally forbids `custom-ui`. This approval overrides that rule only for `jira:globalPage` and only for the code under `static/symmetry-app/`. The issue panel and project page stay UI Kit.
3. The app must work for any customer who installs it from the Marketplace: no hardcoded site or project, no dev-only dependency, and no weakening of server-side rules.
4. Sections: Home / My rounds, Start a round, Round detail (all states), Test Check (placeholder), Bug Check (placeholder), Judge Mode demo (placeholder), Settings / About.
5. **Approved change A (bug fix):** `listAllActiveRounds` in the KVS repository must respect the Forge KVS query limit of 100 per page. It reads up to 2 pages with the cursor (Requirement 21).
6. **Approved change B (story picker):** the Start screen offers a searchable list of Jira stories next to the manual key box, backed by a new `searchStories` resolver (Requirement 22).
7. **Approved change C (font):** the app bundles the Bricolage Grotesque variable font from the npm package `@fontsource-variable/bricolage-grotesque` (SIL OFL 1.1), served from the same origin (Requirement 23). This approval is the only exception to R-GP-2.1 (dependency list) and to the "No web fonts" line in `design.md`; the owner runs the install.
8. **Approved change D (responsive navigation):** the shell uses a compact top bar with a "Menu" toggle below 900 px, a narrower left nav from 900 to 1100 px, and the full left nav from 1100 px, plus visual hierarchy polish (Requirement 24).
9. **Approved change E (visual redesign to the v4 prototype):** the owner supplied the HTML prototype "Symmetry for Jira Final UI v4" and decided that every screen of the global page takes its look. The prototype defines the look and layout only; all data stays real and all existing security, privacy, and accessibility rules stay (Requirement 25). This decision **supersedes decision 7's font choice**: Bricolage Grotesque is replaced by Inter (UI text) and JetBrains Mono (issue keys, code, Given / When / Then). Decision 7's approval of a bundled, same-origin npm font package stays and now covers the two new packages. It also supersedes decision 8's navigation layout (top bar with a "Menu" toggle) with the prototype's top bar, dark sidebar, and icon rail. Files under `static/symmetry-app/` stay exempt from the workspace "UI Kit only" hook checklist (decisions 2 and 9).

## Glossary

- **SYSTEM**: The Symmetry Forge app, including the Global Page UI and the existing resolvers it calls.
- **Global Page UI**: The Custom UI app under `static/symmetry-app/` served by the `jira:globalPage` module `symmetry-global-page`.
- **Resolver**: A backend function defined with `resolver.define(...)` in `src/resolvers/index.js` and called with `invoke`.
- **Viewer**: The signed-in Jira user using the Global Page UI.
- **PM**: The Viewer who started the round (`isPm === true` in `getRoundState`).
- **Player**: An invited participant with role `PM`, `DEV`, `QA`, or `AI`.
- **Round state**: The object returned by the `getRoundState` resolver.
- **Capability**: A named feature flag in `capabilities.js` that says whether a screen is connected to a backend (`testCheck`, `bugCheck`, `judgeMode`).
- **Placeholder screen**: A screen labelled "Coming soon" whose capability is off and that makes no backend call.
- **Shared helpers**: Pure JavaScript modules in `src/frontend/` (for example `pickView.js`, `errorHelpers.js`, `constants.js`) that the Global Page UI re-exports through one barrel file.
- **Build folder**: `static/symmetry-app/build`, the Vite output that Forge hosts.
- **Owner-run command**: A shell command (`npm install`, `npm run build:ui`, `npx jest`, `forge lint`, `forge deploy`) that only the repository owner runs.

## Requirements

### Requirement 1: Module, hosting, and approval record

**User Story:** As a Jira user, I want Symmetry in the Apps menu, so that I can open the full app from anywhere in Jira.

#### Acceptance Criteria

1. R-GP-1.1: THE SYSTEM SHALL define exactly one `jira:globalPage` module with key `symmetry-global-page`, title `Symmetry`, and `resolver.function: resolver`, with no display conditions, so that every user who can open Jira sees it in the Apps menu.
2. R-GP-1.2: THE SYSTEM SHALL render the module with Custom UI through a `resources` entry with key `symmetry-app` and path `static/symmetry-app/build`.
3. R-GP-1.3: THE SYSTEM SHALL record the owner's approval of Custom UI for this module in this requirements document and in `design.md`, limited to the `jira:globalPage` module and the `static/symmetry-app/` folder.
4. R-GP-1.4: THE SYSTEM SHALL keep the `jira:issuePanel` module (resource `main`) and the `jira:projectPage` module (key `symmetry-reveal-page`, resource `reveal-page`) unchanged, with `render: native`.
5. R-GP-1.5: THE SYSTEM SHALL contain no hardcoded site URL, cloud ID, project key, issue key, or account ID in the manifest or in the Global Page UI source.
6. R-GP-1.6: THE SYSTEM SHALL NOT call the dev-only resolvers (`devAddSimulatedPlayers`, `devSimulateAnswers`, `devAnswerAs`) and SHALL NOT read any dev-tools variable from the Global Page UI.
7. R-GP-1.7: WHEN `manifest.yml` changes, THE SYSTEM SHALL pass `forge lint` before deployment.

### Requirement 2: Build and packaging

**User Story:** As the repository owner, I want a small, reproducible build, so that I can deploy the Custom UI with two commands.

#### Acceptance Criteria

1. R-GP-2.1: THE SYSTEM SHALL keep the Global Page UI source in `static/symmetry-app/` with its own `package.json`, using React, `react-dom`, `@forge/bridge`, Vite, and `@vitejs/plugin-react` as the only direct dependencies.
2. R-GP-2.2: THE SYSTEM SHALL provide root npm scripts `install:ui`, `build:ui`, and `dev:ui` that run in `static/symmetry-app/`.
3. R-GP-2.3: THE SYSTEM SHALL configure Vite with `base: './'`, output folder `build`, no inlined assets, and no source maps, so that every asset URL is relative and no `data:` URL is needed.
4. R-GP-2.4: THE SYSTEM SHALL load no script, stylesheet, font, image, or frame from an external origin, and SHALL use no inline `<style>` element, no `style` attribute, no `eval`, and no `new Function`.
5. R-GP-2.5: THE SYSTEM SHALL document that `npm run build:ui` must complete before `forge lint` and `forge deploy`, because the resource path must be a directory containing `index.html`.
6. R-GP-2.6: THE SYSTEM SHALL ignore `static/*/build/` in git, and SHALL keep `node_modules/` ignored.
7. R-GP-2.7: THE SYSTEM SHALL document how `forge tunnel` works with Custom UI: it serves the build folder, so the owner rebuilds (or runs `dev:ui` in watch mode) before refreshing the page.
8. R-GP-2.8: THE SYSTEM SHALL read the app ID from `manifest.yml` at build time and expose it to the source as a build constant used only by the Settings / About screen.
9. R-GP-2.9: THE SYSTEM SHALL NOT add a UI component library, a CSS framework, a router library, or a state library.
10. R-GP-2.10: THE SYSTEM SHALL allow exactly one additional runtime dependency, `@fontsource-variable/bricolage-grotesque`, under owner decision 7, and SHALL serve its font files from the build folder as same-origin assets (see Requirement 23).

### Requirement 3: Data access and security

**User Story:** As a site admin, I want the new page to obey the same privacy and permission rules as the panel, so that a bigger UI does not weaken them.

#### Acceptance Criteria

1. R-GP-3.1: THE SYSTEM SHALL fetch and change all data only through `invoke` from `@forge/bridge`, and SHALL NOT use `requestJira`, `requestConfluence`, `requestRemote`, `invokeRemote`, `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, or `navigator.sendBeacon`.
2. R-GP-3.2: THE SYSTEM SHALL NOT send the caller's identity in any `invoke` payload, and SHALL send an account ID only as an invitee inside `invitePlayers` or as a lookup target inside `getUsers`.
3. R-GP-3.3: THE SYSTEM SHALL call only resolvers that `src/resolvers/index.js` defines, excluding the dev-only resolvers.
4. R-GP-3.4: WHILE the round status is `DRAFT`, `OPEN`, or `CLOSED`, THE SYSTEM SHALL render no answer text other than the Viewer's own answers.
5. R-GP-3.5: THE SYSTEM SHALL render other Players' answers only from the `reveal` and `answers` fields of a round state whose status is `REVEALED`, `RESOLVING`, or `DONE`, and SHALL NOT request another source to get them earlier.
6. R-GP-3.6: THE SYSTEM SHALL show PM-only controls only when the round state has `isPm === true`, and SHALL treat the server as the enforcer when it returns `FORBIDDEN`.
7. R-GP-3.7: WHEN a resolver returns an error or a call fails, THE SYSTEM SHALL show the message produced by `toDisplayError` and SHALL NOT show raw error text or a stack trace.
8. R-GP-3.8: THE SYSTEM SHALL render all text from Jira, Confluence, the AI judge, and Players as escaped text, and SHALL NOT use `dangerouslySetInnerHTML` or `innerHTML`.
9. R-GP-3.9: THE SYSTEM SHALL NOT write answer text, question text, or example text to `console`, `localStorage`, `sessionStorage`, or cookies.
10. R-GP-3.10: THE SYSTEM SHALL send `mode: 'JUDGE'` to no resolver until the Judge Mode capability is connected.
11. R-GP-3.11: THE SYSTEM SHALL fail the jest suite WHEN the Global Page UI source imports server code, calls a forbidden API, uses an external URL, or names an undefined resolver (see Requirement 19).

### Requirement 4: Shell, navigation, theme, and accessibility

**User Story:** As a user, I want a polished, native-looking page that works with Jira's theme and my keyboard, so that I can use it comfortably.

#### Acceptance Criteria

1. R-GP-4.1: THE SYSTEM SHALL show a left navigation with Home, Start a round, Test Check, Bug Check, Judge Mode, and Settings on viewports 900 px wide or more, and a horizontally scrollable top tab bar below 900 px.
2. R-GP-4.2: THE SYSTEM SHALL route with `view.createHistory()` using the paths `/`, `/start`, `/round/<ISSUE-KEY>`, `/test-check`, `/bug-check`, `/judge`, and `/settings`, and SHALL support opening each path directly from a link.
3. R-GP-4.3: IF `view.createHistory()` fails, THEN THE SYSTEM SHALL fall back to in-memory routing and continue to work.
4. R-GP-4.4: IF the path is unknown or the issue key in `/round/<ISSUE-KEY>` is not a valid key, THEN THE SYSTEM SHALL show Home with a short notice, without calling a resolver for the invalid key.
5. R-GP-4.5: THE SYSTEM SHALL call `view.theme.enable()` before the first render and SHALL style colors, spacing, and typography with Atlassian design tokens (`var(--ds-*)`), each with a fallback value.
6. R-GP-4.6: WHEN Jira switches between light and dark mode, THE SYSTEM SHALL follow the change without a reload.
7. R-GP-4.7: THE SYSTEM SHALL make every interactive element reachable and operable by keyboard, with a visible focus indicator.
8. R-GP-4.8: WHEN a dialog opens, THE SYSTEM SHALL move focus into it, keep focus inside it, close it on Escape, and return focus to the element that opened it.
9. R-GP-4.9: THE SYSTEM SHALL use landmark elements (`nav`, `main`), one `h1` per screen, labelled form fields, and an `aria-live` region for status changes and errors.
10. R-GP-4.10: THE SYSTEM SHALL show every status, verdict, and role as text, and SHALL NOT rely on color alone.
11. R-GP-4.11: THE SYSTEM SHALL lay out without horizontal scrolling from 360 px to 1600 px viewport width.
12. R-GP-4.12: WHERE the user's system requests reduced motion, THE SYSTEM SHALL disable non-essential animation.
13. R-GP-4.13: THE SYSTEM SHALL update the page title with `view.changeWindowTitle` to match the current screen.
14. R-GP-4.14: THE SYSTEM SHALL show a loading state, an empty state, and an error state with a retry action on every screen that loads data, and SHALL stop a spinner after 15 seconds with a timeout error.
15. R-GP-4.15: THE SYSTEM SHALL apply the responsive navigation behavior in Requirement 24, which refines R-GP-4.1 for narrow Jira iframes (the existing criterion R-GP-4.1 is kept for the record; where they differ, R-GP-24.x applies).

### Requirement 5: Home / My rounds

**User Story:** As a Player or PM, I want one list of my rounds across projects, so that I can see what needs me.

#### Acceptance Criteria

1. R-GP-5.1: WHEN Home opens, THE SYSTEM SHALL call `listAllMyRounds` and show one card per round.
2. R-GP-5.2: THE SYSTEM SHALL show on each card the issue key, a status chip with text (`Preparing`, `Answering`, `Comparing`, `Revealed`, `Resolving`), the Viewer's roles, the time remaining for an `OPEN` round, and the last update time.
3. R-GP-5.3: WHEN a round is `OPEN` and the Viewer has unanswered questions, THE SYSTEM SHALL show a "Your turn" chip and list the round before other rounds.
4. R-GP-5.4: WHEN an `OPEN` round has passed its deadline, THE SYSTEM SHALL show "Time is up" instead of a countdown.
5. R-GP-5.5: THE SYSTEM SHALL offer filters for status group (All, Needs my answer, In progress, Ready to review, Preparing), role (I am PM, I am a player), project, and issue-key text.
6. R-GP-5.6: WHEN the Viewer selects a card, THE SYSTEM SHALL open `/round/<ISSUE-KEY>`.
7. R-GP-5.7: WHEN the Viewer has no rounds, THE SYSTEM SHALL show an empty state with a "Start a round" action.
8. R-GP-5.8: IF the server reports `truncated: true`, THEN THE SYSTEM SHALL tell the Viewer the list may be incomplete and point to the open-by-key box.
9. R-GP-5.9: THE SYSTEM SHALL provide an open-by-key box on Home that validates an issue key and opens `/round/<ISSUE-KEY>`, so that the Viewer can reach a finished round or a round missing from the list.
10. R-GP-5.10: WHEN the browser tab becomes visible again, THE SYSTEM SHALL reload the list.

### Requirement 6: Start a round

**User Story:** As a PM, I want to start a round from an issue key and prepare it in one flow, so that I do not need the issue panel.

#### Acceptance Criteria

1. R-GP-6.1: THE SYSTEM SHALL accept an issue key after trimming and uppercasing it, and SHALL reject a value that fails `isValidIssueKey` before calling a resolver.
2. R-GP-6.2: WHEN a valid key is entered, THE SYSTEM SHALL call `getRiskPreview` and `getAgreedExamples` with that key and show the risk summary and any saved agreed examples, and SHALL still allow starting the round WHEN either call fails.
3. R-GP-6.3: WHEN the Viewer presses "Start round", THE SYSTEM SHALL call `startRound` with the key and open `/round/<ISSUE-KEY>`.
4. R-GP-6.4: WHEN `startRound` returns `reused: true`, THE SYSTEM SHALL tell the Viewer a round already existed and open it.
5. R-GP-6.5: IF `startRound` fails because the Viewer cannot read the issue, THEN THE SYSTEM SHALL show the mapped error and keep the entered key.
6. R-GP-6.6: WHILE the round is `DRAFT` and questions are not ready, THE SYSTEM SHALL show a generating view that refreshes with `shouldKeepPolling`, and SHALL offer "Try again" for `ENQUEUE_FAILED` using `retryAction`.
7. R-GP-6.7: WHEN the PM opens a `DRAFT` round that has questions, THE SYSTEM SHALL show a review list where the PM can edit, add, and remove questions and request regeneration, with limits taken from `constants.js` and the remaining regenerations from `regenerationsLeft`.
8. R-GP-6.8: THE SYSTEM SHALL let the PM invite Players with the roles `DEV`, `QA`, and `AI`, show the current Players by role only, and block an invite beyond five Players using `inviteRule`.
9. R-GP-6.9: THE SYSTEM SHALL offer an "Invite me as my AI agent" shortcut that invites the Viewer with role `AI`, using the account ID from `view.getContext()` only as the invitee value.
10. R-GP-6.10: THE SYSTEM SHALL offer the time limits 15 minutes, 1 hour, and 24 hours, with 24 hours as the default.
11. R-GP-6.11: WHEN the PM presses "Approve and open round", THE SYSTEM SHALL call `approveQuestions` with the chosen time limit, list the reasons from `approvalReasons` while approval is not possible, and show `error.details` entries when the server rejects the input.
12. R-GP-6.12: WHILE the Viewer is not the PM and the round is `DRAFT`, THE SYSTEM SHALL show a "The PM is preparing this round" view and no editing controls.

### Requirement 7: Round detail routing

**User Story:** As a Player, I want the page to show the right screen for the round's state, so that I always know what to do next.

#### Acceptance Criteria

1. R-GP-7.1: WHEN `/round/<ISSUE-KEY>` opens, THE SYSTEM SHALL call `getRoundState` with `{ issueKey }` and select the screen with `shouldShowReview` and `pickView`.
2. R-GP-7.2: THE SYSTEM SHALL map round state to screens as follows: no round to Start; `DRAFT` to Generating or Review; `OPEN` to Answer or Waiting; `CLOSED` to Waiting; `REVEALED` to Reveal; `RESOLVING` to Resolve; `DONE` to Agreed examples.
3. R-GP-7.3: WHEN `getRoundState` reports no round for an issue key, THE SYSTEM SHALL show the saved agreed examples (if any) and a "Start a round" action.
4. R-GP-7.4: THE SYSTEM SHALL show a header with the issue key, a status stepper (Preparing, Answering, Comparing, Revealed, Resolving, Done), the Viewer's roles, and an "Open issue in Jira" action that uses `router.open({ target: 'issue', issueKey })`.
5. R-GP-7.5: IF `getRoundState` returns `FORBIDDEN`, THEN THE SYSTEM SHALL show "You are not part of this round" and no round data.
6. R-GP-7.6: THE SYSTEM SHALL provide a "Refresh" action and SHALL reload quietly when the tab becomes visible, keeping the current screen visible during a quiet reload.
7. R-GP-7.7: WHILE a round has `mode === 'JUDGE'`, THE SYSTEM SHALL show a "Sandbox, nothing is written to Jira" banner.

### Requirement 8: Answering

**User Story:** As a Player, I want to answer privately and see how much time is left, so that I can finish before the deadline.

#### Acceptance Criteria

1. R-GP-8.1: WHEN the round is `OPEN` and the Viewer has unanswered questions, THE SYSTEM SHALL show one card per question, sorted by `position`, with the question text, `why_asked`, source references (`sourceRefLabel`), and an answer field.
2. R-GP-8.2: THE SYSTEM SHALL fill the answer fields with the Viewer's own saved answers (`buildInitialTexts`) and show a character counter against `MAX_ANSWER_LENGTH`.
3. R-GP-8.3: WHEN the Viewer saves, THE SYSTEM SHALL validate with `validateAnswers`, send only changed questions (`changedQuestionIds`) through `submitAnswer` with `buildSubmitPayload`, and show a saved or error state per question.
4. R-GP-8.4: WHERE the Viewer holds several roles, THE SYSTEM SHALL ask which role is answering and send `playerRole`.
5. R-GP-8.5: THE SYSTEM SHALL show the text "Only you can see your answers until the reveal."
6. R-GP-8.6: THE SYSTEM SHALL show the time remaining from `formatRemaining` and refresh the displayed value at least once a minute.
7. R-GP-8.7: WHEN the countdown reaches zero, THE SYSTEM SHALL reload the round state once, so that the server closes the round without waiting for another person to open it.
8. R-GP-8.8: IF `submitAnswer` returns `INVALID_STATE`, THEN THE SYSTEM SHALL reload the round state and show "This round is no longer accepting answers."
9. R-GP-8.9: WHILE the Viewer is the PM and the round is `OPEN`, THE SYSTEM SHALL show "Close round now" on the answer screen, with a confirmation that names the consequence: Players who have not answered are left out.
10. R-GP-8.10: WHEN every question has a saved answer for the Viewer, THE SYSTEM SHALL show the waiting screen.

### Requirement 9: Waiting

**User Story:** As a Player or PM, I want to see progress while others answer and while the comparison runs, so that I know whether to wait or act.

#### Acceptance Criteria

1. R-GP-9.1: WHILE the round is `OPEN` and the Viewer is done, THE SYSTEM SHALL show "x of y players done" with a progress bar and a done or waiting entry per role, without names.
2. R-GP-9.2: WHILE the round is `CLOSED`, THE SYSTEM SHALL show "Comparing answers" and the time since `closedAt`.
3. R-GP-9.3: WHILE the Viewer is the PM and the round is `OPEN`, THE SYSTEM SHALL show "Close round now" with the same confirmation as in R-GP-8.9.
4. R-GP-9.4: WHILE the Viewer is the PM, the round is `CLOSED`, and at least 60 seconds have passed since `closedAt`, THE SYSTEM SHALL show "Retry comparison" that calls `retryComparison`.
5. R-GP-9.5: WHEN `retryComparison` succeeds, THE SYSTEM SHALL disable "Retry comparison" for 30 seconds and say why.
6. R-GP-9.6: WHILE the tab is visible, THE SYSTEM SHALL reload the round state every 5 seconds for the first 3 minutes of waiting and every 30 seconds afterwards, and SHALL NOT stop polling permanently.
7. R-GP-9.7: WHILE the tab is hidden, THE SYSTEM SHALL pause polling and reload once when the tab becomes visible.
8. R-GP-9.8: WHEN the status changes to `REVEALED`, THE SYSTEM SHALL switch to the reveal screen and announce the change in the `aria-live` region.

### Requirement 10: Reveal

**User Story:** As a Player, I want to compare everyone's answers side by side by outcome, so that I can see where we disagree.

#### Acceptance Criteria

1. R-GP-10.1: WHEN the round is `REVEALED`, THE SYSTEM SHALL show a summary of verdict counts (`summaryItems`) and one card per question in the server's order (needs-discussion first).
2. R-GP-10.2: THE SYSTEM SHALL show on each question card the verdict (`AGREED`, `DIFFERENT`, or `UNCLEAR`) as a text lozenge, the one-line reason, and the grouped answers as evidence.
3. R-GP-10.3: THE SYSTEM SHALL show the answer groups side by side on wide viewports and stacked below 720 px, each group titled with its outcome, and each answer labelled with its role and "(you)" for the Viewer's own answer.
4. R-GP-10.4: WHERE the answer author is a real person and `getUsers` returns a name, THE SYSTEM SHALL show the display name next to the role, and WHERE no name is available THE SYSTEM SHALL show the role only.
5. R-GP-10.5: WHEN a verdict was changed by a human, THE SYSTEM SHALL show "AI said <verdict>" and who changed it.
6. R-GP-10.6: WHEN a record has `fallback: true`, THE SYSTEM SHALL show "Automatic comparison unavailable".
7. R-GP-10.7: THE SYSTEM SHALL show on each question "n of m players answered" (n answers in the groups, m Players in the round) and SHALL mark the verdict "based on partial answers" WHEN n is less than m.
8. R-GP-10.8: WHERE `overrideControls` allows it, THE SYSTEM SHALL show "Actually the same" to any invited Viewer for `DIFFERENT` or `UNCLEAR` questions and a verdict select to the PM, and SHALL call `overrideVerdict` and reload.
9. R-GP-10.9: WHILE the Viewer is the PM and the round is `REVEALED`, THE SYSTEM SHALL show "Start resolution" that calls `startResolution`.
10. R-GP-10.10: WHILE the Viewer is not the PM and the round is `REVEALED`, THE SYSTEM SHALL show "Waiting for the PM to start resolution."

### Requirement 11: Resolve and approve

**User Story:** As a PM, I want to choose the agreed behavior, review the drafted Given / When / Then examples, and approve the write-back, so that the story carries one agreed meaning.

#### Acceptance Criteria

1. R-GP-11.1: WHEN the round is `RESOLVING`, THE SYSTEM SHALL show two tabs, "Resolution" and "Results", where "Results" is the reveal screen.
2. R-GP-11.2: WHILE the Viewer is the PM, THE SYSTEM SHALL show per question the answers as options (`answerOptions`) plus "Write my own" with a length limit, pre-filled from `decisions`, and a "Save decisions" action that calls `saveDecisions`.
3. R-GP-11.3: WHILE `drafting.state` shows that examples are being drafted, THE SYSTEM SHALL show a drafting state and reload until the examples are ready, and WHEN drafting used the fallback, THE SYSTEM SHALL say so.
4. R-GP-11.4: WHILE the Viewer is the PM, THE SYSTEM SHALL let the PM edit, add, and remove examples with the limits from `constants.js` (given, when, then, at most 15 examples) through `updateExample`, `addExample`, and `removeExample`.
5. R-GP-11.5: WHEN the PM presses "Approve examples", THE SYSTEM SHALL show a confirmation built from `confirmationLines`, call `approveExamples` on confirmation, and disable the action with the reason from `approveDisabledReason` WHEN there are no examples.
6. R-GP-11.6: IF the last write-back failed (`lastSaveFailed`), THEN THE SYSTEM SHALL show that the save to Jira failed and offer to approve again.
7. R-GP-11.7: WHILE the Viewer is not the PM, THE SYSTEM SHALL show the drafted examples read-only and no decisions.
8. R-GP-11.8: WHEN `approveExamples` succeeds, THE SYSTEM SHALL show the agreed examples screen.
9. R-GP-11.9: WHILE the round is a sandbox round, THE SYSTEM SHALL show the `SANDBOX_NOTICE` and `SANDBOX_DETAIL` texts in the approval confirmation.

### Requirement 12: Agreed examples

**User Story:** As any user who can see the issue, I want to read the approved examples, so that I build and test the agreed behavior.

#### Acceptance Criteria

1. R-GP-12.1: WHEN the round is `DONE`, or WHEN the Viewer looks up an issue key, THE SYSTEM SHALL call `getAgreedExamples` and show the examples read-only using `buildViewModel`.
2. R-GP-12.2: THE SYSTEM SHALL show the approver, the approval date, and the `supersedes` note WHEN they exist, and the read-only note `READ_ONLY_NOTE`.
3. R-GP-12.3: WHEN the server returns a `warning`, THE SYSTEM SHALL show it above the examples.
4. R-GP-12.4: THE SYSTEM SHALL offer "Copy as Markdown", which copies the examples with the clipboard API and confirms with an `aria-live` message.
5. R-GP-12.5: WHEN no examples exist, THE SYSTEM SHALL show an empty state that says the story has not been aligned yet.

### Requirement 13: Capability flags for unbuilt features

**User Story:** As a maintainer, I want unbuilt features gated behind one flag each, so that connecting them later changes no layout or navigation.

#### Acceptance Criteria

1. R-GP-13.1: THE SYSTEM SHALL define the capabilities `testCheck`, `bugCheck`, and `judgeMode` in `capabilities.js`, each defaulting to off.
2. R-GP-13.2: WHILE a capability is off, THE SYSTEM SHALL render its Placeholder screen and SHALL NOT call any resolver for it.
3. R-GP-13.3: THE SYSTEM SHALL declare for each capability the resolver names it needs, and WHEN a capability is set to on, THE SYSTEM SHALL fail a jest test unless every declared resolver is defined in `src/resolvers/index.js`.
4. R-GP-13.4: THE SYSTEM SHALL keep each screen's route, navigation entry, page layout, and heading unchanged between the placeholder and the connected version.
5. R-GP-13.5: THE SYSTEM SHALL show a "Soon" lozenge on the navigation entry of each Placeholder screen.

### Requirement 14: Test Check screen (placeholder)

**User Story:** As a QA engineer, I want to see where Test Check will live, so that I know what is coming.

#### Acceptance Criteria

1. R-GP-14.1: THE SYSTEM SHALL show at `/test-check` a "Coming soon" screen that explains that Symmetry will match reported tests to the agreed examples and mark each example `COVERED`, `MISSING`, or `CONTRADICTS`, and each leftover test `UNMATCHED`.
2. R-GP-14.2: THE SYSTEM SHALL show a static example of a result, clearly labelled "Example, not real data", with the same layout the connected screen will use.
3. R-GP-14.3: THE SYSTEM SHALL show the report form fields (name, description, steps, expected) as disabled and described as unavailable, without making them focusable.
4. R-GP-14.4: THE SYSTEM SHALL tell the Viewer that AI agents will report tests with the `report_tests` tool and read results with `get_test_check`.

### Requirement 15: Bug Check screen (placeholder)

**User Story:** As a developer, I want to see where Bug Check will live, so that I know what is coming.

#### Acceptance Criteria

1. R-GP-15.1: THE SYSTEM SHALL show at `/bug-check` a "Coming soon" screen that explains that the developer writes a private reading of a bug before work starts, and Symmetry compares it with the QA report and the agreed examples as `SAME`, `DIFFERENT`, or `UNCLEAR`.
2. R-GP-15.2: THE SYSTEM SHALL show a static example of a result, clearly labelled "Example, not real data", with the same layout the connected screen will use.
3. R-GP-15.3: THE SYSTEM SHALL show the reading form as disabled and described as unavailable, without making it focusable.

### Requirement 16: Judge Mode demo screen (placeholder)

**User Story:** As a hackathon judge, I want to see where the zero-setup demo will live, so that I know what is coming.

#### Acceptance Criteria

1. R-GP-16.1: THE SYSTEM SHALL show at `/judge` a "Coming soon" screen that explains that Judge Mode is a sandbox round with sample data and simulated teammates, that nothing is written to Jira, and that it takes under a minute.
2. R-GP-16.2: THE SYSTEM SHALL show disabled "Start demo" and "Reset" actions and the text "Sandbox, nothing is written to Jira".
3. R-GP-16.3: THE SYSTEM SHALL NOT create, read, or reset any sandbox round while `judgeMode` is off.

### Requirement 17: Settings / About

**User Story:** As a user or admin, I want to understand what Symmetry is and how to connect an AI agent, so that I can set it up without reading the code.

#### Acceptance Criteria

1. R-GP-17.1: THE SYSTEM SHALL show the product name "Symmetry for Jira", the tagline "Build the right thing, the right way.", and a five-step description of a round (start, answer privately, reveal, resolve, approve).
2. R-GP-17.2: THE SYSTEM SHALL show the MCP server URL as `https://mcp.atlassian.com/forge/<appId>` with the app ID from the build constant, and a "Copy URL" action.
3. R-GP-17.3: IF the build constant holds no valid app ID, THEN THE SYSTEM SHALL show the URL pattern with the placeholder `<appId>` and say where the app ID comes from.
4. R-GP-17.4: THE SYSTEM SHALL state that a site admin must enable the Symmetry tools for external clients in Atlassian Administration under Connected apps, and that this is off by default.
5. R-GP-17.5: THE SYSTEM SHALL list the five MCP tools with a one-line purpose each, and mark `report_tests` and `get_test_check` as not active yet.
6. R-GP-17.6: THE SYSTEM SHALL describe the Rovo agent "Symmetry" and its two actions, `start_round` and `get_round_result`, and say that approval stays in Symmetry.
7. R-GP-17.7: THE SYSTEM SHALL state the privacy rules in plain words: answers stay hidden until the reveal, only the PM approves a write to Jira, and every AI verdict can be overridden by a human.
8. R-GP-17.8: THE SYSTEM SHALL open external documentation links with `router.open`, and SHALL NOT use plain anchors to external origins.
9. R-GP-17.9: THE SYSTEM SHALL show the app version from the build constant.

### Requirement 18: Backend additions for the page

**User Story:** As the Global Page UI, I want a cross-project round list and a person lookup, so that Home and the invite form work without a project or issue context.

#### Acceptance Criteria

1. R-GP-18.1: THE SYSTEM SHALL add a resolver `listAllMyRounds` that returns the caller's own `LIVE` rounds across all projects, and SHALL leave `listMyRounds` unchanged.
2. R-GP-18.2: THE SYSTEM SHALL list a round only WHEN the caller is its PM or a non-simulated invited Player, SHALL exclude `JUDGE` and `DONE` rounds, and SHALL return only `issueKey`, `projectKey`, `status`, `mode`, `updatedAt`, `timerEndsAt`, `isPm`, `viewerRoles`, and `needsMyAnswer`.
3. R-GP-18.3: THE SYSTEM SHALL scan at most 200 active-round index entries, read them in parallel batches, and return `truncated: true` WHEN more entries exist.
4. R-GP-18.4: THE SYSTEM SHALL add a resolver `searchUsers` that takes a query of at least 2 characters, reads Jira with `asUser()`, and returns at most 10 entries with only `accountId`, `displayName`, and `active`.
5. R-GP-18.5: THE SYSTEM SHALL add a resolver `getUsers` that takes at most 10 account IDs, reads Jira with `asUser()`, and returns only `accountId` and `displayName` for each.
6. R-GP-18.6: THE SYSTEM SHALL read the caller's identity only from the invocation context in the new resolvers, and SHALL return `{ error: { code, message } }` on failure.
7. R-GP-18.7: THE SYSTEM SHALL add only the scope `read:jira-user`, and only after the owner approves it, because a new scope needs `forge deploy` followed by `forge install --upgrade` and an admin consent for existing installs.
8. R-GP-18.8: IF `searchUsers` or `getUsers` fails or the scope is not yet granted, THEN THE SYSTEM SHALL fall back to a role-only display and an "Account ID" input in the invite form.
9. R-GP-18.9: THE SYSTEM SHALL keep every existing resolver's input and output unchanged and SHALL keep all existing jest tests passing.

### Requirement 19: Testing and verification

**User Story:** As the repository owner, I want automated and manual checks, so that I can trust the new page without reading all of it.

#### Acceptance Criteria

1. R-GP-19.1: THE SYSTEM SHALL put every pure rule of the Global Page UI (routing, capabilities, polling, list filtering, screen selection, payload builders, URL builders) in `.js` files with jest tests, and SHALL reuse the existing Shared helpers instead of copying them.
2. R-GP-19.2: THE SYSTEM SHALL extend the jest config to find tests under `static/symmetry-app/src/` and SHALL ignore `static/symmetry-app/build/`, with the existing 2,000+ tests still passing.
3. R-GP-19.3: THE SYSTEM SHALL include a static jest test that scans the Global Page UI source and fails on: an import of server code, a forbidden API (Requirement 3.1), a bridge import other than `invoke`, `view`, and `router`, an external URL, an inline style, a dev-only name, a hardcoded site or account, or an undefined resolver name.
4. R-GP-19.4: THE SYSTEM SHALL keep the Global Page UI outside `src/`, so that `uiKitCompliance.test.js` (which scans `src/frontend/**/*.jsx`) and `noDevInAdapters.test.js` (which scans `src/` adapters and manifest handlers) neither flag it nor need changes.
5. R-GP-19.5: THE SYSTEM SHALL provide `GLOBAL-PAGE-UI-TESTING.md` with a manual checklist for theme, keyboard, responsive layout, blindness, PM-only actions, placeholders, existing modules, and tunnel use.
6. R-GP-19.6: THE SYSTEM SHALL list every Owner-run command in a task labelled "Owner runs", and SHALL NOT require a coding agent to run a shell command.

### Requirement 20: Compatibility and non-goals

**User Story:** As a maintainer, I want the new page to leave the rest of the app alone, so that nothing that works today breaks.

#### Acceptance Criteria

1. R-GP-20.1: THE SYSTEM SHALL leave the MCP server, the Rovo agent, the storage schema, the queue consumers, and the AI gateway unchanged, except for the additive repository method and resolvers in Requirement 18.
2. R-GP-20.2: THE SYSTEM SHALL keep the issue panel and the project page working with no change to their files.
3. R-GP-20.3: THE SYSTEM SHALL NOT build a scheduled sweep that closes expired rounds (suggestion S1 in `ROUND-TIMEOUT-AND-CUSTOM-UI.md`), the Test Check, Bug Check, or Judge Mode backends, Jira sidebar `pages` or `sections`, an external website, Jira Data Center support, or translations.
4. R-GP-20.4: THE SYSTEM SHALL NOT change the server's answer-redaction, PM-only, `asUser`, Judge isolation, or audit rules.

### Requirement 21: Active-round index paging fix (owner decision 5)

**User Story:** As a PM, I want Home to list my rounds without a storage error, so that the page works on sites with many rounds.

**Verified Forge fact (checked against [kvs.query reference](https://developer.atlassian.com/platform/forge/storage-reference/kvs-api-query/)):** `query().limit(n)` returns 10 values by default and at most 100. `query().cursor(after)` returns a new query that starts after the cursor. `getMany()` returns `{ results, nextCursor }`, and a missing `nextCursor` means there are no more results. Cursors must not be persisted. The current code asks for `limit(201)`, which is above the maximum.

#### Acceptance Criteria

1. R-GP-21.1: WHEN `listAllActiveRounds` queries the KVS, THE SYSTEM SHALL pass a limit of at most 100 to every `kvs.query().limit(...)` call.
2. R-GP-21.2: WHEN the first page returns a `nextCursor` and fewer than 200 entries have been read, THE SYSTEM SHALL read a second page of at most 100 results with `.cursor(nextCursor)`, and SHALL read at most 2 pages.
3. R-GP-21.3: THE SYSTEM SHALL return at most 200 entries, and SHALL return `truncated: true` WHEN a `nextCursor` remains after 200 entries are read, and `truncated: false` otherwise.
4. R-GP-21.4: THE SYSTEM SHALL keep the return shape `{ entries: [{ issueKey, roundId }], truncated }`, the mode prefix filter, and the skipping of invalid index entries unchanged.
5. R-GP-21.5: THE SYSTEM SHALL NOT persist or return the cursor to any caller.
6. R-GP-21.6: THE SYSTEM SHALL keep the SQL repository's `listAllActiveRounds` unchanged, because a SQL `LIMIT 201` is not subject to the KVS query limit.
7. R-GP-21.7: THE SYSTEM SHALL provide a jest test whose KVS fake rejects any limit above 100, supports `.cursor(...)` and `nextCursor`, and covers one page, two pages, exactly 200 entries, and more than 200 entries.

### Requirement 22: Story picker on the Start screen (owner decision 6)

**User Story:** As a PM, I want to pick a story from a searchable list, so that I do not need to remember or type an issue key.

#### Acceptance Criteria

1. R-GP-22.1: THE SYSTEM SHALL add a resolver `searchStories` that takes `{ text?, projectKey?, cursor? }` and returns `{ stories, nextPageToken }`, or `{ error: { code, message } }` on failure.
2. R-GP-22.2: THE SYSTEM SHALL read the stories with `asUser()` through the existing `jiraClient.searchJql` (`POST /rest/api/3/search/jql`), so that the caller sees only issues the caller can read, and SHALL NOT add a scope (the endpoint is covered by the `read:jira-work` scope that `contextService` already uses for the same call).
3. R-GP-22.3: THE SYSTEM SHALL select story-level issues with the JQL clause `issuetype in standardIssueTypes()` (issue types that are not sub-tasks), then keep only results whose issue type has `hierarchyLevel` 0 and whose name is not `Bug` (case-insensitive), so that the list works on sites with no issue type named `Story`.
4. R-GP-22.4: THE SYSTEM SHALL order results by `updated DESC`, return at most 20 per page, and pass the Jira `nextPageToken` through as `cursor` and `nextPageToken`.
5. R-GP-22.5: WHERE `projectKey` is given, THE SYSTEM SHALL add `project = "<KEY>"` only WHEN the key matches `PROJECT_KEY_PATTERN`.
6. R-GP-22.6: WHERE `text` is given, THE SYSTEM SHALL trim it, accept at most 100 characters, escape backslash and double quote, remove other JQL text-search special characters, and add `summary ~ "<text>*"`, and WHERE the trimmed text is a valid issue key, THE SYSTEM SHALL also match `key = "<KEY>"`.
7. R-GP-22.7: THE SYSTEM SHALL NOT concatenate any unescaped caller input into the JQL string.
8. R-GP-22.8: IF `text` is longer than 100 characters, `projectKey` fails the pattern, or `cursor` is not a string of at most 2,000 characters, THEN THE SYSTEM SHALL return `{ error: { code: 'INVALID_INPUT', message } }` without calling Jira.
9. R-GP-22.9: THE SYSTEM SHALL return for each story only `issueKey`, `summary`, `projectKey`, `status`, `issueType`, `updatedAt`, and `hasActiveRound`, and SHALL return no description, comment, assignee, or other field.
10. R-GP-22.10: THE SYSTEM SHALL compute `hasActiveRound` from the live active-round index (`listAllActiveRounds('LIVE')`) and SHALL read no other round data (no status, players, or answers).
11. R-GP-22.11: IF the active-round index cannot be read, THEN THE SYSTEM SHALL still return the stories, with `hasActiveRound` set to `false`.
12. R-GP-22.12: IF the Jira search fails or returns an error status, THEN THE SYSTEM SHALL return a mapped error code and message and no story data.
13. R-GP-22.13: THE SYSTEM SHALL show on the Start screen a search box (with a debounce of 300 ms), an optional project filter built from the projects in the loaded results, and a list of stories where each row shows the issue key, the summary, a status chip with text, and a "Round running" chip WHEN `hasActiveRound` is true.
14. R-GP-22.14: WHEN the PM selects a story, THE SYSTEM SHALL fill the issue key and show the existing risk preview and "Start round" button for that key.
15. R-GP-22.15: THE SYSTEM SHALL keep the manual issue key box on the Start screen as a fallback, and SHALL keep it working WHEN `searchStories` fails or returns no stories.
16. R-GP-22.16: THE SYSTEM SHALL render story summaries and project names as escaped text only, because they are untrusted Jira content.
17. R-GP-22.17: WHEN `nextPageToken` is present, THE SYSTEM SHALL offer "Load more" that appends the next page, and SHALL ignore a response that belongs to an earlier search text.
18. R-GP-22.18: THE SYSTEM SHALL show a loading state, an empty state ("No stories found"), and an error state with a retry action for the story list.
19. R-GP-22.19: THE SYSTEM SHALL list `searchStories` in the Global Page UI resolver allow-list, so that the static compliance test (R-GP-19.3) passes only WHEN the resolver is defined in `src/resolvers/index.js`.

### Requirement 23: Bundled font (owner decision 7)

**User Story:** As a user, I want the app to have a distinct, readable look, so that Symmetry feels like one product.

**Verified facts:** the npm package `@fontsource-variable/bricolage-grotesque` ships the variable font (axes `opsz`, `wdth`, `wght`; weights 200 to 800; subsets latin, latin-ext, vietnamese; license SIL OFL 1.1). The documented import is `import "@fontsource-variable/bricolage-grotesque";` (defaults to the `wght` axis) or the explicit `@fontsource-variable/bricolage-grotesque/wght.css`, and the CSS family name is `"Bricolage Grotesque Variable"`. Source: [npm package page](https://www.npmjs.com/package/@fontsource-variable/bricolage-grotesque).

#### Acceptance Criteria

1. R-GP-23.1: THE SYSTEM SHALL import the font CSS once, in `main.jsx`, from `@fontsource-variable/bricolage-grotesque/wght.css`.
2. R-GP-23.2: THE SYSTEM SHALL define `--sy-font-sans` as `"Bricolage Grotesque Variable"` followed by the existing system font stack, so that text stays readable before the font loads and outside Jira.
3. R-GP-23.3: THE SYSTEM SHALL use the bundled font for headings, the navigation, and buttons, and SHALL keep the system font stack for long body text (answers, reasons, descriptions, form fields), recorded in `design.md`.
4. R-GP-23.4: THE SYSTEM SHALL emit the font files (`.woff2`) into the build folder as separate same-origin files, with `assetsInlineLimit: 0` kept, and SHALL load no font from an external origin and no `data:` URL.
5. R-GP-23.5: THE SYSTEM SHALL extend `ALLOWED_PACKAGES` in `customUiCompliance.test.js` by exactly `@fontsource-variable/bricolage-grotesque/wght.css`, with a comment that cites owner decision 7, and SHALL NOT allow any other new package.
6. R-GP-23.6: THE SYSTEM SHALL record that the font package's own CSS uses relative `url()` values that resolve to the same origin after the build, and that the CSS scan does not read `node_modules`.
7. R-GP-23.7: WHEN the owner installs, builds, and opens the page, THE SYSTEM SHALL load the font with no Content Security Policy error in the browser console.

### Requirement 24: Responsive navigation and visual hierarchy (owner decision 8)

**User Story:** As a user whose Jira page is narrower than the browser window, I want a navigation that fits the page width, so that I can reach every screen without horizontal scrolling.

#### Acceptance Criteria

1. R-GP-24.1: WHILE the page width is below 900 px, THE SYSTEM SHALL show a compact top bar with the brand and a "Menu" toggle button, and no left navigation.
2. R-GP-24.2: THE SYSTEM SHALL set `aria-expanded` on the "Menu" button to reflect whether the navigation list is open, and `aria-controls` to the id of that list.
3. R-GP-24.3: WHEN the user presses the "Menu" button, THE SYSTEM SHALL open the navigation as a dropdown list below the top bar, and WHEN pressed again, THE SYSTEM SHALL close it.
4. R-GP-24.4: WHEN the user presses Escape while the menu is open, THE SYSTEM SHALL close the menu and return focus to the "Menu" button.
5. R-GP-24.5: WHEN the user selects a navigation item in the open menu, THE SYSTEM SHALL close the menu and open that screen.
6. R-GP-24.6: WHILE the page width is from 900 px to 1099 px, THE SYSTEM SHALL show a sticky left navigation of narrower width, and WHILE the page width is 1100 px or more, THE SYSTEM SHALL show the sticky left navigation at the full width.
7. R-GP-24.7: THE SYSTEM SHALL lay out without horizontal scrolling from 360 px to 1600 px page width, measured as the width of the Jira iframe, using CSS width breakpoints (not the browser window width).
8. R-GP-24.8: THE SYSTEM SHALL make the menu reachable and operable by keyboard with a visible focus indicator, and WHERE the user's system requests reduced motion, THE SYSTEM SHALL open and close the menu without animation.
9. R-GP-24.9: THE SYSTEM SHALL implement the menu with CSS and one piece of React state in `AppShell`, and SHALL NOT add a dependency.
10. R-GP-24.10: THE SYSTEM SHALL improve the visual hierarchy with a consistent spacing scale, one heading size per level, and a lower card density (padding and gaps from the `--sy-space-*` tokens), without changing any text, route, or behavior.

### Requirement 25: Visual redesign to the v4 prototype (owner decision 9)

**User Story:** As a user, I want the global page to look like the approved Symmetry v4 design on every screen, so that the product feels finished and consistent.

**Scope note.** The prototype is the target look and layout, not a data source. Where the prototype shows sample numbers or names, the SYSTEM shows real data from the existing resolvers or omits the element. Where a criterion here conflicts with R-GP-23.x (font) or R-GP-24.x (navigation layout), this requirement applies; every other existing criterion stays in force.

#### Acceptance Criteria

1. R-GP-25.1: THE SYSTEM SHALL use the prototype palette as the light-theme values of the `--sy-*` tokens: ink `#17243B`, text `#334155`, muted `#64748B`, quiet `#718096`, line `#E5EAF1`, canvas `#F6F8FC`, blue `#245FE5`, blue-dk `#174CC9`, blue-bg `#EEF4FF`, ai `#6C58C5`, ai-bg `#F4F0FF`, green `#216E4E` on `#DCFFF1`, red `#AE2E24` on `#FFECEB`, amber `#A54800` on `#FFF3EB`, card radius 14 px, button radius 8 px, tag radius 6 px, and card shadow `0 3px 16px rgba(20,38,74,.035)`.
2. R-GP-25.2: WHERE a Jira design token matches a `--sy-*` alias, THE SYSTEM SHALL define the alias as `var(--ds-<token>, <prototype value>)`, so that the prototype value applies outside Jira and the Jira token applies inside Jira in both themes.
3. R-GP-25.3: WHILE the Jira theme is dark, THE SYSTEM SHALL show readable text and borders on every screen, using the Jira tokens for surfaces and text, and explicit dark values for the sidebar gradient, the brand blue, the tag tones, and the code block, selected by the `data-color-mode="dark"` attribute that `view.theme.enable()` sets on the `html` element.
4. R-GP-25.4: THE SYSTEM SHALL bundle Inter and JetBrains Mono from the npm packages `@fontsource-variable/inter` and `@fontsource-variable/jetbrains-mono` as same-origin `.woff2` files, use Inter for UI text and JetBrains Mono for issue keys and code blocks, and remove the Bricolage Grotesque import and its allow-list entry.
5. R-GP-25.5: THE SYSTEM SHALL set `ALLOWED_PACKAGES` in `customUiCompliance.test.js` to the exact specifiers of the two new font CSS files in place of the Bricolage entry, and SHALL NOT allow any other new package.
6. R-GP-25.6: THE SYSTEM SHALL render a 64 px top bar with a "◈" mark and a workspace label made of the Jira site name when known and the project key when the route names an issue, and an amber "Sandbox" tag only for Judge rounds.
7. R-GP-25.7: THE SYSTEM SHALL NOT show a user name or initials that it cannot read from an existing resolver, and SHALL show either a generic avatar mark or nothing.
8. R-GP-25.8: THE SYSTEM SHALL render a sticky 240 px dark left sidebar with the brand (inline SVG logo of a circle split into a light half and a blue half, the bold wordmark "Symmetry", and "for Jira" below it), the main items Home, Story Check, Test Check, Judge Mode, and Rounds, a "CONNECTIONS" group with "Rovo agent" and "MCP tools" items that open the matching Settings sections, and Settings and Help at the bottom.
9. R-GP-25.9: THE SYSTEM SHALL mark the active sidebar item with background `#23395B`, an inset 3 px `#8DAEFF` bar, and `aria-current="page"`.
10. R-GP-25.10: THE SYSTEM SHALL keep Bug Check reachable from the navigation or from the Test Check screen, and SHALL keep the "Skip to content" link as the first focusable element.
11. R-GP-25.11: WHILE the page width is 1050 px or less, THE SYSTEM SHALL collapse the sidebar to a 74 px icon rail, and WHILE the page width is 720 px or less, THE SYSTEM SHALL use a 56 px rail and a single-column content area.
12. R-GP-25.12: THE SYSTEM SHALL keep an accessible name (`aria-label` and `title`) on every sidebar item when its label is hidden in the rail.
13. R-GP-25.13: THE SYSTEM SHALL limit the content area to 1490 px with padding `32px 40px 56px`, and SHALL end every screen with a white footer bar that reads "Symmetry for Jira · <version>" using the build version constant.
14. R-GP-25.14: THE SYSTEM SHALL render the prototype building blocks as React components with CSS classes: page head (eyebrow, h1, subtitle), crumbs, buttons, tags (tones blue, green, red, amber, ai, grey), cards, hero, feature cards, metric tiles, list rows, story banner, two-column layout with a 310 px side column, five-step stepper, alerts, question cards, participant rows, insight banner, state strip, reading cards, evidence box, choice cards, code block, editable code box, test table, settings grid, and toast.
15. R-GP-25.15: THE SYSTEM SHALL build every new component without a `style` attribute, `<style>` element, `innerHTML`, `dangerouslySetInnerHTML`, inline event-handler attribute, external URL, `localStorage`, or `sessionStorage`, and SHALL open links with `router.open` or in-app navigation.
16. R-GP-25.16: THE SYSTEM SHALL show on Home the hero ("Symmetry for Jira", "Align intent. Verify execution."), three feature cards that link to Story Check, Test Check, and Judge Mode, a "Team activity" row of metric tiles, a "Recent rounds" list, and a "How it works" card.
17. R-GP-25.17: THE SYSTEM SHALL compute the Home metric tiles from the `listAllMyRounds` result as counts of rounds in progress, rounds needing the Viewer's answer, rounds ready to review, and rounds being prepared, and SHALL NOT show an invented number.
18. R-GP-25.18: THE SYSTEM SHALL provide a Rounds screen at `/rounds` that lists all of the Viewer's rounds with the existing filters, and Home SHALL show only the most recent rounds with a link to `/rounds`.
19. R-GP-25.19: THE SYSTEM SHALL render the round detail at `/round/<KEY>` in the Story Check layout: crumbs, story banner, five-step stepper, the phase body, and a side column with "Why this needs a round", Participants, and a "Private until everyone answers" card.
20. R-GP-25.20: THE SYSTEM SHALL map round status to the stepper as `DRAFT` to Prepare, `OPEN` and `CLOSED` to Answer (shown as Waiting while the Viewer has nothing left to answer or the comparison runs), `REVEALED` to Reveal, `RESOLVING` to Agree, and `DONE` to Verify, using the labels Prepare, Answer, Reveal, Agree, and Verify.
21. R-GP-25.21: THE SYSTEM SHALL fill the side column from real data only: risk flags, past bugs, and linked pages from the round context or the risk preview when present, and participants from the round players with their roles and an "Invited", "Answered", or "Not yet" tag, with names from `getUsers` where available.
22. R-GP-25.22: WHILE the round status is `DRAFT`, `OPEN`, or `CLOSED`, THE SYSTEM SHALL show no answer text other than the Viewer's own answers in any new component, including the participant rows and the side cards (keeps R-GP-3.4).
23. R-GP-25.23: THE SYSTEM SHALL render the Reveal phase with an insight banner for the first `DIFFERENT` question, a state strip, reading cards labelled A, B, and C built from the reveal groups with label, headline, detail, and who, a "vs" separator that stacks on narrow widths, the Viewer's own answer block, the evidence box, and the resolve call to action.
24. R-GP-25.24: THE SYSTEM SHALL show on the Reveal side column an "Alignment score" card with the number of `AGREED` questions out of the total ("N of M"), and an AI agent card only WHEN the round has a player whose role is `AI`.
25. R-GP-25.25: THE SYSTEM SHALL render the Agree phase with choice cards as native radio inputs, an editable monospace box for the Given / When / Then text, and the existing approve control, and the Verify phase with an "agreement saved" message, a dark code block of the saved examples, and a link to Test Check.
26. R-GP-25.26: THE SYSTEM SHALL restyle the Start screen (including the story picker), the Prepare screens (generating, question review, invite, approve), and the Answer and Waiting screens to the prototype components, without changing their behavior, the props of shared components, or their resolver calls.
27. R-GP-25.27: WHILE a capability flag is off, THE SYSTEM SHALL show the Test Check, Bug Check, and Judge Mode placeholders in the prototype layouts, label each preview "Example, not real data", call no resolver, and send `mode: 'JUDGE'` nowhere (keeps R-GP-3.10 and R-GP-16.3).
28. R-GP-25.28: THE SYSTEM SHALL keep the Judge Mode preview non-interactive, with no local state that mimics a round, until the `judge-mode` spec is built.
29. R-GP-25.29: THE SYSTEM SHALL show Settings in the prototype settings grid with real information only (the MCP URL, the tool list, the Rovo agent text, the privacy rules, and the version) as read-only rows, and SHALL NOT show a toggle or button that does nothing.
30. R-GP-25.30: THE SYSTEM SHALL keep every control a native, keyboard-operable element with a visible focus indicator, label reading cards and the stepper with text, use native radio inputs for choices, and show a toast only by writing the same text to the existing `aria-live` region.
31. R-GP-25.31: THE SYSTEM SHALL carry text in every tag, stepper step, and tinted table row, and a check mark in each done step, so that color is never the only signal.
32. R-GP-25.32: THE SYSTEM SHALL add the `/rounds` route to `lib/router.js` (`parsePath`, `buildPath`, `titleFor`) with tests, and SHALL keep every existing route.
33. R-GP-25.33: THE SYSTEM SHALL provide a static jest test that scans the new component files and fails WHEN one uses a forbidden API from R-GP-25.15.
34. R-GP-25.34: THE SYSTEM SHALL lay out without horizontal scrolling at 360, 720, 1050, and 1440 px in the light and dark themes, checked manually by the owner.

## Owner decision 10 (approved by the owner)

10. **Approved change F (separate pages, Lucide icons, connected checks):** the owner approved (A) separate `/connections`, `/help`, and `/settings` pages instead of one Settings page with anchors, (B) `lucide-react` icons replacing the plain-symbol and inline-SVG icons, and (C) real Test Check, Bug Check, and Judge Mode pages, built after the `test-and-bug-check` and `judge-mode` backend specs are implemented. Decision 10 extends decision 9 and changes none of the security, privacy, or accessibility rules. The owner runs `npm --prefix static/symmetry-app install lucide-react`.

### Requirement 26: Separate Connections, Help and Settings pages with Lucide icons (decision 10)

**User Story:** As a user, I want Connections, Help, and Settings on their own pages with clear icons, so that I find setup steps and guidance without scrolling a long page.

#### Acceptance Criteria

1. R-GP-26.1: THE SYSTEM SHALL provide the route `/connections` titled "Connections" with two cards: "Rovo agent" (id `connections-rovo`, the Rovo text from the current Settings view) and "MCP tools" (id `connections-mcp`, the MCP URL from `lib/mcpInfo.js`, a copy button, the admin step, and the tool list).
2. R-GP-26.2: THE SYSTEM SHALL provide the route `/help` titled "Help" with the round steps and the documentation links moved from the Settings view.
3. R-GP-26.3: THE SYSTEM SHALL limit `/settings` to the card "About and privacy" (tagline, privacy rules, version) as read-only rows, and SHALL NOT show a toggle or button that does nothing.
4. R-GP-26.4: WHEN the route is `/settings` with `section=rovo` or `section=mcp`, THE router SHALL map it to `/connections` with the section kept, AND THE Connections view SHALL scroll the card `connections-rovo` or `connections-mcp` into view and move focus to its heading.
5. R-GP-26.5: WHEN the route is `/settings` with `section=help`, THE router SHALL map it to `/help`; WHEN `section=about`, THE router SHALL map it to `/settings`.
6. R-GP-26.6: THE SYSTEM SHALL implement the mapping in `lib/router.js` as a pure function with jest tests covering each section value, an unknown value, and no value.
7. R-GP-26.7: THE SYSTEM SHALL show one "Connections" item in the sidebar CONNECTIONS group, SHALL keep the main items unchanged, and SHALL show "Settings" and "Help" as separate bottom items.
8. R-GP-26.8: WHILE a route is active, THE SYSTEM SHALL set `aria-current="page"` on exactly one matching sidebar item.
9. R-GP-26.9: THE SYSTEM SHALL render navigation, feature-card, metric-tile, and page-head action icons with `lucide-react` named imports, each with `aria-hidden="true"` and `focusable="false"`, and SHALL keep the `aria-label` or `title` on every icon-only button.
10. R-GP-26.10: THE SYSTEM SHALL keep the text of every Chip and Banner, so that color or an icon is never the only signal.
11. R-GP-26.11: THE SYSTEM SHALL add `lucide-react` to `ALLOWED_PACKAGES` in `customUiCompliance.test.js` with self-tests, and SHALL keep the check that fails on any other new package.
12. R-GP-26.12: THE SYSTEM SHALL make no network request for icons, and SHALL add no inline style, `localStorage`, or external URL in the new or changed files.
13. R-GP-26.13: THE SYSTEM SHALL keep `lib/redesignCompliance.test.js` passing.
14. R-GP-26.14: THE SYSTEM SHALL record in the build task the bundle size before and after adding the icons.

### Requirement 27: Connected Test Check, Bug Check and Judge Mode pages (decision 10)

**User Story:** As a PM, developer, QA engineer, or evaluator, I want working Test Check, Bug Check, and Judge Mode pages, so that I use the full product from the global page.

#### Acceptance Criteria

1. R-GP-27.1: THE SYSTEM SHALL start group 15 only after the `test-and-bug-check` and `judge-mode` specs are implemented, and SHALL read the final resolver names and payloads from them.
2. R-GP-27.2: THE SYSTEM SHALL call the new resolvers only through `api/resolvers.js` and `api/client.js` `callResolver`, with jest tests, and SHALL list them in the resolver allow-list checked by R-GP-19.3.
3. R-GP-27.3: THE SYSTEM SHALL set `testCheck`, `bugCheck`, and `judgeMode` in `lib/capabilities.js` to `true` only WHEN the matching resolvers exist.
4. R-GP-27.4: WHEN a user picks a story on Test Check, THE SYSTEM SHALL show the agreed-examples status, AND IF the round status is not `DONE`, THEN THE SYSTEM SHALL show a warning.
5. R-GP-27.5: THE Test Check form SHALL accept at most 50 tests and 4,000 characters per test, and SHALL apply the backend's validation rules before calling the resolver.
6. R-GP-27.6: THE Test Check result SHALL list each example and test as a table row with the text tag COVERED, MISSING, CONTRADICTS, or UNMATCHED, the reason, and the matched tests.
7. R-GP-27.7: WHILE a test check is pending, THE SYSTEM SHALL poll using `lib/pollPolicy` and SHALL stop when the result is complete or the page is hidden.
8. R-GP-27.8: WHEN a user overrides a label, THE SYSTEM SHALL call the override resolver, AND THE server SHALL enforce the Jira edit permission; IF the server refuses, THEN THE SYSTEM SHALL show the error text.
9. R-GP-27.9: WHEN a user picks a bug linked to a story or opens a bug by key, THE Bug Check page SHALL show the developer's private reading form.
10. R-GP-27.10: THE Bug Check page SHALL show the verdict SAME, DIFFERENT, or UNCLEAR as a text tag with the explanation and evidence, a "Clarify with QA before starting" prompt for DIFFERENT and UNCLEAR, and an override control.
11. R-GP-27.11: THE SYSTEM SHALL show another person's reading only WHEN the server returns it, and SHALL NOT infer, cache, or reconstruct it on the client (server-enforced blindness).
12. R-GP-27.12: WHEN a user starts Judge Mode, THE Judge page SHALL call `startJudgeRound` and show scripted questions as quick-pick choice cards, then reveal the readings, then offer approval with the text "Would be saved to Jira Issue Property", and a Reset control.
13. R-GP-27.13: THE Judge page SHALL use sandbox records only, SHALL never write to a real Jira issue, and SHALL show the "Sandbox" tag in the topbar through `roundMode`.
14. R-GP-27.14: THE Judge flow SHALL need at most 10 clicks and SHALL be completable in under 60 seconds.
15. R-GP-27.15: THE SYSTEM SHALL render all server and user text as React text, and SHALL NOT use `dangerouslySetInnerHTML`, inline styles, `localStorage`, or external URLs.
16. R-GP-27.16: WHILE a capability flag is `true`, THE SYSTEM SHALL NOT show the "Example, not real data" preview; WHILE a flag is `false`, THE SYSTEM SHALL show the preview as the fallback.
17. R-GP-27.17: IF a resolver call fails, THEN THE SYSTEM SHALL show the existing error panel with a retry control.
18. R-GP-27.18: THE SYSTEM SHALL add `testCheck`, `bugCheck`, and `judgeMode` manual checks to `GLOBAL-PAGE-UI-TESTING.md`, and SHALL list every Owner-run command in a task labelled "Owner runs".
