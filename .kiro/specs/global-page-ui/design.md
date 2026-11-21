# Design: Global Page UI (Custom UI)

## Overview

The Global Page UI is one new Forge module, `jira:globalPage`, rendered with Forge Custom UI. It is a small React app built by Vite into `static/symmetry-app/build` and hosted by Atlassian. It talks to the backend only through `invoke` from `@forge/bridge`. Every business rule, permission check, redaction, and audit write stays in the resolvers and services that already exist. The UI is a new face on the same server.

Why a new page when a `jira:projectPage` UI Kit page exists: the project page needs a project context, has no cross-project list, no left navigation, and cannot show side-by-side answers with a custom layout. The global page is available from the Apps menu without a project.

**Custom UI approval (R-GP-1.3).** The owner explicitly approves Custom UI for the `jira:globalPage` module and for the folder `static/symmetry-app/` only. `AGENTS.md` ("You are not authorised to use custom-ui") and `.kiro/steering/tech.md` ("only use Custom UI if a layout cannot be done in UI Kit") are overridden for that one module. The issue panel and project page stay UI Kit.

Two things to review outside this spec (see "Open items for owner review"): the `AGENTS.md` wording, and the workspace PreToolUse hook whose checklist says "UI Kit components only".

### What the page contains

| Route | Screen | Backend |
|---|---|---|
| `/` | Home / My rounds | `listAllMyRounds` (new) |
| `/start` | Start a round | `getRiskPreview`, `getAgreedExamples`, `startRound` |
| `/round/<KEY>` | Round detail: start, generating, review, answer, waiting, reveal, resolve, agreed | `getRoundState` and the round resolvers |
| `/test-check` | Test Check, placeholder | none |
| `/bug-check` | Bug Check, placeholder | none |
| `/judge` | Judge Mode demo, placeholder | none |
| `/settings` | Settings / About | none |

## Architecture

```mermaid
flowchart LR
  subgraph Jira["Jira (host page)"]
    Menu["Apps menu: Symmetry"]
    subgraph Iframe["Custom UI iframe (sandboxed, CSP)"]
      App["React app (static/symmetry-app)"]
      Api["api/client.js: invoke wrapper"]
      Lib["lib/*.js pure logic (jest tested)"]
      Shared["shared/helpers.js (barrel)"]
    end
  end
  subgraph Forge["Forge backend (unchanged rules)"]
    Res["src/resolvers/index.js"]
    Svc["services: round, question, comparison, resolution"]
    Store["KVS storage + issue property"]
  end
  Menu --> App
  App --> Lib
  Lib --> Shared
  App --> Api
  Api -- "invoke(name, payload)" --> Res
  Res --> Svc --> Store
  Shared -. "re-exports pure helpers" .-> Helpers["src/frontend/*.js (pure)"]
```

Rules that follow from the diagram:

- The iframe never reaches Jira, Confluence, or any other host directly. The Custom UI content security policy forbids fetching APIs from static assets, so `invoke` is the only data path (verified, see below).
- The Global Page UI never imports server code. It imports pure helpers from `src/frontend/` only through one barrel file, `static/symmetry-app/src/shared/helpers.js`.
- The server decides what each viewer may see. The UI renders what the response contains and nothing else.

### Round screen selection

```mermaid
stateDiagram-v2
  [*] --> NoRound: getRoundState returns round null
  NoRound --> Generating: startRound
  Generating --> Review: questions saved (PM)
  Generating --> PmPreparing: questions saved (not PM)
  Review --> Answer: approveQuestions
  Answer --> Waiting: all my questions answered
  Answer --> Waiting: deadline passes (server closes on next read)
  Waiting --> Reveal: status REVEALED
  Reveal --> Resolve: PM startResolution (RESOLVING)
  Resolve --> Agreed: PM approveExamples (DONE)
  Agreed --> [*]
```

The UI does not own this state machine. `getRoundState` returns the status, and `selectScreen` (a pure function that wraps `pickView`, `shouldShowReview`, and `pickRevealPageView`) names the screen.

## Verified Forge facts

Checked against the Atlassian Forge documentation while writing this spec. Pages: [Jira global page](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-global-page/), [Resources](https://developer.atlassian.com/platform/forge/manifest-reference/resources/), [Extend UI with custom options](https://developer.atlassian.com/platform/forge/custom-ui/), [Custom UI iframe](https://developer.atlassian.com/platform/forge/custom-ui/iframe/), [Build a Custom UI app in Jira](https://developer.atlassian.com/platform/forge/build-a-custom-ui-app-in-jira/), [Add content security and egress controls](https://developer.atlassian.com/platform/forge/add-content-security-and-egress-controls/), [Bridge view](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/view/), [Bridge router](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/router/), [Bridge Modal](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/modal/), [Bridge invoke](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/invoke/), [Design tokens and theming](https://developer.atlassian.com/platform/forge/design-tokens-and-theming/), and [Tunneling](https://developer.atlassian.com/platform/forge/tunneling/). Content was rephrased for compliance with licensing restrictions.

| Topic | Confirmed fact |
|---|---|
| Module | `jira:globalPage` adds an item to the Apps section of the main navigation. The URL has the form `/jira/apps/{appId}/{envId}`. **Only one `jira:globalPage` is allowed per app, and a second entry makes the deploy fail.** |
| Module fields | `key` (regex `^[a-zA-Z0-9_-]+$`), `title` (required), `resource` (needed for Custom UI), `resolver` (`function` or `endpoint`), optional `layout`, `pages`, `sections`, `displayConditions`. `render: 'native'` is for UI Kit and is omitted for Custom UI. |
| Layout | For Custom UI the allowed values are `native` and `blank` (`basic` is deprecated). Default is `native`. |
| Sub-pages | `pages` and `sections` add Jira sidebar entries that only change the URL. The app must route inside itself with `view.createHistory()`. This spec does not use them (R-GP-20.3). |
| Resource | `resources[].key` is at most 23 characters. For Custom UI `path` is a directory that must contain `index.html`. Icons can reference a resource file with `resource:<key>;<path>`. |
| Hosting | The Forge platform hosts the static resources. The app runs in an iframe with sandbox attributes `allow-downloads`, `allow-forms`, `allow-modals`, `allow-pointer-lock`, `allow-same-origin`, and `allow-scripts` (scripts run, but pop-up windows cannot be created). Feature policies allow `clipboard-write` and `fullscreen`, among others. Developers cannot change these. |
| Build and deploy | The tutorial builds the static folder (`npm run build`) before `forge deploy`. After a change to the static code, rebuild and deploy again. |
| CSP | All scripts and assets must come from the same resource directory. Static assets cannot fetch APIs, so `invoke` is the path to the backend. Inline CSS needs `permissions.content.styles: unsafe-inline`. Use relative asset paths. For Vite the docs say to set `base: './'`. |
| Bridge `invoke` | `invoke(functionKey, payload)` runs a resolver function and returns its result. |
| Bridge `view` | `getContext()` returns `accountId`, `cloudId`, `extension`, `locale`, `timezone`, `siteUrl`, and more. `createHistory()` is available for the Jira global page. `theme.enable()` applies and live-updates the host theme. `changeWindowTitle()` works for Jira global pages. |
| Bridge `router` | `navigate` (same tab) and `open` (new tab) accept a `NavigationLocation` (a Preview feature) such as `{ target: 'issue', issueKey }` or `{ target: 'module', moduleKey, path }`. A Jira global page is a supported `module` target. An external URL prompts the user before it opens. |
| Theming | `view.theme.enable()` must finish before the first render so tokens exist at first paint. Tokens are CSS custom properties, for example `var(--ds-surface-raised)`, `var(--ds-space-100)`, `var(--ds-font-heading-large)`. The `@atlaskit/tokens` package is recommended for CSS-in-JS only. |
| Tunnel | `forge tunnel` serves the `path` directory of a Custom UI resource, so static assets must be rebundled before refreshing. A resource can add `tunnel: { port }` to proxy a dev server. Tunneling Custom UI works only in Chrome and Firefox. The app must be deployed once before tunneling. A manifest change needs `forge deploy` again. |
| Quotas | Static files count against Forge quotas on production deploys: 75 MB and 250 files for free apps, 150 MB and 500 files for paid apps, refreshed weekly. This build is expected to be well under that (not measured). |

### Not confirmed (each has a check in the manual checklist)

1. Whether `forge lint` or `forge deploy` fails when `static/symmetry-app/build` does not exist. A community error ("Custom UI resource must be a directory") suggests it does. The spec treats it as true and puts the build before lint (R-GP-2.5).
2. How tall the iframe is on a `layout: native` global page. The CSS must not assume a height beyond `min-height: 100vh`. If the page looks cut off, switch to `layout: blank`.
3. Whether adding a `jira:globalPage` module to an installed app appears in the Apps menu after `forge deploy` alone. The docs call changes that do not touch permissions "minor". If the menu entry is missing, run `forge install --upgrade`.
4. Whether Vite's `<script type="module" crossorigin>` output runs under the Custom UI CSP. It is same-origin and expected to work. The Atlassian docs mention Vite only for `base: './'`. If it fails, the fallback is a single-file IIFE build (Vite `build.rollupOptions.output.format: 'iife'` with `inlineDynamicImports`).
5. Whether the `<dialog>` element and `dialog.showModal()` work inside the sandbox. `allow-modals` governs `alert` and `confirm`, not the in-page dialog element. Expected to work.
6. Whether `@atlaskit/*` components work in Custom UI under the default CSP. A community answer from an Atlassian staff member says the `ProgressIndicator` component needs `unsafe-inline` because it emits inline styles. Generalizing to all `@atlaskit` components is an inference. This spec avoids them (see "Dependencies").
7. The exact stable version of `@forge/bridge` to install in `static/symmetry-app/`. The root `package.json` pins a pre-release (`7.3.0-next.12`). The owner installs the latest stable version and records it.
8. Whether the `read:jira-user` scope alone is enough for `GET /rest/api/3/user/search` and `GET /rest/api/3/user/bulk` with `asUser()`. The REST reference lists it as the recommended classic scope for the search operation. The bulk operation was not checked.

## Dependencies

| Package | Why | Notes |
|---|---|---|
| `react`, `react-dom` | UI | Same major version as the root app (18). |
| `@forge/bridge` | `invoke`, `view`, `router` | Latest stable. Installed in `static/symmetry-app/`, not shared with the root. |
| `vite`, `@vitejs/plugin-react` | Build | Dev dependencies. Output is plain static files. |

Not used, and why:

- **`@atlaskit/*` components.** They are CSS-in-JS and may need `unsafe-inline` (fact 6 above). Allowing `unsafe-inline` is a major-version permission change for every installed site. Plain CSS with design tokens gives the same look with a stricter policy.
- **`@atlaskit/tokens`.** Its `token()` helper is for CSS-in-JS. The CSS files use `var(--ds-*)` directly, which the Atlassian docs show.
- **A router, state, or UI library.** A 40-line router over `view.createHistory()` and React's `useReducer` are enough. Fewer dependencies means a smaller Marketplace review surface.

## File layout

```
manifest.yml                                  + jira:globalPage, + resource symmetry-app
package.json                                  + scripts install:ui, build:ui, dev:ui; jest config extended
.gitignore                                    + static/*/build/
GLOBAL-PAGE-UI-TESTING.md                     manual checklist (new)
static/symmetry-app/
  package.json                                own deps; NO "type": "module" (see Pitfalls)
  vite.config.mjs                             base './', outDir build, app id and version constants
  index.html                                  <div id="root">, one module script, no inline code
  src/
    main.jsx                                  await view.theme.enable(), then render <App/>
    App.jsx                                   shell, route table
    shared/helpers.js                         barrel: re-exports pure helpers from ../../../../src/frontend
    api/
      client.js                               callResolver(name, payload) -> { ok, result | error }
      resolvers.js                            one named function per resolver, builds payloads
    lib/                                      pure logic, each with a .test.js
      router.js  capabilities.js  pollPolicy.js  roundList.js
      roundScreen.js  mcpInfo.js  examplesMarkdown.js  userNames.js
    hooks/                                    useRoute, useResolverCall, useRound, usePolling, useNow
    components/                               Button, Chip, Card, Spinner, EmptyState, Banner, ErrorPanel,
                                              Field, ProgressBar, ConfirmDialog, Tabs, AppShell,
                                              StatusStepper, RoundFilters, FindByKey, InviteForm,
                                              UserSearch, ApprovePanel, ExamplesEditor, ComingSoon
    views/                                    HomeView, StartRoundView, RoundDetailView, GeneratingView,
                                              QuestionReviewView, AnswerView, WaitingView, RevealView,
                                              ResolveView, AgreedExamplesView, TestCheckView,
                                              BugCheckView, JudgeView, SettingsView
    styles/                                   tokens.css, base.css, components.css
    static/
      customUiCompliance.test.js              static scan (R-GP-19.3)
  build/                                      generated, git-ignored, referenced by the manifest
```

The folder is outside `src/` on purpose (R-GP-19.4). `uiKitCompliance.test.js` scans `.jsx` files under `src/frontend/` only, so the Custom UI's `.jsx` files and plain HTML tags are not flagged. `noDevInAdapters.test.js` follows imports from MCP and Rovo adapters inside `src/` and reads manifest handlers, so a new `jira:globalPage` entry with `resolver.function: resolver` is not an adapter and is ignored (its line parser only records `function:` lines under the `action` module type). Both statements come from reading those tests, and `npx jest` confirms them (task 2.4).

### Pitfalls recorded

- **No `"type": "module"` in `static/symmetry-app/package.json`.** Jest decides CommonJS or ESM from the nearest `package.json`. With `type: module` it would treat the `.js` tests as native ESM and fail without an experimental flag. Vite works without it, and the config is named `vite.config.mjs` so it loads as ESM anyway.
- **Relative imports to shared helpers, no aliases.** Aliases would need a matching jest `moduleNameMapper`. The barrel uses plain relative paths (`../../../../src/frontend/pickView`), which both Vite and jest resolve.
- **Jest sees `.js` only.** The root jest transform matches `\.js$`. Tests therefore target `.js` files, and JSX components are checked by the manual checklist. That is why logic lives in `lib/` and not in components.
- **Duplicate `@forge/bridge`.** The existing `src/frontend/callResolver.js` and `useRoundState.js` import `@forge/bridge`. Vite would resolve that to the root `node_modules`, producing a second copy next to the one in `static/symmetry-app/`. The barrel therefore does not re-export those two files. `api/client.js` and `hooks/useRound.js` are new, small, and use the local copy.

## Manifest

```yaml
modules:
  jira:globalPage:
    - key: symmetry-global-page
      resource: symmetry-app
      resolver:
        function: resolver
      title: Symmetry
      layout: native
resources:
  - key: symmetry-app
    path: static/symmetry-app/build
```

The existing `jira:issuePanel`, `jira:projectPage`, `rovo:*`, `action`, `consumer`, `llm`, `function`, and the `main`, `reveal-page`, `agent-resource` resources stay as they are. `permissions.content` is not added: the build uses no inline styles, so `unsafe-inline` is not needed. Task 4.6 later adds the scope `read:jira-user`, only if the owner approves it (R-GP-18.7).

## Build configuration

```js
// static/symmetry-app/vite.config.mjs (sketch)
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

// Why read the manifest: the MCP URL on the Settings screen needs the app ID,
// and the manifest is the one place it is written down.
function readAppId() {
  const text = readFileSync(resolve(here, '../../manifest.yml'), 'utf8');
  const match = text.match(/app\/([0-9a-fA-F-]{36})/);
  return match ? match[1] : '';
}
const pkg = JSON.parse(readFileSync(resolve(here, 'package.json'), 'utf8'));

export default defineConfig({
  base: './',                       // Forge serves assets under a per-app path
  plugins: [react()],
  define: {
    __APP_ID__: JSON.stringify(readAppId()),
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: 'build',
    emptyOutDir: true,
    sourcemap: false,
    assetsInlineLimit: 0,           // never emit data: URLs (CSP)
    cssCodeSplit: false,            // one external CSS file, no injected <style>
    modulePreload: false,
  },
  server: { fs: { allow: ['../..'] } }, // the dev server may read ../../src/frontend
});
```

Root `package.json` scripts (task 1.1):

```json
"install:ui": "npm --prefix static/symmetry-app install",
"build:ui":   "npm --prefix static/symmetry-app run build",
"dev:ui":     "npm --prefix static/symmetry-app run dev"
```

`dev:ui` runs `vite build --watch`, so the build folder updates on every save. That is the tunnel-friendly mode (see below).

### Deploy order

1. `npm run install:ui` (first time, and after dependency changes).
2. `npm run build:ui`.
3. `forge lint`.
4. `forge deploy --non-interactive -e development`.
5. `forge install --non-interactive --upgrade ...` only when scopes or permissions changed, or if the Apps menu entry does not appear (not confirmed item 3).

### Tunnel with Custom UI

`forge tunnel` serves the build folder for the Custom UI resource, so it does not rebundle. Two terminals:

1. `npm run dev:ui` (rebuilds `static/symmetry-app/build` on every save).
2. `forge tunnel`, then refresh the Jira page after each rebuild.

The app must be deployed once before tunneling, and a manifest change needs `forge deploy` again. Tunneling Custom UI works in Chrome and Firefox only. Backend resolver changes are picked up by the tunnel without a deploy. Optional, not recommended to commit: add `tunnel: { port: 5173 }` to the resource and run a Vite dev server for hot reload. That edits the manifest, so remove it before a real deploy.

## Components and Interfaces

### Routes and router (`lib/router.js`)

| Name | Path | Params |
|---|---|---|
| `home` | `/` | none |
| `start` | `/start` | optional `issue` query value to pre-fill the key |
| `round` | `/round/<KEY>` | `issueKey` (validated by `isValidIssueKey`) |
| `testCheck` | `/test-check` | none |
| `bugCheck` | `/bug-check` | none |
| `judge` | `/judge` | none |
| `settings` | `/settings` | none |
| `unknown` | anything else | none |

`parsePath(path)` returns `{ name, params }` and never throws. `buildPath(name, params)` is its inverse for valid input. An invalid key in `/round/<KEY>` parses as `unknown` so the screen shows Home with a notice and no resolver is called (R-GP-4.4). `hooks/useRoute.js` wraps `view.createHistory()` (`push`, `replace`, `listen`) and falls back to an in-memory history if `createHistory()` rejects (R-GP-4.3). Deep links from other places use `router.navigate({ target: 'module', moduleKey: 'symmetry-global-page', path: '/round/SYM-1' })`.

### API layer (`api/client.js`, `api/resolvers.js`)

`callResolver(name, payload)` mirrors the existing `src/frontend/callResolver.js`: it never throws and returns `{ ok: true, result }` or `{ ok: false, error }`, where `error` goes straight into `toDisplayError`. A 15-second timeout resolves to `{ code: 'TIMEOUT' }` (same constant as `useRoundState`).

`api/resolvers.js` is the only file that names resolvers. Each function builds a payload from explicit arguments:

| Function | Resolver | Payload | Used response fields |
|---|---|---|---|
| `listAllMyRounds()` | `listAllMyRounds` (new) | `{}` | `rounds[]`, `truncated` |
| `getRoundState(issueKey)` | `getRoundState` | `{ issueKey }` | whole state |
| `getRiskPreview(issueKey)` | `getRiskPreview` | `{ issueKey }` | `risk`, `warnings` |
| `getAgreedExamples(issueKey)` | `getAgreedExamples` | `{ issueKey }` | examples, `approvedBy`, `approvedAt`, `warning` |
| `startRound(issueKey)` | `startRound` | `{ issueKey }` | `roundId`, `status`, `reused`, `generation` |
| `invitePlayers(roundId, invitees)` | `invitePlayers` | `{ roundId, invitees: [{ accountId, role }] }` | `added`, `total`, `roles` |
| `updateQuestion`, `addQuestion`, `removeQuestion`, `regenerateQuestions` | same names | `{ roundId, ... }` | status |
| `approveQuestions(roundId, minutes)` | `approveQuestions` | `{ roundId, timeLimitMinutes }` | status, `error.details` |
| `submitAnswer(args)` | `submitAnswer` | `buildSubmitPayload(...)` | `saved`, `done`, `status` |
| `closeRound(roundId)`, `retryComparison(roundId)` | same names | `{ roundId }` | `status` |
| `overrideVerdict(roundId, questionId, verdict)` | `overrideVerdict` | `{ roundId, questionId, verdict }` | status |
| `startResolution(roundId)` | `startResolution` | `{ roundId }` | status |
| `saveDecisions(roundId, decisions)` | `saveDecisions` | `{ roundId, decisions }` | status |
| `updateExample`, `addExample`, `removeExample` | same names | `{ roundId, ... }` | example |
| `approveExamples(roundId)` | `approveExamples` | `{ roundId }` | status |
| `searchUsers(query)` | `searchUsers` (new) | `{ query }` | `users[]` |
| `getUsers(accountIds)` | `getUsers` (new) | `{ accountIds }` | `users[]` |

The existing resolvers that need an issue key already fall back to `input.issueKey` when `req.context.extension.issue` is absent (`resolveIssueKey` in `src/resolvers/index.js`), and `getAgreedExamples` uses `pickIssueKey(contextKey, input.issueKey)`. A global page has no issue or project in its context, so every call above works without a change to those resolvers. The payload never contains the caller's identity (R-GP-3.2). Exact payload shapes for `saveDecisions`, `updateExample`, and `addExample` come from `resolutionHelpers.js` and `resolveHelpers.js`; task 3.3 reads them before writing the builders.

### Shared helpers (barrel)

`shared/helpers.js` re-exports only pure modules, each of which imports nothing from `@forge/*`, React, or server code:

`pickView`, `errorHelpers`, `constants`, `roundStateReducer`, `answerFormHelpers`, `approveHelpers`, `approveExamplesHelpers`, `agreedExamplesHelpers`, `generatingHelpers`, `playerInviteHelpers`, `questionEditHelpers`, `questionReviewHelpers`, `resolutionHelpers`, `resolveHelpers`, `revealHelpers`, `revealPageHelpers`, `waitingHelpers`.

Not re-exported: `callResolver`, `useRoundState`, `fullViewHelpers` (they import `@forge/bridge`). The static test checks the barrel's import list against this allow-list and follows each re-exported file's own imports.

### Pure logic modules

| Module | Exports (names are targets, tasks fix them) | Reuses |
|---|---|---|
| `lib/router.js` | `ROUTES`, `parsePath`, `buildPath`, `titleFor` | `isValidIssueKey` |
| `lib/capabilities.js` | `CAPABILITIES`, `REQUIRED_RESOLVERS`, `isEnabled(name, flags)` | none |
| `lib/pollPolicy.js` | `nextPollDelayMs({ screen, elapsedMs, hidden })`, `deadlineRefreshDelayMs(timerEndsAt, nowMs)`, `POLL_FAST_MS` (5000), `POLL_SLOW_MS` (30000), `FAST_WINDOW_MS` (180000) | `POLL_INTERVAL_MS`, `MAX_POLL_MS` for reference |
| `lib/roundList.js` | `STATUS_GROUPS`, `statusGroupOf`, `filterRounds`, `sortRounds`, `projectOptions`, `chipFor(round, nowMs)` | `statusLabel`, `formatRemaining` |
| `lib/roundScreen.js` | `selectScreen(state)`, `showCloseOnAnswer(state)`, `canRetryComparison(state, nowMs)`, `retryCooldownLeftMs(lastRetryMs, nowMs)`, `answerCoverage(question, players)` | `pickView`, `shouldShowReview`, `pickRevealPageView`, `isViewerDone` |
| `lib/mcpInfo.js` | `isAppId(value)`, `buildMcpUrl(appId)`, `MCP_TOOLS` (name, one-line purpose, `active`) | none |
| `lib/examplesMarkdown.js` | `examplesToMarkdown(rows)` | `buildRows` |
| `lib/userNames.js` | `mergeUsers(cache, users)`, `labelFor(answerAuthor, cache)` | `answerAuthor`, `roleLabel` |

### Hooks (not unit tested; thin)

- `useRoute()` returns `{ route, navigate(name, params), replace }`.
- `useResolverCall(fn)` returns `{ status, data, error, run, retry }` and enforces the 15-second spinner limit.
- `useRound(issueKey)` is `useRoundState` rebuilt on `api/client.js` and the shared `roundStateReducer`, so quiet reloads keep the screen visible.
- `usePolling(callback, delayMs)` runs a timer that pauses while `document.hidden` and fires once when the tab becomes visible (R-GP-9.7).
- `useNow(intervalMs)` returns the current time for countdowns.

### Screens and component behavior

**Shell.** `AppShell` renders the left nav (at least 900 px) or a top tab bar, an `h1` per screen, `<main>`, and a visually hidden `aria-live="polite"` region that `Banner` and status changes write to. Placeholder entries carry a "Soon" chip. `document.title` is set with `view.changeWindowTitle`.

**Home.** Calls `listAllMyRounds` and reloads on `visibilitychange`. `chipFor` turns a round into `{ label, tone, remainingText, yourTurn }`. Sorting: `needsMyAnswer` first, then `updatedAt` descending. Filters are `RoundFilters` (status group, role, project, text) over `filterRounds`. `FindByKey` validates and routes. If `truncated`, a banner points to `FindByKey`. The empty state links to `/start`.

**Start.** `StartRoundView` normalizes the key, runs `getRiskPreview` and `getAgreedExamples` in parallel (each failure is swallowed into an inline note), and offers "Start round". On `reused: true` it shows "A round already existed" and routes to it.

**Round detail.** `RoundDetailView` owns `useRound(issueKey)`, the header (key, `StatusStepper`, roles, "Open issue in Jira" via `router.open({ target: 'issue', issueKey })`, "Refresh"), and the screen switch from `selectScreen`.

| `selectScreen` result | Component | Notes |
|---|---|---|
| `START` | `StartRoundView` (embedded) plus saved examples | no round |
| `GENERATING` | `GeneratingView` | polling with `shouldKeepPolling`, `retryAction` |
| `REVIEW` | `QuestionReviewView` | PM, DRAFT with questions: edit, add, remove, regenerate, `InviteForm`, `ApprovePanel` |
| `PM_PREPARING` | `GeneratingView` (read-only copy) | not PM, DRAFT |
| `ANSWER` | `AnswerView` | PM also sees "Close round now" |
| `WAITING` | `WaitingView` | OPEN-done and CLOSED |
| `REVEAL` | `RevealView` | REVEALED |
| `RESOLVE` | `ResolveView` | RESOLVING, tabs "Resolution" and "Results" |
| `AGREED` | `AgreedExamplesView` | DONE |
| `NOT_PART` | `ErrorPanel` | `FORBIDDEN` |

**Answer.** Cards per question, a `textarea` per question with a counter, "Save answers", per-question saved or error text. `deadlineRefreshDelayMs` schedules one reload at the deadline (R-GP-8.7). After `INVALID_STATE` the view reloads and shows its own sentence, because `toDisplayError` replaces the server text for that code with a generic one (see `errorHelpers.js`).

**Waiting.** `usePolling` with `nextPollDelayMs`. A `<progress>` element for "x of y". Role list from `state.players` (`role`, `done`). PM actions: `closeRound` (confirm dialog) and `retryComparison` (`canRetryComparison` and a 30-second cooldown after success).

**Reveal.** A `summaryItems` row, then one `Card` per question from `state.reveal.questions`. Inside, `answerCoverage` shows "n of m players answered" and a "based on partial answers" note (gap 4 in `ROUND-TIMEOUT-AND-CUSTOM-UI.md`). Groups use a CSS grid with `repeat(auto-fit, minmax(16rem, 1fr))`, so they sit side by side when there is room and stack when not. Author labels come from `answerAuthor` plus `labelFor` with the `getUsers` cache. Controls come from `overrideControls`. The PM sees "Start resolution".

**Resolve.** `ResolveView` loads `answerOptions`, `decisions`, and drafting state from `state`, shows `ExamplesEditor` and `ApprovePanel` for the PM, and the read-only list for others. The confirmation text is `confirmationLines(state)`.

**Agreed.** `AgreedExamplesView` calls `getAgreedExamples` and renders `buildViewModel` rows. "Copy as Markdown" uses `examplesToMarkdown` and `navigator.clipboard.writeText` (the iframe allows `clipboard-write`), with an `aria-live` confirmation and a failure message if the call rejects.

**Settings.** Static content plus `buildMcpUrl(__APP_ID__)`. Links use `router.open(url)`, which prompts for external URLs and works inside the sandbox where plain anchors cannot open pop-ups.

### Placeholders and capability flags

`lib/capabilities.js`:

```js
export const CAPABILITIES = Object.freeze({
  testCheck: false,
  bugCheck: false,
  judgeMode: false,
});

// Resolvers each capability needs once it is switched on. A jest test fails when a
// capability is true and one of these names is not defined in src/resolvers/index.js.
export const REQUIRED_RESOLVERS = Object.freeze({
  testCheck: ['reportTests', 'getTestCheck', 'overrideTestLabel'],
  bugCheck: ['suggestStories', 'linkStory', 'submitReading', 'getBugCheck', 'overrideBugVerdict'],
  judgeMode: ['startJudgeRound', 'submitJudgeAnswers', 'approveJudgeExamples', 'resetJudgeRound'],
});
```

The `judgeMode` names come from `judge-mode` task 4.1. The `testCheck` and `bugCheck` names are provisional: the `test-and-bug-check` spec names service methods (`createReport`, `getResult`, `overrideLabel`, `suggestStories`, `linkStory`, `submitReading`, `overrideVerdict`) but no resolvers yet. The names are fixed when that spec defines its resolvers, and the test makes any mismatch visible.

Each placeholder view is built from the same page skeleton the connected screen will use:

```
<PageHeader h1 + "Coming soon" chip/>
<ComingSoon  title, summary, bullets, whatItNeeds />
<ExamplePreview aria-label="Example, not real data">  static sample using the final layout  </ExamplePreview>
<DisabledFormOrActions>  aria-disabled, not focusable, described by the "unavailable" text  </DisabledFormOrActions>
```

To connect a screen later: (1) build the backend and resolvers in the owning spec; (2) add the connected component (`TestCheckConnected.jsx`, and so on) that replaces the example preview and the disabled form and calls `api/resolvers.js` functions you add; (3) set the flag to `true` and make the view render `isEnabled(...) ? <Connected/> : <Placeholder/>`; (4) the compliance and capability tests then check the resolver names. Route, navigation entry, heading, and page layout do not change (R-GP-13.4). The `test-and-bug-check` requirement R-TB-7.1 (UI Kit only) applies to the issue panel; connecting these global screens is a separate follow-up decision for that spec's owner.

## Data Models

All server shapes are unchanged. New or UI-owned shapes:

**`listAllMyRounds` response**

```json
{
  "rounds": [
    {
      "issueKey": "SYM-12",
      "projectKey": "SYM",
      "status": "OPEN",
      "mode": "LIVE",
      "updatedAt": "2026-01-01T10:00:00.000Z",
      "timerEndsAt": "2026-01-02T10:00:00.000Z",
      "isPm": false,
      "viewerRoles": ["DEV"],
      "needsMyAnswer": true
    }
  ],
  "truncated": false
}
```

No round ID, no answers, no players, no questions: the same privacy shape as `listMyRounds`. `needsMyAnswer` is computed from the caller's own non-simulated player rows (`done === false`) while the status is `OPEN`.

**`searchUsers` and `getUsers` response**

```json
{ "users": [ { "accountId": "5b10a...", "displayName": "Mia Krystof", "active": true } ] }
```

Only these three fields (`getUsers` omits `active`). No email, no avatar URL (avatars are external images and the CSP would block them), no groups.

**Route object:** `{ name: 'round', params: { issueKey: 'SYM-12' } }`.

**Capabilities:** `{ testCheck: boolean, bugCheck: boolean, judgeMode: boolean }`.

## Backend additions

Additive only (R-GP-18, R-GP-20.1). Existing resolvers, services, and tests are not edited, apart from adding `define` lines and one new repository method.

1. **Repository.** `listAllActiveRounds(mode)` in `kvsRepository.js` queries the existing index key prefix `active-round#<mode>#` and returns `[{ issueKey, roundId }]`, up to 200 entries, with a `truncated` flag. It reuses the keys `setActiveRoundId` already writes, so no second index can drift. `sqlRepository.js` gets the same method only if it implements the repository interface (task 4.1 checks).
2. **Service.** `roundService.listAllMyRounds({ accountId })` calls the repository, reads each round and its players in batches of 25 with `Promise.all`, applies the same membership rule as `listMyRounds` (PM, or non-simulated invited player), drops `JUDGE` and `DONE` rounds, and builds each output object field by field. The scan cap bounds the cost: at most 400 reads, about 16 sequential batches. This is an estimate and has not been timed. If it proves slow on a large site, the documented upgrade is a per-user index written when a player is invited (a storage change, so a separate decision).
3. **User directory.** `jiraClient.js` gets two GET-only reads, `searchUsers(query)` and `getUsersByIds(ids)`, using `api.asUser().requestJira` like the other reads. A new service validates inputs (query length 2 to 100, at most 10 ids, account ID format) and whitelists output fields. `jiraWriterOnlyWriter.test.js` flags only non-GET Jira requests outside `jiraWriter.js`, so these reads are not flagged.
4. **Resolvers.** `listAllMyRounds`, `searchUsers`, and `getUsers` are defined next to the others with the shared `guarded` wrapper, so identity comes from `req.context.accountId` and errors map through `toResolverError`. `identity.test.js` scans `src/resolvers` and `src/services` for payload-derived identity and covers the new files.
5. **Scope.** `read:jira-user` is added to `permissions.scopes`. This is a permission change: `forge deploy` then `forge install --upgrade`, and for sites that already installed the app, an admin must accept the upgrade. Because of that, task 4.6 is gated on the owner's approval (decision D2 below). Until the scope is granted, the two user resolvers fail with an error and the UI uses its fallback (R-GP-18.8).

Why these resolvers are needed: `listMyRounds` requires a project key and cannot list across projects (it checks `PROJECT_KEY_PATTERN`), the signed context of a global page has no project, and the Custom UI has no `UserPicker` component. The owner's rule "all data via existing resolvers" is kept for everything else; these additions are the minimum to make Home and the invite form work.

## Visual design and accessibility

- **Theme.** `main.jsx` awaits `view.theme.enable()` before `createRoot(...).render`. The CSS uses semantic aliases defined once in `styles/tokens.css`, for example `--sy-surface: var(--ds-surface, #ffffff)`. Components use only the `--sy-*` aliases. The fallback after the comma is for the first paint and for running outside Jira. Exact token names are confirmed against the Atlassian token list when task 5.1 writes the CSS.
- **Layout.** CSS grid for the shell (a `16rem` nav column from 900 px), cards with a `--ds-surface-raised` background and a 1 px token border, spacing from `--ds-space-*`, and a system font stack as the fallback for the `--ds-font-*` tokens. No web fonts.
- **Status chips.** A rounded label with text always visible, a small shape or symbol prefix (not color only), and token pairs such as `--ds-background-success` with `--ds-text-success`.
- **Focus.** `:focus-visible` outline using `--ds-border-focused`, 2 px, with an offset. A "Skip to content" link is the first focusable element.
- **Dialogs.** `ConfirmDialog` wraps `<dialog>` and `showModal()`, which traps focus and closes on Escape in browsers that support it. The component restores focus to the opener on close.
- **Motion.** Transitions are 150 ms and wrapped in `@media (prefers-reduced-motion: no-preference)`.
- **Responsive.** The nav becomes a scrollable tab bar below 900 px, the reveal groups stack below 720 px, and cards replace tables so nothing needs horizontal scroll at 360 px.
- **Progress.** The native `<progress>` element, not an element with a computed inline width (inline styles are not allowed).
- **Live regions.** One polite region for saved, status change, and copy confirmations. Errors use `role="alert"`.
- **Contrast.** Using token pairs designed for contrast is the plan. It is not proven until the manual check with the browser's contrast tooling in both themes.

## Security matrix

| Rule | Where enforced | UI behavior |
|---|---|---|
| Blindness until `REVEALED` | `redactRoundForViewer` and `buildRevealView` in the services | Renders only fields present in the response. Never requests another source. |
| PM-only close, approve, resolve | Services check `pmAccountId` | Hides controls unless `isPm`. Shows the mapped `FORBIDDEN` message if the server refuses. |
| `asUser` reads | `contextService`, `jiraClient`, `agreedExamplesReader` | No direct Jira calls. |
| Write-back only after PM approval | `jiraWriter`, `resolutionService.approveExamples` | A confirmation dialog, then one `approveExamples` call. |
| Judge isolation | `assertNotJudge`, mode-aware index | Sends no `mode`, so the server uses `LIVE`. The Judge placeholder calls nothing. |
| Audit | Services write audit rows | No change. |
| Identity | `req.context.accountId` | Payload builders never include it. |
| Untrusted text | n/a | Rendered as escaped React text. No HTML injection APIs (static test). |

## Error Handling

| Situation | Behavior |
|---|---|
| Resolver returns `{ error }` | `toDisplayError` gives title, message, `retryable`, and `details`. `ErrorPanel` shows them, with "Try again" when `retryable`. |
| Network or platform rejection | Same mapping, code `NETWORK`. |
| No answer in 15 seconds | `TIMEOUT` error, the spinner stops, "Try again". |
| `FORBIDDEN` on a round | "You are not part of this round" screen with no data. |
| `INVALID_STATE` on submit | Reload state, show "This round is no longer accepting answers." |
| `INVALID_INPUT` with `details` | The list of reasons under the form. |
| `getRiskPreview` or `getAgreedExamples` fail on Start | Inline note, "Start round" stays enabled. |
| `searchUsers` or `getUsers` fail | Role-only display, "Account ID" input in the invite form, one-line notice. |
| `view.createHistory()` rejects | In-memory routing. |
| `view.theme.enable()` rejects | Render anyway with token fallbacks. |
| Clipboard write rejects | Message "Could not copy. Select the text and copy it yourself." |
| Unknown route or bad key | Home with a notice. |
| Quiet reload fails | The current screen stays, with a small "Could not refresh" banner. |

The UI logs no answer, question, or example text (R-GP-3.9). It may log error codes.

## Testing Strategy

Property-based testing does not apply to this feature, so there is no Correctness Properties section. Most of the work is UI rendering and thin wiring over server rules that are already tested. The few pure functions here (path parsing, filters, poll delays, payload builders) have small input spaces that table-driven tests cover, the repository has no property-testing library, and the existing specs use example tests. Table-driven round-trip checks (`buildPath(parsePath(p))`) are used where a round trip exists.

**Unit tests (jest, `.js` only)**

- `router.test.js`: every route parses and builds, invalid keys become `unknown`, and valid paths round trip.
- `capabilities.test.js`: defaults are off, `isEnabled`, and the required-resolver check against the names parsed from `src/resolvers/index.js`.
- `client.test.js` and `resolvers.test.js`: `invoke` mocked with a virtual module mock. Success, `{ error }`, rejection, timeout. Payload builders never contain `accountId` (except invitees and `getUsers`), `pmAccountId`, `actorAccountId`, or `userId`.
- `pollPolicy.test.js`: 5 s then 30 s, null while hidden, never null forever for a waiting screen, and the deadline delay.
- `roundList.test.js`: grouping, filters, ordering, chips, project options.
- `roundScreen.test.js`: every status maps to the screen in the table above, including no round, FORBIDDEN, DRAFT as PM and as player, OPEN done or not done, PM close visibility, and retry rules.
- `mcpInfo.test.js`, `examplesMarkdown.test.js`, `userNames.test.js`: URL building and invalid IDs, Markdown output, name fallbacks.
- Backend: `listAllActiveRounds` with a fake KVS (cap, truncation, prefix); `listAllMyRounds` (membership, JUDGE and DONE excluded, field whitelist, simulated players ignored, no answers); user directory (validation, whitelist, `asUser` mocked); resolver wiring (identity from context).

**Static test (`static/symmetry-app/src/static/customUiCompliance.test.js`)** reads source as text (it never runs app code) and fails when the Global Page UI:

1. imports a file under `src/` other than the barrel's allow-listed pure helpers, or any `@forge/*` package other than `@forge/bridge`;
2. imports from `@forge/bridge` anything other than `invoke`, `view`, and `router`, or imports `invoke` outside `api/client.js`;
3. contains `requestJira`, `requestConfluence`, `requestRemote`, `invokeRemote`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, `localStorage`, `sessionStorage`, or `document.cookie`;
4. contains `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, `document.write`, a JSX `style=` attribute, or a `<style` tag;
5. contains an `http://` or `https://` URL whose host is not in a short allow-list (`developer.atlassian.com`, `support.atlassian.com`, `mcp.atlassian.com`), or `index.html` references an external `src` or `href`;
6. contains `.atlassian.net`, `ari:cloud`, a literal account ID pattern, or the dev-only names (`devTools`, `devAddSimulatedPlayers`, `devSimulateAnswers`, `devAnswerAs`, `SYMMETRY_DEV_TOOLS`);
7. names a resolver in `api/resolvers.js` that is not defined in `src/resolvers/index.js` (parsed from `resolver.define('...')`), or names a dev resolver;
8. has a scanner that does not detect each violation in in-memory samples (the self-test, like the existing static tests).

**Existing tests.** The `package.json` `jest.testMatch` gains `<rootDir>/static/symmetry-app/src/**/*.test.js`, and `testPathIgnorePatterns` and `modulePathIgnorePatterns` exclude `static/symmetry-app/build/`. `uiKitCompliance.test.js`, `noDevInAdapters.test.js`, `identity.test.js`, and `jiraWriterOnlyWriter.test.js` are not edited. The owner runs `npx jest` after the 2.x, 3.x, and 4.x groups and compares the passing count with the earlier number.

**Manual verification.** `GLOBAL-PAGE-UI-TESTING.md` lists steps for light and dark theme, keyboard-only use, 360 px to 1600 px layouts, two-user blindness and role checks, PM-only controls with a non-PM account, the placeholders, the existing panel and project page, the unconfirmed Forge items above, `forge tunnel`, and a second site that has never run the dev tools. Rendering components with a DOM test runner is out of scope: it would add dependencies (R-GP-2.9), and the logic those components use is tested as pure functions.

## Open items for owner review

- **D1. Cross-project list.** The new `listAllMyRounds` resolver and repository method (R-GP-18.1 to 18.3). Without them Home cannot list rounds across projects. Alternative: Home shows only the open-by-key box.
- **D2. `read:jira-user` scope.** Needed for the person search and for names in the reveal (R-GP-18.4 to 18.8). It forces `forge install --upgrade` and an admin consent on installed sites. Alternative: skip it and keep the "Account ID" input and role-only labels. Tasks 4.3, 4.4, and 4.6 and the user parts of 4.5 can be dropped without affecting other groups.
- **D3. AGENTS.md wording.** `AGENTS.md` still says custom-ui is not allowed. Suggested one-line exception: "Exception: `jira:globalPage` in `static/symmetry-app/` uses Custom UI, approved by the owner." This spec does not edit it.
- **D4. PreToolUse hook.** The workspace hook checklist says "Frontend uses @forge/react UI Kit components only. Never use raw HTML tags." It fires on every file write, including the Custom UI files, and would tell a coding agent to refuse `<div>`. Consider scoping the hook (for example, a path rule that skips `static/symmetry-app/`) before running the UI tasks, or each UI task must state that it is exempt.
- **D5. Round-timeout gaps.** The UI fixes the ones it can: PM close on the answer screen, a refresh at the deadline, polling that does not stop after 3 minutes, and "n of m answered". The scheduled sweep (S1) is not built (R-GP-20.3), so a round nobody opens still stays `OPEN` past its deadline.
- **D6. Stable `@forge/bridge` version** for `static/symmetry-app/package.json` (not confirmed item 7).

## Owner-approved changes (decisions 5 to 8)

Added after the first review. This section extends the design above and does not rewrite it. Where it differs (the "No web fonts" line and the 900 px tab bar in "Visual design and accessibility", and the tab bar in "Shell"), this section applies. Requirements: R-GP-21 to R-GP-24.

### A. KVS paging fix (R-GP-21)

Source checked: [kvs.query](https://developer.atlassian.com/platform/forge/storage-reference/kvs-api-query/). `limit(n)` defaults to 10 and has a maximum of 100. `cursor(after)` starts a new query after a cursor, and `getMany()` returns `{ results, nextCursor }` (no `nextCursor` means no more results). Cursors are not persisted. `listAllActiveRounds` called `limit(201)`, which is over the maximum.

Algorithm in `kvsRepository.listAllActiveRounds(mode)`:

1. `PAGE_SIZE = 100`, `MAX_ALL_ACTIVE_ROUNDS = 200`, so at most 2 pages.
2. Page 1: `kvs.query().where('key', beginsWith(prefix)).limit(100).getMany()`. If a `nextCursor` exists, page 2 adds `.cursor(nextCursor)` and uses the same limit.
3. Concatenate the valid entries (same filter as today), keep the first 200.
4. `truncated` is true when page 2 also returned a `nextCursor`. Two pages of 100 mean up to 200 entries were read, so a remaining cursor proves more exist. If page 1 has no cursor or page 2 has none, `truncated` is false.
5. The cursor, not the page length, decides whether to read page 2.

`sqlRepository.listAllActiveRounds` uses `LIMIT 201` in SQL. The 100-value ceiling belongs to the KVS query API, so the SQL method is unchanged.

### B. Story picker (R-GP-22)

```mermaid
sequenceDiagram
  participant UI as StartRoundView / StoryPicker
  participant R as searchStories resolver
  participant S as storySearchService
  participant J as jiraClient.searchJql (asUser)
  participant I as repo.listAllActiveRounds('LIVE')
  UI->>R: { text, projectKey, cursor }
  R->>S: searchStories(input)
  S->>S: validate, build JQL (escaped)
  S->>J: POST /rest/api/3/search/jql
  J-->>S: issues, nextPageToken
  S->>I: index entries (issue keys only)
  S-->>R: { stories[], nextPageToken }
  R-->>UI: whitelisted result
```

**Story-level types (decision).** `issuetype = Story` fails with a JQL error on sites with no issue type named `Story` (for example team-managed projects that only use Task). The service therefore sends one query with `issuetype in standardIssueTypes()` (every non-sub-task type) and filters the returned issues in code: keep `fields.issuetype.hierarchyLevel === 0` (drops epics) and drop an issue type named `Bug` (case-insensitive). Reasons: one query, no retry on a JQL error, works on any site. Cost: a page can return fewer than 20 stories while a `nextPageToken` still exists, so the UI shows "Load more" whenever the token exists. The `standardIssueTypes()` JQL function and the `hierarchyLevel` field of the issue type are confirmed by the Owner-run check in task 12.23.

**JQL building** (pure function `buildStoryJql({ text, projectKey })`):

| Part | Rule |
| --- | --- |
| Base | `issuetype in standardIssueTypes()` |
| Project | `AND project = "KEY"` only if `PROJECT_KEY_PATTERN` matches (the key is quoted) |
| Text | trim, max 100 characters; escape backslash and double quote; replace the characters `+ - & \| ! ( ) { } [ ] ^ ~ * ? : /` with a space; collapse spaces; if the result is empty, omit the text clause; else `AND (summary ~ "<text>*"` and, when the trimmed input is a valid issue key, `OR key = "<KEY>"` before the closing parenthesis |
| Order | `ORDER BY updated DESC` |

Request: `searchJql(jql, ['summary','status','issuetype','project','updated'], 20, nextPageToken)`. `jiraClient.searchJql(jql, fields, maxResults)` has no token parameter today, so task 12.12 adds an optional fourth parameter `nextPageToken` that is sent in the body only when present. Existing callers are not affected.

**Output whitelist.** `{ issueKey, summary, projectKey, status, issueType, updatedAt, hasActiveRound }` and `nextPageToken`. `summary` is cut to 255 characters. `hasActiveRound` is a set lookup of `issueKey` in the `entries` from `repo.listAllActiveRounds('LIVE')`. If that index is truncated (more than 200 rounds), a story may show no chip while a round exists; `startRound` still returns `reused: true`, so nothing breaks. No other round field is read.

**Scopes.** `POST /rest/api/3/search/jql` is already called by `contextService` under `read:jira-work`. No scope change and no `forge install --upgrade` is needed for this feature.

**UI.** `components/StoryPicker.jsx` holds the search box, the optional project `select` (options come from `projectOptionsFromStories(stories)`, which uses only the loaded results, so no new scope or resolver), the list, and "Load more". `lib/storyPicker.js` holds the pure parts: `DEBOUNCE_MS = 300`, `projectOptionsFromStories`, `mergePages(previous, next)`, and `isStaleResponse(requestId, latestId)`. The debounce uses `setTimeout` in a `useEffect` cleanup. Rows are `button` elements (keyboard operable) that call `onSelect(issueKey)`. `StartRoundView` renders the picker above the manual key box; selecting a row sets the key, which triggers the existing risk preview. If `searchStories` fails, the picker shows an error with retry and the manual box keeps working. Summaries are React text children only.

### C. Bundled font (R-GP-23)

Package: `@fontsource-variable/bricolage-grotesque` (SIL OFL 1.1, [npm page](https://www.npmjs.com/package/@fontsource-variable/bricolage-grotesque)). The owner installs it with `npm --prefix static/symmetry-app install @fontsource-variable/bricolage-grotesque`.

- `main.jsx` imports `@fontsource-variable/bricolage-grotesque/wght.css` once (the `wght` axis only).
- `tokens.css`: `--sy-font-sans: "Bricolage Grotesque Variable", <existing system stack>;` and a second alias `--sy-font-body` that keeps the system stack.
- **Where it is used (decision):** headings (`h1` to `h4`), the navigation, buttons, chips, and the brand use `--sy-font-sans`. Long body text (question text, answers, reasons, descriptions, form fields, examples) uses `--sy-font-body`, the system font stack. Reason: a display-oriented font tires readers in paragraphs, and form fields keep the platform's input rendering. If the owner prefers the font everywhere, change `--sy-font-body` in one place.
- **CSP.** The package CSS declares `@font-face` rules with relative `url()` values. Vite resolves them at build time and emits the `.woff2` files into `build/assets/` (with `assetsInlineLimit: 0` they are never inlined as `data:`). The rewritten URLs are relative to the stylesheet, so they load from the same origin as the page. The `customUiCompliance` CSS scan reads only files under `static/symmetry-app/src/`, not `node_modules`, so it never sees these `url()` values.
- `customUiCompliance.test.js`: `ALLOWED_PACKAGES` gains `'@fontsource-variable/bricolage-grotesque/wght.css'` with a comment citing owner decision 7.
- Not confirmed until the Owner-run check in task 12.22: that the browser console shows no CSP error for the font request, and the file count and size after the build.

### D. Responsive shell (R-GP-24)

Breakpoints are CSS media queries. Inside the Jira iframe they measure the iframe's own width, which is what the layout needs.

| Width | Layout |
| --- | --- |
| below 900 px | Compact top bar: brand and a "Menu" button. The nav list is hidden until opened, then shown as a dropdown under the bar |
| 900 to 1099 px | Sticky left nav, `12rem` wide, smaller label padding |
| 1100 px and above | Sticky left nav, `16rem` wide (current) |

`AppShell` keeps one state value, `menuOpen`. The `Menu` button has `aria-expanded={menuOpen}` and `aria-controls="symmetry-nav"`; the nav list has `id="symmetry-nav"`. The list is always in the DOM; CSS hides it below 900 px unless `data-open="true"` is on the nav element (a data attribute, not an inline style). At 900 px and above the list is always visible and the button is hidden by CSS. A pure helper `lib/menuState.js` exports `nextMenuState(open, event)` for the events `toggle`, `escape`, `select`, and `route-change` (all but `toggle` close the menu), tested with jest. An `onKeyDown` handler on the nav wrapper handles Escape and moves focus back to the button. Selecting an item calls `navigate` and then the `select` event. Reduced motion: the dropdown has no transition outside `@media (prefers-reduced-motion: no-preference)`.

**Hierarchy polish (R-GP-24.10).** One spacing scale (`--sy-space-1` to `--sy-space-6`), page padding that shrinks at narrow widths, `h1` with the largest size and one fixed weight, card padding `--sy-space-4`, a `--sy-space-4` gap between cards, and a muted style for secondary text. Only CSS files change; no text, route, or behavior changes.

## Redesign to the v4 prototype (decision 9)

Added after the owner supplied the "Symmetry for Jira Final UI v4" HTML prototype. This section extends the design and does not rewrite it. Where it differs from section C (font) and section D (responsive shell) of "Owner-approved changes", this section applies. Requirements: R-GP-25.

**Principle.** The prototype is a visual target. It uses inline styles, `innerHTML`, `onclick`, and sample data. None of that is copied. Each prototype area becomes a React component with `sy-` CSS classes, fed by the existing resolvers and helpers. No resolver, scope, or manifest change is part of this redesign (the one new route is UI-only).

### Dark mode (decision)

- `view.theme.enable()` (already awaited in `main.jsx`) fetches the host theme, applies it, and follows later changes. A community write-up reports that it sets a `data-color-mode` attribute on the `html` element ([Atlassian: design tokens and theming](https://developer.atlassian.com/platform/forge/design-tokens-and-theming/); [community write-up](https://leanzero.hashnode.dev/forge-custom-ui-dark-mode-with-forge-bridge)). The official page confirms the sync, not the attribute name. **Not confirmed until task 13.1 checks it in the browser** (inspect `html` in dark mode). The CSS keys dark overrides on `html[data-color-mode="dark"]`, and the manual check in task 13.22 verifies it.
- Three kinds of color, decided once in `styles/tokens.css`:
  1. **Semantic surfaces and text** (page canvas, card surface, line, ink, text, muted, focus ring): `--sy-x: var(--ds-<token>, <prototype light value>)`. In Jira they follow the Jira theme, outside Jira they show the prototype palette. Token names are confirmed against the Atlassian token list in task 13.1, and any unconfirmed name is noted in a comment.
  2. **Fixed brand colors** with no Jira token (sidebar gradient `#101B2E` to `#14243D`, active item `#23395B` with the `#8DAEFF` bar, brand blue `#245FE5` and `#174CC9`, AI purple, code block): explicit light values in `:root` and explicit dark values in `html[data-color-mode="dark"]`. The sidebar and the code block are dark by design, so they keep the same dark values in both themes. Brand blue and the tag tones get lighter text and darker tinted backgrounds in dark mode.
  3. **Tag tones** (blue, green, red, amber, ai, grey): foreground and background pairs. Light values are the prototype's. Dark values are chosen for at least 4.5:1 text contrast and checked in task 13.22.
- No `prefers-color-scheme` rule. Jira's theme, not the operating system setting, decides, and the two can differ. Outside Jira the page shows the light palette.

### Judge Mode (decision)

The prototype's Judge Mode is an interactive sample story. The `judge-mode` spec is not built, and R-GP-3.10 and R-GP-16.3 forbid a sandbox round now. Decision: **Judge Mode stays a static, non-interactive preview** in the prototype layout (prompt, option cards shown disabled, example readings, score), labelled "Example, not real data", with no resolver, no `mode: 'JUDGE'`, and no local state that imitates a round. Reason: a clickable local simulation would look like the real feature, would be thrown away later, and could mislead a judge about what is built. When the `judge-mode` spec lands, the connected component replaces the preview behind the existing `judgeMode` capability flag (see "Placeholders and capability flags"). Test Check and Bug Check follow the same rule. Bug Check stays reachable as a sibling tab on the Test Check screen and as a "Bug Check" entry in the sidebar's main group, under Test Check.

### Fonts (supersedes section C)

| Use | Package | CSS import (confirm in task 13.2) | Family |
| --- | --- | --- | --- |
| UI text | `@fontsource-variable/inter` | `@fontsource-variable/inter/wght.css` | `"Inter Variable"` |
| Issue keys, code, Given / When / Then | `@fontsource-variable/jetbrains-mono` | `@fontsource-variable/jetbrains-mono/wght.css` | `"JetBrains Mono Variable"` |

Both packages follow the same Fontsource pattern as the Bricolage package (variable fonts, SIL OFL, `wght.css` entry; see [Inter](https://www.npmjs.com/package/@fontsource-variable/inter) and [JetBrains Mono](https://www.npmjs.com/package/@fontsource-variable/jetbrains-mono)). The family names above follow that pattern and are **confirmed by reading the installed package CSS in task 13.2** (the owner installs in task 13.3). `--sy-font-sans` becomes `"Inter Variable"` plus the system stack and applies to all UI text, so the old split between `--sy-font-sans` and `--sy-font-body` ends (`--sy-font-body` stays as an alias of `--sy-font-sans`, so no component CSS breaks). `--sy-font-mono` is new. The Bricolage import in `main.jsx` and its `ALLOWED_PACKAGES` entry are removed. The CSP reasoning in section C is unchanged: relative `url()` values emit same-origin `.woff2` files with `assetsInlineLimit: 0`.

### Shell (supersedes section D)

```
+--------------------------------------------------------------+
| sidebar 240px (sticky, dark) | topbar 64px (white)           |
|  brand                       |-------------------------------|
|  Home / Story Check /        | content (max 1490, 32/40/56)  |
|  Test Check / Bug Check /    |   page head, cards, layout    |
|  Judge Mode / Rounds         |-------------------------------|
|  CONNECTIONS: Rovo, MCP      | footer bar                    |
|  Settings / Help             |                               |
+--------------------------------------------------------------+
```

- **Grid.** CSS grid with two columns (sidebar, main). At 1050 px or less the sidebar column is 74 px (icon rail, labels visually hidden but kept in the DOM, `aria-label` and `title` stay). At 720 px or less it is 56 px and the content is a single column. Breakpoints are CSS media queries on the iframe width. The "Menu" toggle, `menuOpen` state, and dropdown of section D are no longer rendered. `lib/menuState.js` and its test stay in the repository and stay green; `AppShell` stops importing it. A later cleanup task may remove it.
- **Sidebar.** Items call `navigate`, each with an icon (inline SVG or a plain symbol, no icon package), a label, `aria-current="page"` when active, and the "Soon" tag from R-GP-13.5 where the capability flag is off. Group "CONNECTIONS" holds "Rovo agent" and "MCP tools", which navigate to `/settings?section=rovo` and `/settings?section=mcp`. Help navigates to `/settings?section=help`. The router keeps `section` only for `/settings` and only for the values `rovo`, `mcp`, `help`, and `about` (as `/start` keeps `issue`); anything else is dropped, and `buildPath` and `parsePath` round-trip it. Settings scrolls the matching card into view and moves focus to its heading.
- **Top bar.** Left: the "◈" mark and the workspace label. The label is the Jira site host from `view.getContext()` (`siteUrl`, **not confirmed**; if it is absent the label is "Jira"), followed by " / " and the project key (the part of the issue key before the dash) on `/round/<KEY>`. Right: the amber "Sandbox" tag when the open round has `mode === 'JUDGE'`, and nothing else. `view.getContext()` does not provide a user name, so there is no initials element (R-GP-25.7).
- **Logo.** `components/Logo.jsx` renders an inline SVG: a circle whose left half uses the light fill and right half the brand blue, with `aria-hidden="true"` (the wordmark carries the name).
- **Footer.** A white bar, "Symmetry for Jira · <version>", version from `__APP_VERSION__` guarded with `typeof`.
- **Skip link** stays first in tab order; the `main` landmark and the polite live region stay.

### Component inventory (new, presentational)

All live in `components/`, take plain props, fetch no data, and render all text as React text. Styles go in `styles/` files named after the component group, imported by the component.

| Component | Prototype area | Props (targets) |
| --- | --- | --- |
| `Logo` | brand mark | `size` |
| `PageHead` | eyebrow, h1, subtitle, actions | `eyebrow`, `title`, `subtitle`, `children` |
| `Crumbs` | Projects / project / KEY | `items: [{label, onClick?}]` |
| `Hero`, `FeatureCard` | Home hero and 3-column cards | `title`, `lead`, `children`; `icon`, `title`, `text`, `onOpen` |
| `MetricTile` | metric tiles | `label`, `value`, `hint` |
| `StoryBanner` | type and status tags, summary, description | `issueKey`, `summary`, `tags`, `children` |
| `PhaseStepper` | five-step stepper | `steps`, `current` (index), `doneThrough` |
| `ReadingCard`, `Readings` | readings A/B/C with "vs" | `label`, `headline`, `detail`, `who`, `tone` |
| `InsightBanner` | orange insight with "!" tile | `title`, `children` |
| `StateStrip` | state chips | `chips: [{text, tone}]` |
| `EvidenceBox` | left-border evidence | `title`, `children` |
| `CodeBlock` | dark Given / When / Then | `text` or `lines`, `label` |
| `ChoiceCard` | radio as bordered card | `name`, `value`, `checked`, `onChange`, `label`, `detail` |
| `SideCard` | right column cards | `title`, `children`, `tone` |
| `ParticipantList` | participant rows | `participants: [{label, role, status}]` |

`PhaseStepper` does not replace `StatusStepper` at once. Task 13.10 switches the round detail to the new one, and `StatusStepper` is then no longer imported (its file and any test stay). `Chip` gets the `ai` and `grey` tones, and `Banner` gets the four alert tones. `Button`, `Card`, `EmptyState`, `ErrorPanel`, `Field`, `ProgressBar`, `ConfirmDialog`, and `Tabs` are restyled with CSS and unchanged props, so no view that uses them breaks.

### Data mapping (real data only)

| Prototype area | Real source |
| --- | --- |
| Home metrics | `listAllMyRounds`, using the status groups in `lib/roundList.js`: in progress, needs my answer, ready to review, preparing. Computed in a pure function `lib/homeMetrics.js` with tests (task 13.8) |
| Recent rounds, Rounds list | `listAllMyRounds` with the existing filters (`RoundFilters`); Home shows the 5 most recent |
| Story banner | `getRoundState` fields and the round's issue key. Task 13.10 first reads the `getRoundState` output (`src/resolvers/index.js` and its service) to see whether an issue summary is returned. If not, the banner shows the issue key and status tags only. **No backend change is made for this redesign**; adding a summary is a separate owner decision |
| Side card "Why this needs a round" | the round's stored risk flags and context (past bugs, linked pages) when the round state includes them, otherwise `getRiskPreview` (already used by the Start screen); hidden when neither exists |
| Participants | `state.players` with `roleLabel`, names through `getUsers` and `lib/userNames.js`. Tag: "Invited" before the round opens, then "Answered" or "Not yet" from the per-player answered flag the round state already exposes. Never answer text before `REVEALED` |
| Readings A/B/C | `reveal` groups for a question (labels A to E already produced by the server), headline from the group outcome text, "who" from the existing author labels |
| Alignment score | count of `AGREED` verdicts out of the question count from `reveal` |
| AI agent card | shown only when a player has role `AI`; text is the player's label and answered status |
| Verify code block | the saved examples from `getAgreedExamples` |
| Settings | `buildMcpUrl`, `MCP_TOOLS`, version, privacy text already in `SettingsView.jsx` |

### Phase mapping

| Status | Stepper step | Body |
| --- | --- | --- |
| `DRAFT` | Prepare | `GeneratingView` or `QuestionReviewView` (PM), "The PM is preparing" (others) |
| `OPEN` | Answer | `AnswerView`, or `WaitingView` when the Viewer finished |
| `CLOSED` | Answer (labelled "Comparing") | `WaitingView` |
| `REVEALED` | Reveal | `RevealView` |
| `RESOLVING` | Agree | `ResolveView` |
| `DONE` | Verify | `AgreedExamplesView` |

`selectScreen` is not changed. A pure function `lib/phaseSteps.js` (`stepFor(status, screen)`) maps status and screen to the step index, with a table test.

### Accessibility and safety carried over

Reading cards have visible text labels ("A", "B", "C" plus headline), not only color. The stepper is an ordered list with `aria-current="step"` and a check mark on done steps. Choice cards wrap native `input type="radio"` elements in a `label`. The highlight uses `:has(:checked)` plus a visible `:focus-visible` ring, so browsers without `:has` still show the native radio. The toast is the existing live region (no new visual-only element). `Readings` stack below 720 px. All existing static tests stay. A new `lib/redesignCompliance.test.js` scans the new component and style files for `style=`, `<style`, `innerHTML`, `dangerouslySetInnerHTML`, `localStorage`, `sessionStorage`, `http://` and `https://`, and `url(` values that point outside relative paths.

### Token values and typography (R-GP-25.1 to 25.3)

`styles/tokens.css` keeps the existing `--sy-*` names and changes values.

| Token group | Light value | Dark value |
| --- | --- | --- |
| ink, text, muted, quiet | `#17243B`, `#334155`, `#64748B`, `#718096`, each as `var(--ds-text, ...)` or `var(--ds-text-subtle, ...)` | Jira token (follows the theme) |
| line, canvas, surface | `#E5EAF1`, `#F6F8FC`, `#FFFFFF` via `--ds-border`, `--ds-surface-sunken`, `--ds-surface-raised` | Jira token |
| blue, blue-dk, blue-bg | `#245FE5`, `#174CC9`, `#EEF4FF` | `#8DAEFF`, `#B3C9FF`, `#1C2B4D` (explicit) |
| ai, ai-bg | `#6C58C5`, `#F4F0FF` | `#BFB3F5`, `#2B2450` |
| green / red / amber (fg on bg) | `#216E4E` on `#DCFFF1`, `#AE2E24` on `#FFECEB`, `#A54800` on `#FFF3EB` | light text on dark tint, chosen at 4.5:1 or more |
| grey tag | `#475569` on `#EEF1F6` | `#C7D0DE` on `#2A3447` |
| sidebar, code block | gradient `#101B2E` to `#14243D`; code `#0F1A2E` | same as light (dark by design) |
| radii, shadow | card 14 px, button 8 px, tag 6 px, `0 3px 16px rgba(20,38,74,.035)` | shadow `none` |

Typography variables: `--sy-font-sans` (Inter Variable + system stack), `--sy-font-body` (alias), `--sy-font-mono` (JetBrains Mono Variable + `ui-monospace`). h1 28 px / 700, h2 20 px / 650, body 14 px / 1.55. Shell variables: `--sy-topbar-h: 64px`, `--sy-sidebar-w: 240px`, `--sy-content-max: 1490px`. Media queries: `@media (max-width: 1050px)` sets `--sy-sidebar-w: 74px`; `@media (max-width: 720px)` sets `56px` and makes `.sy-layout` and `.sy-readings` single column.

### Router change (R-GP-25.32, 25.8)

`lib/router.js` gains route name `rounds` (path `/rounds`, no params). `parsePath('/rounds')` returns `{ name: 'rounds', params: {} }`, `buildPath('rounds')` returns `/rounds`, and `titleFor` returns "Rounds". `settings` gains the optional param `section`, kept only when it is one of `rovo`, `mcp`, `help`, `about`; `/settings?section=bad` parses as `/settings` with no section; `buildPath('settings', { section: 'mcp' })` returns `/settings?section=mcp`. Existing routes, the `/start?issue=` handling, and the `unknown` fallback do not change. `App.jsx` renders `RoundsView` for `rounds`. The sidebar "Rounds" item and the Home "See all rounds" link navigate to it.

### Screen mapping

| Screen (file) | Prototype area | Components used | Notes |
| --- | --- | --- | --- |
| Home (`HomeView.jsx`) | Home | `Hero`, `FeatureCard` x3, `MetricTile` x4, recent list (5 rows), "How it works" `Card` | Metrics from `lib/homeMetrics.js`. Filters move to Rounds. Feature cards navigate to Start, Test Check, and Judge Mode (route names from `lib/router.js`). |
| Rounds (new `RoundsView.jsx`) | Rounds list | `PageHead`, `RoundFilters`, existing list rows | Same data and filters as Home had; empty and error states unchanged. |
| Round detail (`RoundDetailView.jsx`) | Story Check frame | `Crumbs`, `StoryBanner`, `PhaseStepper`, two-column `sy-layout`, `SideCard` x3, `ParticipantList` | `lib/phaseSteps.js` picks the step. Side column is shared by all phases. Judge rounds show the Sandbox tag. |
| Prepare (`GeneratingView`, `QuestionReviewView`, `InviteForm`, `ApprovePanel`) | Prepare | `Card`, question cards (`sy-question`), `Banner`, `ProgressBar` | CSS and markup classes only; props and resolver calls unchanged. |
| Answer, Waiting (`AnswerView`, `WaitingView`) | Answer | question card, `ProgressBar`, `Banner`, `StateStrip` | Own answers only (R-GP-25.22). |
| Reveal (`RevealView.jsx`) | Reveal | `InsightBanner`, `StateStrip`, `Readings`, `EvidenceBox`, `SideCard` (score, AI agent) | `lib/readings.js` builds reading cards from the reveal groups. |
| Agree (`ResolveView.jsx`, `ExamplesEditor.jsx`) | Agree | `ChoiceCard`, editable mono box, `ApproveControl` | Native radios; textarea uses `--sy-font-mono`. |
| Verify (`AgreedExamplesView.jsx`) | Verify | `Banner` (success), `CodeBlock`, link to Test Check | Examples from `getAgreedExamples`. |
| Start (`StartRoundView.jsx`, `StoryPicker.jsx`) | Start | `PageHead`, `Card`, picker rows as list rows | No change to debounce, paging, or manual key. |
| Test Check, Bug Check (`ComingSoon` use in `App.jsx`, `BugCheckView.jsx`) | Test Check table, Bug Check | `PageHead`, `Tabs` (Test Check / Bug Check), static table with "Example, not real data" `Banner` | No resolver. Bug Check is a sibling tab. |
| Judge Mode (`JudgeView.jsx`) | Judge | `Hero`-style card, disabled `ChoiceCard`, example readings, score | Non-interactive, no state. |
| Settings (`SettingsView.jsx`) | Settings grid | `Card` per section with id `settings-rovo`, `settings-mcp`, `settings-help`, `settings-about` | Scroll into view and focus the heading when `section` is set. |

### New pure helpers (in `lib/`, each with a jest table test)

| Module | Exports | Rule |
| --- | --- | --- |
| `lib/phaseSteps.js` | `PHASE_STEPS` (Prepare, Answer, Reveal, Agree, Verify), `stepFor(status, screen)`, `stepStates(index)` | Table in "Phase mapping". Unknown status returns index 0. `stepStates` returns `done`, `current`, or `todo` per step. |
| `lib/homeMetrics.js` | `computeHomeMetrics(rounds)`, `recentRounds(rounds, n)` | Counts by status group (in progress, needs my answer = `needsMyAnswer`, ready to review = `REVEALED` or `RESOLVING`, preparing = `DRAFT`). Non-array input gives zeros. Counts never exceed the list length. |
| `lib/readings.js` | `buildReadings(groups)`, `alignmentScore(verdicts)` | Labels A to E, headline and detail from group text (cut to a set length), `who` from author labels. Never reads answer text beyond what `reveal` already returned. `alignmentScore` returns `{ agreed, total }`. |
| `lib/participants.js` | `buildParticipants(players, names, status)` | Label from `userNames`, role from `roleLabel`, tag "Invited", "Answered", or "Not yet". |

### Testing for the redesign

- Jest tables for `router` (new cases), `phaseSteps`, `homeMetrics`, `readings`, `participants`.
- `lib/redesignCompliance.test.js` (static, R-GP-25.33) scans `components/` and the new styles for the forbidden APIs in R-GP-25.15.
- `customUiCompliance.test.js` gets the new `ALLOWED_PACKAGES` and a self-test that the old Bricolage specifier and any other font package are rejected.
- No render tests (unchanged rule). The owner checks layout and dark mode by hand (task 13.22).

### Risks and not confirmed

1. The `html[data-color-mode]` attribute name (tasks 13.1 and 13.22).
2. `view.getContext()` exposing `siteUrl` for the workspace label (fallback "Jira").
3. Inter and JetBrains Mono CSS import paths and family names (task 13.2 reads the installed package).
4. Whether `getRoundState` returns an issue summary and risk context (task 13.10 reads it).
5. `:has()` support in the Jira-supported browsers (fallback: native radios stay visible and focusable).
6. Build size grows by two variable fonts; the Owner-run check in task 13.21 compares file count and size against the quotas under "Verified Forge facts".

## Separate pages, Lucide icons, and connected checks (decision 10)

### Routes and router mapping

| Path | Title | Notes |
|---|---|---|
| `/connections` | Connections | cards `connections-rovo`, `connections-mcp`; optional `section` param |
| `/help` | Help | round steps and doc links |
| `/settings` | Settings | About and privacy only |

`lib/router.js` gets a pure `resolveLegacyRoute(route)`. It maps `/settings?section=rovo` and `mcp` to `/connections?section=…`, `help` to `/help`, `about` to `/settings`, and leaves unknown or missing values on `/settings`. `parsePath` calls it, so old links work with no effect or flash. `parsePath`, `buildPath`, and `titleFor` learn the two new routes. Tests cover each section, an unknown value, and no value.

### AppShell navigation

Main items stay. The CONNECTIONS group shows one "Connections" item (`/connections`). Reason: two items pointing at one route would both be active and break the one-`aria-current` rule, and the page already shows both cards. The bottom has "Settings" (`/settings`) and "Help" (`/help`), each active only on its own route. The sidebar highlights by route name, not by `section`.

### Lucide usage and allow-list

- Owner installs `lucide-react`. It is ISC-licensed, its icons are inline SVG React components bundled by Vite, and it makes no network request.
- **Risk:** the app uses React `^19.3.1`. The agent must read the installed `lucide-react` `peerDependencies` after install and report whether React 19 is accepted. If not, stop and ask the owner.
- Named imports only (`import { House } from 'lucide-react'`), so Vite tree-shakes. A small `components/Icon.jsx` wrapper may set `aria-hidden="true"`, `focusable="false"`, `size`, and `strokeWidth`; icon-only buttons keep `aria-label` and `title`.
- Used in: sidebar items, `FeatureCard`, `MetricTile`, `PageHead` actions. `Chip` and `Banner` icons are optional and their text stays.
- `ALLOWED_PACKAGES` in `customUiCompliance.test.js` gets `lucide-react`, with self-tests (allowed passes, an unlisted package still fails). Lucide's internal `xmlns` lives in `node_modules`, not in our source, so `redesignCompliance.test.js` still passes.
- The build task compares `build/assets` size before and after.

### Page layouts

- **Connections:** `PageHead`, then two `Card`s. Rovo agent: current text. MCP tools: MCP URL in a mono row, copy button (`aria-live` toast), admin step, tool list. With `section`, scroll the card into view and focus its heading on mount.
- **Help:** `PageHead`, round steps as a numbered list, doc links through `router.open`.
- **Settings:** one "About and privacy" card with read-only rows.
- **Test Check:** `StoryPicker`, agreed-examples status (warning unless `DONE`), report form (max 50 tests, 4,000 chars, same rules as the backend), result table with text tags and a per-row override select.
- **Bug Check:** pick a bug linked to a story, or open by key; reading form; verdict card with tag, explanation, evidence, clarify prompt, and override.
- **Judge Mode:** Start demo, scripted questions as `ChoiceCard`s, reveal, approve (label "Would be saved to Jira Issue Property"), Reset. Target at most 10 clicks and under 60 s.

### Data flow per page

Components call `api/resolvers.js` functions, which call `api/client.js` `callResolver`. Resolver names come from the backend specs (`overrideTestLabel`, `submitReading`, bug `getView`, bug override, `startJudgeRound`, `submitJudgeAnswers`, `approveJudgeExamples`, `resetJudgeRound`, plus the test-report and get-test-check resolvers). The agent reads the final names and payloads from `.kiro/specs/test-and-bug-check/` and `.kiro/specs/judge-mode/` before writing code. The capability flags are flipped once the pages work, and each view renders `isEnabled(flag) ? <Connected/> : <Preview/>`.

### Polling

Pending test checks and bug comparisons use `lib/pollPolicy` (interval, back-off, stop on hidden tab, stop on terminal status). A request counter drops stale responses.

### Privacy and safety

The server decides what is visible. The UI shows a bug reading, answer, or Judge reading only when the resolver returns it and never keeps it between views. Override and approval are enforced server-side (edit permission, PM only). Judge uses sandbox records and `roundMode` shows the Sandbox tag. All text is React text. No inline styles, `localStorage`, `dangerouslySetInnerHTML`, or external URLs.

### Risks

1. `lucide-react` may not list React 19 in its peers (verify after install).
2. Bundle growth if a namespace import slips in (the compliance test and the size check catch it).
3. Backend resolver names or payloads may differ from this plan (read the specs first).
4. Judge Mode must not touch real issues (backend rule; the UI never passes an issue key to it).
5. Old `/settings?section=` bookmarks rely on the router mapping tests.
