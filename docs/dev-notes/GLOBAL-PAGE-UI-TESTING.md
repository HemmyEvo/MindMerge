# Global page UI: how to test it

This guide covers the manual checks for the `global-page-ui` spec (a `jira:globalPage` Custom UI app in `static/symmetry-app/`). It is written from the spec files (`requirements.md`, `design.md`, `tasks.md`). Nothing here has been run yet. Every "expected" result is what the design says should happen. Items marked **Not confirmed** come from `design.md` and need a real check on your site.

Tasks covered: 1.4, 6.4, 7.6, 8.8, 10.2, 11.4 to 11.8, and the owner-approved checks of 12.20 (ticked during 12.22 and 12.23).

## 0. Prerequisites

- Forge CLI installed and logged in (`forge whoami`). Use `forge.cmd` or `cmd /c forge ...` if PowerShell blocks `forge`.
- Node and npm working. `npx jest` and `forge lint` pass.
- A Jira dev site where the app is installed (the other guides use `emmanuel22.atlassian.net`; replace with yours).
- Two or three Atlassian accounts on that site (PM, DEV, QA) for the round, privacy and story picker checks. One of them should not be able to see one project.
- At least one Story with a round, and one Story with no round (see `MCP-TOOLS-TESTING.md` section 3 for seeding with `scripts/seed-jira.js`).
- Chrome or Firefox for `forge tunnel`.
- For the "clean second site" check (11.8): a second Jira site that never had `SYMMETRY_DEV_TOOLS` set.

## 1. Install order

Run from the repo root.

```powershell
npm run install:ui
```

This installs the packages in `static/symmetry-app/`. If the font package is not installed yet (look for `@fontsource-variable/bricolage-grotesque` in `static/symmetry-app/package.json`):

```powershell
npm --prefix static/symmetry-app install @fontsource-variable/bricolage-grotesque
```

Record the installed `@forge/bridge` version (open item **D6**, "Not confirmed" item 7). Find it with `npm --prefix static/symmetry-app ls @forge/bridge`.

- Installed `@forge/bridge` version in `static/symmetry-app/`: ______
- The root `package.json` pins the pre-release `7.3.0-next.12`. The page should use the latest stable version.

## 2. Build, lint, deploy order

The build folder must exist before lint and deploy (Not confirmed item 1). Always build first:

```powershell
npm run build:ui
forge lint
forge deploy --non-interactive -e development
forge install --non-interactive --upgrade --site emmanuel22.atlassian.net --product jira --environment development
```

Notes:
- `forge install --upgrade` is needed because the `read:jira-user` scope was added (user search and name lookup). An admin may need to consent on sites that already have the app. Confirm with `forge install list`.
- Rebuild (`npm run build:ui`) and redeploy after any change under `static/symmetry-app/`, unless you are tunnelling (section 3).
- After the build, open `static/symmetry-app/build/assets`. Expect separate `.js`, `.css` and `.woff2` files and **no `.map` file**. Note the file count and total size against the Forge static quotas (75 MB and 250 files for free apps, 150 MB and 500 files for paid apps).
  - File count: ______  Total size: ______
- Debug with `forge logs -e development --since 15m`.

## 3. Tunnel steps (two terminals)

Use Chrome or Firefox.

1. Terminal 1, repo root: `npm run dev:ui` (runs `vite build --watch` in `static/symmetry-app/`).
2. Terminal 2, repo root: `forge tunnel`.
3. Open Jira > Apps > Symmetry in the browser.
4. Change a heading in a view, wait for terminal 1 to rebuild, then refresh the page. The change should show.
5. Restart the tunnel if you change `manifest.yml`. Redeploy when you finish (`npm run build:ui`, then `forge deploy`), because tunnelling does not deploy.

## 4. Not confirmed items (from design.md)

Tick each when checked. Write what you saw next to any item that fails.

- [ ] **1. Missing build folder.** Rename `static/symmetry-app/build` and run `forge lint` and `forge deploy`. Expect a failure such as "Custom UI resource must be a directory". Then restore it. Result: ______
- [ ] **2. Global page height.** The page is not cut off with `layout: native`. If it is, switch to `layout: blank` in `manifest.yml`. Result: ______
- [ ] **3. Apps menu entry.** After `forge deploy` alone, "Symmetry" appears in Jira > Apps. If it does not, `forge install --upgrade` fixes it. Result: ______
- [ ] **4. Vite module script under the CSP.** The page renders (not blank) and the console shows no CSP error. If it fails, use the single-file IIFE fallback described in `design.md`. Result: ______
- [ ] **5. `<dialog>` and `showModal()` in the sandbox.** Open any confirm dialog (for example Approve or Close round). It opens as a modal, Escape closes it, and focus returns to the button. Result: ______
- [ ] **6. `@atlaskit` components.** The spec avoids them. Confirm `static/symmetry-app/package.json` has no `@atlaskit/*` dependency. Result: ______
- [ ] **7. `@forge/bridge` stable version.** Recorded in section 1. Result: ______
- [ ] **8. `read:jira-user` scope.** User search (`/rest/api/3/user/search`) and name lookup (`/rest/api/3/user/bulk`) both work with `asUser()` after `install --upgrade`. In the invite form, search finds a colleague by name, and player names show instead of account IDs. Result: ______

## 5. Result checklists

### 1.4 First deploy (page loads)
- [ ] `npm run build:ui` produced `build/index.html` and `assets/` with the `.js` and `.css` files (plus fonts after the font change)
- [ ] `forge lint` and `forge deploy` succeeded
- [ ] Jira > Apps > Symmetry shows the page with theme colors

### 6.4 Home / My rounds
Build and deploy, then use a PM account with a round and an invited player account.
- [ ] Cards appear with the right status chips and role chips
- [ ] "Your turn" shows for the invited player
- [ ] Filters (status group, role, project, text) narrow the list
- [ ] A card opens `/round/<KEY>`
- [ ] The open-by-key box rejects `abc`
- [ ] A user with no rounds sees the empty state

### 7.6 Start and prepare a round
- [ ] As PM, start a round from `/start` and watch "Writing questions"
- [ ] Edit a question and add a question
- [ ] Invite a DEV and a QA, and yourself as AI
- [ ] Pick a time limit and approve; the round becomes OPEN
- [ ] The same flow works on `/round/<KEY>` for a round started in the issue panel
- [ ] As a second user, "The PM is preparing this round" shows while the round is DRAFT
- [ ] A key you cannot read shows a clear error
- [ ] A key that does not exist shows a clear error

### 8.8 Whole round on the page
With three accounts (PM, DEV, QA), mixing the issue panel and the page:
- [ ] Answer questions; the waiting screen shows "n of m answered"
- [ ] The PM close button is visible on the answer screen
- [ ] Reveal shows verdicts; an override works
- [ ] Resolution and drafted examples work
- [ ] Approval writes the examples; the round is DONE
- [ ] Agreed examples show; "Copy as Markdown" works
- [ ] In Jira, `GET /rest/api/3/issue/<KEY>/properties/symmetry.agreedExamples` holds the examples

### 10.2 Placeholders and Settings
- [ ] Test Check, Bug Check and Judge Mode placeholders: disabled controls are not focusable, and the preview is labelled
- [ ] Settings shows the real app ID in the MCP URL (`https://mcp.atlassian.com/forge/<appId>`)
- [ ] "Copy URL" works
- [ ] Links open with the confirmation prompt

### 11.4 Theme, keyboard, responsive
- [ ] Light and dark theme switch without a reload
- [ ] Tab through every screen with no mouse: focus is visible
- [ ] Dialogs trap focus and restore it; Escape closes them
- [ ] Widths 360, 768, 1280 and 1600 px: no horizontal scroll
- [ ] Reduced-motion setting is respected
- [ ] Color contrast checked in both themes with browser tools
- [ ] Screen reader announces save, status change and copy

### 11.5 Privacy and roles
Use two or three accounts.
- [ ] While a round is OPEN or CLOSED, no screen shows another player's answer
- [ ] The `getRoundState` response in the network tab holds no other player's answers
- [ ] A non-PM sees no PM controls
- [ ] A non-member opening `/round/<KEY>` sees "You are not part of this round"
- [ ] A user who cannot read an issue cannot start a round on it
- [ ] Changing the key in the URL grants nothing

### 11.6 Placeholders and capability flags
- [ ] The three placeholder screens make no resolver call (network tab)
- [ ] "Soon" chips show
- [ ] Setting a flag to `true` in `capabilities.js` without the resolvers makes `npx jest` fail (then revert the change)

### 11.7 Existing modules unchanged
On a story with a round:
- [ ] Issue panel: answer, wait, reveal, resolve and the full-view link all work as before
- [ ] Project page works
- [ ] Rovo agent still works
- [ ] An MCP client still works

### 11.8 Tunnel and a clean second site
- [ ] `npm run dev:ui` and `forge tunnel` in Chrome or Firefox; a changed heading shows after rebuild and refresh
- [ ] Deployed app installed on a second site that never had dev tools enabled
- [ ] Apps menu entry appears
- [ ] Home loads, and a round can be started and answered
- [ ] No dev-only control appears

## 6. Owner-approved changes

Checks for the changes approved after the first design (tasks 12.20, 12.22 and 12.23).

### Home and storage
- [ ] Home loads with no Forge KVS limit error (check the page and `forge logs -e development --since 15m`)
- Note: the SQL repository was checked in task 12.3, so it needs no manual check here.

### Font
- [ ] The `.woff2` request in the network tab is served from the app's own origin with status 200
- [ ] No CSP error in the browser console for the font
- [ ] Headings, navigation and buttons use Bricolage Grotesque
- [ ] Long body text uses the system font

### Menu button (responsive navigation)
Check each width: 360, 768, 899, 900, 1099, 1100 and 1600 px. Below 900 px the Menu button shows. From 900 px the left nav shows (12rem from 900 to 1099 px, 16rem from 1100 px) and the Menu button is hidden.

| Width (px) | Menu button | Opens | Escape closes and returns focus | Selecting an item closes | `aria-expanded` toggles | No horizontal scroll |
|---|---|---|---|---|---|---|
| 360 | shown | [ ] | [ ] | [ ] | [ ] | [ ] |
| 768 | shown | [ ] | [ ] | [ ] | [ ] | [ ] |
| 899 | shown | [ ] | [ ] | [ ] | [ ] | [ ] |
| 900 | hidden, 12rem left nav | n/a | n/a | n/a | n/a | [ ] |
| 1099 | hidden, 12rem left nav | n/a | n/a | n/a | n/a | [ ] |
| 1100 | hidden, 16rem left nav | n/a | n/a | n/a | n/a | [ ] |
| 1600 | hidden, 16rem left nav | n/a | n/a | n/a | n/a | [ ] |

- [ ] The Menu button works with the keyboard only

### Story picker (`/start`)
- [ ] Stories load (the JQL is accepted; if Jira returns a JQL error, copy the `forge logs` line)
- [ ] Search narrows the list
- [ ] The project filter narrows the list
- [ ] A story with a running round shows a "Round running" chip
- [ ] Selecting a story fills the key and shows the risk preview and "Start round"
- [ ] Typing a key manually still works
- [ ] "Load more" appends the next page
- [ ] A story whose summary contains `<b>` shows the characters as text (no bold)
- [ ] `standardIssueTypes()` is accepted by Jira, and epics and bugs are not listed
- [ ] A user who cannot see a project does not see its stories (test with the second account)

## 7. Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| Blank page | CSP blocks a script, style or font, or the build is missing | Open the browser console and read the CSP message. Run `npm run build:ui` and redeploy. See Not confirmed item 4. |
| Home shows "Something went wrong" | A resolver failed | Run `forge logs -e development --since 5m` right after reloading the page, then read the error code. |
| Apps entry missing | The module was not picked up on the installed app | Run `forge install --non-interactive --upgrade --site <site-url> --product jira --environment development`. |
| Story list empty | JQL error, or the `hierarchyLevel` filter removed everything | Check `forge logs` for a JQL error. Confirm the project has Stories (hierarchy level 0, not Epic or Bug) and that the account can see the project. |
| User search or names fail | `read:jira-user` scope not granted | Run `forge install --upgrade` and confirm with `forge install list`. The invite form falls back to a plain Account ID field. |
| `forge lint` or deploy says the resource is not a directory | `static/symmetry-app/build` is missing | Run `npm run build:ui` first. |
| Tunnel shows old code | The build watcher is not running | Keep `npm run dev:ui` running and refresh the page. |

## 8. After testing

This guide does not change any task status. Tell me which items passed and I can update `.kiro/specs/global-page-ui/tasks.md`.

## 9. Redesign (decision 9)

Checks for the v4 prototype redesign (task 13.20). Build and deploy first (sections 2 and 3). Use a PM account with a round, plus a second account for the privacy checks. Write what you saw next to any item that fails.

### Theme and fonts
- [ ] In dark mode, the `html` element has the `data-color-mode` attribute (open DevTools > Elements). Note the value you saw: ______
- [ ] Switch light and dark without a reload. The page follows Jira's theme
- [ ] Text, chips, banners and borders are readable in light mode on every screen (Home, Rounds, Start, each round phase, Verify, Test Check, Bug Check, Judge Mode, Settings)
- [ ] The same screens are readable in dark mode
- [ ] The Inter and JetBrains Mono `.woff2` requests come from the app's own origin with status 200
- [ ] No CSP error appears in the console for the fonts
- [ ] Headings and body text use Inter. Code and Given / When / Then text use JetBrains Mono

### Sidebar and topbar
- [ ] The current page is highlighted in the sidebar
- [ ] The active item has `aria-current="page"` (check in DevTools). No other item has it
- [ ] At 1050 px the sidebar shrinks to an icon rail
- [ ] At 720 px the icon rail is narrower and the page has one column
- [ ] In the rail, each item shows its label on hover
- [ ] In the rail, a screen reader still reads each item's label
- [ ] Every sidebar item works with the keyboard and shows a visible focus ring
- [ ] The topbar shows the label for the current page
- [ ] The Sandbox tag shows in the topbar only on a JUDGE round
- [ ] The Sandbox tag does not show on a normal round, Home or Settings

### Home and Rounds
- [ ] The Home metrics (counts) match the counts you get by filtering the Rounds list
- [ ] The Home recent rounds list shows the newest rounds first
- [ ] `/rounds` lists every round you can see
- [ ] The `/rounds` status filter narrows the list
- [ ] The `/rounds` role filter narrows the list
- [ ] The `/rounds` project filter narrows the list
- [ ] The `/rounds` text search narrows the list
- [ ] A card on `/rounds` opens `/round/<KEY>`
- [ ] Reload `/rounds` directly. The page opens on the Rounds list

### Story Check phases
For each phase, check the stepper, the side column, and privacy.
- [ ] Preparing (DRAFT): the stepper marks the right step and the side column shows
- [ ] Generating questions: the stepper and progress show
- [ ] Question review: the stepper is right. You can edit and add a question, and invite players
- [ ] Answer (OPEN): the stepper is right. The side column lists players with no answer text
- [ ] Waiting: the stepper is right. The "n of m answered" count matches
- [ ] Before `REVEALED`, no screen shows another player's answer (page, side column, network tab)
- [ ] Reveal: the stepper is right. The side column shows the alignment score
- [ ] Agree (resolve): the stepper is right
- [ ] Verify (DONE): the stepper is right
- [ ] Open the same round as a non-PM. The phase screens show and no PM control appears

### Reveal and Agree
- [ ] Reveal shows the readings labelled A, B and C, with no player names
- [ ] The "vs" separator sits between the readings
- [ ] Your own answer block shows only your answer
- [ ] The evidence box shows for each verdict
- [ ] An override of a verdict still works
- [ ] In Agree, tab to the behavior choice. The radios work with the arrow keys and Space
- [ ] The selected radio card is clear in light and dark mode
- [ ] The Given / When / Then box is editable and uses the mono font

### Verify and Settings
- [ ] The Verify screen shows the agreed examples in a code block
- [ ] "Copy as Markdown" still works
- [ ] The "Go to Test Check" button opens the Test Check screen
- [ ] In Settings, the sidebar link for Rovo agent scrolls to the Rovo agent section
- [ ] The sidebar link for MCP tools scrolls to the MCP tools section
- [ ] The sidebar link for Help scrolls to the Help section
- [ ] `/settings?section=bad` opens Settings with no error
- [ ] A reload of `/settings?section=mcp` opens on the MCP tools section

### Placeholders
- [ ] Test Check shows the Test Check and Bug Check tabs
- [ ] You can reach Bug Check from the Test Check tabs
- [ ] Test Check and Bug Check show the "Example, not real data" banner
- [ ] Each tinted example row also carries a text tag
- [ ] Judge Mode shows the "Example, not real data" label
- [ ] Judge Mode has no working button
- [ ] The three placeholder screens make no resolver call (network tab)

### Widths
Check each width in light mode and in dark mode. At each width, the page has no horizontal scroll.

| Width (px) | Light | Dark |
|---|---|---|
| 360 | [ ] | [ ] |
| 720 | [ ] | [ ] |
| 1050 | [ ] | [ ] |
| 1440 | [ ] | [ ] |

Requirements: R-GP-19.5, R-GP-25.3, R-GP-25.34.

## 10. Separate pages and icons (decision 10)

Checks for the separate Connections, Help and Settings pages and the Lucide icons (task 14.10). Build and deploy first (sections 2 and 3). Write what you saw next to any item that fails.

### Connections (`/connections`)
- [ ] `/connections` shows the Rovo agent card
- [ ] `/connections` shows the MCP tools card with the MCP URL, the admin step and the tool list
- [ ] "Copy URL" works and the copy message is announced by a screen reader
- [ ] The MCP URL holds the real app ID

### Help (`/help`)
- [ ] `/help` shows the round steps
- [ ] The doc links show and open with the confirmation prompt

### Settings (`/settings`)
- [ ] `/settings` shows only About and privacy (tagline, privacy rules, version)
- [ ] `/settings` has no Rovo, MCP or Help card
- [ ] `/settings` has no toggle or button that does nothing

### Old links
- [ ] `/settings?section=rovo` lands on `/connections`, at the Rovo agent card
- [ ] `/settings?section=mcp` lands on `/connections`, at the MCP tools card
- [ ] `/settings?section=help` lands on `/help`
- [ ] `/settings?section=about` lands on `/settings`
- [ ] `/settings?section=bad` opens Settings with no error

### Sidebar
- [ ] The sidebar has one Connections item (no Rovo agent or MCP tools sub-items)
- [ ] Settings and Help are separate items
- [ ] Exactly one item has `aria-current="page"` on Home (check in DevTools)
- [ ] Exactly one item has `aria-current="page"` on `/rounds`
- [ ] Exactly one item has `aria-current="page"` on `/start`
- [ ] Exactly one item has `aria-current="page"` on `/round/<KEY>`
- [ ] Exactly one item has `aria-current="page"` on `/connections`
- [ ] Exactly one item has `aria-current="page"` on `/help`
- [ ] Exactly one item has `aria-current="page"` on `/settings`
- [ ] In the icon rail, each item keeps its label on hover and for a screen reader

### Icons
- [ ] Lucide icons show in light mode in the sidebar, page heads, metric tiles and feature cards
- [ ] The same icons show in dark mode
- [ ] Icons are hidden from screen readers (`aria-hidden="true"` in DevTools, and the screen reader does not read them)
- [ ] Chips and banners keep their text
- [ ] Icon-only buttons keep their `aria-label` and `title`
- [ ] No network request for icons (DevTools Network tab, filter by Img and Fetch/XHR, then reload)

Requirements: R-GP-19.5, R-GP-26.1, R-GP-26.4, R-GP-26.8.
