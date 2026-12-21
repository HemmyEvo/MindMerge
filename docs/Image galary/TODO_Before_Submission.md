# MindMerge: to-do before submission

Code freeze: Tue 15 Dec · Video public: 19 Dec · Submit: Mon 21 Dec · Deadline: 22 Dec, 12:00 PT

## 1. Gallery images (this folder)

- [ ] **Image 12, the MCP image: capture a real terminal session** (Charvi or Emmanuel)
  1. Deploy to production and install on the test site.
  2. Turn on the 5 MCP tools: Atlassian Administration → Apps → Sites → your site → Connected apps → MindMerge → Tools.
  3. Run `claude mcp add --transport http mindmerge "https://mcp.atlassian.com/forge/1821caa6-467f-4397-a4e2-eb9147c1c451"` and sign in.
  4. Before the PM approves, ask Claude Code to call `get_agreed_examples` for KAN-19. Screenshot the warning.
  5. Approve version 1. Ask it to call `get_agreed_examples`, then `report_tests` (example_version 1), then `get_test_check`. Screenshot the results.
  6. Send both screenshots to Claude to finish image 12: put in the real session and cut the text by about a third.
- [ ] **Image 8 (Answer):** retake after Emmanuel's fixes (round answer choices, no A–D letters).
- [ ] **Image 13 (Connections):** retake on the live app. Remove the "Could not check MCP activity" warning and change the "Mindmerge" spelling.
- [ ] **Image 15 (Challenge):** replace with a real screenshot once the subscription Challenge (SUB-77) is built, or leave it out.
- [ ] Upload all 15 images to Devpost in order, using the captions in `Captions.md`.

## 2. App fixes before the freeze (Emmanuel)

Details are in `MindMerge_UI_Review_v20.docx`.

- [ ] Answer choices: round markers, no letters. Remove the empty grey bar.
- [ ] Participants: show each role once, with full status labels.
- [ ] Story banner: remove the duplicate role label.
- [ ] Merge screen: fix the heading that overlaps the card.
- [ ] Change "Mindmerge" to "MindMerge" in the manifest, footer and sidebar. Remove "Target" from the Home heading.
- [ ] Build the subscription Challenge (SUB-77, 5 questions) from `MindMerge_for_Jira_v21_UI.html`.
- [ ] Delete the unused `src/ai/providers/openai.js` and `gemini.js`.

## 3. Devpost form (`devpost-submission-answers.md`)

- [x] Paste the production installation link (Developer Console → Distribution).
- [ ] Check that the App ID matches the Developer Console.
- [ ] AI tools: keep only the ones the team actually used.
- [ ] Marketplace field: leave it blank, or use the "not published yet" line.
- [ ] Bonus prize: Best app with Atlassian MCP.
- [ ] Add the video link and the GitHub link.

## 4. Repo and security

- [ ] Revoke the old Jira API token.
- [ ] Remove `.env` from the git history.
- [ ] Then make `HemmyEvo/symmetry-for-jira` public.
- [ ] Run `npm test` and use the real test count if you mention one.

## 5. Deck and video

- [ ] Deck slide 16: confirm or change the planned pricing line.
- [ ] Record the video (16–17 Dec), using the agent session from section 1.
- [ ] List the video timestamps on Devpost so they match the final video.
- [ ] Optional: run one real round with real people and add one real result to the deck and Devpost.

## 6. Final check (20–21 Dec)

- [ ] Install from the link on a fresh Jira site, then run the Challenge and one full round.
- [ ] Open every Devpost link from a private browser window.
- [ ] Submit by Mon 21 Dec.
