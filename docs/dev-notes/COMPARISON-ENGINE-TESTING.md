# Comparison engine: how to test it

This guide covers what the comparison engine does today and how to check it on your Jira site. It runs from a closed round to saved agreed examples.

## 1. Which Forge commands to use

The manifest gained the `write:jira-work` scope, two queue consumers (`answer-comparison`, `example-drafting`) and a project page module. A plain deploy is not enough. You must deploy, then upgrade the install.

On Windows, do not run `forge` in PowerShell. Use Command Prompt, or put `cmd /c` in front of each command. Run them from the repo root.

```
:: 1. Check the manifest
cmd /c forge lint

:: 2. Deploy the new code
cmd /c forge deploy --non-interactive -e development

:: 3. Upgrade the install so the site accepts the new scope and consumers
cmd /c forge install --non-interactive --upgrade --site emmanuel22.atlassian.net --product jira --environment development

:: 4. Confirm the install is on the latest major version
cmd /c forge install list

:: 5. Read logs when something looks wrong
cmd /c forge logs -e development --since 30m
```

Notes:
- `forge lint` is expected to report a `MAJOR_VERSION_RULE` approval notice. The reason is the `write:jira-work` scope plus the new consumers and modules. It is a notice, not an error.
- If `forge deploy` stops on that approval, run it again with `--approve MAJOR_VERSION_RULE`:
  ```
  cmd /c forge deploy --non-interactive -e development --approve MAJOR_VERSION_RULE
  ```
- Step 3 is required for the new scope. Without it the "Approve and save to Jira" step cannot write the issue property, and the new consumers are not active.
- If you also use the Confluence product, run the same install command with `--product confluence`. The manifest declares `read:page:confluence` for linked pages, so Jira alone is the normal case.
- In `forge install list`, the install should be on the latest major version. It must not show "Outdated app". If it does, repeat step 3.
- The dev tools need `SYMMETRY_DEV_TOOLS=true` on the development environment. Set it with `cmd /c forge variables set --environment development SYMMETRY_DEV_TOOLS true`, then deploy. Never set it on production.
- Restart `forge tunnel` after any `manifest.yml` change.

## 2. What the comparison engine does today

Built and testable on the site:
- **Comparison worker.** When a round is CLOSED, the `answer-comparison` consumer groups the answers per question with the AI judge. It then moves the round to REVEALED.
  - Answers are anonymized (labels A to E) before they reach the model.
  - A question with fewer than two answers is recorded as Unclear with the reason "Not enough answers to compare". No AI call is made.
  - If the AI fails twice, the question is recorded as Unclear with the reason "Automatic comparison unavailable".
  - Re-running a job skips questions that already have a result.
- **Reveal and overrides.** The "Results" view shows counts per verdict, the answers grouped by outcome, and the author role. Any invited player can press "Actually the same" on a Different or Unclear question. Only the PM gets the "Override" select. An overridden verdict shows "AI said ..." and who overrode it.
- **Full-page view.** A `jira:projectPage` module titled "Symmetry" shows the same screens at full width. It reads `?issue=KEY` from the URL. Without a key it lists your rounds. The issue panel has an "Open full view" button that opens it.
- **Resolution and drafting.** The PM presses "Resolve", picks the agreed answer per question (or writes their own), and presses "Save decisions and draft examples". The `example-drafting` consumer drafts Given / When / Then examples. If the AI fails, it uses a template and the screen says so. The PM can edit, remove and add examples.
- **Approval and write-back.** "Approve and save to Jira" opens a confirmation. "Approve" writes the issue property `symmetry.agreedExamples` and moves the round to DONE. The approver's account ID is stored in the property and in the audit log. No code path edits the issue description.
- **Agreed examples table.** A read-only table (Question, Given, When, Then) reads the issue property with `asUser()`.
- **Judge Mode sandbox rules (in the code, not reachable from the UI yet).**
  - Comparison and drafting work on JUDGE rounds as sandbox records.
  - Approval on a JUDGE round writes nothing to Jira. The round is marked `SKIPPED_SANDBOX`.
  - The agreed examples view reads sandbox examples from app storage and shows "Sandbox, nothing is written to Jira".
  - The round list on the full page only lists LIVE rounds.

Not built yet (the tasks in these specs are all unchecked):
- **MCP tools.** `manifest.yml` still has only the placeholder "Log a message" action (`symmetry-mcp-tools.js`). `get_open_questions`, `submit_answer`, `get_agreed_examples`, `report_tests` and `get_test_check` do not exist. Spec: `mcp-tools`.
- **Rovo agent.** There is no `rovo:agent` module in the manifest. Spec: `mcp-tools`.
- **Test Check and Bug Check.** There are no services, screens or triggers for them. Spec: `test-and-bug-check`.
- **Judge Mode entry screen.** `src/judge/` only holds `sampleContext.js`. There is no "try Judge Mode" button and no judge resolvers. Spec: `judge-mode`.

## 3. End-to-end test on a story

Use a **story**, for example KAN-4 or KAN-5. Do not use a Bug such as KAN-2. Story Check asks about intended behaviour, so it makes little sense on a bug.

You test alone, so do not invite yourself. Use the dev tools to add simulated teammates.

### Step 1: Start the round

1. Open the story and find the Symmetry panel.
2. Press "Start round - you will be the PM".
3. You should see "Generating questions" with a spinner and a Refresh button. It usually takes under a minute. The panel also refreshes itself.

### Step 2: Review the questions and add teammates

When the questions are ready, the panel shows "Review questions" with 3 to 5 questions. Each has a lozenge ("AI" or "Checklist").

1. In the yellow box "Dev tools (not visible in production)", press "Add simulated teammates". This button shows no count. Check the list under "Players and time limit" instead. It should now show DEV and QA with "(simulated)". Pressing the button again adds none.
2. In that list you should also see the PM role marked "(you)".
3. Pick a time limit if you want. The options are 15 minutes, 1 hour and 24 hours. The default is 24 hours.
4. Press "Approve and start round". If it is disabled, the box "Before you can approve" tells you why. For example "Invite at least one player besides yourself." means the teammates were not added yet.

### Step 3: Answer as the PM

1. The panel now shows "Your answers" with a text box per question. You are the PM, so there is no role chooser.
2. Write an answer for each question and press "Submit answers". Each question shows a "Saved" lozenge.
3. If the teammates have not answered yet, you now see "Waiting for the others" with a count such as "1 of 3 players done".

### Step 4: Simulate the teammates

1. In the Dev tools box press "Simulate teammate answers". You should see a "N written" lozenge and "0 player(s) still to finish".
2. The simulated DEV, QA and AI answers use fixed templates. DEV answers literally, QA blocks, AI applies partially. They are written so the answers differ.
3. When the last answer is saved, the round closes by itself. The panel shows "Round closed - comparing answers" with a spinner. It refreshes by itself. If auto-refresh stops it shows "Auto-refresh paused. Press Refresh to check again."
4. The comparison takes seconds to about a minute. Then the panel changes to the reveal.

To test the "not enough answers" case, press "Close round now" and then "Yes, close round" while some players have not answered.

### Step 5: Reveal and overrides

You should see "Results" with:
- A row of lozenges such as "2 Agreed", "1 Different", "1 Unclear".
- For each question: its text, a verdict lozenge (Agreed, Different or Unclear), and a one-line reason.
- Answer groups as cards titled "Outcome 1: ...", "Outcome 2: ...". Each answer shows the author and a role tag. Simulated players show as "DEV (simulated)". You show as "(you)".
- On Different and Unclear questions, a button "Actually the same".
- As PM, a select with the placeholder "Override" on every question.
- A "Resolve" button at the bottom (PM only, while the round is Revealed) and an "Open full view" button.

Try an override:
1. Press "Actually the same" on a Different question. The verdict becomes Agreed and the row shows "AI said Different" and "Overridden by" with your name.
2. Use the "Override" select to change a verdict back.

### Step 6: Full view

1. Press "Open full view". A page for the "Symmetry" project page module opens with the heading "Symmetry: KAN-4" and the same reveal content.
2. Press "All my rounds". You should see "Symmetry rounds" with a button per issue key and a lozenge (Preparing, Answering, Comparing, Revealed or Resolving). Press a key to open it again.
3. If you have no round, the page shows "No rounds to show".
4. The list leaves out finished (DONE) rounds. To see a finished round's examples on the full page, open the page with `?issue=KEY` in the address.

I could not confirm from the code where Jira shows the project page link (for example the project sidebar). Open it from "Open full view" if you cannot find it.

### Step 7: Resolve and draft

1. Press "Resolve". The panel now has two tabs, "Resolution" and "Results".
2. In "Resolution", pick one answer per question, or choose "Write my own" and type the agreed behaviour.
3. Press "Save decisions and draft examples". You should see "Drafting examples..." with a Refresh button. Drafting usually takes seconds.
4. When ready, an "Examples" list appears per question. Each example has a lozenge (AI, Template or PM) and three lines: "Given ...", "When ...", "Then ...".
5. If the lozenge says "Template", a yellow box "AI drafting was unavailable" tells you to review the examples.
6. Try the editor: "Edit example" then "Save example", "Remove example", and "Add example to question N". An edited example turns into a "PM" example.
7. Saving the decisions again drafts new examples and replaces the current ones, including your edits. The screen warns about this.

### Step 8: Approve and save to Jira

1. Press "Approve and save to Jira". If there are no examples, the button is disabled and says "Add at least one example before you can approve."
2. A modal "Approve and save to Jira?" shows a count such as "3 examples across 2 questions". Press "Approve".
3. On success, the modal closes and the panel reloads.

### Step 9: After DONE

The issue panel does not treat a DONE round as an active round. After approval you should see the Start screen, with the agreed examples above it:
- A heading "Agreed examples".
- "Approved by" with your name and a date in UTC.
- A table with the columns Question, Given, When, Then.
- The note "Read-only: approved examples are stored on this issue for people and AI agents."
- If an earlier round was approved before, the note "These examples replace the ones from an earlier round."
- Below the table, the risk summary and the "Start round - you will be the PM" button.

The "Open full view" button only shows while the round is Revealed or Resolving, so it is gone after DONE. The full page still shows the examples when you open it with `?issue=KEY`. If the issue has no saved examples, it shows "No active round".

## 4. Check the issue property in the browser

Open this URL while logged in to Jira, with your story key in place of `<KEY>`:

```
https://emmanuel22.atlassian.net/rest/api/3/issue/<KEY>/properties/symmetry.agreedExamples
```

You should see JSON like this:

```json
{
  "key": "symmetry.agreedExamples",
  "value": {
    "schemaVersion": 1,
    "roundId": "<round id>",
    "status": "DONE",
    "approvedBy": "<your account id>",
    "approvedAt": "2025-01-01T10:00:00.000Z",
    "supersedes": null,
    "examples": [
      {
        "id": "<round id>:<question id>:1",
        "questionId": "<question id>",
        "given": "...",
        "when": "...",
        "then": "..."
      }
    ]
  }
}
```

What to check:
- `schemaVersion` is `1` and `status` is `"DONE"`.
- `approvedBy` is your account ID. `approvedAt` is an ISO time.
- Each example has `id`, `questionId`, `given`, `when` and `then`. The text matches the table in the panel.
- `supersedes` is `null` for the first approved round on the issue.

A 404 means no property has been written on that issue. The reader in the code treats a 404 as "no agreed examples". Either nothing was approved yet, or the approval failed. Jira may also answer 404 when the issue key is wrong or you cannot see the issue. That Jira behaviour is not shown in this repo.

Second round:
1. On the same issue, press "Start round - you will be the PM" again and run a full round to DONE.
2. Reload the property URL. `roundId` is now the new round, and `supersedes` holds the previous round's ID.
3. The panel shows "These examples replace the ones from an earlier round."

Also confirm the description is unchanged. Open the story and compare the description with what it said before. The only write to Jira is this property.

## 5. What to look for in forge logs

Run:

```
cmd /c forge logs -e development --since 30m
```

Good lines, one set per worker. `<id>` is the round ID.

Question generation:
```
[ai] success {"taskName":"questionWriter","templateId":"...","templateVersion":...,"provider":"forge-llm","outcome":"success","attempt":1,"latencyMs":...}
question-generation round <id>: saved 5 AI questions (generation 1, grounding dropped 0)
```

Answer comparison (one `[ai]` line per question that had two or more answers):
```
[ai] success {"taskName":"answerComparison",...,"outcome":"success","attempt":1,...}
answer-comparison round <id>: compared 4, skipped 0 of 4 questions
```
- "compared N" is the number of questions done in this run. "skipped M" is the number that already had a result.
- A retried job after a full run shows "compared 0, skipped 4 of 4 questions".
- "X of Q questions have a result, round stays CLOSED" means a question did not finish. The queue retries it.
- A job for a round that is not CLOSED exits without a log line.

Example drafting:
```
[ai] success {"taskName":"exampleDrafter",...}
example-drafting round <id>: generation 1, 3 examples (AI)
```
- `(TEMPLATE)` at the end means the AI failed and the template was used.
- "stale job" and "superseded, result dropped" mean the PM saved newer decisions. That is normal.

AI gateway lines:
- `[ai] success` has `provider`, `outcome`, `attempt` (1 or 2) and `latencyMs`.
- `[ai] retrying` means the first answer was invalid. The gateway retries once.
- `[ai] provider-unavailable` has a short `reason`.
- `[ai] fallback` means the AI gave up. `reason` is `all-providers-unavailable`, `all-providers-unavailable-on-retry` or `invalid-after-retry`.

Write-back errors, only when something fails:
- `jiraWriter: permission check failed (status N)`
- `jiraWriter: property write failed (status N)`
- `Could not enqueue answer-comparison for round <id>: ...`
- `Could not enqueue example-drafting for round <id>: ...`

Privacy: log lines hold round IDs, counts, provider names, template IDs and status codes. The `[ai]` logger only passes an allowlist of short fields. Story text, questions, answers, verdict reasons and examples must never appear. If you see customer text in a log line, treat it as a bug.

## 6. Troubleshooting

### a) "Round closed - comparing answers" never ends

Cause: the round closed before the new comparison worker was deployed, or the install was not upgraded. The old stub consumer dropped the job, so the round stays CLOSED. This applies to the rounds already stuck on KAN-2, KAN-4 and KAN-5.

Fix:
1. Deploy and upgrade the install (section 1).
2. Open the stuck issue as the PM.
3. Wait until the round has been closed for over a minute. The PM then sees the "Retry comparison" button next to "Refresh". Other users do not see it. If the panel cannot read the close time, it shows the button right away.
4. Press "Retry comparison". You should see "Comparison restarted. Refresh in a moment."
5. Press "Refresh". The reveal should appear.
6. In the logs, look for a line starting with `answer-comparison round <id>`. If it is missing, the consumer did not run. Check that the install is not "Outdated app".

Notes:
- There is a 30 second cooldown per round. A second press inside that time shows "The comparison was restarted a moment ago. Please wait a little."
- The button only works on a CLOSED round. The server answers any other status with "Only a closed round can retry the comparison."
- KAN-2 is a bug. You can recover it this way, but test the full flow on a story.

### b) "Approve and save to Jira" fails

Typical messages:
- "You need permission to edit this issue to approve examples." The PM lacks the Edit issues permission on that issue.
- "Could not save the agreed examples to Jira. Please try again." The write failed. A likely cause is that the `write:jira-work` scope is not active, so the install needs the upgrade in section 1. Check the logs for `jiraWriter: property write failed (status ...)`.

What happens: the modal stays open, shows the message, and its button becomes "Try again". The round stays RESOLVING. If you reload, a yellow box says "The last save to Jira failed". After you fix the cause, press "Try again". Your examples are unchanged.

### c) Drafting looks stuck

- Press Refresh next to "Drafting examples...". While drafting is queued, edit buttons are hidden and approval is blocked.
- If the logs have no `example-drafting round` line, the consumer did not run. Check the deploy and upgrade.
- If you see "Drafting could not start", the job could not be queued. Your decisions are saved. Press "Try again". It queues the job again.

### d) The panel shows the Start screen after approval

This is expected. A DONE round is not shown as an active round on the issue panel. The agreed examples appear above the Start button. The property URL in section 4 is the proof the write worked.

### e) Reason "Automatic comparison unavailable"

The AI failed twice for that question. The reveal shows the verdict Unclear and the text "The AI judge could not decide, so this question is marked for a human to review." Check the logs for `[ai] fallback` and its `reason`. The PM can set the verdict by hand with "Override".

### f) Reason "Not enough answers to compare"

Fewer than two players answered that question, so the AI was not called. The verdict is Unclear. This happens when the round is closed early. Run the round again with all players answering.

### g) Other quick checks

- No Dev tools box: `SYMMETRY_DEV_TOOLS` is not `true` on development, or the app was not deployed after setting it. The box also only shows while the round is DRAFT or OPEN, and the server decides who sees it (the PM of a LIVE round).
- "Invite at least one player besides yourself." Press "Add simulated teammates".
- "You are not part of this round." You are neither the PM nor an invited player. Simulated players never match a real account.
- "Open full view" is missing: the round is not Revealed or Resolving, or the panel could not read the project and issue keys.

## 7. Automated tests

Run them from the repo root. In Command Prompt:

```
npx jest
```

Or, with Node directly:

```
node node_modules/jest/bin/jest.js
```

Run only the key suites for privacy and write-back:

```
node node_modules/jest/bin/jest.js src/services/comparisonBlindness.test.js src/resolvers/revealBlindness.test.js src/services/privacy.test.js src/services/authMatrix.test.js src/resolvers/projectPageAccess.test.js src/services/jiraWriter.test.js src/services/jiraWriterOnlyWriter.test.js src/services/noDescriptionEdits.test.js src/services/approveExamples.test.js src/services/approveExamples.e2e.test.js
```

What they cover (from the file names and the code they test):
- `comparisonBlindness.test.js`, `revealBlindness.test.js`, `privacy.test.js`: answers and comparison data stay hidden before REVEALED.
- `authMatrix.test.js`, `pmOnly.test.js`, `projectPageAccess.test.js`: outsiders and non-PM users are refused, and the full page grants nothing from a payload issue key or round ID.
- `overrideVerdict.test.js`: who may override and when.
- `jiraWriter.test.js`: the JUDGE block, the Edit permission check, and the property write.
- `jiraWriterOnlyWriter.test.js`: no other file under `src/` sends a non-GET request to Jira.
- `noDescriptionEdits.test.js`: no code path edits the issue description.
- `approveExamples.test.js`, `approveExamples.e2e.test.js`: PM only, approver recorded, failure keeps the round RESOLVING.
- `answerComparisonConsumer.test.js`, `answerComparisonConsumer.e2e.test.js`, `exampleDraftingConsumer.test.js`: idempotency, fallbacks and the worker transitions.
- `retryComparison.test.js` (in `src/services/` and `src/resolvers/`): the PM-only retry and its cooldown.

Lint:

```
node node_modules/eslint/bin/eslint.js src --ext .js,.jsx
```

## Known gaps and cautions

- Only the PM can approve. There is no co-approval.
- The Judge Mode sandbox rules are covered by tests only, because there is no Judge Mode entry screen yet.
- This guide was written from the code. The Forge CLI behaviour (the `MAJOR_VERSION_RULE` notice, `--approve`, "Outdated app") comes from your instructions, not from this repo.
