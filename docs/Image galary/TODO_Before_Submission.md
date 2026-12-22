# MindMerge: to-do before submission

**Deadline: Tue 22 Dec 2026, 12:00 PT.** Submit once, as the team Representative.

## Done

- [x] Production installation link created and added to the README, the Devpost files and the deck.
- [x] Old Jira API token revoked (Emmanuel). `.env` is ignored and no token is in the current files.
- [x] Repository is public: https://github.com/HemmyEvo/MindMerge
- [x] OpenAI and Gemini providers removed. The manifest declares no outside network access.
- [x] Subscription Challenge (SUB-77, 5 questions) built.
- [x] "Reset alignments" needs the Jira administrator permission.
- [x] `LICENSE` (MIT), `PRIVACY.md`, `TERMS.md` and `.gitattributes` added.
- [x] Visible wording changed from "round" to "intent alignment", and "Mindmerge" to "MindMerge".
- [x] 188 test suites pass (3,391 tests), lint and UI build are clean.

## 1. Must do before submitting

- [ ] **Redeploy production** (Emmanuel): `git pull`, `npm run build:ui`, `forge deploy --non-interactive -e production`.
- [ ] **Install from the link on a fresh Jira site**, with an admin account. Run the Challenge and one full alignment. Check that a non-admin cannot reset alignments.
- [ ] **Record the demo video.** Under 5 minutes, public on YouTube, shows the app working in Jira, no copyrighted music, no third-party logos. Put the link in the Devpost video field.
- [ ] **Run `forge eligibility -e production`** and tell the team the result. `PRIVACY.md` says "designed to meet" Runs on Atlassian until this is confirmed.
- [ ] Check that the App ID in the Developer Console matches `manifest.yml`.

## 2. Gallery images (this folder)

- [ ] **Retake image 12** after the redeploy. The setup illustration said "Mindmerge" before the fix.
- [ ] Retake images 4 to 9 and 14 if any screen still shows old "round" wording after the redeploy.
- [ ] Upload all 15 images in order, using the captions in `Captions.md`.
- [ ] Upload `MindMerge_Thumbnail_Devpost_1200x800.png` as the project thumbnail.

## 3. Devpost form (`docs/devpost-submission-answers.md` and `docs/devpost.md`)

- [ ] Project name, elevator pitch (190 of 200 characters) and the 24 "Built with" tags.
- [ ] About the project: paste `docs/devpost.md`. Check the tables in the Devpost preview.
- [ ] Testing instructions, App ID, technology requirement and Forge feedback: paste from `devpost-submission-answers.md`.
- [ ] Bonus prizes: tick **Best app with Atlassian MCP** and **Best Agents (Rovo)** on the form. Both write-ups are in `devpost-submission-answers.md` section 4.
- [ ] Marketplace field: leave blank, or use the "not published yet" line.
- [ ] Add Shilpa, Emmanuel and Charvi as team members.
- [ ] Open the saved project page in a private browser window and click every link.

## 4. Decide as a team

- [x] MIT licence. The copyright line names Shilpa Agarwal, Atilola Emmanuel and Charvi Maurya. All three should agree.
- [ ] Confirm the rights to the pictures in `jitter/characters/`.
- [ ] Create a team mailbox and replace the personal Gmail in `PRIVACY.md` and `TERMS.md` (2 places in each).
- [ ] Deck slide 18: the pricing line is softened in the PowerPoint file. Re-export the PDF from PowerPoint (File, Export, PDF) and replace `docs/MindMerge_Deck_v1.pdf`.

## Today by 21:00 (22 Dec): take jitter/ out of the repo

`jitter/` holds the demo video working files. It is in the repo for now, so teammates can reach it. It should leave the repo before you submit.

- [ ] **First:** Emmanuel and Charvi copy `jitter/` out of the repo folder to somewhere else on their machine. A `git pull` of the removal would delete their copy.
- [ ] **Then (Shilpa or the assistant):** `git rm -r --cached jitter`, add `jitter/` to `.gitignore`, remove the `jitter/` row from the README layout table, commit and push. Local files stay on disk.
- [ ] Check that `https://github.com/HemmyEvo/MindMerge/tree/main/jitter` shows "not found".

## 5. Final check

- [ ] Every team member is eligible (age, and not an Atlassian employee or household member).
- [ ] Submit before the deadline. Draft saves do not count.
