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
    const accountId = context?.principal?.accountId; // never from payload; verify field name in docs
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
