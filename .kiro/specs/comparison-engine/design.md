# Design: Comparison Engine

## Overview

Runs after a round closes. It anonymizes answers, asks the AI judge to group them by expected outcome, reveals results with evidence, supports human overrides, and drives PM resolution through to an approved Jira Issue Property.

## File layout

```
src/ai/tasks/
  answerComparison.js        schema, fallback, input builder
  exampleDrafter.js          schema, fallback, input builder
src/ai/prompts/
  answerComparison.v1.js
  exampleDrafter.v1.js
src/workers/
  answerComparisonConsumer.js
  exampleDraftingConsumer.js
src/services/
  anonymizer.js              labels A-E, shuffle, mapping
  comparisonService.js       overrides, reveal view
  resolutionService.js       decisions, drafts, approval
  jiraWriter.js              ONLY module that writes to Jira (asApp)
src/frontend/views/
  RevealView.jsx
  ResolutionView.jsx
  AgreedExamplesView.jsx
```

## New storage

| Table | Fields |
|---|---|
| `comparison` | `id` (`<roundId>:<questionId>`), `round_id`, `question_id`, `ai_verdict`, `verdict`, `reason`, `groups_json`, `label_map_json`, `overridden_by`, `template_version`, `fallback` |
| `decision` | `id` (`<roundId>:<questionId>`), `round_id`, `question_id`, `chosen_answer_id`, `custom_text` |
| `example` | `id`, `round_id`, `question_id`, `given`, `when`, `then`, `position`, `origin` (`AI`/`TEMPLATE`/`PM`) |

`label_map_json` never leaves the server. After `REVEALED`, the reveal service uses it to map labels back to names.

## Comparison flow

```mermaid
sequenceDiagram
  participant R as roundService
  participant Q as answer-comparison queue
  participant W as comparison worker
  participant G as AI Gateway
  R->>Q: push {roundId} on CLOSED
  Q->>W: event
  W->>W: skip if status != CLOSED
  loop each question without a result
    W->>W: anonymize answers (shuffle, A-E)
    W->>G: runAiTask('answerComparison', {question, answers})
    G-->>W: {verdict, groups, reason} or fallback
    W->>W: validate labels, upsert comparison row
  end
  W->>R: transition CLOSED -> REVEALED + audit
```

The worker reads every answer, but it runs server-side and returns nothing to clients. Blindness governs what clients receive. The reveal view still goes through `redactRoundForViewer`.

## Comparison schema

```json
{
  "type": "object",
  "required": ["verdict", "groups", "reason"],
  "additionalProperties": false,
  "properties": {
    "verdict": { "enum": ["AGREED", "DIFFERENT", "UNCLEAR"] },
    "groups": {
      "type": "array", "minItems": 1,
      "items": {
        "type": "object",
        "required": ["outcome", "labels"],
        "additionalProperties": false,
        "properties": {
          "outcome": { "type": "string", "maxLength": 200 },
          "labels": { "type": "array", "items": { "enum": ["A", "B", "C", "D", "E"] } }
        }
      }
    },
    "reason": { "type": "string", "maxLength": 200 }
  }
}
```

Post-validation: the labels across all groups must match the input labels exactly, with none missing, extra, or duplicated. If not, the result is invalid and goes to retry, then fallback.

The prompt tells the judge to compare expected outcomes rather than wording. It picks `UNCLEAR` when an answer states no outcome.

## Overrides

`overrideVerdict({ roundId, questionId, newVerdict })`:
- Any invited player may set `AGREED` on a non-agreed question ("Actually the same").
- Only the PM may set any verdict.
- `ai_verdict` never changes. `verdict` holds the current value.

## Resolution and drafting

```mermaid
stateDiagram-v2
  REVEALED --> RESOLVING: PM clicks Resolve
  RESOLVING --> RESOLVING: decisions saved, drafts generated, PM edits
  RESOLVING --> DONE: PM approves and the property write succeeds
```

The drafting worker is idempotent by `round_id` plus a `draft_generation` counter, the same pattern as the question writer. The fallback template takes `given` and `when` from the question and `then` from the PM's decision.

## Write-back

The approval resolver runs in a user context. It first checks permission with `asUser()`, then calls `jiraWriter`.

```js
// src/services/resolutionService.js (sketch)
// Why asUser: confirm the approving PM really can edit this issue,
// so the asApp() write below never exceeds the PM's own rights.
const res = await api.asUser().requestJira(
  route`/rest/api/3/mypermissions?issueKey=${round.issue_key}&permissions=EDIT_ISSUES`
);
// ...throw FORBIDDEN unless permissions.EDIT_ISSUES.havePermission is true
await writeAgreedExamples(round, property, approverAccountId);
```

```js
// src/services/jiraWriter.js (sketch)
// Why asApp: the issue property is app-owned data written once, after
// explicit PM approval. The approver's account ID is stored in the
// property and in the audit log.
export async function writeAgreedExamples(round, property, approverAccountId) {
  assertNotJudge(round); // must stay the first line
  return api.asApp().requestJira(
    route`/rest/api/3/issue/${round.issue_key}/properties/symmetry.agreedExamples`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(property) }
  );
}
```

Property shape:

```json
{
  "schemaVersion": 1,
  "roundId": "r_123",
  "status": "DONE",
  "approvedBy": "<accountId>",
  "approvedAt": "2026-11-12T10:00:00Z",
  "supersedes": "r_099",
  "examples": [
    { "id": "e1", "questionId": "q1", "given": "...", "when": "...", "then": "..." }
  ]
}
```

Issue properties have a size limit of about 32 KB each. v1 example sets are small (at most 5 questions), so this fits. The service rejects payloads over 30 KB with a clear error. Confirm the exact limit in the Jira REST docs during implementation.

## UI

- `RevealView`: a summary `Inline` of `Lozenge`s with counts. Each question gets a `Stack` with a `Heading`, a verdict `Lozenge` (`success`, `removed`, or `moved`), the reason as `Text`, and grouped answers in `Box` cards with `User` and a role `Tag`. Buttons: "Actually the same" and a PM-only "Override" `Select`.
- `ResolutionView`: each question gets a `RadioGroup` of answers plus a "Write my own" `TextArea`. Drafted examples follow in editable `Textfield`s. The "Approve and save to Jira" `Button` opens a confirmation `Modal`.
- `AgreedExamplesView`: a `DynamicTable` of Given/When/Then, plus the approver `User` and the date.

### Full-page reveal view (R-CE-2.7 to R-CE-2.10)

- **Why:** the issue panel sits in the issue body and is narrow. Grouped answers from up to 5 players side by side need more width.
- **Module:** add a `jira:projectPage` module with its own UI Kit `resource` (for example `reveal-page`, entry `src/frontend/revealPage.jsx`). It reuses `RevealView`, `ResolutionView`, and `AgreedExamplesView` with a wider layout. No Custom UI is needed.
- **Alternatives considered:**
  - `jira:issueActivity` adds a tab next to Comments and History, but it is no wider than the panel.
  - `jira:globalPage` works across projects, but rounds belong to one project's stories.
- **Opening a round:** the panel's "Open full view" link must tell the page which issue to show. Before building this, confirm in the Forge docs how a project page reads URL parameters in UI Kit (for example through the extension context or `view.getContext()`) and how to link to it from the issue panel (for example `router.navigate` or `router.open` from `@forge/bridge`). If parameters cannot be passed, the page lists the project's rounds that the caller can see, and the user picks one.
- **Security:** the page calls the same resolvers (`getRoundState` and the reveal resolvers). The server re-checks identity from `req.context` and PM or invited-player membership on every call. A payload issue key or round id is only a lookup hint and grants nothing. Blindness (R-CE-2.1) is enforced server-side, so the page cannot show more than the panel.
- **Manifest:** adding a module changes `manifest.yml`, so run `forge lint`, redeploy, and upgrade the install. No new scopes are expected; confirm with `forge lint`.

#### Findings (task 4.6)

Checked against the Forge docs. Sources: [jira:projectPage module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/), [bridge `router`](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/router/), [bridge `view`](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/view/), [jira:issuePanel module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/).

**Manifest shape (verified).** The docs list `key` and `title` as required. `resource` and `render: native` are needed for modern UI Kit. `resolver.function` is how the page reaches our resolvers. Optional: `icon`, `layout` (UI Kit accepts `native` or `basic`, default `native`), `displayConditions`, `pages`, `sections`. The module works in Jira and Jira Service Management, and the page URL has the form `/jira/{projectType}/projects/{projectKey}/apps/{appId}/{envId}`. The docs state no restriction to company-managed or team-managed projects; only `displayConditions` can narrow where it shows.

```yaml
modules:
  jira:projectPage:
    - key: symmetry-reveal-page
      resource: reveal-page
      resolver:
        function: resolver
      render: native
      title: Symmetry
      layout: native   # default; `basic` is the other UI Kit option
resources:
  - key: reveal-page
    path: src/frontend/revealPage.jsx
```

`icon` is optional (a generic icon is used when absent), so we omit it. Not verified: anything beyond this that `forge lint` may require. Task 4.7 confirms that.

**Subpages are not usable.** `pages` and `sections` (route path segments) are documented as working only with Custom UI, which is out of scope. Do not use them to carry an issue key.

**Deep link from the issue panel (chosen approach).** `router.navigate` (same tab) and `router.open` (new tab) from `@forge/bridge` accept a `NavigationLocation` with `target: 'module'`. For a Jira project page it needs `moduleKey` and `projectKey`, plus an optional `path` that is appended to the page route and may carry query parameters. So the panel builds the link without knowing `appId` or `envId`:

```js
import { router } from '@forge/bridge';
// projectKey and issueKey come from useProductContext().extension (project.key, issue.key)
router.open({
  target: 'module',
  moduleKey: 'symmetry-reveal-page',
  projectKey,
  path: `/?issue=${encodeURIComponent(issueKey)}`,
});
```

- The issue panel's extension data includes `project.key`, `project.id`, `issue.key`, and `location`, so the panel has everything it needs.
- `router.getUrl(location)` returns a `URL` if we ever want a link `href`.
- `NavigationLocation` is marked Preview in the docs. Fallback: pass a relative URL string such as `/jira/software/projects/{KEY}/apps/{appId}/{envId}?issue=KEY`. That needs `appId` and `envId`, so use it only if the Preview form fails.

**Reading the parameter on the page.** Two documented options. Use the first, keep the second as a backup:
1. The project page's extension data (`useProductContext`) includes `location`, the full URL of the host page. Parse it with `new URL(location).searchParams.get('issue')`.
2. `view.createHistory()` is documented as available to UI Kit on the Jira project page. It returns `location.pathname`, `location.search`, and `listen(...)`. Use it if the page must react to URL changes.

Not verified: that the `path` query string reaches `location` or `history.location.search` unchanged on a live site. Task 4.8 checks this once with `forge tunnel`.

**Security note.** The docs warn that not every context value is tamper-proof, and the URL is user-editable. The `issue` parameter is only a lookup hint (as the Security bullet above says). Resolvers still take the caller from `req.context` and check PM or invited-player membership.

**Fallback list (build regardless).** When there is no `issue` parameter, or it cannot be read, the page lists the project's rounds the caller may see (PM or invited player), using `extension.project.key` from the project page context, and the user picks one. This also covers someone opening the project tab directly. The list applies the same server checks and returns no answers before `REVEALED`.

## Testing

- Anonymizer: no name, account ID, or role in the prompt payload. Labels shuffle. The mapping round-trips.
- Label validation rejects missing or extra labels.
- Worker idempotency and the `CLOSED`-only guard.
- Blindness: no comparison results are returned before `REVEALED`.
- Write-back: blocked for JUDGE, blocked without approval, permission check called, approver logged.
