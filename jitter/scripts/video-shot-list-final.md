# MindMerge demo video: final shot list (v10)

Target length **4:41** (limit: under 5:00). English. Upload to YouTube as **Public**.
Voiceover lines and timings: `voiceover-script.md` (v10). Both files use the same 24 scenes.

---

## 1. What changes from the 22 Dec recording, and why

| Change | Why judges care |
|---|---|
| **Re-record all app footage on the redeployed app** | The old cut shows "Start a round", "Why this needs a round", "Loading round" and "Mindmerge tools". The live app no longer says any of that. |
| **Add the Reveal screen and hold it** (scenes 11–12) | It's the "aha" moment: same story, three outcomes. The old cut skipped it. |
| **Add a real coding-agent session over MCP** (scenes 10, 13, 15) | It's the proof for the Best app with Atlassian MCP prize. A setup page isn't proof. |
| **Show the Test Check result** (scenes 15–16) | The old cut showed a loading spinner. The 2 → 0 contradictions moment is the payoff. |
| **Add the architecture diagram** (scene 17) and **"what we're proud of"** (scene 20) | Technical implementation is one of five equally weighted criteria. |
| **Cut every loading spinner and blank screen** | About 30 s in the old cut. Judges read spinners as slow or broken. |
| **Remove all third-party logos** | The rules ban third-party trademarks without permission. Use plain text names. |
| **Remove planning poker, Teamwork Graph, "60-second", "commercial listing submitted"** | They contradict the submission. |
| **Zoom in on every key UI moment** (1.5–2×) | Full-screen Jira text is unreadable on YouTube. |
| **More expressive voice, with pauses** | The old audio has a narrow loudness range and no pauses, so nothing lands. See section 4. |

---

## 2. Shot list

**LIVE** = screen recording of the redeployed app in Jira. **TERMINAL** = a real coding-agent session (Kiro or Claude Code) on `PLAT-33512`, cropped to the terminal, no app logo or banner. **GRAPHIC** = motion graphic in Jitter, text only, no third-party logos.

| Time | Scene | On screen | Type |
|---|---|---|---|
| 0:00 | 1 | Phone mock: Chloe taps Pay for £180, slow spinner. **No white frame at the start.** | GRAPHIC |
| 0:08 | 2 | "Payment failed. Try again." Second charge: £360 | GRAPHIC |
| 0:16 | 3 | One story card, four name badges: Sarah (PM), James (developer), Olivia (QA), AI agent | GRAPHIC |
| 0:26 | 4 | "AI makes building faster. Not clearer." Ambiguity card. **No tool logos or chips.** | GRAPHIC |
| 0:38 | 5 | "Other tools check the words. MindMerge checks the understanding." Two cards: "Refinement today" vs "MindMerge" | GRAPHIC |
| 0:49 | 6 | MindMerge logo, then the 5 steps: Discover · Answer · Reveal · Merge · Verify, with "AI agent as a teammate" | GRAPHIC |
| 1:01 | 7 | **Intent Alignments** page, stories ranked. Zoom on `PLAT-33512` and its score **16** | LIVE |
| 1:09 | 8 | Click **Details**: the rule breakdown (+3, +3, +3, +3, +2, +2). Zoom in | LIVE |
| 1:19 | 9 | **Start alignment** → questions, each with "Why we ask" and sources (zoom) → invite players, with the AI agent role | LIVE |
| 1:33 | 10 | Split: the PM answers privately (left) · TERMINAL (right): `get_open_questions`, then `submit_answer` × 3 | LIVE + TERMINAL |
| 1:47 | 11 | **Reveal:** three outcome cards side by side. **Hold 3 s**, then zoom across the three cards | LIVE |
| 2:03 | 12 | Zoom on the James + AI agent card: "Payment failed, a retry makes a new payment" | LIVE |
| 2:13 | 13 | TERMINAL: `get_agreed_examples` → "No approved examples exist. This story has not been aligned yet." Highlight the line | TERMINAL |
| 2:25 | 14 | **Merge:** PM selects **"Mark the order as PENDING…"**, clicks **Approve and save to Jira**. Cut to the Jira issue panel: "Agreed · ready to estimate", **version 1** | LIVE |
| 2:41 | 15 | TERMINAL: `report_tests` with `example_version: 1` → `get_test_check`: **2 CONTRADICTS**. Agent fixes tests, reports again: **0 CONTRADICTS, 1 UNMATCHED** | TERMINAL |
| 2:57 | 16 | **Test Check** page with the result (COVERED / CONTRADICTS). 2 s glimpse of **Bug Check** | LIVE |
| 3:07 | 17 | `docs/MindMerge_Architecture.png`. Slow zoom: entry points → the guard bar → Forge LLM → "no data leaves Atlassian" | GRAPHIC |
| 3:21 | 18 | **MCP tools** page ("Connect an AI coding agent"), then the 5 tool names as plain text pills, then `skills/mindmerge/SKILL.md` open on GitHub | LIVE + GRAPHIC |
| 3:33 | 19 | **Rovo Chat:** type "Start a MindMerge intent alignment for PLAT-33512" and show the reply | LIVE |
| 3:41 | 20 | **What we're proud of:** 4 stat cards appear one by one: "Private answers, enforced on the server" · "3,300+ automated tests" · "All AI on Forge LLM" · "90-second Challenge" | GRAPHIC |
| 3:57 | 21 | Same Friday, same slow bank: "Payment pending", then "Paid once" | GRAPHIC |
| 4:07 | 22 | Vision: "Every team and every AI agent, building from one shared intent." North Star: Intent Alignment Rate. **No tool logos.** | GRAPHIC |
| 4:21 | 23 | Sidebar → **MindMerge Challenge** → **Start MindMerge Challenge** → first question | LIVE |
| 4:31 | 24 | Thank-you card: "Thank you · Codegeist 2026", "Atlassian · Forge · Rovo · Devpost · Judges", "Built by Shilpa, Emmanuel & Charvi", "Different minds. One intent.", "Try the 90-second MindMerge Challenge in Jira" | GRAPHIC |

**Sound effects:** as in `jitter/sfx/README.md`, only effects you made or have a licence for. Background music: none, or a licence-free track at about −28 dB under the voice.

---

## 3. Recording checklist (live and terminal footage)

- [ ] Record **after the redeploy**, on the site installed from the production link, with an admin account.
- [ ] Click **"Only necessary"** on the Atlassian cookie banner before you start. No banner in any clip.
- [ ] 1920×1080, browser zoom **125%**, the same theme for every clip, a clean browser profile (no bookmarks bar, personal tabs, email or notification badges).
- [ ] **Load each page before you press record.** No spinners in the final cut.
- [ ] Story `PLAT-33512` "Pay by card at checkout", score **16**. Check the question count before recording.
- [ ] One real terminal session on the same story, covering scenes 10, 13 and 15. Large font (18 pt or more). Crop out the tool's logo, splash screen and banner.
- [ ] No API keys, tokens or personal emails anywhere: check the terminal history and the address bar.
- [ ] Two takes of scenes 11, 14 and 15.
- [ ] Slow mouse, every click visible. Add 1.5–2× zooms in the editor.
- [ ] Rovo turned on for the Rovo Chat clip.
- [ ] Before exporting, scan the whole cut for: any logo other than MindMerge, "round", "Mindmerge", "Teamwork Graph", "planning poker", "60-second".

---

## 4. Voice and audio

- **ElevenLabs:** a warm narrative or conversational voice. Speed 1.0, Stability **0.40**, Similarity 0.75, Style exaggeration **0.30**.
- Generate **one scene at a time**, 2 or 3 takes each, and keep the most natural.
- Keep the `<break>` tags. They give the key lines room: "Two charges.", "Three outcomes.", "Zero.", "Chloe pays once."
- Lift the energy at scenes 11, 12, 15 and 21. Slow down slightly for scene 17.
- Mix the voice at about **−14 LUFS** overall. Duck effects and music under the voice.
- Add **English captions** (YouTube auto-captions, then fix the product names).

---

## 5. Before you upload

- [ ] Under 5:00 (aim 4:41).
- [ ] Every scene has real footage or a text-only graphic that matches the voiceover.
- [ ] No third-party logos, no unlicensed music.
- [ ] The risk score in the video is **16**.
- [ ] YouTube: **Public**. Title: *MindMerge for Jira: different minds, one intent (Codegeist 2026)*. Thumbnail: `docs/MindMerge_Thumbnail_YouTube_1280x720.png`.
- [ ] Description: `https://github.com/HemmyEvo/MindMerge#install-and-run`, `https://devpost.com/software/symmetry-for-jira` and the chapters below.
- [ ] Play it to the end in a private window, then paste the link into the Devpost **Video demo link** field.

**Chapters for the YouTube description**

```
0:00 Friday night: one purchase, two charges
0:26 Why now: AI ships misunderstandings faster
0:49 The idea: five steps inside Jira
1:01 Discover: risky stories, explained scores
1:19 Answer: everyone answers alone, the AI agent too
1:47 Reveal: same story, three outcomes
2:13 Guardrail and merge: the agent asks, the PM approves version 1
2:41 Verify: two contradictions found and fixed
3:07 Under the hood: architecture, MCP, Rovo
3:41 What we're proud of
3:57 Friday again, and the vision
4:21 Try the 90-second MindMerge Challenge
```
