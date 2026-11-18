# Design: MCP Tools and Rovo Agent

## Overview

The MCP server and Rovo agent are thin adapters over the same service layer the issue panel uses. No business rule lives in an adapter. That is how agents get exact parity with humans on permissions, blindness, and audit.

## File layout

```
src/
  symmetry-mcp-tools.js        MCP tool handlers (replaces messageLogger)
  rovo-agent.js                Rovo action handlers
  mcp/
    withToolGuard.js           identity, input validation, Judge exclusion, audit, error mapping
    schemas.js                 input validators per tool
```

## Manifest shape (to verify against Forge docs and `forge lint`)

```yaml
modules:
  rovo:mcp:
    - key: symmetry-mcp-tools
      name: Symmetry MCP
      tools:
        - get-open-questions
        - submit-answer
        - get-agreed-examples
        - report-tests
        - get-test-check
  rovo:agent:
    - key: symmetry-agent
      name: Symmetry
      description: Starts alignment rounds and shows round results for Jira stories.
      prompt: resource:agent-prompt;prompts/agent.md   # or inline prompt text
      actions:
        - start-round
        - get-round-result
  action:
    - key: get-open-questions
      name: get_open_questions
      function: mcp-tools
      actionVerb: GET
      description: Use before coding a Jira story to fetch the blind-round questions you have been invited to answer.
      inputs:
        issueKey: { title: Issue key, type: string, required: true, description: Jira issue key such as SHOP-123 }
    # submit-answer (CREATE), get-agreed-examples (GET), report-tests (CREATE),
    # get-test-check (GET), start-round (CREATE), get-round-result (GET) follow the same shape.
  function:
    - key: mcp-tools
      handler: symmetry-mcp-tools.handler
    - key: rovo-actions
      handler: rovo-agent.handler
```

Notes:
- The current manifest uses the pattern `rovo:mcp.tools -> action key -> function`. This spec keeps that pattern.
- Action `inputs` types are limited (strings, numbers, booleans). So `report_tests` takes `tests` as a JSON string, and the handler parses and validates it. Confirm supported input types in the Forge docs.
- The tool names shown to agents come from the action `name`. Exact naming rules and the `prompt` resource format must be confirmed in the Forge docs, then run `forge lint`.
- One handler per adapter dispatches on the action key. Confirm how the handler receives the action key (payload vs context) in the docs. Otherwise use one function entry per action.

## Tool guard

```js
// src/mcp/withToolGuard.js (sketch)
// Why: one wrapper makes every MCP/Rovo call apply the same identity,
// validation, Judge exclusion, and audit rules. No tool can skip them.
export function withToolGuard(toolName, schema, fn) {
  return async (payload, context) => {
    const accountId = context?.accountId; // never from payload; field verified in "Verified Forge details"
    const started = Date.now();
    try {
      if (!accountId) throw new ToolError('FORBIDDEN', 'No user context');
      const input = schema.parse(payload);                 // types + 4,000 char limit
      await assertCanViewIssue(input.issueKey);            // asUser() GET issue
      const result = await fn({ accountId, input });
      await writeAudit({ actorType: 'AI', accountId, action: toolName, issueKey: input.issueKey, outcome: 'OK' });
      return result;
    } catch (err) {
      const safe = toSafeError(err);                       // no stack traces
      await writeAudit({ actorType: 'AI', accountId, action: toolName, outcome: safe.error.code, ms: Date.now() - started });
      return safe;
    }
  };
}
```

Round loading inside tools goes through `roundRepo.findActiveLiveRound(issueKey)`. It filters `mode = 'LIVE'`, so Judge rounds are invisible.

## Tool to service mapping

| Tool | Service call | Blindness |
|---|---|---|
| `get_open_questions` | `roundService.getRoundState` + AI-role check | own answers only |
| `submit_answer` | `roundService.submitAnswer({ role: 'AI' })` | returns counts only |
| `get_agreed_examples` | `asUser` GET issue property + latest round status | no answers at all |
| `report_tests` | `testCheckService.createReport` + enqueue `test-match` | n/a |
| `get_test_check` | `testCheckService.getResult` | n/a |
| `start_round` | `roundService.startRound` | n/a |
| `get_round_result` | `roundService.getRoundState` via `redactRoundForViewer` | verdicts only after reveal |

## AI player identity

The external agent authenticates as a real Atlassian user (the person who connected the MCP client). For that agent to play, the PM invites that account with role `AI`. One account can hold both a human role and an `AI` role, as two player rows keyed `(round_id, account_id, role)`. Panel submissions use the human role. `submit_answer` always uses the `AI` role.

Open decision for review: should a person's AI agent be allowed to play in a round where that same person also plays? The default above allows it, because it shows "your agent's reading vs yours".

## `get_agreed_examples` response

```json
{
  "issueKey": "SHOP-123",
  "roundId": "r_123",
  "roundStatus": "RESOLVING",
  "warning": "Round is not DONE. Examples may be missing or out of date.",
  "approvedBy": "<accountId>",
  "approvedAt": "2026-11-12T10:00:00Z",
  "examples": [ { "id": "e1", "given": "...", "when": "...", "then": "..." } ]
}
```

## Rovo agent prompt (summary)

The agent explains Symmetry in one sentence. It asks for an issue key if one is missing, calls `start_round` or `get_round_result`, and sends users to the issue panel for answering and approval. It never invents verdicts and only reports what the action returns.

## Testing

- Guard: account ID from payload is ignored; missing context gives `FORBIDDEN`; audit written on success and failure.
- Blindness: `get_open_questions`, `submit_answer`, and `get_round_result` never contain foreign answer text before reveal.
- Judge rounds are not found by any tool.
- `get_agreed_examples` warning appears for every status except `DONE`.
- Input limits: 4,000 characters, 50 tests, malformed `tests` JSON gives `INVALID_INPUT`.
- Manual: connect Kiro to the MCP server on the dev site, answer a round as role `AI`, then fetch the examples.

## Verified Forge details

Checked against the Forge docs (rovo:mcp, action, rovo:agent module pages, and the Forge resolver reference). Task 1.1.

**`rovo:mcp`** ([docs](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/))
- Status: Preview. At most one `rovo:mcp` module per app.
- Fields: `key` (`^[a-zA-Z0-9_-]+$`), `name` (max 30 chars), `tools` (list of **action keys**, each under 64 chars, max 50).
- **No `description` property.** `forge lint` rejects it ("rovo:mcp should NOT have additional property 'description'"). Only `key`, `name`, `tools` are allowed.
- Tools are references by action key, not inline definitions. This matches the existing manifest layout.
- External MCP clients (Kiro, Claude Code) connect at `https://mcp.atlassian.com/forge/<appId>` (UUID after `ari:cloud:ecosystem::app/`) using OAuth 2.1. A site admin must first enable the app's tools under Atlassian Administration > Connected apps. Calls run with the invoking user's own permissions. Add this to the task 7.1 setup steps.

**`action`** ([docs](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/))
- Required: `key`, `name`, `function`, `actionVerb`, `description`, `inputs`.
- `actionVerb` is one of `GET`, `CREATE`, `UPDATE`, `DELETE`, `TRIGGER`. Use `GET` for `get_open_questions`, `get_agreed_examples`, `get_test_check`; `CREATE` for `submit_answer` and `report_tests`. Automation-triggered agents skip non-GET verbs.
- Each input needs `title`, `type`, `required`. `description` is listed as required in the inputs table (optional in the structure tree), so always set it.
- **Input types: `string`, `integer`, `number`, `boolean` only.** There is no array or object type. `report_tests` must take `tests` as a JSON **string** and parse and validate it server side (matches R-MCP-6.1).
- **String values in an action are limited to 255 characters** (lint: `must NOT have more than 255 characters`, MANIFEST_INVALID_RULE). The docs do not say so; found via `forge lint` in task 2.3. Keep every action `description` at or under 250 characters. An over-long description also makes lint report a misleading "action required properties are ..." error on the same action.
- The action `description` is what the agent reads to decide when to call it, so write it for the agent.
- Handler signature: `(payload, context)`. `payload` holds the declared inputs. In issue or page views it also has `payload.context` with `jira.issueKey` etc. Return a string or JSON object.
- Size limit: 5 MB of data per action.
- Not confirmed in docs: how the platform derives the tool name that MCP clients display (from action `key` or `name`). Docs examples use kebab-case keys. Use kebab-case keys (e.g. `get-open-questions`) and set `name` to the snake_case tool name. Check what Kiro displays during task 7.1.

**Caller identity (R-MCP-2.1)**
- Inputs are extracted by the LLM and can be hallucinated. The docs say never use them for authorization and to read the account ID from the **context**.
- Field: **`context.accountId`** (second handler argument). The resolver reference `Context` type lists `accountId?: string` and `accountType`. The earlier design draft used `context.principal.accountId`; that is not documented for actions and has been replaced.
- `accountId` is optional in the type, so `withToolGuard` must return `FORBIDDEN` when it is missing.
- The docs warn that not every context value is guaranteed tamper-proof for authorization. Every Jira read is still checked by `asUser()`, so authorization does not rest on this value alone.
- `payload.context.jira.issueKey` is only present when the call comes from an issue view. For MCP clients, `issueKey` must be a declared required input and be validated.

**`rovo:agent`** ([docs](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/))
- Required: `key`, `name` (max 30 chars), `prompt`. Optional: `description`, `icon`, `conversationStarters` (string list), `actions` (list of action keys), `skills`, `followUpPrompt`.
- `prompt` is an inline string or `resource:<resourceKey>;<relative path>` (Forge CLI 10.6.0 or above). Inline is fine for a short prompt.
- `actions` lists action keys the agent may call. The agent's two actions (`start-round`, `get-round-result`) each need their own `action` module and `function` entry, separate from the five MCP actions.
- Agent actions use the same `(payload, context)` signature and `context.accountId`.

**Impact on later tasks**
- 2.2: declare `report_tests.tests` as `type: string`. Use only `string`, `integer`, `number`, `boolean`.
- 3.1: read the caller from `context.accountId`.
- 6.1: add `rovo:agent` with inline `prompt`, `conversationStarters`, and `actions: [start-round, get-round-result]`, then run `forge lint`.
- 7.1: an admin must enable the tools in Connected apps before Kiro can connect.
