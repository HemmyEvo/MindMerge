# Question Writer: E2E review and next steps

## 1. Your logs: task 5.1 passed

| Time (UTC) | What happened |
|---|---|
| 10:44:25 | `questionWriter` succeeded with `forge-llm` on the first attempt (about 7.8 s) |
| 10:44:26 | Worker saved 5 AI questions, generation 1, none dropped by the grounding check |
| 10:45:51 | You clicked Regenerate: `forge-llm` succeeded again (about 8.5 s) |
| 10:45:51 | Worker saved 5 AI questions, generation 2, none dropped |

The logs show no errors, and they contain only ids and counts, with no story text. Your screenshot shows the round got past approval (it reached the answer form and later closed), so the round went `DRAFT -> OPEN`. Task 5.1 is marked complete.

## 2. Can you approve 5.2 now?

No, not yet. 5.2 must show the checklist fallback. Your logs only show `[ai] success` from `forge-llm`, so the fallback path hasn't run on the dev site yet.

How to test it. Run these in Command Prompt, from the app root:

```
forge variables list -e development
```

If `OPENAI_API_KEY` or `GEMINI_API_KEY` is listed, the app will try those providers next, and you won't reach the checklist. Unset them for this test, or tell me so we can plan around it.

1. Make the Forge LLM call fail by pointing it at a model that does not exist:
   ```
   forge variables set -e development FORGE_LLM_MODEL not-a-real-model
   forge deploy --non-interactive -e development
   ```
   Variables only take effect after a deploy.
2. Start a new round on a story with no round yet, wait about 20 seconds, then click **Refresh**.
3. Expected result:
   - 4 or 5 questions with a grey **Checklist** lozenge
   - a yellow banner: "AI question generation was unavailable"
   - in the logs: `[ai] fallback ... "reason":"all-providers-unavailable"` and `saved N CHECKLIST questions`
4. Put it back afterwards:
   ```
   forge variables unset -e development FORGE_LLM_MODEL
   forge deploy --non-interactive -e development
   ```

Paste the logs from step 3 and I'll mark 5.2 complete.

## 3. Are you using it the right way?

Mostly yes. Three things to know: one is a real bug, and two are about how you used it.

### 3.1 "Could not save your answers: A round id is required" is a bug, not your mistake

`src/frontend/views/AnswerForm.jsx` calls `invoke('submitAnswer', { questionId, text })` without `roundId`. The resolver passes `input.roundId` to `roundService.submitAnswer`, which rejects the call. So nobody can save answers at the moment, which is why the panel shows "0 of 4 players done". The fix is one line: add `roundId: state.round.id` to the payload, plus a test. This code comes from the round-engine spec, not from this task list. Say "fix it" and I'll do it.

### 3.2 You ran Story Check on a Bug (KAN-2)

Story Check is for the story before it's built. Here that's **KAN-4** ("As a shopper, I can pay with ..."), not the bug KAN-2 that links to it. On a bug, the questions are about the bug report rather than the intended behavior. Comparing a bug against the agreed examples is a separate feature, **Bug Check**, which isn't built yet. For testing, start rounds on KAN-4 or another story.

### 3.3 "PM - You" and "DEV - You": you invited yourself

You invited yourself as DEV, so you hold two roles and the answer form asks which role you're answering as. That works, but for testing alone it's simpler to:

1. not invite yourself
2. use **Dev tools -> Add simulated teammates** to get DEV, QA and AI players
3. answer as PM, then click **Simulate teammate answers**

### 3.4 "Round closed - comparing answers" (update: the comparison worker now exists)

The round closed, either because the timer ran out or because it was closed early. Closing a round queues the answer comparison. This section used to say the consumer was a stub and the screen would spin forever. That is out of date: the real worker is `src/workers/answerComparisonConsumer.js`, and the reveal screen is built.

If a round still sits on this screen, it was most likely closed before the worker was deployed, or the install was not upgraded. Deploy, upgrade the install, then use the PM's "Retry comparison" button. See `COMPARISON-ENGINE-TESTING.md` (section 6a) for the steps.

## 4. Is this how the UI will look? Can it be a separate tab?

What you see is the **Jira issue panel** (`jira:issuePanel`). It's the only UI module in `manifest.yml` today. It sits in the issue body under the description and linked work items, and you can collapse it or remove it from the issue. This matches the product plan: Symmetry lives on the story, so the team sees it where they already work.

Yes, it can be somewhere else. Forge has other Jira UI Kit modules:

| Module | Where it shows | Good for |
|---|---|---|
| `jira:issuePanel` (current) | Inline in the issue body | Quick rounds on the story itself |
| `jira:issueActivity` | A **tab** in the issue's Activity section, next to Comments and History | A tab feel without leaving the issue |
| `jira:issueContext` | A collapsible panel in the right-hand details sidebar | A compact status summary ("round OPEN, 2 of 4 done") |
| `jira:projectPage` / `jira:globalPage` | A full page in the project sidebar or Apps menu | A roomy reveal or comparison view, or a list of all rounds |

My recommendation is to keep the issue panel as the main screen, because the rounds belong to one story. If the reveal comparison feels cramped later, add a `jira:projectPage` for the side-by-side view and link to it from the panel. Both are UI Kit, so no Custom UI is needed. Changing modules alters the manifest and needs a redeploy and install upgrade, so it should be a deliberate design decision, not a quick swap. Tell me if you want it, and I'll add it to the spec first.

## 5. Status

| Task | Status |
|---|---|
| 1.x to 4.x (gateway, worker, PM review, UI) | Done, 1145 tests passing |
| 5.1 Deploy and E2E | Done (from your logs) |
| 5.2 Checklist fallback on the dev site | Waiting for you (section 2) |
| Bug: `submitAnswer` missing `roundId` | Found, waiting for a "fix it" |
