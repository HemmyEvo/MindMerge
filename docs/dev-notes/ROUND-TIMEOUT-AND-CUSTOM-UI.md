# Round timeout, Custom UI options, and what is left

This is a written analysis. It changes no code and no task status. **Nothing in it has been run**: no deploy, no tests, no `forge` command. Part 1 and Part 3 come from reading the repo. Part 2 comes from the Forge docs listed under Sources. Lines marked **(inferred)** or **(not confirmed)** could not be checked.

## Summary

**1. Timer runs out, not everyone answered.** The round does not close by itself. There is no scheduler, so an OPEN round with a past deadline stays OPEN in storage until something reads or writes it (opening the panel, a Rovo or MCP call, or a late answer). That first touch closes it and queues the AI comparison. Players who did not answer are simply left out: the comparison uses whatever answers exist, a question with fewer than two answers becomes `UNCLEAR`, and the reveal does not name who did not answer. There is no way to reopen or extend a round. The PM's "Close round now" button exists, but only on the waiting screen.

**2. Custom UI in a new tab on Vercel.** Not as the Forge UI. Forge Custom UI is bundled from a build folder, hosted by Atlassian, and runs in a sandboxed iframe inside Jira. You can send backend calls to your own server (Forge Remote) and you can open an external site with `router.open(url)`, but that site is no longer a Forge app. It would need its own OAuth 2.0 (3LO) login and its own storage, and it would lose `asUser`, Forge storage, `@forge/events`, and the Rovo MCP tools. If the real need is a bigger page, the app already has one (`jira:projectPage`) and it already opens in a new tab through `router.open`. Recommendation: stay on UI Kit.

**3. What is needed to carry on.** `comparison-engine`, `question-writer`, and `round-engine` are fully checked off. `mcp-tools` has 6 open sub-tasks: 5.1 to 5.3 are blocked on `test-and-bug-check`, and 7.1 to 7.3 are manual verification you must do. `judge-mode` (28 sub-tasks) and `test-and-bug-check` (29 sub-tasks) have no checked boxes. For the demo, Judge Mode matters most because judges need a zero-setup path.

---

## Part 1. What happens when the timer runs out

All of this is from the code. File names are given so you can check.

### How the deadline is set

- `approveQuestions` in `src/services/questionService.js` moves DRAFT to OPEN and sets `timerEndsAt = approval time + limit`.
- Allowed limits: 15, 60 or 1440 minutes. **Default is 1440 (24 hours)** if the PM does not pick one. The panel's selector also defaults to 24 hours (`DEFAULT_TIME_LIMIT_MINUTES` in `src/frontend/constants.js`).
- `timerEndsAt` is written only there. No resolver changes it afterwards.

### Timeline

| Moment | What happens | Where |
|---|---|---|
| Before the deadline | Round is OPEN. A player who has not finished sees the answer form with a countdown. A player who has finished sees the waiting view. Answers can be saved again (overwrite) until the deadline. | `pickView.js`, `AnswerForm.jsx` |
| All players answered everything, before the deadline | Auto-close: OPEN to CLOSED, comparison queued. Every player counts: the PM, simulated players, and the `AI` player. | `closeIfComplete` in `roundService.js` |
| Deadline passes, nobody touches the app | **Nothing.** Status stays OPEN in storage. No job is queued. No audit row. The only visible sign is the "Time is up" label on a screen that was already open. | no scheduler in `manifest.yml` |
| The next read after the deadline | `getRoundState` sees status OPEN and `timerEndsAt` in the past, and calls `transitionToClosed(reason: 'TIMER_EXPIRED')`. It saves CLOSED, writes an `OPEN->CLOSED` audit row (actor `APP`), and **only now** enqueues `answer-comparison`. The comparison starts at this moment, not at the deadline. | `getRoundState`, `transitionToClosed` |
| What counts as a "read" | Opening the issue panel or the project page for the round. Rovo `get_round_result`. MCP `get_open_questions`. All call `getRoundState`. The project page's fallback round list (`listMyRounds`) and re-running Rovo `start_round` on an existing round do **not** close it. | `listMyRounds`, `startRound` reuse path |
| Nobody ever opens it | Round stays OPEN indefinitely. Nobody sees CLOSED or a reveal. The project page list would still say "Answering". | gap, see risks |
| Partial answers when it closes | Answers already saved are kept. A player who answered 2 of 4 questions has those 2 answers used. Their `done` flag stays false. | `saveAnswerFor`, worker |
| PM closes early | `closeRound` (PM only). From OPEN only. Same helper as the timer close, reason `PM_CLOSED`. Closing a CLOSED round returns success without a second job. The confirm text says "Players who haven't answered will be left out." | `closeRound`, `WaitingView.jsx` |
| Late answer (human) | Invitation check first. Then, if the deadline has passed, the round is closed lazily and the answer is rejected: `INVALID_STATE`, server text "The round timer has ended. Answers are no longer accepted." (audit `ANSWER_REJECTED`, reason `DEADLINE_PASSED`). The panel does not show that text: `errorHelpers.js` replaces `INVALID_STATE` with "This action is not available in the current round state." under the title "Not available right now". | `saveAnswerFor`, `errorHelpers.js` |
| Late answer on a CLOSED or later round | `INVALID_STATE`, "This round is not open for answers." (reason `ROUND_NOT_OPEN`). | `saveAnswerFor` |
| Late answer via MCP `submit_answer` | Same service call with role `AI`. The agent gets `{ "error": { "code": "INVALID_STATE", "message": "The round timer has ended. Answers are no longer accepted." } }` (the agent does see the server text). If the round is DONE the agent gets `NOT_FOUND`, "There is no active round for this issue." | `src/mcp/submitAnswer.js` |
| MCP `get_open_questions` after the deadline | Triggers the lazy close, then returns `status: "CLOSED"`, `questions: []`, `myAnswers: []`. | `getOpenQuestions.js` |
| Rovo `get_round_result` | OPEN or CLOSED: status plus `playersDone` and `playersTotal` only. From REVEALED: verdict, reason, and examples per question. | `rovo/getRoundResult.js` |
| AI agent player that never answered | Its player row stays `done: false`, so the round never auto-closes on its own. It waits for the deadline (24 h by default) or the PM. Once closed, questions are compared without the agent's answers. | `closeIfComplete` |
| Comparison runs | Per question, using only the answers that exist. See next section. Round moves CLOSED to REVEALED when every question has a comparison record. | `answerComparisonConsumer.js` |
| Reveal | Shows answers grouped by outcome, per question. Non-responders do not appear. No "did not answer" line and no "3 of 5 answered" count (I found no such text in `RevealView.jsx`). | `buildRevealView`, `RevealView.jsx` |
| Reopen or extend | **Not possible.** `stateMachine.js` allows only OPEN to CLOSED, never back. No resolver edits `timerEndsAt`. `startRound` returns the existing round while it is not DONE, so a fresh round cannot start until the old one reaches DONE. | `stateMachine.js`, `startRound` |

### How missing answers are compared

From `answerComparisonConsumer.js` and `comparisonService.js`:

| Answers a question has | Result |
|---|---|
| 0 | Verdict `UNCLEAR`, reason "Not enough answers to compare". No AI call. The question still appears in the reveal, with no answers under it. |
| 1 | Same `UNCLEAR` and reason, no AI call. The single answer is shown under a group named "Not compared". |
| 2 to 5 | Sent to the AI judge with labels A to E. The prompt does not say anyone is missing. The verdict can be `AGREED`, `DIFFERENT` or `UNCLEAR`. |
| 2 or more, but AI output is invalid after one retry | `UNCLEAR` with "Automatic comparison unavailable", flag `fallback: true`. |

The round still reaches REVEALED even if every question has zero answers.

### What each role sees

| State | PM | Other players |
|---|---|---|
| OPEN, not finished | Answer form with countdown. **No close button here.** | Answer form with countdown. |
| OPEN, finished | Waiting view: "x of y players done", done or waiting per role, "Close round now" then "Yes, close round". Polls every 5 s for up to 3 minutes, then shows "Auto-refresh paused". | Waiting view, no close button. |
| CLOSED | "Round closed - comparing answers". After 60 s, a "Retry comparison" button (PM only). | Same view without the retry button. |
| REVEALED and later | Reveal view, overrides, Resolve. | Reveal view. They may only override a verdict to "same" (AGREED). |

### Gaps and risks found

1. **No scheduler.** A round that nobody opens stays OPEN past its deadline, and the comparison never starts. In practice the close happens when the first person opens the panel after the deadline, which delays the reveal.
2. **The waiting view stops polling after 3 minutes** (`MAX_POLL_MS`). On a 15 minute to 24 hour round, someone sitting on that screen will not trigger the close at the deadline unless they press Refresh. The answer form has no polling at all, only a countdown label.
3. **A PM who has not answered everything cannot close the round.** The only "Close round now" button is in `WaitingView`, which the PM reaches only after finishing their own answers (`pickView` sends an unfinished viewer to the answer form). I found no other close button in `src/frontend`.
4. **False consensus.** Two matching answers out of five players can produce `AGREED`, and the reveal does not say three people never answered.
5. **A reveal can be built from nothing.** With zero answers every question is `UNCLEAR`. I did not check what the resolution and example drafting steps do from there **(not confirmed)**.
6. **The comparison enqueue can fail quietly.** `transitionToClosed` logs the failure and leaves the round CLOSED. Only the PM gets a retry button.
7. **Inviting during OPEN is allowed** (`invitePlayers`, up to 5 players). A new invitee has no answers, so the round no longer auto-closes until they answer or the deadline passes.
8. **The 24 hour default** means an unfinished round blocks for a day unless the PM closes it. That is a product choice, not a bug.

### Suggested fixes (suggestions only, nothing done)

| # | Suggestion | Size |
|---|---|---|
| S1 | **Scheduled sweep.** Add a `scheduledTrigger` module whose function finds OPEN rounds with a past `timerEndsAt` and closes them through the same `transitionToClosed`. From the [Forge scheduled trigger reference](https://developer.atlassian.com/platform/forge/manifest-reference/modules/scheduled-trigger/): intervals are `fiveMinute`, `hour`, `day`, `week`; up to five triggers per app; the first run is about 5 minutes after deploy; runs have no user context; duplicate invocations are possible; a thrown error is not retried; optional `timeoutSeconds` up to 900; changing any scheduled trigger recreates all of them. A community post says only one trigger may use `fiveMinute` **(not confirmed on the official page)**. Notes: `transitionToClosed` is already idempotent. It is not exported from `createRoundService`, so a method such as `closeExpiredRounds` would be needed. `listActiveRounds` takes a project key, so an all-projects variant would be needed **(not checked against `keys.js`)**. An `hour` interval can close a round up to about an hour late, so 15 minute rounds need `fiveMinute`. The sweep reads only app storage, which fits because there is no user. | M |
| S2 | **One refresh at the deadline.** In `AnswerForm` and `WaitingView`, call `onRefresh` once when the countdown reaches "Time is up". Covers risks 1 and 2 for anyone with the panel open. | S |
| S3 | **Close button for an unfinished PM.** Show "Close round now" on the answer form for the PM. The server already enforces PM only. | S |
| S4 | **Show who is missing.** Add "n of m answered" per question to the reveal view model, and mark a verdict as based on partial input. | S to M |
| S5 | **Optional "extend timer" for the PM.** OPEN only, PM only, audited. The status stays OPEN, so the state machine does not change. | M |
| S6 | **Visible recovery for a lost comparison enqueue.** Show the retry control to every invited player, or let the scheduled sweep re-enqueue CLOSED rounds older than a few minutes. | S |

---

## Part 2. Custom UI in a new browser tab, hosted on Vercel

### (a) What Forge allows

| Question | Answer from the docs |
|---|---|
| Who hosts a Custom UI app? | Atlassian. The Forge platform hosts the static resources ([Build a Custom UI app in Jira](https://developer.atlassian.com/platform/forge/build-a-custom-ui-app-in-jira/)). In the manifest, a Custom UI resource `path` is a directory with an `index.html`, usually a build output folder ([Resources](https://developer.atlassian.com/platform/forge/manifest-reference/resources/), [Extend UI with custom options](https://developer.atlassian.com/platform/forge/extend-ui-with-custom-options/)). I found no documented way to point a resource at a remote URL **(absence of evidence, not proof)**. |
| Where does it run? | In an iframe with sandbox attributes you cannot change: `allow-scripts`, `allow-same-origin`, `allow-forms`, `allow-modals`, `allow-downloads`, `allow-pointer-lock`. The docs say scripts are allowed "but not create pop-up windows" ([Custom UI iframe](https://developer.atlassian.com/platform/forge/custom-ui/iframe/)). |
| Can I host the Forge UI on Vercel? | No. The UI Forge loads is the bundle you deploy with `forge deploy`. |
| Can the backend be on Vercel? | Yes, with **Forge Remote**: a `remotes` entry with a `baseUrl`, an `endpoint` module, and `resolver.endpoint` on the UI module. The frontend calls it with `invokeRemote` or `requestRemote` from `@forge/bridge`. The frontend is still Forge-hosted. The docs say this works for Custom UI and UI Kit ([Calling a remote backend from a Forge frontend](https://developer.atlassian.com/platform/forge/remote/calling-from-frontend/)). |
| How does my server know it is Atlassian calling? | Each request carries a Forge Invocation Token (FIT) as a bearer token. Your server must validate it against Atlassian's JWKS and check the `app.id` claim. Optional OAuth tokens for the Atlassian APIs arrive in `x-forge-oauth-system` and `x-forge-oauth-user` headers ([Remote essentials](https://developer.atlassian.com/platform/forge/remote/essentials/)). `requestRemote` skips the OAuth tokens. Timeouts: 25 s for UI calls, 5 s for events and scheduled triggers. |
| Can a Custom UI embed an external site in a frame? | The platform blocks it by default (community reports show CSP `frame-src 'self'` errors). The manifest has `permissions.external.frames` to allow listed https pages ([Content security and egress controls](https://developer.atlassian.com/platform/forge/add-content-security-and-egress-controls/)). The framed site must also allow being embedded. I have not tested this, and the framed page would have no Forge bridge or Forge identity **(inferred)**. So it is possible in principle, but you would get a separate website in a box, not a Forge app. |

### (b) What "opens in a new tab" can mean

| Option | What it is | Still a Forge app? |
|---|---|---|
| A. Forge page in a new tab | `router.open({ target: 'module', moduleKey, projectKey, path })` opens a Jira page that hosts a Forge module, in a new tab or window. The router reference lists Jira admin, global, project, personal settings and project settings pages as `module` targets ([router](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/router/)). The app already does this: spec task 4.9 added an "Open full view" link to the `jira:projectPage` (`reveal-page`). | Yes. Still inside Jira's chrome. |
| B. Global full page | The `global:fullPage` module fills the whole browser page, separate from Jira's UI. It takes UI Kit (`render: native`) or Custom UI, and needs a `routePrefix`. URL form: `{site}/apps/full-page/{installation-id}/{route-prefix}/{route}` ([module reference](https://developer.atlassian.com/platform/forge/manifest-reference/modules/global-full-page), [Jira full-page modules](https://developer.atlassian.com/platform/forge/jira-full-page-modules/)). **It is labelled Preview**, so it can change, and Government Cloud is not supported yet. The router page does not list it as a `module` target, although the full-page page shows `router.navigate({ target: "module", moduleKey })` for it **(docs disagree; not confirmed)**. | Yes. |
| C. External URL | `router.open('https://your-app.vercel.app/...')`. For an external address the user is prompted before it opens, and the promise rejects if they decline. Relative paths do not prompt ([router](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/router/)). | **No.** It is a separate website. |

Consequences of option C:

- The site has no Forge identity. There is no `asUser()`, no Forge storage or Forge SQL, no `@forge/events` queues. The Rovo agent and MCP tools stay in the Forge app because they are Forge modules.
- It needs its own **OAuth 2.0 (3LO)** app created in the developer console. 3LO supports the authorization code flow only, not implicit. You get a `cloudId` from the `accessible-resources` call. Rotating refresh tokens expire after 90 days of inactivity by default. An admin cannot revoke a user's 3LO grant through Connected Apps, only uninstall the app. In Jira, 3LO apps cannot declare searchable entity properties ([OAuth 2.0 3LO apps](https://developer.atlassian.com/cloud/confluence/oauth-2-3lo-apps/)).
- You need your own backend, session handling, and database. Round data would live outside Atlassian.
- The rules in `tech.md` (server-enforced blindness until REVEALED, PM-approved write-back, Judge Mode isolation, audit trail) are enforced today by code in this repo. They would have to be rebuilt and re-tested in the new backend.
- **Runs on Atlassian** requires Atlassian-hosted compute and storage. Apps that list `remotes` are not eligible ([Build Runs on Atlassian apps](https://developer.atlassian.com/platform/forge/runs-on-atlassian-apps/)). The same page lists non-analytics egress as a reason for ineligibility, and this repo's manifest declares backend egress to `api.openai.com` and `generativelanguage.googleapis.com` with no analytics category. So the app may already be ineligible. `forge eligibility` would confirm it (**not run**).
- **Atlassian Connect is not a fallback.** Only Forge apps can be submitted to the Marketplace since 17 September 2025, and Connect end of support is 31 January 2027 ([Connect end of support](https://www.atlassian.com/blog/development/getting-ready-for-connect-end-of-support), [Forge overview](https://developer.atlassian.com/cloud/confluence/forge/)).
- **Not confirmed:** whether a Marketplace listing or the hackathon rules accept a Forge app plus a separate external 3LO app. I found no source. Check the hackathon rules before choosing.

### (c) Project rules check

- `.kiro/steering/tech.md`: use `@forge/react` UI Kit so screens look native. Use Custom UI only if a layout cannot be done in UI Kit, "such as the reveal comparison view".
- `AGENTS.md`: "You are not authorised to use custom-ui for creating apps, only ui-kit", and only UI Kit components may be used. The two rules differ on Custom UI for the reveal view. Treat `AGENTS.md` as the stricter one: **Custom UI needs your explicit approval first.**
- `manifest.yml` today: `jira:issuePanel` (`render: native`) and `jira:projectPage` with key `symmetry-reveal-page` (`render: native`, resource `reveal-page`). Both use the same `resolver` function, so every server-side check applies to both. The reveal comparison already runs in UI Kit on the project page.
- The Rovo agent and MCP server are separate modules and do not depend on which UI is used.

A compliant path if the real need is a bigger, full-width page:

1. **Keep UI Kit and use the project page that exists.** Open it in a new tab from the panel with `router.open` (already built). No new modules and no approval needed.
2. **Add a `jira:globalPage` (UI Kit)** if you want one entry for all projects in the Apps menu. A community post says only one global page module is allowed **(not confirmed on the official page)**.
3. **Try `global:fullPage` with UI Kit** for a full-browser page. Accept the Preview status.
4. **Custom UI for the reveal view only**, with your approval. The resolvers stay as they are. You would add a build step and a resource directory, give up UI Kit components in that view, and check `uiKitCompliance.test.js` **(not read)**.
5. **A Vercel-hosted external web app** is a separate product decision. It makes sense for people without Jira licences, a marketing or demo site that uses only scripted sample data and no Atlassian data, or a product that works across tools. It is not a way to host this app's UI.

**Recommendation:** stay on UI Kit and keep the existing project page as the "big view". If you need more room, try the global full page. Do not build an external Vercel app for the hackathon.

### Comparison

| | UI Kit panel and page (today) | Forge Custom UI | Forge UI plus Forge Remote backend on Vercel | Fully external Vercel app (3LO) |
|---|---|---|---|---|
| Where the UI runs | Jira, rendered natively | Atlassian-hosted bundle in a sandboxed iframe inside Jira | Whichever Forge UI you pick, still Atlassian-hosted | Vercel, own domain, own tab |
| Permissions | `asUser` and `asApp` in Forge resolvers | Same resolvers through `@forge/bridge` `invoke` | Your server gets a FIT and optional OAuth tokens, and must verify the FIT | OAuth 2.0 3LO user tokens you store and refresh |
| Data location | Forge storage (KVS today) and a Jira issue property | Same | Your server, plus Forge storage if you keep some | Your server and database |
| Effort | None (built) | Medium: React build, rewrite the views without UI Kit components | High: new service, token verification, timeouts, hosting | Highest: login, sessions, API client, rebuild of the privacy rules |
| Marketplace and hackathon fit | Best. Only the LLM egress may already block Runs on Atlassian | Same as UI Kit (no remote) | Loses Runs on Atlassian (remotes listed) | Unclear **(not confirmed)**. Rovo agent and MCP still need the Forge app |
| What breaks | Nothing | UI Kit components unavailable in that view. Needs your approval under `AGENTS.md` | Server downtime breaks round features. Data leaves Atlassian. 25 s UI timeout | Everything Forge-specific: `asUser`, storage, events, audit, blind-answer enforcement |

Rough migration outline for each option:

- **UI Kit page (today):** nothing to migrate. Use S2 and S3 from Part 1 if the page is slow to react to the deadline.
- **Custom UI for the reveal view:** (1) get approval. (2) Create a build folder with `index.html`. (3) Point a `resources` entry at it and drop `render: native` on that module. (4) Call the existing resolvers with `invoke`. (5) Re-run the blindness and auth tests. (6) `forge lint`, deploy, and `forge install --upgrade`.
- **Forge Remote hybrid:** (1) add `remotes`, an `endpoint` module, and `resolver.endpoint`. (2) Stand up the server and validate the FIT against Atlassian's JWKS. (3) Move one resolver at a time, keeping its privacy checks. (4) Re-check eligibility and data residency. (5) Plan for the 25 s limit.
- **External app with 3LO:** (1) register a 3LO app. (2) Build login, token storage, and refresh. (3) Move storage and the round engine to your backend. (4) Reimplement blindness, PM-only approvals, Judge isolation, and audit. (5) Keep a thin Forge app for the Rovo agent and MCP, and decide how it talks to the backend. (6) Rewrite the tests.

---

## Part 3. What is needed to carry on

Checkbox states below are read from each `tasks.md`. Markers: `[x]` done, `[ ]` not started. `[~]` and `[-]` are shown as written; I believe they are Kiro's queued and in-progress markers **(inferred)**. Neither counts as done.

### Open work per spec

| Spec | Checked | Open | Notes |
|---|---|---|---|
| `round-engine` | all (groups 0 to 8) | none | Done. |
| `question-writer` | all (groups 1 to 6) | none | Done. |
| `comparison-engine` | all (groups 1 to 8) | none | Done. 8.1 to 8.3 are checked. |
| `mcp-tools` | 1.1, 2.1 to 2.3, 3.1 to 3.3, 4.1 to 4.5, 6.1 to 6.5 (17 sub-tasks) | 5.1, 5.2, 5.3 (`[~]`); 7.1 (`[-]`); 7.2, 7.3 (`[~]`) | Parent boxes 2, 5 and 7 are `[ ]`. Parent 2 stays `[ ]` although 2.1 to 2.3 are `[x]`. That is bookkeeping for whoever updates the file. |
| `judge-mode` | none | 28 sub-tasks: 1.1 to 1.5, 2.1 to 2.8, 3.1 to 3.7, 4.1 to 4.6, 5.1 to 5.2 | Only `src/judge/sampleContext.js` exists (sample story context). No `judgeService`, no Judge resolvers, no Judge screen. Parts of 3.x already hold through other code: `assertNotJudge` in `jiraWriter.js`, and `findActiveLiveRound` excluding JUDGE rounds. Their boxes are still `[ ]`. |
| `test-and-bug-check` | none | 29 sub-tasks: 1.1, 2.1 to 2.4, 3.1 to 3.4, 4.1 to 4.3, 5.1 to 5.6, 6.1 to 6.7, 7.1 to 7.2, 8.1 to 8.2 | `report_tests` and `get_test_check` are stubs that return `NOT_IMPLEMENTED` (`src/symmetry-mcp-tools.js`). |

### Dependencies

- `mcp-tools` 5.1 to 5.3 need `test-and-bug-check` group 1 (storage) and `testCheckService` (2.1). The `mcp-tools` header says so. `test-and-bug-check` 2.4 ("connect MCP `report_tests` and `get_test_check`") overlaps with `mcp-tools` 5.1 and 5.2. Build it once and check both.
- `test-and-bug-check` 2.2 adds a `releaseWaitingChecks` call inside the existing approval flow (`approveExamples`, from comparison-engine). That touches finished code.
- `test-and-bug-check` 3.3 and 6.4 need new queue consumers, and 5.2 needs a Jira `trigger` module. Each manifest change needs `forge lint`, a deploy, and a reinstall if scopes change. Task 5.1 asks you to confirm the `avi:jira:created:issue` payload in the docs first.
- `judge-mode` depends only on finished work (round-engine storage and `mode`, question-writer schema, comparison-engine reveal and the write-back guard). Nothing in it waits on the other open specs.
- Inside `judge-mode`: 2.5 (instant reveal) needs the fixtures in 1.4, and 4.x needs the resolvers in 4.1.

### What you must do by hand

| Item | Detail |
|---|---|
| Deploy and upgrade | `forge lint`, `forge deploy --non-interactive -e development`, then `forge install --non-interactive --upgrade ...`. Exact commands and the install-state caveat are in `MCP-TOOLS-TESTING.md` section 1. |
| Admin step for MCP | A site or org admin must enable the five tools for external clients in Atlassian Administration (Connected apps). It is off by default. See `MCP-TOOLS-TESTING.md` section 2. |
| Tasks 7.1, 7.2, 7.3 | Follow `MCP-TOOLS-TESTING.md`: Kiro round (7.1), Rovo Chat start and result (7.2), audit check (7.3). Then ask for the `tasks.md` update. Whether Rovo is available on your site is **(not confirmed)**. |
| Audit log viewer gap | Nothing in the app lists audit entries. `listAudit` exists in the repository and nothing calls it. 7.3 can be checked through the Developer Console storage viewer **(not confirmed)**, a small dev-only resolver, or by accepting the unit tests as evidence. |
| Scheduled trigger gap | Part 1, S1. Decide whether to build it. |
| Variables | Unset `FORGE_LLM_MODEL` if it is still set from the fallback test. Set `SYMMETRY_DEV_TOOLS` on development only, never on production. |
| Demo path today | A LIVE round needs real or simulated players. Simulated teammates exist only behind `SYMMETRY_DEV_TOOLS`, which must stay off in production. Without Judge Mode, a judge cannot run the flow alone. |
| Eligibility | Run `forge eligibility -e production` to confirm the app qualifies for Runs on Atlassian. The manifest declares no external egress. |

### Priorities and suggested order for the demo

Size is a rough guide: S is a small change, M is a day or less, L is several days **(my estimate, not measured)**.

| Order | Work | Why | Size |
|---|---|---|---|
| 1 | Deploy, upgrade, and run one full LIVE round with dev tools, then `mcp-tools` 7.1 and 7.2 | Proves that what is already built works on the site. Nothing else should start on an unverified base. | S, manual |
| 2 | **Judge Mode**: `judge-mode` groups 1 to 4, then 5 | Judges need a zero-setup path of under 60 seconds. Best demo value. | L |
| 2a | Inside Judge Mode, build the quick-pick path first (1.1 to 1.5, 2.1 to 2.5, 2.7, 2.8, 3.1 to 3.4, 4.1 to 4.6) and leave the free-text comparison (2.6) for last | A fixture-based reveal is instant and needs no AI call. | part of 2 |
| 3 | Timer fixes S2 and S3 (and S1 if time allows) | Small changes that remove the most visible failure: a round that sits past its deadline. | S to M |
| 4 | Audit viewer, or accept the unit tests for 7.3 | Closes the 7.3 gap. | S |
| 5 | Test Check: `test-and-bug-check` groups 1 to 4 and 8, which also closes `mcp-tools` 5.1 to 5.3 | Completes the "Right Way" half and replaces the two stub tools. | L |
| 6 | Bug Check: groups 5 to 7 | Largest piece, and it needs a product-event trigger. First candidate to cut if time runs short. | L |

## Sources

Repo files read:
`src/services/roundService.js`, `src/services/questionService.js`, `src/services/comparisonService.js`, `src/workers/answerComparisonConsumer.js`, `src/storage/stateMachine.js`, `src/frontend/pickView.js`, `src/frontend/views/WaitingView.jsx`, `src/frontend/views/AnswerForm.jsx`, `src/frontend/waitingHelpers.js`, `src/frontend/errorHelpers.js`, `src/mcp/getOpenQuestions.js`, `src/mcp/submitAnswer.js`, `src/rovo/getRoundResult.js`, `manifest.yml`, `.kiro/steering/*.md` (as given in the workspace rules), `AGENTS.md`, `MCP-TOOLS-TESTING.md`, and `.kiro/specs/*/tasks.md` for all six specs. Requirements and design files were searched for the timer, close and comparison rules, not read in full.

Forge and Atlassian docs:
- Scheduled trigger module: https://developer.atlassian.com/platform/forge/manifest-reference/modules/scheduled-trigger/
- Custom UI iframe: https://developer.atlassian.com/platform/forge/custom-ui/iframe/
- Build a Custom UI app in Jira: https://developer.atlassian.com/platform/forge/build-a-custom-ui-app-in-jira/
- Resources (manifest): https://developer.atlassian.com/platform/forge/manifest-reference/resources/
- Extend UI with custom options: https://developer.atlassian.com/platform/forge/extend-ui-with-custom-options/
- Content security and egress controls: https://developer.atlassian.com/platform/forge/add-content-security-and-egress-controls/
- Forge Remote: https://developer.atlassian.com/platform/forge/remote/
- Forge Remote essentials (FIT, timeouts): https://developer.atlassian.com/platform/forge/remote/essentials/
- Calling a remote from a Forge frontend: https://developer.atlassian.com/platform/forge/remote/calling-from-frontend/
- Forge bridge router: https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/router/
- Jira full-page modules: https://developer.atlassian.com/platform/forge/jira-full-page-modules/
- Global full page (Preview): https://developer.atlassian.com/platform/forge/manifest-reference/modules/global-full-page
- Runs on Atlassian apps: https://developer.atlassian.com/platform/forge/runs-on-atlassian-apps/
- OAuth 2.0 (3LO) apps: https://developer.atlassian.com/cloud/confluence/oauth-2-3lo-apps/
- Connect end of support: https://www.atlassian.com/blog/development/getting-ready-for-connect-end-of-support
- Forge and Marketplace submission: https://developer.atlassian.com/cloud/confluence/forge/
- Community, scheduled trigger limits (the only-one-`fiveMinute` claim, not confirmed): https://community.developer.atlassian.com/t/optimizing-triggers-on-manifest-yml-in-atlassian-forge/94084
- Community, one global page per app (not confirmed): https://community.developer.atlassian.com/t/forge-application-with-multiple-global-pages/94137

Content from the web pages above was paraphrased for compliance with licensing restrictions.
