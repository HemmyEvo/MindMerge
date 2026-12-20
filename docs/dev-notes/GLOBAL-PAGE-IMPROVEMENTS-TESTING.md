# Global page improvements: how to test it

This guide covers the manual checks for the `global-page-improvements` spec. These are the items an automated test cannot reach (layout, focus, screen readers, real Jira behavior). It follows the "Manual checklist" in `.kiro/specs/global-page-improvements/design.md`. Nothing here has been run yet. Every "expected" result is what the design says should happen. Tick each box when checked and write what you saw next to any item that fails.

Tasks covered: 17.2. Requirements: 9.1, 10.8, 10.10, 14.5, 14.9, 14.10.

Run every command from the repo root in PowerShell. Use `npx.cmd` (not `npx`) and `node node_modules/jest/bin/jest.js` (not `npx jest`), because PowerShell can block the `.ps1` shims.

## 0. Prerequisites

- Forge CLI logged in (`npx.cmd forge whoami`).
- App built, deployed and installed on your dev site. See section 7 for the commands.
- A PM account with at least one round. A second account (DEV or QA) for the invite form and privacy checks.
- Chrome or Firefox with DevTools. A screen reader (NVDA on Windows is free).
- Widths to test: **360, 720, 1050 and 1440 px**. Use DevTools device mode, or resize the window. Jira adds its own chrome around the iframe, so check the width inside the iframe where it matters.
- Both Jira themes (light and dark). Switch in the Jira profile menu > Theme.
- Reduced motion: in Windows, Settings > Accessibility > Visual effects > turn Animation effects off. In DevTools you can also use Rendering > "Emulate CSS media feature prefers-reduced-motion".

## 1. Scroll to top after each route change (Not confirmed 1)

Why: the design does not know whether the Jira global page iframe is as tall as its content (the Jira page scrolls) or has a fixed height (the iframe scrolls). The scroll helper handles both. This check confirms it on your site.

Do this with a **tall iframe** and again with a **fixed-height iframe**. To find out which one you have, open DevTools, select the `iframe` element and look at its height. If it grows when content grows, it is tall. If it stays the same and a scrollbar shows inside it, it is fixed. To force the other kind, set the iframe `height` in DevTools (for example `600px` for fixed). If you cannot force one kind, record it as "could not test".

For each case:

- [ ] Open Rounds, scroll to the bottom, then click a round. The new screen starts at the top.
- [ ] Scroll to the bottom of the round, then click Home in the sidebar. Home starts at the top.
- [ ] Use the browser Back button after a long screen. The previous screen starts at the top.
- [ ] After each change, focus is on the first heading of the new screen (check with a screen reader or `document.activeElement` in DevTools), and the page does not jump back down.
- [ ] A change that only updates the query (for example a filter) does not scroll the page.
- [ ] With reduced motion on, the scroll is instant (no smooth animation) in both cases.

Result (tall iframe): ______  Result (fixed-height iframe): ______

## 2. Story combobox: screen reader, keyboard only, 360 px

Open Start a round at 360 px wide.

- [ ] Tab reaches the story field. The screen reader announces a combobox with its label.
- [ ] Typing narrows the list. The screen reader announces how many results there are.
- [ ] Arrow Down and Arrow Up move through the options. The screen reader reads each option (key, summary, issue type, round state).
- [ ] Enter selects the highlighted option. The field shows the choice and the list closes.
- [ ] Escape closes the list without losing what you typed.
- [ ] A story with an active round is clearly marked, and the screen reader says so.
- [ ] The Start control follows the rules for the chosen story (no Start button for a story whose round is DONE).
- [ ] No text is cut off and there is no horizontal scroll at 360 px. The list stays inside the viewport.
- [ ] With keyboard only, you can find a story, select it and start a round.

## 3. Demo walkthrough with the guide avatar (Help page, task 19)

This replaces the old highlight tour. It starts from **Help > Start the guided walkthrough**, opens a full-screen dialog and shows only made-up demo screens. Check at **360, 720, 1050 and 1440 px**, each in **light and dark mode**, with **reduced motion on**, and with **keyboard only**. Tick a cell when every check below passes for that width and theme.

| Width | Light | Dark |
|---|---|---|
| 360 px | [ ] | [ ] |
| 720 px | [ ] | [ ] |
| 1050 px | [ ] | [ ] |
| 1440 px | [ ] | [ ] |

For each combination:

- [ ] The header reads "Phase N of 6 · Step M of K". The step counts go 3, 5, 3, 3, 3, 3 (20 steps in total). The six phase dots show the current phase and are clickable.
- [ ] Every demo screen carries the badge "Demo data, not your Jira". No real story, round, name or sandbox record appears anywhere.
- [ ] The guide's text types out letter by letter and the robot talks (mouth moves, small bob). "Skip typing" and a click on the bubble show the full text at once.
- [ ] Pause typing freezes the text and the robot stops talking. Resume typing continues. Replay types the same step again.
- [ ] Next, Back, Skip phase, the phase dots and Close work with Tab, Enter and Space only. Arrow keys move one step. Tab stays inside the dialog. Focus is visible.
- [ ] Escape closes the dialog. Focus returns to the "Start the guided walkthrough" button.
- [ ] Each step highlights one part of the demo screen (a blue ring), and the ring does not move the layout.
- [ ] The robot changes pose between steps (pointing, thinking, celebrating).
- [ ] The text is easy to follow, in plain first person, and the phases cover: Welcome, Start a round, Answer and reveal, Approve examples, Test Check and Bug Check, Connect AI and Judge Mode.
- [ ] At the end the final screen offers "Go to Start a round" and "Connect AI". Both buttons open the right page. "Replay the walkthrough" starts at phase 1.
- [ ] With reduced motion on, the full text shows at once, the robot does not move, and nothing animates.
- [ ] A screen reader reads each step's full text once (not letter by letter) when the step changes.
- [ ] Text and buttons have enough contrast in light and dark mode. Nothing is invisible.
- [ ] The avatar and bubble sit beside the demo screen on wide screens and stack above it at 720 px and below. No horizontal scroll at this width while the walkthrough is open.

## 4. MCP walkthrough (Connections page)

Open Connections and find the Kiro guide. It has seven steps.

### 4.1 Normal run

- [ ] Step through all seven steps with the **keyboard only**. Each step shows text and an image with alt text, and the image is labelled "Illustration".
- [ ] **Reload** the page. The guide opens on the step you left (saved progress).
- [ ] Click **Show all steps**. All seven steps show in one list. Switch back to one step at a time.
- [ ] Click the URL copy button. It reads "Copied" for about 2 seconds. Paste into a text editor. The text is `https://mcp.atlassian.com/forge/<appId>` with your real app ID.
- [ ] Click the second copy button (the JSON config). Paste it. The JSON is valid and holds the same URL.
- [ ] Open an image in the **full-size dialog**. Press **Escape**. The dialog closes and focus returns to the button that opened it.
- [ ] Every instruction is complete as text, without looking at the images.
- [ ] The kiro.dev links (`https://kiro.dev/docs/mcp/` and `https://kiro.dev/docs/mcp/configuration/`) open with the confirmation prompt.
- [ ] **Kiro doc check:** compare the Kiro menu names in the guide with those two documentation pages. Write down any name that changed: ______

### 4.2 One image file missing

1. Stop any running dev server.
2. Move one file out of `static/symmetry-app/build/kiro-guide/` (for example to your Desktop). Leave `static/symmetry-app/public/kiro-guide/` alone.
3. Redeploy (section 7), then open the guide.

- [ ] The step with the missing image still shows its full text, with a fallback instead of a broken image icon.
- [ ] The other steps still show their images. The page does not crash.
- [ ] Rebuild with `npm.cmd run build:ui` afterwards to restore the file.

### 4.3 `localStorage` blocked

1. Chrome: Settings > Privacy and security > Third-party cookies, block them, or add the Jira site to the blocked site data list. Firefox: Settings > Privacy > Custom > block cookies and site data. Reload Jira.
2. Open Connections and the Help guided walkthrough.

- [ ] The guide and the walkthrough still work. No error shows on screen.
- [ ] Progress is not saved. After a reload the Kiro guide and the walkthrough both start at step 1.
- [ ] The console shows no uncaught `SecurityError` that breaks the page.
- [ ] Turn the browser setting back off when done.

## 5. Invite form before and after a first MCP call

Use the AI player invite on Start a round.

- [ ] **Before any MCP call** from the test account: the AI player cannot be invited, and the form explains that Kiro is not connected yet and points to the guide on Connections.
- [ ] Make a first call from Kiro with that account (for example run `get_open_questions`, using the URL from the guide). Wait a few seconds and reload.
- [ ] **After the call:** the AI player can be invited and the invite works.
- [ ] A call from Rovo Chat alone does **not** mark the account as connected.
- [ ] Another account that never called the tools still sees the "not connected" state.

## 6. Real Test Check, Bug Check and Judge Mode runs

On a real site, with a story that has agreed examples (a round in DONE).

### Test Check

- [ ] Pick the story and report a few tests (one covering an example, one unrelated, and leave another example without a test).
- [ ] The result shows COVERED, MISSING and UNMATCHED. Unmatched tests show by name.
- [ ] Override one verdict. It saves.
- [ ] No "Soon", "Coming soon" or "Example, not real data" text on the page.

### Bug Check

- [ ] Pick a Bug linked to the story. On a site with no Bug issue type, the list is empty and no error shows.
- [ ] As the developer, write your reading privately. The QA account cannot see it.
- [ ] Compare. The result shows SAME, DIFFERENT or UNCLEAR with evidence, and you can override it.
- [ ] No placeholder text on the page.

### Judge Mode

- [ ] Run a full sandbox round in about 60 seconds.
- [ ] Real Jira issues are not changed (check issue properties and comments of a real story).
- [ ] No placeholder text on the page.

## 7. Build, jest and `forge lint`

Run in this order from the repo root.

```powershell
# 1. Build the Custom UI. The build folder must exist before lint and deploy.
npm.cmd run build:ui

# 2. Run all tests, including the build budget test over static/symmetry-app/build.
node node_modules/jest/bin/jest.js

# 3. Check the committed Kiro guide images match the script output.
npm.cmd run guide:images:check

# 4. Validate the manifest.
npx.cmd forge lint

# 5. Deploy, and upgrade the install only if scopes or egress changed.
npx.cmd forge deploy --non-interactive -e development
npx.cmd forge install --non-interactive --upgrade --site <your-site>.atlassian.net --product jira --environment development
```

- [ ] `build:ui` finished with no error. `static/symmetry-app/build/` has `index.html`, `assets/` and `kiro-guide/` with seven image files.
- [ ] Jest: every suite passes. Totals: ______
- [ ] In the jest output, the **build budget test ran** and was not skipped with a "build folder missing" warning. Figures: ______
- [ ] The "committed images are current" test passes, and `public/kiro-guide/` holds exactly the seven expected files.
- [ ] `forge lint` reports no errors.
- [ ] `deploy` succeeded. On errors, run `npx.cmd forge logs -e development --since 15m`.

## 8. No horizontal scroll at 360, 720, 1050 and 1440 px

On every changed screen, at each width, in light mode, and spot-check dark mode. Look for a horizontal scrollbar in the iframe and on the Jira page.

| Screen | 360 | 720 | 1050 | 1440 |
|---|---|---|---|---|
| Home | [ ] | [ ] | [ ] | [ ] |
| Rounds | [ ] | [ ] | [ ] | [ ] |
| Start a round (combobox open) | [ ] | [ ] | [ ] | [ ] |
| Round screens (each phase you can reach) | [ ] | [ ] | [ ] | [ ] |
| Test Check | [ ] | [ ] | [ ] | [ ] |
| Bug Check | [ ] | [ ] | [ ] | [ ] |
| Judge Mode | [ ] | [ ] | [ ] | [ ] |
| Connections (Kiro guide, one step and all steps) | [ ] | [ ] | [ ] | [ ] |
| Help (walkthrough open) | [ ] | [ ] | [ ] | [ ] |
| Settings | [ ] | [ ] | [ ] | [ ] |

- [ ] Long keys, summaries and URLs wrap or scroll inside their own box, not the page.
- [ ] Code blocks and the JSON config scroll inside their box.

## 9. Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| `npx` is blocked in PowerShell | Execution policy blocks `npx.ps1` | Use `npx.cmd`. |
| Build budget test skipped | `static/symmetry-app/build` does not exist | Run `npm.cmd run build:ui`. |
| "Committed images are current" fails | The script or manifest changed | Run `npm.cmd run guide:images`, then commit the seven files. |
| `forge lint` fails on the resource path | Build folder missing | Run `npm.cmd run build:ui`. |
| Old screen after a change | Browser cache or old deploy | Rebuild, redeploy, hard refresh. |
| AI player stays blocked after a Kiro call | The call did not reach a Symmetry MCP tool, or an admin turned the tools off | Check the MCP URL in Kiro and that the tools are on in Atlassian admin. |

## 10. After testing

This guide does not change any task status. Tell the owner which items passed so the spec can be updated. Task 18 is the final owner checkpoint.
