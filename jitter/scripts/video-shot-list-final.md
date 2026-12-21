# MindMerge demo video: final shot list and voiceover fixes

Target length **4:25** (limit: under 5:00). Language: English. Upload: public on YouTube.

This replaces nothing. Keep `voiceover-script.md` and the scene files, and apply the fixes below.

---

## 1. Fix these before you record

| # | Problem | Why it matters | Fix |
|---|---|---|---|
| 1 | **Too little real footage.** The scene files plan mostly motion graphics and still screenshots. | The rules want footage that "shows the Project functioning", and the Presentation score asks whether the video shows it working end to end. | Record **live screen footage** for scenes 6 to 15, 18 and 19 (see section 3). That is about 3:10 of 4:25. |
| 2 | **Third-party logos.** `jitter/logos/` holds Anthropic, Claude, Cursor, GitHub Copilot, Kiro, OpenAI Codex, VS Code and MCP logos, and scenes 8 and 14 plan to show them. | The rules say the video must not include third-party trademarks without permission. | Use **plain text names** only ("Kiro", "Claude Code") or no names. Do not use any file from `jitter/logos/`. Do not show a terminal app's splash screen or banner. For Atlassian, Jira and Rovo, use text, not logos, unless you have permission. |
| 3 | **Teamwork Graph is claimed.** Scene 7 says "Past bugs come from Teamwork Graph". Scene 16 lists Teamwork Graph. | It isn't enabled on production, and your Devpost text says so. | Use the corrected lines in section 2. |
| 4 | **"Eight explainable rules"** in scene 6. | There are nine. | Corrected line below. |
| 5 | **"Sixty-second Challenge"** in scene 19. | Everything else says 90 seconds. | Corrected line below. |
| 6 | **"Connect in three steps"** in scene 14. | The in-app guide has 7 steps. | Corrected line below. |
| 7 | **Risk score.** The old script says "scores ten". | The app, Devpost text, deck and gallery all show 16. Judges will compare them. | The score is **16** everywhere. If the screen shows anything else, stop and tell Shilpa before recording. |
| 8 | **Old screen recording.** `jitter/screenshot pages/plat-33512-walkthrough.webm` is from 19 Dec. | It shows the old wording ("Start intent alignment"). | Re-record it after Emmanuel's redeploy. |
| 9 | **Planning poker.** Scene 4 (graphic, caption, voiceover and chapter title) still uses it. | We removed planning poker from the deck, Devpost text and gallery. | Use the new scene 4 in section 2 and 3. The scene 4 audio already recorded mentions planning poker, so **re-record it**. |
| 10 | **Audio rights.** Four sound effects are named "apple-…" and the voice is ElevenLabs. | The rules ban copyrighted music or material. | Confirm the effects are original (synthesized, not copied from Apple) and your ElevenLabs plan covers this use. Use no background music, or music with a licence you can show. |

---

## 2. Voiceover: lines to re-record

Your recordings cover scenes 1 to 12. I found no recordings for scenes 13 to 20, so record those too. The pace of your recordings is 2.65 words per second, and the new lines fit their slots.

| Scene | Slot | Est. | Line |
|---|---|---|---|
| **4** (re-record) | 15 s | 14 s | Teams already review code, tests and security. Almost nobody checks whether everyone understood the story the same way. Agreeing with the words isn't the same as understanding them. MindMerge surfaces hidden assumptions before they become escaped defects. |
| **6** (re-record) | 12 s | 10 s | Rewind to Monday, before the team estimated Chloe's story. Nine explainable rules score every story, and this one scores **sixteen**. Every point is explained. |
| **7** (re-record) | 18 s | 16 s | Related past bugs come from Jira links and search. AI points out a gap the rules can't see: what if Chloe closes the bank's security check? It advises. Sarah decides. Then one question: you press Pay, the bank doesn't respond. What should happen? |
| **14** (new) | 23 s | 19 s | For the Atlassian MCP bonus: MindMerge exposes five tools through the Atlassian MCP server, with the rovo:mcp module. Every call runs with the user's own Jira permissions, and every test report carries its agreement version. The app has setup guides, and an open-source SKILL.md teaches any agent the loop. |
| **16** (new) | 8 s | 6 s | Built natively on Forge, with Rovo and Atlassian MCP. Private answers are enforced on the server. |
| **18** (new) | 12 s | 11 s | What judges can install today: risk scoring with AI suggestions, private intent alignments, versioned agreements, five MCP tools, Test Check and Bug Check. |
| **20** (new) | 10 s | 8 s | Thank you for watching. Try the MindMerge Challenge right from the Jira sidebar, and align every intent before a single line of code is written. |
| **19** (new) | 22 s | 13 s | Install MindMerge and take the ninety-second Challenge. Building faster matters. Building the right thing matters more. MindMerge bridges the gap between what is written, what is understood and what is built. Different minds. One intent. |

Record scenes **13, 15 and 17** exactly as written in `voiceover-script.md`.

**Trim two recordings that run long:** scene 5 is 15 s in a 10 s slot, and scene 6's old take is 16 s in a 12 s slot (replaced above). Cut the pauses in scene 5, or re-record it shorter.

---

## 3. Shot list

**LIVE** means a real screen recording of the app running in Jira, at 1920×1080, browser zoom 100%. **GRAPHIC** means a motion graphic made in Jitter.

| Time | Scene | On screen | Type |
|---|---|---|---|
| 00:00 | 1 | Phone mock: Chloe taps Pay for £180, slow spinner | GRAPHIC |
| 00:08 | 2 | "Payment failed, try again". Second charge, £360 | GRAPHIC |
| 00:15 | 3 | One story card, four name badges (Sarah, James, Olivia, AI agent). No logos | GRAPHIC |
| 00:25 | 4 | "Refinement today" vs. "MindMerge", two cards (as deck slide 4). Caption: "Other tools check the words. MindMerge checks the understanding." | GRAPHIC |
| 00:40 | 5 | Sprint pipeline: risky stories get an alignment, the rest go straight on | GRAPHIC |
| 00:50 | 6 | **Intent Alignments** page: ranked stories, the score counting up, then **Details** and the rule breakdown | LIVE |
| 01:02 | 7 | Click **Start alignment** on the story, AI suggestion visible, then question 1 on screen | LIVE |
| 01:20 | 8 | Answer privately as the PM (timer visible). Cut to a terminal: the agent calls `get_open_questions`, then `submit_answer` | LIVE |
| 01:35 | 9 | **Reveal:** three outcomes side by side. Pause 2 s on the screen | LIVE |
| 01:55 | 10 | Terminal: `get_agreed_examples` returns "No approved examples exist. This story has not been aligned yet." | LIVE |
| 02:05 | 11 | PM picks the behaviour, clicks **Approve and save to Jira**. Cut to the Jira issue panel: "Agreed · ready to estimate", version 1 | LIVE |
| 02:20 | 12 | Terminal: the agent reads version 1, writes tests, calls `report_tests` with `example_version: 1` | LIVE |
| 02:32 | 13 | Terminal: `get_test_check` shows **2 CONTRADICTS**. Agent fixes tests, reports again: **0 CONTRADICTS, 1 UNMATCHED**. Then the **Test Check** page | LIVE |
| 02:55 | 14 | **MCP tools** page ("Connect an AI coding agent"), then the five tool names as plain text pills, then `skills/mindmerge/SKILL.md` open in GitHub | LIVE + GRAPHIC |
| 03:18 | 15 | **Rovo Chat:** type "Start a MindMerge intent alignment for PLAT-33512" and show the reply | LIVE |
| 03:26 | 16 | `docs/MindMerge_Architecture.png` (the same diagram judges see on Devpost). Text only, no third-party logos | GRAPHIC |
| 03:34 | 17 | Same Friday, same slow bank. "Payment pending". Chloe pays once | GRAPHIC |
| 03:41 | 18 | Quick tour: Home, Intent Alignments, Test Check, Bug Check | LIVE |
| 03:53 | 19 | Click **MindMerge Challenge** in the sidebar, then **Start MindMerge Challenge**. Show the first question | LIVE |
| 04:15 | 20 | Thank you card with the MindMerge name. No third-party marks | GRAPHIC |

**Sound effects** stay as in `jitter/sfx/README.md`. The cue points for scenes 1 to 20 are in the scene files.

---

## 4. Recording checklist (live footage)

Do this only **after** Emmanuel redeploys production.

- [ ] Use a Jira site where the app is installed from the production link, and an admin account.
- [ ] Seed the demo story: `PLAT-33512`, "Pay by card at checkout". Check the number of questions and the score before you record.
- [ ] One browser profile with no bookmarks bar, no personal tabs, and no email or notification badges visible. Close chat apps.
- [ ] Same theme (light or dark) for every clip.
- [ ] Record each LIVE scene as a separate clip. Do two takes of scenes 9, 11 and 13.
- [ ] Terminal: one real MCP session (Kiro or Claude Code) on the same story. Crop to the terminal. Hide the app's logo and banner.
- [ ] No API keys, tokens or personal emails on screen. Check the terminal history and the browser address bar.
- [ ] Mouse moves slowly, and every click is visible.
- [ ] Record the Rovo Chat clip with Rovo turned on for the site.

---

## 5. Before you upload

- [ ] Total length is under 5:00. Aim for 4:25.
- [ ] Every scene has real footage or a graphic that matches the voiceover.
- [ ] No logos from `jitter/logos/`, and no music without a licence.
- [ ] The risk score in the video matches `docs/devpost.md`.
- [ ] Upload to YouTube as **Public** (not Unlisted).
- [ ] Title: *MindMerge for Jira: different minds, one intent (Codegeist 2026)*. Use `docs/MindMerge_Thumbnail_YouTube_1280x720.png` as the thumbnail.
- [ ] Description: `https://github.com/HemmyEvo/MindMerge#install-and-run` (install), `https://devpost.com/software/symmetry-for-jira`, and the chapters below.
- [ ] Add English captions if you can.
- [ ] Open the video in a private window and play it to the end.
- [ ] Paste the YouTube link into the Devpost **video** field.

**Chapters for the YouTube description**

```
0:00 Friday night: one purchase, two charges
0:25 The idea: agreeing isn't understanding
0:50 Discover: risky stories and explained scores
1:20 Answer and reveal: private answers, three outcomes
1:55 Guardrail and merge: the agent asks, the PM approves version 1
2:20 Verify: contradictions found, fixed, re-checked
2:55 Atlassian MCP, Rovo agent and Forge
3:34 Friday again: Chloe pays once
3:53 Try the MindMerge Challenge
```
