# Round engine: how to test it

This guide covers what the round engine does today and how to check it on your Jira site.

## Which Forge commands to use

You already deployed once. Since then the manifest gained new scopes and two queue consumers, so you must deploy again and then upgrade the install. A plain deploy is not enough.

Run these from the repo root. On Windows PowerShell, `forge` may be blocked. If so, use `forge.cmd` instead, or run through `cmd /c`.

```powershell
# 1. Check the manifest
forge lint

# 2. Turn on the dev tools for the development environment only
forge variables set --environment development SYMMETRY_DEV_TOOLS true

# 3. Deploy the new code
forge deploy --non-interactive -e development

# 4. Upgrade the install so the site accepts the new scopes
forge install --non-interactive --upgrade --site emmanuel22.atlassian.net --product jira --environment development

# 5. Read logs when something looks wrong
forge logs -e development --since 15m
```

Notes:
- `forge lint` will show one "approval" notice about a major version upgrade. That is expected, because scopes changed. It is not an error.
- Step 4 is the one people forget. Without `--upgrade`, new scopes and consumers are not active and the panel will fail.
- Use `forge tunnel` for quick UI edits, but restart it after any `manifest.yml` change.
- Never set `SYMMETRY_DEV_TOOLS` on the production environment.

## What the round engine does today

Built and testable:
- Start a round from the issue panel, with a risk summary.
- Risk check: vague words, missing acceptance criteria, past bugs that share a component or label.
- Context gathering: story, linked Confluence pages, up to 10 related bugs (label and JQL fallback).
- Round lifecycle in storage, with audit rows.
- Invite players, private answers, PM close, timer close, and auto-close when everyone has answered.
- Privacy: nobody sees another player's answer before REVEALED.
- Dev tools: simulated DEV/QA/AI teammates (development only).

Not built yet (later specs):
- Question writing. The `question-generation` consumer is a stub, so a new round stays in DRAFT.
- Answer comparison and the reveal. The `answer-comparison` consumer is a stub.
- Moving a round from DRAFT to OPEN. Nothing does it yet.

Because of that, you can fully test the start, risk and DRAFT screens in Jira. The answering screens (OPEN) are covered by automated tests, not by the live site, until the question writer exists.

## Test 1: Risk summary before a round

1. Open a seeded story in Jira (for example the wallet payment story).
2. Find the Symmetry issue panel.

You should see:
- A risk level badge: LOW (green), MEDIUM (yellow) or HIGH (red).
- A list of reasons. For the seeded stories expect:
  - Vague words, such as "quickly", "appropriately", "etc".
  - Missing acceptance criteria (the first seeded story has none).
  - Past bugs, listing the seeded bug keys (they share the `payments` and `wallet` labels).
- A button labelled "Start round - you will be the PM".

If the risk block is missing, check `forge logs`. A failed preview hides the risk block but should not block the button.

## Test 2: Start a round

1. Click "Start round - you will be the PM".

You should see:
- A "Generating questions" screen with a spinner and a Refresh button.
- The risk summary (you are the PM).
- The screen stays like this. That is correct for now, because the question writer is a stub.

Then check:
- Reload the page. You should land on the same round, not a new one (duplicate rounds are blocked).
- Open the issue as another user. They should be refused ("You are not part of this round") because they are not invited.

If you see "Question generation could not be queued", the queue push failed. As PM, press Retry. If it keeps failing, confirm you ran `forge install --upgrade`.

## Test 3: Dev tools (development only)

With `SYMMETRY_DEV_TOOLS=true` and you as the PM of a LIVE round, you should see a yellow box titled "Dev tools (not visible in production)".

1. Press "Add simulated teammates".
2. Expect a count result, for example added 2, and no answer text anywhere.
3. Press it again. Expect 0 added (it is idempotent).

Buttons that need an OPEN round ("Simulate teammate answers", "Write answer") will return "not available in the current round state" while the round is DRAFT. That is correct.

## Test 4: Dev tools are hidden when off

1. Run `forge variables unset --environment development SYMMETRY_DEV_TOOLS`, then `forge deploy --non-interactive -e development`.
2. Reload the issue.

You should see no Dev tools box. Calling the dev resolvers must also fail with a generic "This action is not available." message.

Turn it back on afterwards if you want to keep testing.

## Test 5: Privacy (automated)

Blindness is enforced on the server and covered by tests. Run:

```powershell
node node_modules/jest/bin/jest.js src/services/privacy.test.js src/services/authMatrix.test.js
```

Expect all tests to pass. These check that no other player's answer text or account ID appears before REVEALED, and that outsiders and non-PM users are rejected.

## Run everything automatically

```powershell
node node_modules/jest/bin/jest.js
node node_modules/eslint/bin/eslint.js src --ext .js,.jsx
```

Last known result: 27+ suites passing and ESLint clean. The full jest run takes a couple of minutes.

## What to check in the audit and logs

- `forge logs -e development` should show the stub lines `question-generation stub received round <id>` right after you start a round. That proves the queue and consumer are wired.
- Only round ids are logged, never story text or answers.

## Known gaps and cautions

- A round cannot reach OPEN yet, so live answering and auto-close are untested on the real site.
- Teamwork Graph is off until you register a persisted query and set `TWG_RELATED_BUGS_QUERY_KEY`. The fallback is used meanwhile.
- `scripts/seed-jira.js` contains a hardcoded API token. Revoke it and read credentials from environment variables only.
- The dev gate allows only `DEVELOPMENT` and `STAGING` environment types. Confirm those values against the Forge docs.
