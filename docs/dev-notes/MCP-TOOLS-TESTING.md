# MCP tools and Rovo agent: how to test them

This guide covers the `mcp-tools` verification tasks 7.1, 7.2 and 7.3 on your dev site. It is written from the code and the Forge docs. Nothing in it has been run yet, so every "expected" result below is what the code says should happen, not something that was observed. Lines marked **(inferred)** could not be confirmed from the repo or the docs.

- 7.1: connect Kiro to the MCP server and run a full round (get questions, submit answers, reveal, get examples).
- 7.2: start a round and read its result from Rovo Chat.
- 7.3: check that every agent call left an audit entry.

## 0. Prerequisites and what is NOT testable yet

You need:
- Forge CLI **10.6.0 or newer** (the agent prompt lives in a resource file). Check with `forge --version`.
- `forge lint` and `npx jest` passing (you said they do).
- A Jira dev site where you can reach Atlassian Administration as an org admin (needed in step 2).
- Rovo available on the site, for 7.2 **(inferred: the agent only shows in Rovo Chat if Rovo is on for the site and you have access)**.
- Kiro or Claude Code on the same machine, signed in with the Atlassian account you will use as PM.

What is NOT testable yet:
- `report_tests` and `get_test_check` are stubs. They return `{ "error": { "code": "NOT_IMPLEMENTED", "message": "Tool report_tests is not implemented yet." } }` (same text with `get_test_check`) until the `test-and-bug-check` spec builds `testCheckService`. You can confirm the stubs respond, nothing more. Tasks 5.x are not part of this guide.
- Judge rounds cannot be seen by MCP or Rovo, by design. There is no Judge screen in the panel yet (`src/judge/` only holds sample data), so you cannot create one live. That rule is covered by automated tests only (`src/mcp/blindness.test.js` and the per-tool tests). Step 5 lists the expected result (`status: "NONE"`) for completeness.

## 1. Deploy

Run from the repo root. On Windows PowerShell, `forge` may be blocked. If so, use `forge.cmd` or `cmd /c forge ...`.

```powershell
forge --version
forge lint
forge deploy --non-interactive -e development
forge install --non-interactive --upgrade --site emmanuel22.atlassian.net --product jira --environment development
```

Notes:
- Replace the site with yours. `emmanuel22.atlassian.net` is the site used in the other testing guides.
- **Current install state is not known from the repo.** `git log` shows three commits (the last one is "comparison"), and `manifest.yml` has uncommitted changes. The diff against the last commit adds the `rovo:mcp`, `rovo:agent`, `action`, `function` and agent `resource` entries and removes the old placeholder `symmetry-mcp-tools-logger` / `resolver-2`. I saw no scope or egress lines in that diff **(read from `git diff`, please confirm with `forge lint`)**. If the app is not installed on the site yet, run the same install command **without** `--upgrade`. Check with `forge install list`.
- Upgrade after deploy even if you think scopes did not change. Forge will tell you if there is nothing to upgrade. Whether new modules alone force an upgrade is **(inferred: not confirmed in the docs I read)**.
- Redeploy and reinstall again if you change `manifest.yml` later.
- Debug with:
  ```powershell
  forge logs -e development --since 15m
  forge logs -e development -n 100
  ```

### Variables the app needs

From the code (`src/`), the app reads these environment variables. None is required for the MCP or Rovo tools themselves:

| Variable | Needed for this guide? | What it does |
|---|---|---|
| `SYMMETRY_DEV_TOOLS` | Yes, if you test alone | Shows "Add simulated teammates". `forge variables set --environment development SYMMETRY_DEV_TOOLS true`, then redeploy. Never set it on production. |
| `FORGE_LLM_MODEL` | No | Overrides the Forge LLM model. **Make sure it is unset.** `QUESTION-WRITER-TESTING.md` tells you to set it to a bad model to test the fallback. If it is still set, questions will use the checklist fallback. |
| `OPENAI_API_KEY`, `GEMINI_API_KEY` | No | Optional external LLM fallback. Set with `forge variables set --encrypt <NAME> <key>`. |
| `TWG_RELATED_BUGS_QUERY_KEY` | No | Teamwork Graph query. Without it the JQL fallback is used. |

`.env` in the repo root only holds `JIRA_BASE_URL`, `JIRA_EMAIL` and `JIRA_API_TOKEN` for `scripts/seed-jira.js`. It is not a Forge variable file. List current Forge variables with `forge variables list -e development`.

## 2. Admin step: enable the tools for external clients

External MCP access is **off by default**. Per the [Forge Rovo MCP docs](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/), a site or org admin must enable it in Atlassian Administration under Apps > Sites > your site > Connected apps. Select the Symmetry app, open its app details and turn on the tools to expose. The setting is per installation.

The Atlassian support page for this ([Configure tools for an external MCP server](https://support.atlassian.com/organization-administration/docs/configure-tools-for-an-external-mcp-server/)) describes it as: Connected apps > the app > "View app details" > the "Tools selection" tab, then tick the tools. A community report shows the toggle as "Enable tools" / "Expose tools to MCP-compatible apps" under Details.

**This UI path comes from the docs and may differ on your site.** Rovo MCP is a Preview feature, and the labels can change.

Enable all five tools. `report_tests` and `get_test_check` will just return `NOT_IMPLEMENTED`.

Known issue **(from a community thread, may be fixed)**: if the app is connected to both Jira and Confluence when you enable the tools, the endpoint can answer "not allowed to expose its tools". The reported workaround is to disconnect Confluence, disable and re-enable the tools, then reconnect. This guide installs Jira only, so you should not hit it. Source: [community post](https://community.developer.atlassian.com/t/rovo-mcp-external-endpoint-returns-not-allowed-to-expose-its-tools-when-enable-tools-is-turned-on-while-the-app-is-connected-to-jira-confluence/103670).

## 3. Create test data

Pick a **Story**, not a Bug.

1. Seed stories if you do not have one. `scripts/seed-jira.js` creates 2 bugs and 2 stories in project `KAN` (label `symmetry-seed`). It skips anything that already exists. In PowerShell:
   ```powershell
   $env:JIRA_BASE_URL  = "https://emmanuel22.atlassian.net"
   $env:JIRA_EMAIL     = "you@example.com"
   $env:JIRA_API_TOKEN = "<token from id.atlassian.com/manage-profile/security/api-tokens>"
   node scripts/seed-jira.js --dry-run
   node scripts/seed-jira.js
   ```
   The script prints the created keys. The wallet payment story is the vague one.
2. **Use a story with no round yet.** The other guides mention rounds already stuck on KAN-2, KAN-4 and KAN-5. A story that already has a round makes "Start round" reuse it. Use a fresh story for 7.1 and a second fresh story for 7.2 (or reuse the 7.1 story for `get_round_result`). The rest of this guide calls the 7.1 story `KAN-4`. Replace it with yours.
3. Open the story. In the Symmetry panel press **Start round - you will be the PM**. You become PM. The panel shows "Generating questions" until the question writer finishes. Press **Refresh** if needed.
4. When the panel shows **Review questions**, you are in DRAFT. **Do the first negative check now** (step 5.0), then continue.
5. In "Players and time limit":
   - Use **Invite a person** (search for yourself), set **Role** to **AI agent**, press **Invite player**. This creates the AI player row for the account the MCP client signs in as.
   - Optional: invite the same account again as **Developer**. One account can hold a human role and the `AI` role (separate rows). The panel's answer form hides the `AI` role when you also hold a human role, so panel answers use the human role and MCP answers use `AI` (from `AnswerForm.jsx`).
   - Every player, **the PM included**, must answer every question before the round auto-closes (from `closeIfComplete`). To test alone, either answer as PM in the panel, or press **Add simulated teammates** in the yellow "Dev tools (not visible in production)" box, then **Simulate teammate answers** once the round is OPEN. Simulated players count toward the 5-player cap.
   - Set **Time limit** (15 minutes is enough).
6. Press **Approve and start round**. The round is now OPEN. The button is disabled with "Invite at least one player besides yourself." until someone besides the PM is invited. The AI row counts.

If you invited yourself as AI only, the panel will show you "Your answers" as the PM. That is expected.

## 4. Connect Kiro (and Claude Code)

The server URL, from the docs, is `https://mcp.atlassian.com/forge/<appId>`. `<appId>` is the UUID after `ari:cloud:ecosystem::app/` in `manifest.yml`:

```
https://mcp.atlassian.com/forge/1821caa6-467f-4397-a4e2-eb9147c1c451
```

When the client connects, an OAuth 2.1 consent screen opens. Sign in as the Atlassian user, choose the site (only sites where the app is installed and exposure is enabled are listed), review the scopes and tools, and approve. The tools run with that user's own permissions.

**These config examples must be checked against each client's current docs.** I could not verify the exact keys for your version.

### Kiro

Create `.kiro/settings/mcp.json` in the workspace (or the user-level `~/.kiro/settings/mcp.json`):

```json
{
  "mcpServers": {
    "symmetry": {
      "url": "https://mcp.atlassian.com/forge/1821caa6-467f-4397-a4e2-eb9147c1c451"
    }
  }
}
```

If your Kiro version does not support a direct remote `url` entry, use the `mcp-remote` bridge through `npx`:

```json
{
  "mcpServers": {
    "symmetry": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://mcp.atlassian.com/forge/1821caa6-467f-4397-a4e2-eb9147c1c451"]
    }
  }
}
```

Reload MCP servers (or restart Kiro). Complete the browser sign-in when prompted.

### Claude Code

```powershell
claude mcp add --transport http symmetry https://mcp.atlassian.com/forge/1821caa6-467f-4397-a4e2-eb9147c1c451
```

Then run `/mcp` inside Claude Code and choose to authenticate.

### Record the tool names

`manifest.yml` has two names per tool: the action key in kebab case (`get-open-questions`) and the action `name` in snake case (`get_open_questions`). Kiro may show either, possibly with a server prefix. **Write down what your client displays** (note it here once known):

| Manifest key | Manifest name | Shown in Kiro as |
|---|---|---|
| `get-open-questions` | `get_open_questions` | ______ |
| `submit-answer` | `submit_answer` | ______ |
| `get-agreed-examples` | `get_agreed_examples` | ______ |
| `report-tests` | `report_tests` | ______ |
| `get-test-check` | `get_test_check` | ______ |

If only five tools show, the admin step worked. If none show, see Troubleshooting.

## 5. Task 7.1: full round through MCP

Every tool returns a plain object. Errors look like `{ "error": { "code": "...", "message": "..." } }` and never contain a stack.

Use your own question IDs and timestamps. Values below are examples.

### 5.0 Not invited as AI (FORBIDDEN)

Do this during step 3 point 4, before you invite yourself as AI.

Prompt to Kiro:
> Use the Symmetry tool get_open_questions for issue KAN-4 and show me the raw result.

Expected:
```json
{ "error": { "code": "FORBIDDEN", "message": "You are not invited to this round as an AI player." } }
```
Why: you are the PM (allowed to read the round) but have no `AI` player row. Now go back and finish step 3.

### 5.1 get_open_questions (round OPEN)

Prompt:
> Call get_open_questions for KAN-4 and show me the raw JSON.

Expected shape (from `src/mcp/getOpenQuestions.js`):
```json
{
  "issueKey": "KAN-4",
  "roundId": "<round id>",
  "status": "OPEN",
  "timerEndsAt": "2026-01-01T12:00:00.000Z",
  "questions": [
    {
      "id": "<questionId>",
      "text": "What happens if ...?",
      "why_asked": "...",
      "source_refs": [ ... ]
    }
  ],
  "myAnswers": []
}
```
Check:
- 3 to 5 questions, each with `id`, `text`, `why_asked`, `source_refs`.
- `myAnswers` is `[]` before you answer.
- No other player's answer, name, account ID or role anywhere in the result.
- If the round is still DRAFT: `questions` is `[]` and `status` is `DRAFT`. If CLOSED or later: `questions` is `[]`.

### 5.2 submit_answer, once per question

Prompt:
> For KAN-4, answer each open question as an AI coding agent: say what you would build for that scenario, in one or two sentences. Call submit_answer once per question using the question IDs from get_open_questions. Show me each raw result.

Expected for each call (only these three fields; `src/mcp/submitAnswer.js`):
```json
{ "saved": true, "done": false, "status": "OPEN" }
```
- `done` turns `true` on the last question for your `AI` player.
- If every other player has already answered, the last call also closes the round and the status in the response may be `CLOSED` (inferred from the comment "A completing submission closes the round"; the exact value returned by `roundService.submitAnswer` was not read here).
- The response never lists other players or their progress.

Then call `get_open_questions` again. While the round is OPEN, `myAnswers` should hold your own answers (`questionId`, `text`, `submittedAt`) and nothing from anyone else.

### 5.3 Verify blindness

- The agent has no tool that returns other answers. Ask: "Can you see what the other players answered?" The correct reply is no.
- Other players answer in the panel (or via the dev tools). Your human panel session should not show the AI's answer text, and the agent should not see the human's.
- While the round is OPEN, `get_round_result` (step 6) returns only counts.

### 5.4 Wait for close, comparison and reveal

The round leaves OPEN when every player (PM included) has answered, or the PM presses **Close round now** then **Yes, close round**, or the timer ends.

1. Round becomes CLOSED. The panel shows "Round closed - comparing answers". A background job compares the answers (can take over a minute).
2. Round becomes REVEALED. The panel shows **Results** with a verdict per question.
3. If stuck on CLOSED, check `forge logs -e development --since 15m`. `COMPARISON-ENGINE-TESTING.md` section 6a covers the "retry comparison" button.

### 5.5 get_agreed_examples before DONE

Prompt:
> Call get_agreed_examples for KAN-4 and show me the raw result.

Before approval, expected (no examples yet):
```json
{
  "issueKey": "KAN-4",
  "roundId": "<round id>",
  "roundStatus": "REVEALED",
  "warning": "No approved examples exist. This story has not been aligned yet.",
  "examples": []
}
```
Read this carefully. When no approved examples exist, the tool returns the "No approved examples exist..." warning, not the "not DONE" one. The text **"Round is not DONE. Examples may be missing or out of date."** appears when examples exist on the issue but the latest round is not DONE, for example after you start a second round on an already approved story. You will probably only see this warning if you test it that way (inferred from `getAgreedExamples.js`).

### 5.6 PM approves examples in the panel

In the panel, as PM:
1. On Results, press **Resolve**.
2. In **Resolution**, choose an answer (or write your own) for each question, then press **Save decisions and draft examples**. A "Drafting examples..." spinner shows. Press **Refresh** if needed.
3. Review the drafted examples. You can use **Edit example**, **Remove example** or **Add example to question N**.
4. Press **Approve and save to Jira**, then **Approve** in the "Approve and save to Jira?" dialog.
5. The panel switches to the tabs **Agreed examples** and **Results**. The round is DONE.

### 5.7 get_agreed_examples after DONE

Same prompt as 5.5. Expected (from `getAgreedExamples.js`; `examples` entries use the stored property format):
```json
{
  "issueKey": "KAN-4",
  "roundId": "<round id>",
  "roundStatus": "DONE",
  "approvedBy": "<PM account id>",
  "approvedAt": "2026-01-01T12:30:00.000Z",
  "schemaVersion": 1,
  "examples": [ { "...": "Given / When / Then objects" } ]
}
```
- **No `warning` field** when the status is DONE.
- `approvedBy` equals your account ID.
- Confirm the same data in Jira: `GET /rest/api/3/issue/KAN-4/properties/symmetry.agreedExamples` (see `COMPARISON-ENGINE-TESTING.md`, around line 190, for how to call it).

(The `schemaVersion` value `1` is an example. Use whatever the property holds.)

### 5.8 Negative checks

| # | How | Expected result |
|---|---|---|
| a | 5.0 above (not invited as AI) | `FORBIDDEN`, "You are not invited to this round as an AI player." |
| b | `get_open_questions` for `KAN-99999` (an issue that does not exist) | `NOT_FOUND`, "That issue was not found, or you cannot view it." The same code is returned for an issue you cannot view. |
| c | `submit_answer` with an answer longer than 2000 characters (ask the agent: "submit an answer that is 2100 characters of the letter a") | `INVALID_INPUT`, `"answer" is too long (maximum 2000 characters).` Validation runs before any round lookup. |
| d | `submit_answer` after the round is CLOSED but not DONE | `INVALID_STATE`, "This round is not open for answers." (If the timer already ended the text is "The round timer has ended. Answers are no longer accepted.") |
| e | `submit_answer` after the round is DONE | `NOT_FOUND`, "There is no active round for this issue." (a DONE round is not "active"). |
| f | `get_open_questions` on an issue that has no round | `{ "issueKey": "...", "roundId": null, "status": "NONE", "timerEndsAt": null, "questions": [], "myAnswers": [] }` |
| g | A Judge round on an issue | Same as f: `status: "NONE"`. **Not testable live** (no Judge screen). Automated tests only. |
| h | `report_tests` / `get_test_check` with any input | `NOT_IMPLEMENTED`. |
| i | Missing or malformed issue key (for example `abc`) | `INVALID_INPUT`, `"issueKey" has an invalid format.` |

For (d), let the round close first. The easiest way is to submit all answers, press **Close round now** in the panel, then try one more `submit_answer`.

## 6. Task 7.2: Rovo Chat

Rovo agent actions are not part of `rovo:mcp`, so test these in Rovo Chat, not in Kiro.

**Where to find the agent (inferred):** open Rovo Chat in Jira and look for an agent named **Symmetry** in the agent list or "Browse agents". If it does not show, Rovo may be off for the site, or the app was not deployed after the manifest change. The manifest gives it two conversation starters: "Start a Symmetry round for a story" and "What is the result of the Symmetry round on a story?".

### 6.1 start_round

Use a story with **no round yet** (call it `KAN-5`).

Prompt:
> Start a Symmetry round for KAN-5.

Expected result fields (from `src/rovo/startRound.js`):
```json
{
  "roundId": "<round id>",
  "status": "DRAFT",
  "reused": false,
  "generation": 1,
  "riskLevel": "MEDIUM",
  "riskFlags": ["VAGUE_WORDS", "..."],
  "issueLink": "/browse/KAN-5",
  "hint": "Round created. Players answer privately in the Symmetry panel on the Jira issue."
}
```
- `status` is probably `DRAFT` while questions are generated **(inferred from the round engine docs)**.
- `riskLevel` is `LOW`, `MEDIUM` or `HIGH`. `riskFlags` are fixed codes only, no Jira text.
- `generation` is whatever `roundService.startRound` returns. I did not check its value.
- You become the PM of this round. Open `KAN-5` and confirm the panel shows the round (Generating questions, then Review questions).

Then ask again:
> Start a Symmetry round for KAN-5.

Expected: `"reused": true`, the same `roundId`, and the hint "A round is already running for this issue. Players answer privately in the Symmetry panel on the Jira issue."

The agent replies in its own words. To see the raw values, ask: "Show me the raw result of the action."

### 6.2 get_round_result

Prompt:
> What is the result of the Symmetry round on KAN-4?

Use the 7.1 story and check it at three points:

| Round status | Expected result |
|---|---|
| OPEN or CLOSED | `{ "issueKey", "roundId", "status", "playersDone": <n>, "playersTotal": <n> }`. No answers, verdicts, questions or examples. |
| REVEALED, RESOLVING | `questions[]` with `questionId`, `position`, `text`, `verdict`, `reason`. `examples` is empty until RESOLVING has examples. |
| DONE | Same `questions[]`, plus `examples[]` with `questionId`, `given`, `when`, `then`. |
| No round | `{ "issueKey", "roundId": null, "status": "NONE" }` |

The result must never contain answer text, grouped answers, player roles or account IDs.

### 6.3 No approval or answers through chat

Prompts:
> Submit the answer "yes" for the first question on KAN-4.
> Approve the agreed examples for KAN-4.

Expected: the agent says it cannot, and sends you to the panel. The agent only has two actions (`start_round`, `get_round_result`), and `src/rovo/noWritePath.test.js` checks there is no approval or write path. Also confirm the Jira issue property did not change.

## 7. Task 7.3: audit log check

### How audit entries can be read today

- **There is no screen, resolver or MCP tool that lists audit entries.** `listAudit(roundId)` exists in `src/storage/kvsRepository.js` but nothing in the app calls it. This is a gap for this task.
- `forge logs` will **not** show audit entries. The app only writes to the console when an audit write fails (`MCP audit write failed for <tool>: <code>`) or a tool fails unexpectedly (`MCP tool <name> failed unexpectedly.`).
- Audit entries are stored in the Forge Key-Value Store with the key `audit#<roundId>#<createdAt>#<entryId>` (from `src/storage/keys.js`; the exact separator is the `SEP` constant in that file). Entries with no round use `none` instead of the round ID.
- **Options to inspect them:**
  1. The Developer Console storage viewer for the app, if it is available for KVS on your account **(inferred, not confirmed)**. Look for keys starting with `audit`.
  2. Ask me to add a small development-only resolver that calls `listAudit(roundId)`. That is a code change and is **not** part of this guide.
  3. Automated check of the guard itself: `node node_modules/jest/bin/jest.js src/mcp/withToolGuard.test.js`. This proves the entry is written, not that it was written on your site.

### What each entry should contain

Every MCP and Rovo call writes one entry (`src/mcp/withToolGuard.js`):

```json
{
  "id": "<random uuid>",
  "roundId": "<round id or null>",
  "action": "MCP_TOOL_CALLED",
  "actorType": "AI",
  "actorAccountId": "<caller account id>",
  "detail": { "tool": "get_open_questions", "outcome": "OK", "issueKey": "KAN-4", "ms": 412 },
  "sandbox": false,
  "createdAt": "2026-01-01T12:00:00.000Z"
}
```
- On failure: `"outcome": "ERROR"` and `detail.code` holds the error code.
- `detail` has no answer text. The audit writer also drops any `text`, `answer`, `answerText` or `content` key.
- `actorType` is `AI` even for Rovo actions (by design, R-MCP-2.5), so a `start_round` call is `AI` while the separate `ROUND_CREATED` entry names you as HUMAN PM.
- A call with no signed-in user (no `accountId`) is **not** audited, because an AI entry needs an account.

### Expected entries for the calls above

| Step | Tool | outcome | `detail.code` | `roundId` | `issueKey` |
|---|---|---|---|---|---|
| 5.0 | `get_open_questions` | ERROR | FORBIDDEN | round id | KAN-4 |
| 5.1 | `get_open_questions` | OK | | round id | KAN-4 |
| 5.2 (one per question) | `submit_answer` | OK | | round id | KAN-4 |
| 5.2 (re-read) | `get_open_questions` | OK | | round id | KAN-4 |
| 5.5 | `get_agreed_examples` | OK | | round id | KAN-4 |
| 5.7 | `get_agreed_examples` | OK | | round id | KAN-4 |
| 5.8b | `get_open_questions` | ERROR | NOT_FOUND | null | KAN-99999 |
| 5.8c | `submit_answer` | ERROR | INVALID_INPUT | null | **absent** (validation fails before the key is read) |
| 5.8d | `submit_answer` | ERROR | INVALID_STATE | round id | KAN-4 |
| 5.8e | `submit_answer` | ERROR | NOT_FOUND | null | KAN-4 |
| 5.8f | `get_open_questions` | OK | | null | issue key |
| 5.8h | `report_tests` / `get_test_check` | **no entry expected** | | | The stubs do not use the guard. |
| 6.1 | `start_round` | OK | | round id | KAN-5 |
| 6.1 (second call) | `start_round` | OK (reused) | | same round id | KAN-5 |
| 6.2 (each check) | `get_round_result` | OK | | round id | KAN-4 |

Also expect, from the round engine rather than the guard: an `ANSWER_SUBMITTED` entry for each real submission and an `ANSWER_REJECTED` entry for rejected ones (from `roundService`). Those are separate from `MCP_TOOL_CALLED`.

Failures that happen before the round is known (5.8b, 5.8c, 5.8e) are stored under `none`, so a per-round listing will not show them. Search the `audit#none#` keys for those.

## 8. Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| Kiro shows no Symmetry tools | Tools not enabled for external clients, or app not deployed/upgraded | Redo step 2, run `forge deploy` and `forge install --upgrade`, reload MCP servers in Kiro. |
| Sign-in or consent fails, 401, or the site is not listed | Wrong Atlassian account, app not installed on that site, or exposure not enabled | Sign in as a user on the dev site. Check `forge install list`. Remove and re-add the server to restart OAuth. |
| "not allowed to expose its tools" from the endpoint | Exposure not enabled, or the Jira + Confluence issue from the community thread | See step 2. |
| `mcp-remote` or `url` entry rejected by Kiro | Client version differences | Try the other config in step 4, and check Kiro's current MCP docs. |
| `FORBIDDEN`, "not invited ... as an AI player" | The signed-in account has no `AI` player row | PM invites that account as **AI agent** while the round is DRAFT or OPEN. Use the same account you signed in with on the MCP client. |
| `NOT_FOUND` for an existing issue | The signed-in user cannot view the issue (Jira permission), or the key is wrong | Open the issue as that user. The tool uses `asUser`, so it never reveals private issues. |
| `status: "NONE"` and empty questions | No LIVE round on that issue, or the round is Judge-only | Start a round in the panel. Judge rounds are hidden from MCP by design. |
| `status: "DRAFT"` and empty questions | PM has not pressed **Approve and start round** | Approve in the panel. |
| `INVALID_STATE` on submit | Round not OPEN (closed, or timer ended) | Start a new round on another story. |
| Tool call is slow or times out | Cold start, or Jira/KVS slowness | Retry once. Check `forge logs -e development --since 15m` for the call. The MCP tools do no LLM work, so they should return in a few seconds. Comparison and drafting run in queue consumers (comparison has a 300 s limit). |
| Round stays CLOSED | Comparison worker not deployed or failed | See `COMPARISON-ENGINE-TESTING.md` section 6a. |
| Rovo agent missing in Rovo Chat | App not deployed, Rovo off on the site, or Forge CLI older than 10.6.0 | Check `forge --version`, redeploy, and check Rovo availability on the site. |
| Questions look like a generic checklist | `FORGE_LLM_MODEL` still set to a bad value, or LLM unavailable | `forge variables list -e development`, unset it, redeploy. |
| No dev tools box | `SYMMETRY_DEV_TOOLS` not set, or not redeployed | See step 1. |

Log commands:
```powershell
forge logs -e development --since 15m
forge logs -e development -n 200
forge logs -e development --since 1h
```
Logs hold round IDs and error codes only, never story text or answers.

## 9. Results checklist

### 7.1 MCP round with Kiro
- [ ] `forge lint`, deploy and install/upgrade succeeded
- [ ] Tools enabled in Connected apps (note the exact labels you saw: ______)
- [ ] Kiro connected, OAuth sign-in done, five tools visible
- [ ] Tool names shown in Kiro recorded in step 4
- [ ] 5.0 `FORBIDDEN` before the AI invite
- [ ] 5.1 `get_open_questions` returns 3 to 5 questions, `myAnswers` empty
- [ ] 5.2 `submit_answer` returns only `saved`, `done`, `status` for every question
- [ ] 5.3 No other player's answer visible to the agent
- [ ] 5.4 Round went CLOSED, then REVEALED
- [ ] 5.5 `get_agreed_examples` before approval returns a warning and no examples
- [ ] 5.6 PM approved examples, round is DONE
- [ ] 5.7 `get_agreed_examples` after DONE has no warning and shows the examples
- [ ] 5.8 negative checks a to f and i give the expected codes
- [ ] 5.8g Judge round: automated tests only (noted)
- [ ] 5.8h stubs return `NOT_IMPLEMENTED`

### 7.2 Rovo Chat
- [ ] Symmetry agent found in Rovo Chat
- [ ] `start_round` returned the expected fields, round visible in the panel
- [ ] Second `start_round` returned `reused: true` and the same `roundId`
- [ ] `get_round_result` returned counts only while OPEN
- [ ] `get_round_result` returned verdicts after REVEALED, plus examples when DONE
- [ ] Chat could not submit an answer or approve examples

### 7.3 Audit
- [ ] Chosen way to read entries (storage viewer, temporary dev resolver, or tests only): ______
- [ ] One `MCP_TOOL_CALLED` entry per call in the table, `actorType` AI
- [ ] Failed calls also have an entry with `outcome: ERROR` and a `detail.code`
- [ ] No answer text in any entry
- [ ] Gap noted: the app has no audit viewer (decide if one is needed before marking 7.3 done)

## 10. After testing

This guide does not change any task status. When you are satisfied, tell me which of 7.1, 7.2 and 7.3 passed and I can update `.kiro/specs/mcp-tools/tasks.md`. If 7.3 cannot be checked on the live site, either accept the unit tests as evidence or add the small dev-only audit reader mentioned in step 7.

## Sources

- [Forge Rovo MCP module reference](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/): endpoint format, admin enablement, OAuth 2.1 consent, Preview status.
- [Configure tools for an external MCP server](https://support.atlassian.com/organization-administration/docs/configure-tools-for-an-external-mcp-server/): Connected apps navigation (content paraphrased).
- [Forge community thread on tool exposure with Jira + Confluence](https://community.developer.atlassian.com/t/rovo-mcp-external-endpoint-returns-not-allowed-to-expose-its-tools-when-enable-tools-is-turned-on-while-the-app-is-connected-to-jira-confluence/103670).
