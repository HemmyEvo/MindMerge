# Chapter 5 · One Agreed Intent (`01:55 – 02:20`)

- **Story Beat**: Order from chaos—the coding agent is held back by MindMerge's guardrail, and a human PM makes the final call.
- **Visual Blend**: **Sample 2's** dark terminal / guardrail callout + **Sample 1's** guided PM cursor clicking through `Resolve` and saving to Jira.

---

## Scene 10 (`01:55 – 02:05`) — Agent Guardrail ("Ask, Don't Guess")
- **Voiceover**: *"Before the team agrees, the agent asks for the approved examples. MindMerge’s answer: nothing is approved yet, so check with the team, don’t guess."*
- **Caption**: `Not aligned yet? Ask, don’t guess.`
- **SFX**: `09-soft-tick.wav` on terminal call (`01:56`), `06-alert-double.wav` (subtle) on warning response (`01:59`).
- **Jitter Composition & Keyframes**:
  1. **Terminal Window (`01:55 – 02:05`)**: Dark terminal card slides in (`X: +60px -> 0`). Agent invokes `get_agreed_examples("PLAT-33512")`.
  2. **Warning Pop-Out (`01:58 – 02:05`)**: The response line `"No approved examples exist. This story has not been aligned yet."` highlights with an amber border and scales up (`1.0 -> 1.06`) for 3 seconds.

---

## Scene 11 (`02:05 – 02:20`) — PM Resolves & Approves Version 1
- **Voiceover**: *"Sarah settles it: a timeout means pending, never a second charge. She approves version one, saved to the Jira story. Now the team estimates the right thing."*
- **Caption**: `One human-approved intent.`
- **SFX**: `01-ui-click.wav` at `02:07` & `02:13`, `08-success-chime.wav` at `02:15`.
- **Screenshots / Media**: `../screenshot pages/09-resolve-examples.png`, `../screenshot pages/10-jira-issue-panel.png`.
- **Jitter Composition & Keyframes**:
  1. **Resolve Screen (`02:05 – 02:12`)**: `09-resolve-examples.png` enters tilted (`rotateX: 8deg`), flattening smoothly. Sarah's cursor+avatar clicks **"Show 'Payment pending', never charge twice"**, then pans down to the AI-drafted **Given / When / Then** card.
  2. **Approve & Save to Jira (`02:13 – 02:20`)**: Cursor clicks `Approve and save to Jira`; transition to `10-jira-issue-panel.png` inside Jira showing green `Agreed · ready to estimate` + `v1` badge.
