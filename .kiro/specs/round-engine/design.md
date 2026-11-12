# Design: Round Engine

## Overview

The round engine is the spine of the app. It owns persistence, the round state machine, context gathering, deterministic risk rules, resolvers, and the issue panel. Later specs plug into it: the question writer fills `DRAFT` rounds, the comparison engine runs on `CLOSED`, MCP tools reuse the same service layer.

## Key decision: service layer shared by resolvers and MCP

All business rules live in `src/services/`. Resolvers (and later MCP/Rovo handlers) are thin wrappers. This guarantees MCP callers pass the same invitation, permission, and blindness checks as humans (tech rule 7).

## File layout

```
src/
  index.js                    re-exports handler (unchanged)
  resolvers/index.js          resolver.define(...) thin wrappers
  services/
    roundService.js           startRound, getRoundState, submitAnswer, closeRound
    contextService.js         Jira, Confluence, Teamwork Graph, JQL fallback
    riskService.js            deterministic risk rules
    privacy.js                redactRoundForViewer() - single blindness choke point
    audit.js                  writeAudit()
  storage/
    repository.js             interface + factory
    sqlRepository.js          Forge SQL implementation
    kvsRepository.js          @forge/storage fallback
    migrations.js             table creation
    stateMachine.js           allowed transitions
  frontend/
    index.jsx                 entry, picks a view from round state
    views/StartRound.jsx
    views/AnswerForm.jsx
    views/WaitingView.jsx
    views/RiskSummary.jsx
```

## Data model

| Table | Fields |
|---|---|
| `round` | `id`, `issue_key`, `mode` (`LIVE`/`JUDGE`), `status`, `pm_account_id`, `context_json`, `risk_json`, `timer_ends_at`, `created_at`, `updated_at` |
| `question` | `id`, `round_id`, `position`, `text`, `why_asked`, `source_refs_json`, `status` |
| `player` | `id`, `round_id`, `account_id`, `role` (`PM`/`DEV`/`QA`/`AI`), `display_label`, `done` |
| `answer` | `id` (`round_id:question_id:player_id`), `round_id`, `question_id`, `player_id`, `text`, `submitted_at` |
| `audit` | `id`, `round_id`, `actor_account_id`, `actor_type`, `action`, `detail_json`, `created_at` |

`answer.id` is deterministic, so `submitAnswer` is an upsert and retries are safe. JUDGE rows set `round.mode = 'JUDGE'`; every repository query for a `LIVE` flow filters `mode = 'LIVE'`.

Storage choice: Forge SQL needs the `sql` manifest module and migrations. If it is not available on the dev site, `kvsRepository` implements the same interface using keys such as `round:<id>`, `answers:<roundId>`, and an index `issue:<key>`. Services only talk to the interface.

## State machine

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> OPEN: PM approves questions
  OPEN --> CLOSED: all answered / PM closes / timer
  CLOSED --> REVEALED: comparison done
  REVEALED --> RESOLVING: PM starts resolution
  RESOLVING --> DONE: PM approves examples
```

`stateMachine.assertTransition(from, to)` throws on anything else. Every transition writes an audit row.

## Blindness (the one choke point)

`privacy.redactRoundForViewer(round, answers, viewerAccountId)`:
- If `round.status` is `REVEALED`, `RESOLVING`, or `DONE`, return all answers.
- Otherwise return only the viewer's own answers plus `{ playerId, role, done }` flags for others.
- No resolver or MCP tool reads the `answer` table directly for display; they must go through this function. A unit test asserts no foreign answer text appears in any non-revealed output.

## Context service

```mermaid
flowchart TD
  A[startRound] --> B[asUser: GET issue]
  B --> C[asUser: linked Confluence pages]
  C --> D{Teamwork Graph available?}
  D -- yes --> E[Graph: related bugs, max 10]
  D -- no/error --> F[Fallback: issue links + same component + JQL bugs, max 10]
  E --> G[context object with source_refs]
  F --> G
```

- All calls use `api.asUser().requestJira(route\`...\`)` and `requestConfluence`. `asUser` is used so people only see what their permissions allow.
- Each failure of a sub-fetch is caught and recorded in `context.warnings`; the round still starts.
- Fallback JQL (parameterised via `route` template): `issuetype = Bug AND component in (<components>) ORDER BY created DESC` with `maxResults=10`.
- JUDGE mode: `contextService` returns `sampleContext` from `src/judge/` (supplied by the judge-mode spec; this spec defines the hook point).

## Risk rules

Pure function `computeRisk(context)`:
- `VAGUE_WORDS`: case-insensitive match against a word list in `riskService.js`.
- `MISSING_ACCEPTANCE_CRITERIA`: no AC section/field or an empty one.
- `PAST_BUGS_IN_COMPONENT`: any bug in `context.pastBugs` whose component overlaps the story.
- Level: 0 flags `LOW`, 1 flag `MEDIUM`, 2 or more `HIGH`.

## Resolvers

| Resolver | Who | Does | Returns |
|---|---|---|---|
| `startRound` | PM | create/return round, context, risk, invite, enqueue question job | `{ roundId, status, risk }` |
| `getRoundState` | invited | load via `redactRoundForViewer` | round view |
| `submitAnswer` | invited player | upsert answer, mark done, auto-close check | `{ saved, done }` |
| `closeRound` | PM | `OPEN->CLOSED`, enqueue comparison job | `{ status }` |

The enqueue calls use `Queue` from `@forge/events` with keys `question-generation` and `answer-comparison` (consumers are built in later specs; this spec adds the producer calls and a no-op consumer stub). The caller identity always comes from `req.context.accountId`.

Round timer: `timer_ends_at` is stored; `getRoundState` lazily closes an expired `OPEN` round (idempotent) so no scheduler is needed in v1.

## UI

`index.jsx` calls `getRoundState` on mount and renders:

| State | View |
|---|---|
| no round | `StartRound` + `RiskSummary` (PM only) |
| `DRAFT` | spinner text "Generating questions" (PM editor comes from spec 2) |
| `OPEN`, viewer not done | `AnswerForm` |
| `OPEN`, viewer done / `CLOSED` | `WaitingView` ("2 of 4 done") |
| later states | placeholder until spec 3 |

Components: `Stack`, `Inline`, `Heading`, `Text`, `TextArea`, `Button`, `Lozenge`, `SectionMessage`, `Spinner`, `ProgressBar`, `DynamicTable`.

## Error handling

- Resolver errors return `{ error: { code, message } }` with codes `FORBIDDEN`, `INVALID_STATE`, `NOT_FOUND`. The UI maps these to `SectionMessage`.
- Context partial failures are warnings, not errors.

## Testing

- Unit: state machine, risk rules, `privacy.redactRoundForViewer` (property-style: for every non-revealed status, output contains no foreign text).
- Unit: resolver authorisation matrix (PM, invited, outsider).
- Manual: install on the dev site, run a round with two accounts.

## Manifest changes

- Add `sql` module (or none if KVS fallback), `consumer` module for the queue, scopes `read:jira-work`, `read:confluence-content.summary` (minimum needed), `storage:app`.
- Run `forge lint` after the edit.

## Dev tooling

### Seed data: `scripts/seed-jira.js` (already added)

A standalone Node 18+ script, outside the Forge app, that seeds project `KAN` over the Jira REST API with your own API token:

| Seeded issue | Type | Why it exists |
|---|---|---|
| Wallet balance goes negative when two payments are submitted at the same time | Bug | Past bug for `PAST_BUGS_IN_COMPONENT` and the context service |
| Refund to wallet credited twice after payment provider retry | Bug | Past bug, idempotency theme |
| As a shopper, I can pay with my wallet balance at checkout | Story | Vague words, no acceptance criteria. Relates to bug 1 |
| As a shopper, I can get a refund back to my wallet | Story | Thin acceptance criteria. Relates to bug 2 |

All issues carry the labels `symmetry-seed`, `payments` and `wallet`. Team-managed `KAN` projects often have no components. So the context service's JQL fallback and the `PAST_BUGS_IN_COMPONENT` rule must also match on **shared labels** (excluding `symmetry-seed`) when an issue has no components. The `Relates` links exercise the issue-link fallback.

### Simulated teammates helper (R-RE-7)

```
src/dev/
  devGate.js                 isDevToolsEnabled(context) - the only gate
  simulatedTeammates.js      addSimulatedPlayers, simulateAnswers, answerAs
  personaTemplates.js        deterministic DEV / QA / AI answer templates
src/frontend/views/
  DevToolsPanel.jsx          rendered only when getRoundState says devTools: true
```

**Gate (fails closed):**

```js
// src/dev/devGate.js (sketch)
// Why two checks: the Forge variable is an explicit opt-in you set only on the
// development environment, and environmentType is a second guard in case the
// variable is ever copied to production by mistake. If environmentType is
// missing from the context, the variable alone decides. PRODUCTION always loses.
export function isDevToolsEnabled(context) {
  const optedIn = process.env.SYMMETRY_DEV_TOOLS === 'true';
  const envType = String(context?.environmentType || '').toUpperCase();
  return optedIn && envType !== 'PRODUCTION';
}
```

Enable it with `forge variables set --environment development SYMMETRY_DEV_TOOLS true`, then redeploy. Every dev resolver calls `isDevToolsEnabled(req.context)` first. `getRoundState` returns `devTools: true/false`, so the UI never decides on its own.

**Data:** simulated players are normal `player` rows with `account_id = 'sim:<role>'`, `simulated = true` and `display_label = 'Sim DEV'`. Their answers are normal `answer` rows. That means blindness, auto-close, anonymization (A to E) and the comparison worker all run unchanged. This is the point of the helper: it tests the real pipeline.

**Identity rule:** R-RE-4.12 says resolvers never trust a payload account ID, and the helper keeps that rule. It accepts a `role`, checks that the caller is the round's PM, and resolves the target player server-side as the simulated player for that role. Real players can never be targeted.

**Persona templates (no AI):** each question gets a role-specific answer built from fixed templates, for example:

| Role | Template idea |
|---|---|
| `DEV` | "Do the minimal literal behaviour: <action> succeeds and nothing else changes." |
| `QA` | "Block it: show a clear error, change nothing, and log the attempt." |
| `AI` | "Follow the most common convention: partially apply and notify the user." |

A stable hash of `(questionId, role)` picks a template, so reruns produce the same answers. The `DEV` and `QA` personas are built to disagree, which gives you `DIFFERENT` verdicts to test the reveal and override flow.

**Resolvers:**

| Resolver | Allowed when | Does |
|---|---|---|
| `devAddSimulatedPlayers` | dev gate, PM, `LIVE`, `DRAFT`/`OPEN` | creates `sim:DEV`, `sim:QA` (optional `sim:AI`), within the 5-player cap |
| `devSimulateAnswers` | dev gate, PM, `LIVE`, `OPEN` | fills missing simulated answers through `submitAnswer`, returns counts |
| `devAnswerAs` | dev gate, PM, `LIVE`, `OPEN` | writes one custom answer for a simulated player, by role |

**UI:** `DevToolsPanel` is a `SectionMessage appearance="warning"` titled "Dev tools (not visible in production)". It holds two `Button`s, a `Select` for "Answer as" with a `TextArea`, and the counts. Simulated players get a `Lozenge` "(simulated)" in the waiting and reveal views.

**Safety notes:**
- No manifest change is needed, because the helper reuses the existing resolver function.
- MCP and Rovo adapters never import `src/dev/`. A static test enforces this.
- The approval screen (comparison-engine) shows a warning when `round.players.some(p => p.simulated)`.
