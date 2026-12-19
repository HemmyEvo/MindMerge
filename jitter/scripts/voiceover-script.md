# MindMerge Demo — ElevenLabs Voiceover Script (`CODEGEIST 2026 · v9 + Thank You`)

- **Target Runtime**: `04:25` (Codegeist limit: under `05:00`)
- **Recommended ElevenLabs Settings**: Calm, clear product-storyteller voice · Speed `0.95x` · Stability `0.55` · Similarity `0.75`
- **Recording Note on Story Key / Terminology**:
  - `MindMerge_Demo_Script.docx` uses `KAN-19` and `"round"`. In the live `one-atlas-gxef.atlassian.net` (`PLAT`) site, the seeded story is **`PLAT-33512`** (`Pay by card at checkout`) and the UI now uses **"Intent Alignments"** / **"intent alignment"**.
  - Below is the **exact script** from `MindMerge_Demo_Script.docx`, with `[PLAT-33512 / intent alignment]` noted where you can read either depending on which Jira site you record!

---

## Chapter 1 · Friday Night (`00:00 – 00:25`)
*Story beat: Pull the viewer in with a moment everyone has lived. No product yet.*

- **Scene 1 (`00:00 – 00:08`)** — *Caption: `One purchase. £180.`*
  > Friday night. Chloe is buying concert tickets. One hundred and eighty pounds. She taps Pay. The bank is slow.

- **Scene 2 (`00:08 – 00:15`)** — *Caption: `One purchase. Two charges.`*
  > The app says: payment failed, try again. She does. <break time="0.5s" /> Two payments. Three hundred and sixty pounds.

- **Scene 3 (`00:15 – 00:25`)** — *Caption: `Same words. Different understanding.`*
  > Nobody was careless. The PM, the developer, the tester and the AI agent all read the same story and nodded. Agreeing out loud is not the same as understanding the same thing.

---

## Chapter 2 · The Idea (`00:25 – 00:50`)
*Story beat: The concept behind MindMerge & who it is for.*

- **Scene 4 (`00:25 – 00:40`)** — *Caption: `Planning poker aligns effort. MindMerge aligns understanding.`*
  > Teams already trust planning poker. Everyone sizes a story privately, then reveals, so no one is swayed. Nobody does that for understanding. MindMerge does. It surfaces hidden assumptions before they become escaped defects.

- **Scene 5 (`00:40 – 00:50`)** — *Caption: `Only risky stories. Before estimation. Checked after coding.`*
  > It fits the sprint you already run. Every story gets an automatic risk check. Risky ones get a short intent alignment and an agreed version before estimation. The rest go straight on. After coding, the agent’s tests are checked against that version.

---

## Chapter 3 · Rewind to Monday (`00:50 – 01:20`)
*Story beat: How to use MindMerge — smart, explainable, human in charge.*

- **Scene 6 (`00:50 – 01:02`)** — *Caption: `Risk-based discovery. Human control.`*
  > Let’s rewind to Monday, before the team estimated Chloe’s story. Eight explainable rules score every story. Story `PLAT-33512` scores ten. *(or: `KAN-19 scores thirteen.`)* Other tools check the wording. MindMerge checks whether people and agents expect the same behaviour.

- **Scene 7 (`01:02 – 01:20`)** — *Caption: `Rules flag. AI hints. Sarah decides.`*
  > Past bugs come from Teamwork Graph. AI points out a gap the rules can’t see: what if Chloe closes the bank’s security check? It advises; Sarah decides. Then one question: you press Pay, the bank doesn’t respond. What should happen?

---

## Chapter 4 · Four Readers, One Reveal (`01:20 – 01:55`)
*Story beat: The turning point. Let the reveal breathe.*

- **Scene 8 (`01:20 – 01:35`)** — *Caption: `Private answers. The agent too.`*
  > Sarah, James and Olivia answer privately, before any discussion. The AI coding agent joins through Atlassian MCP and gives its own reading, like a teammate.

- **Scene 9 (`01:35 – 01:55`)** — *Caption: `Same story. Three outcomes.`*
  > <break time="0.5s" /> Then the reveal. <break time="0.4s" /> One story. Three outcomes. Sarah expects pending. Olivia would retry the same payment. James and the agent expect failure and a new charge. That’s Friday night, caught on Monday morning.

---

## Chapter 5 · One Agreed Intent (`01:55 – 02:20`)
*Story beat: Order from chaos: the agent is held back, and a person makes the call.*

- **Scene 10 (`01:55 – 02:05`)** — *Caption: `Not aligned yet? Ask, don’t guess.`*
  > Before the team agrees, the agent asks for the approved examples. MindMerge’s answer: nothing is approved yet, so check with the team, don’t guess.

- **Scene 11 (`02:05 – 02:20`)** — *Caption: `One human-approved intent.`*
  > Sarah settles it: a timeout means pending, never a second charge. She approves version one, saved to the Jira story. Now the team estimates the right thing.

---

## Chapter 6 · Trust, But Verify (`02:20 – 02:55`)
*Story beat: Close the loop after coding. Stay honest about what is checked.*

- **Scene 12 (`02:20 – 02:32`)** — *Caption: `Agreement v1 → reported tests`*
  > The coding agent reads version one. But its earlier test draft still reflects the old assumption. It submits those reported expectations to MindMerge for comparison.

- **Scene 13 (`02:32 – 02:55`)** — *Caption: `Detect. Correct. Re-check.`*
  > MindMerge identifies two contradictions: timeout marked failed, and retry creating another charge. The agent revises those reported expectations, then submits again. Zero contradictions detected; one unmatched case still needs human review. MindMerge checks reported test expectations, not executable code.

---

## Chapter 7 · Proof for the Judges (`02:55 – 03:34`)
*Story beat: Atlassian MCP, Rovo, and Forge architecture.*

- **Scene 14 (`02:55 – 03:18`)** — *Caption: `Best app with Atlassian MCP`*
  > For the Atlassian MCP bonus: MindMerge exposes five tools through the Atlassian MCP server with the `rovo:mcp` module. Every call passes one permission check, and every report carries its agreement version. Judges can connect their own agent in three steps.

- **Scene 15 (`03:18 – 03:26`)** — *Caption: `Rovo agent · 2 actions`*
  > Rovo can start an intent alignment or retrieve its result.

- **Scene 16 (`03:26 – 03:34`)** — *Caption: `Native to Jira`*
  > Built natively on Forge, with Rovo, Atlassian MCP and Teamwork Graph, and private answers enforced on the server.

---

## Chapter 8 · Friday, Again & Thank You (`03:34 – 04:25`)
*Story beat: Return to Chloe, invite judges to try the 60-second Challenge, and close with a clean Thank You.*

- **Scene 17 (`03:34 – 03:41`)** — *Caption: `One agreed outcome. One charge.`*
  > Same Friday. Same slow bank. This time the agreed behaviour says payment pending, never a second charge. Chloe pays once.

- **Scene 18 (`03:41 – 03:53`)** — *Caption: `The full loop, inside Jira.`*
  > What judges can install today: risk scoring with AI suggestions, private intent alignments, versioned agreements, five MCP tools and Test Check.

- **Scene 19 (`03:53 – 04:15`)** — *Caption: `Written. Understood. Built.`*
  > Install MindMerge and take the sixty-second Challenge. Building faster matters. Building the right thing matters more. MindMerge bridges the gap between what is written, what is understood and what is built. <break time="0.5s" /> Different minds. One intent.

- **Scene 20 (`04:15 – 04:25`) — Thank You Scene** — *Caption: `Thank you · MindMerge for Jira`*
  > Thank you for watching. Try MindMerge Challenge right from the Jira sidebar — and align every intent before a single line of code is written.
