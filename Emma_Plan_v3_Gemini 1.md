**CODEGEIST 2026 · BUILD PLAN v3 (GEMINI) · 24 NOVEMBER 2026**

Emma’s plan v3: building with Gemini

*Symmetry for Jira · status from the repo review on 24 Nov · all hackathon requirements · hours re-estimated for Gemini*

| **Item** | **Detail** |
| --- | --- |
| Overall | About **two weeks ahead of plan**. 30 numbered tasks done, 0 partly done, 15 not started or new. |
| Code | 6 commits (12–22 Nov), about 30,700 lines of app code, 149 test files. Lint clean, no TODOs. |
| Tests | 3,253 pass, 2 fail (UI polish checks), 1 skipped. |
| Hours left | **115 hours** with Gemini (138 h without AI help), incl. 14 h bug fixes and 12 h contingency. About 150 hours available to 21 Dec, so about 35 h spare. |
| Goal | Meet **every** submission rule, all 5 judging criteria at full-marks standard, and enter **all 4 bonus prizes** (Agents, MCP, Teamwork Graph, Marketplace). |
| Key dates | Full loop Tue 8 Dec · all features done Fri 11 Dec · freeze Tue 15 Dec · recording 16–17 Dec · submit Mon 21 Dec |
| Today | **Revoke the Jira API token** and remove .env from git (task N1). |
## Colour key


| **Status** | **Meaning** |
| --- | --- |
| Done | Built and tested in the repo |
| Partly done | Built, but something in the plan or demo script is still missing |
| Not started | No code yet, or a later-week task |
| New task | Found in this review, not in the original plan |
| Critical | Do today |
| New: hackathon requirement | Added so every rule and bonus prize is covered |
| Cut | Removed to make room |
**Hours** are re-estimated for working with Gemini. **Effort:** Low = up to 2 h · Medium = 3–6 h · High = more than 6 h. **When:** Wk A = 24 Nov–1 Dec · Wk B = 2–8 Dec · Wk C = 9–15 Dec · Wk D = 16–21 Dec.

# 1. Code review, step by step
## What is strong
- **Privacy is built properly.** Every answer goes through one function (`redactRoundForViewer`) that copies only safe fields and hides anything it cannot prove belongs to the viewer.

- **One guard for all MCP tools** (`withMcpGuard` / `withToolGuard`): checks the caller, validates input with schemas, records the connection.

- **AI is safe by design:** Forge LLM first, OpenAI / Gemini as backup, safe fallback if no model answers; story text is treated as untrusted (prompt-injection protection); names are removed before comparison.

- **Judge mode is isolated:** tests prove it never writes to real issues or leaks through MCP.

- **Very well tested:** 3,253 tests, specs for every feature in `.kiro/specs`, testing notes per feature.
## What needs attention
- **Security (critical):** `.env` with the Jira API token is tracked in git since the first commit and pushed to GitHub. Revoke the token and remove the file (N1).

- **Commit habits:** 6 large commits; many changed files not committed. Risk of lost work and hard reviews (N2).

- **Gap to the demo script:** no example versions, no stale-story detection, no evidence-backed impact level, no “Code: not inspected” status, agreed examples are stored in a hidden issue property only.

- **Demo data mismatch:** seed script uses wallet bugs; Judge mode uses a discount-code story; the video uses PAY-318 card timeout.

- **Scope creep:** Custom UI global page polish (tours, guide images) caused both failing tests; 36 optional property tests are still open. Stop here (N5).

- **No CI and no evaluation yet:** nothing runs tests automatically; no accuracy numbers exist for the results scene.
## Decisions for Charvi (this week)
1. **Judge mode story:** keep the discount-code story Emma built (zero work) or switch to PAY-142 saved card (about 2 h). Recommendation: keep discount code; it already works and shows Symmetry is not only for payments.

2. **Agreed examples in the story:** add a visible “Agreed examples (Symmetry)” section to the issue (about 3 h; a test currently forbids description edits) or change the script to “saved to the story” and show the panel. Recommendation: show it in the panel and change the script line.

3. **Repo:** stay on GitHub (easier for judges) and update Charvi’s plan, instead of moving to Azure DevOps.

# 2. Status of every planned task
## Week 1 · set-up and platform checks (2 h left)


| **ID** | **Task** | **Status** | **What is built / what is left** | **Hours left** | **Effort** | **When** |
| --- | --- | --- | --- | --- | --- | --- |
| 1.1 | Dev site, Forge CLI, login | Done | App deploys; first commit 12 Nov. | 0 | – | – |
| 1.2 | Kiro steering files and hooks | Done | product.md, tech.md, structure.md + 3 hooks (guardrails, manifest lint, post-task verify). | 0 | – | – |
| 1.3 | Basic Jira panel + layout check | Done | Issue panel, full-width reveal project page and a Custom UI global page. | 0 | – | – |
| 1.4 | Rovo agent check | Done | Agent + start_round / get_round_result built, unit-tested, and verified live. | 0 | – | – |
| 1.5 | MCP check | Done | rovo:mcp module with 5 tools built and verified live via Kiro. | 0 | – | – |
| 1.6 | AI model check | Done | Forge LLM first (data stays in Atlassian), OpenAI / Gemini fallback, safe fallback if none. | 0 | – | – |
| 1.7 | Storage and background queue | Done | Repository (KVS + SQL), state machine, 5 queue consumers. | 0 | – | – |
| 1.8 | Teamwork Graph check | Done | Teamwork Graph bugs with JQL / issue-link fallback. | 0 | – | – |
| 1.9 | Pipeline and PR flow | Not started | Repo is on GitHub with no CI. Add a GitHub Actions workflow: lint + jest on every push. | 1 | Low | Wk A |
| 1.10 | Go/no-go note | Done | Project went ahead (closed). | 0 | – | – |
## Week 2 · round engine and questions (2 h left)


| **ID** | **Task** | **Status** | **What is built / what is left** | **Hours left** | **Effort** | **When** |
| --- | --- | --- | --- | --- | --- | --- |
| 2.1 | Round engine (spec) | Done | Spec 53/53 tasks; state machine tested. | 0 | – | – |
| 2.2 | Risk rules | Done | Vague words, related past bugs, missing case flags. | 0 | – | – |
| 2.3 | Context service | Done | Story, linked issues, Confluence pages, past bugs, warnings. | 0 | – | – |
| 2.4 | Question writer (spec) | Done | Spec 37/37; untrusted text handled; fallback questions. | 0 | – | – |
| 2.5 | Start-round screen | Done | Start, review, edit, add, regenerate questions; invite players. | 0 | – | – |
| 2.6 | Demo data script | Done | seed-jira.js seeds PAY-318 "Pay by card at checkout" + BUG-512 + BUG-488 (Checkout component, payments label), supports --reset and --wallet. | 0 | – | – |
| 2.7 | Basic Judge sandbox | Done | Judge isolation tests: no writes to real issues, no MCP leaks. | 0 | – | – |
## Week 3 · answers, comparison and reveal (10 h left)


| **ID** | **Task** | **Status** | **What is built / what is left** | **Hours left** | **Effort** | **When** |
| --- | --- | --- | --- | --- | --- | --- |
| 3.1 | Private answer screen | Done | Answer form; one server-side privacy function (whitelist, fails closed). | 0 | – | – |
| 3.2 | Privacy tests | Done | Privacy, reveal, comparison and MCP blindness tests pass. | 0 | – | – |
| 3.3 | Close round + story-change warning | Done | PM close + timer close + SHA-256 story hash check (STALE warning banner, PM Continue anyway / Restart, approval blocked until confirmed). | 0 | – | – |
| 3.4 | Comparison + impact level (spec) | Done | answerComparison.v2 adds impact + citations with deterministic downgrade to NEEDS_REVIEW when unbacked; shown on Reveal. | 0 | – | – |
| 3.5 | Accuracy test script | Not started | No eval script, data or docs/eval-log.md yet. Needs Shilpa’s 40 pairs (27 Nov) and Sukdda’s 30 test pairs. | 4 | Medium | Wk B |
| 3.6 | Reveal screen + overrides | Done | Reveal view (panel + full page); verdict override saved and audited. | 0 | – | – |
## Week 4 · agree, MCP and test check (16 h left)


| **ID** | **Task** | **Status** | **What is built / what is left** | **Hours left** | **Effort** | **When** |
| --- | --- | --- | --- | --- | --- | --- |
| 4.1 | Agreement, write-back, versions | Done | PM approval, AI-drafted examples, edits, versioned issue property (v1, v2 + history), audit, and panel/UI views. | 0 | – | – |
| 4.2 | Five MCP tools | Done | All 5 tools with guard, schemas, blindness/Judge isolation (task 5.4), current example version, and example_version STALE_REPORT check. | 0 | – | – |
| 4.3 | Test check engine | Done | COVERED / CONTRADICTS / MISSING, overrides, history. Left: run the PAY-318 sample report once demo data exists. | 1 | Low | Wk A |
| 4.4 | Agree + Test check screens | Done | Both screens show 3 separate statuses (Agreement, Reported tests, Code: Not inspected) and block all-green when contradictions exist. | 0 | – | – |
| 4.5 | Real AI agent end to end via MCP | Done | Admin enabled tools and live MCP calls verified (plus recorded MCP trace in Judge Mode). | 0 | – | – |
| 4.6 | Judge mode | Done | Logic, JUDGE-SAMPLE screens, recorded MCP replay preview, and isolation/fixture verification tests complete. | 0 | – | – |
## Week 5 · finish, harden and freeze (29 h left)


| **ID** | **Task** | **Status** | **What is built / what is left** | **Hours left** | **Effort** | **When** |
| --- | --- | --- | --- | --- | --- | --- |
| 5.1 | Settings page | Cut | Cut to make room for the bonus-prize work. Keep the existing “About and privacy” view. | 0 | – | – |
| 5.2 | Rovo chat actions | Done | Built and tested (live check in 1.4). | 0 | – | – |
| 5.3 | Accuracy fixes from evaluation | Not started | After 3.5 and Sukdda’s runs. | 5 | Medium | Wk C |
| 5.4 | End-to-end run and fixes | Not started | Whole PAY-318 loop twice in a row. | 4 | Medium | Wk B |
| 5.5 | Review Sukdda’s pull requests | Not started | Sukdda starts 1 Dec. | 3 | Medium | Wk B |
| 5.6 | Feature-complete demo (Fri 11 Dec) | Not started | Charvi signs off. | 1 | Low | Wk C |
| 5.7 | Install link + fresh-install test | Not started | Production deploy, share link, new site test. | 4 | Medium | Wk C |
| 5.8 | Security fixes | Not started | From Sukdda’s security tests. | 5 | Medium | Wk C |
| 5.9 | Bug fixes | Not started | – | 5 | Medium | Wk C |
| 5.10 | Freeze v1.0.0 (Tue 15 Dec) | Not started | – | 2 | Low | Wk C |
## Week 6 · support and submit (34 h left)


| **ID** | **Task** | **Status** | **What is built / what is left** | **Hours left** | **Effort** | **When** |
| --- | --- | --- | --- | --- | --- | --- |
| 6.1 | Recording support (16–17 Dec) | Not started | – | 6 | Medium | Wk D |
| 6.2 | README, architecture, install guide | Done | Updated README.md with overview, Mermaid architecture diagram, distribution/install guide, seed commands, and 60s Judge Mode path. | 0 | – | – |
| 6.3 | Technical text for Devpost | Not started | For Shilpa by Fri 18 Dec. | 2 | Low | Wk D |
| 6.4 | Judge guide (with MCP admin step) | Not started | – | 1 | Low | Wk D |
| 6.5 | Bug fixes only | Not started | – | 9 | High | Wk D |
| 6.6 | Public code copy | Done | Token revoked and `.env` untracked (`git rm --cached .env`, already ignored in `.gitignore`). | 0 | – | – |
| 6.7 | Contingency + on call 21 Dec | Not started | – | 12 | High | Wk D |
## New tasks from this review (9 h)


| **ID** | **Task** | **Status** | **What is built / what is left** | **Hours left** | **Effort** | **When** |
| --- | --- | --- | --- | --- | --- | --- |
| N1 | Revoke Jira API token; remove .env from git | Critical | .env with JIRA_API_TOKEN is committed since the first commit and pushed to GitHub. | 1 | Low | Today |
| N2 | Commit and push today’s work; small daily commits | New task | Only 6 commits; many files changed but not committed. | 1 | Low | Today |
| N3 | Fix the 2 failing tests | New task | customUiCompliance: animation outside reduced-motion rule; guide images out of date. | 1 | Low | Wk A |
| N4 | Close open verification tasks | New task | judge-mode 5, test-and-bug-check 8, global-page-ui 15. | 5 | Medium | Wk A |
| G0 | Set up Gemini (GEMINI.md, checks script, git hook) | New task | Replaces Kiro steering and hooks so Gemini follows the same rules. | 1 | Low | Today |
| N5 | Stop new UI polish; skip 36 optional property tests | New task | Decision only. Focus on the demo loop. | 0 | – | Today |
## New tasks for hackathon requirements and bonus prizes (13 h)


| **ID** | **Task** | **Status** | **What is built / what is left** | **Hours left** | **Effort** | **When** |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | AI model route: Gemini by default, Forge LLM optional, cost cap | New: hackathon requirement | Forge LLM is charged to the app owner and no credits are given; today the gateway calls it first. Make Gemini the default (key stored encrypted), Forge LLM a setting, and cap AI calls per round. | 2 | Low | Wk A |
| R2 | Teamwork Graph evidence (bonus prize) | New: hackathon requirement | Already reads past bugs from Teamwork Graph with a JQL fallback. Show the source on screen (“via Teamwork Graph”) and test on a fresh site. | 3 | Medium | Wk B |
| R3 | Marketplace listing submitted (bonus prize) | New: hackathon requirement | Needs a listing or a Marketplace review ticket link. Vendor account, listing text, privacy and security answers, screenshots. Start early: review takes time. | 5 | Medium | Wk B |
| R4 | Rovo agent scene + write-up (bonus prize) | New: hackathon requirement | rovo:agent with 2 actions exists. Record it starting a round and summarising a result in Rovo Chat. | 1 | Low | Wk B |
| R5 | Design consistency pass | New: hackathon requirement | Same words, colours and statuses on the panel, full page and global page; empty, loading and error states everywhere (with Sukdda). | 2 | Low | Wk C |
# 3. Every hackathon requirement, mapped to a task
From the Codegeist 2026 rules page. Each row must be true before Shilpa submits on Mon 21 Dec.

| **Requirement** | **How we meet it (task)** | **Status** | **Owner** | **Due** |
| --- | --- | --- | --- | --- |
| Build on Forge and use an Atlassian product | Jira issue panel, project page, global page; Confluence pages; Rovo; Teamwork Graph | Done | Emma | – |
| Installation link + all instructions for judges | 5.7 install link, 6.4 judge guide, fresh-install test with 3 testers (Sukdda) | Not started | Emma / Sukdda | 15 Dec |
| Demo video under 5 minutes, public on YouTube, shows the app and bonus-prize specifics | 6.1 recording support; MCP, Rovo and Teamwork Graph scenes (4.5, R4, R2) | Not started | Charvi / Shilpa | 19 Dec |
| Category named | Apps for Software Teams | Done | Shilpa | 21 Dec |
| Bonus prizes named, with materials for each | Agents (R4), MCP (4.5), Teamwork Graph (R2), Marketplace (R3) | Partly done | Emma / Shilpa | 18 Dec |
| Explain how it meets the technology requirement | 6.3 technical text | Not started | Emma | 18 Dec |
| Devpost form complete before 22 Dec 12:00 PST | Shilpa submits Mon 21 Dec | Not started | Shilpa | 21 Dec |
| No third-party trademarks or music; no secrets | N1 token removed; recording checklist | Critical | Emma / Charvi | Today |
| Forge LLM is charged to us (no credits) | R1 Gemini default + cost cap | New: hackathon requirement | Emma | 1 Dec |
## Bonus prizes: we qualify for all four


| **Bonus prize** | **What we use** | **Today** | **To finish** |
| --- | --- | --- | --- |
| Best Agents (Rovo) | rovo:agent with start_round and get_round_result actions | Built | R4: record it in Rovo Chat; 1 paragraph write-up |
| Best app with Atlassian MCP | rovo:mcp with 5 tools; the AI agent answers and reports tests | Built, not yet run live | 4.5: real AI agent run; recorded replay in Judge mode |
| Best Teamwork Graph integration | Reads past bugs from Teamwork Graph (JQL fallback) | Built, not shown | R2: show the source on screen; test on a fresh site |
| Best Marketplace published app | Submit for listing; give the review ticket link | Not started | R3: start by 2 Dec |
# 4. What full marks needs, per judging criterion
Each criterion is worth 20%. Score today is about **82/100**. If every task below is done and the numbers are real, the plan meets the full-marks standard on all five. No plan can promise a score: judges compare against other entries.

| **Criterion (20)** | **Now** | **Full marks needs** | **Tasks** |
| --- | --- | --- | --- |
| Technical implementation | 17 | Real MCP run with an AI agent; all Forge modules working on a fresh site; CI green; no secrets; versions and stale checks; cost-safe AI | N1, N3, 1.9, R1, 4.5, 4.1, 4.2, 3.3, 5.7, 5.8 |
| Design | 16 | One consistent look across panel, full page and global page; three-part status bar; every empty, loading and error state; keyboard friendly | 4.4, R5, N4 |
| Potential impact | 15 | Measured accuracy (eval log), two pilot teams, a context test, and a clear cost of the problem | 3.5, 5.3, pilots (Charvi, Shilpa) |
| Innovation / idea | 18 | People and the AI agent answer privately, then the agent is checked against what they agreed; impact backed by evidence; name competitors and the difference | 3.4, 4.5, Devpost text |
| Presentation | 16 | Build matches the “Charged Twice” script: PAY-318 data, versions, impact level, “Code: not inspected”; real MCP and Rovo scenes; Judge mode in 60 seconds | 2.6, 4.4, 4.6, R4, 6.1, 6.4 |
# 5. How to work with Gemini
Use **Gemini CLI** in the VS Code terminal (or Gemini Code Assist agent mode in VS Code). Kiro’s Spec mode and hooks do not run in Gemini, so we copy them: GEMINI.md replaces the steering files, a written spec replaces Spec mode, and an npm script plus a git hook replace Kiro hooks.
## G0 · One-time set-up (1 hour, today)
1. Install: `npm install -g @google/gemini-cli`, then run `gemini` in the repo folder and sign in.

2. Create `GEMINI.md` at the repo root with the prompt below (Gemini reads it on every request). Keep `AGENTS.md` and `.kiro/steering` as they are.

3. Add to package.json: `"check": "npm run lint && jest --silent"`.

4. Add a git pre-commit hook that runs `npm run check` (ask Gemini: “Add a husky pre-commit hook that runs npm run check”).

5. Start Gemini with checkpoints on (`gemini --checkpointing`) so you can undo a bad change with `/restore`.

6. Never paste the Jira token, API keys or .env into Gemini.

**Prompt to create GEMINI.md**

`Read @.kiro/steering/product.md @.kiro/steering/tech.md @.kiro/steering/structure.md and`

`@AGENTS.md. Write one GEMINI.md at the repo root that merges them into: product rules, tech`

`stack and Forge rules, folder structure, coding and test rules, and these hard rules: answers`

`stay private until reveal (only src/services/privacy.js returns answer text); only the PM`

`approves; never claim code is verified; never invent Forge modules (cite developer.atlassian.com);`

`never put secrets in code or logs; every change has tests. Keep it under 150 lines.`

## The routine for every task
1. **Big task (over 3 h): spec first.** Ask Gemini to write `requirements.md`, `design.md` and `tasks.md` into `.kiro/specs/<feature>/` (same format as Emma’s existing specs). Review them; send requirements to Charvi.

2. **Then one task at a time:** “Implement task 1 from @.kiro/specs/<feature>/tasks.md. Plan first and wait for my OK.”

3. **Point Gemini at the right files** with `@path`, e.g. `@src/mcp/reportTests.js`. It works better than letting it search.

4. **Read every change** before accepting. If it touches privacy, approval or MCP checks, read it twice.

5. **Check:** `npm run check`, then `forge deploy` + `forge tunnel` and try it in Jira.

6. **Commit and push the same day**, small: `git commit -m "feat(4.1): example versions"`.

7. **If Gemini goes in circles twice:** stop, `/restore`, give it a smaller step, or ask in the team chat.

**Every prompt in section 7 ends with this (added for you):** “Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change unrelated files. Add or update tests, run npm run check and show me the result.”

# 6. Updated week-by-week plan


| **Week** | **Dates** | **Goal** | **Tasks** | **Hours** |
| --- | --- | --- | --- | --- |
| Wk A | Today – Tue 1 Dec | Make it safe, real and on the demo story | 1.4 Rovo agent check1.9 Pipeline and PR flow2.6 Demo data script3.3 Close round + story-change warning4.3 Test check engine4.4 Agree + Test check screens4.5 Real AI agent end to end via MCP4.6 Judge modeN1 Revoke Jira API token; remove .env from gitN2 Commit and push today’s work; small daily commitsN3 Fix the 2 failing testsN4 Close open verification tasksG0 Set up Gemini (GEMINI.md, checks script, git hook)R1 AI model route: Gemini by default, Forge LLM optional, cost cap | 27 |
| Wk B | Wed 2 – Tue 8 Dec | Close the gaps to the demo script; full loop works | 3.4 Comparison + impact level (spec)3.5 Accuracy test script4.1 Agreement, write-back, versions4.2 Five MCP tools5.4 End-to-end run and fixes5.5 Review Sukdda’s pull requestsR2 Teamwork Graph evidence (bonus prize)R3 Marketplace listing submitted (bonus prize)R4 Rovo agent scene + write-up (bonus prize) | 30 |
| Wk C | Wed 9 – Tue 15 Dec | All features done Fri 11; harden; freeze Tue 15 | 5.3 Accuracy fixes from evaluation5.6 Feature-complete demo (Fri 11 Dec)5.7 Install link + fresh-install test5.8 Security fixes5.9 Bug fixes5.10 Freeze v1.0.0 (Tue 15 Dec)6.2 README, architecture, install guideR5 Design consistency pass | 26 |
| Wk D | Wed 16 – Mon 21 Dec | Recording, documents, submit | 6.1 Recording support (16–17 Dec)6.3 Technical text for Devpost6.4 Judge guide (with MCP admin step)6.5 Bug fixes only6.6 Public code copy6.7 Contingency + on call 21 Dec | 32 |
*Total left: 115 hours. Emma has about 40 hours a week, so each week has spare time. If a week slips, cut in this order: global page polish → 4.1 visible story section → R5 design pass. Never cut: N1, 4.5 real MCP run, 3.5 accuracy numbers, 5.7 install, R3 listing.*

# 7. How to do the open tasks (Gemini prompts)
### N1 · Revoke the token and remove .env (today, 1 h)
1. id.atlassian.com → Security → API tokens → revoke the token in .env; create a new one and put it only in your local .env.

2. In the repo: `git rm --cached .env` then `git commit -m "chore: stop tracking .env"` and `git push`.

3. Before the repo is public: `pip install git-filter-repo`, then `git filter-repo --path .env --invert-paths` and force-push (tell the team first), or publish a fresh copy without history.

**Done when:** the old token no longer works and `git ls-files | grep .env` prints nothing.
### N3 · Fix the 2 failing tests (1 h)
1. Run `npx jest static/symmetry-app/src/static/customUiCompliance.test.js`.

2. Run `npm run guide:images` to regenerate the images.

**Gemini prompt**

`In @static/symmetry-app/src/static/customUiCompliance.test.js the test "walkthrough CSS animates only inside the no-preference media query" fails. Fix the CSS:`

`move every animation and transition rule into @media (prefers-reduced-motion: no-preference).`

`Do not change the test. Run the test file again and show me it passes.`

` `

`Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change`

`unrelated files. Add or update tests, run npm run check and show me the result.`

**Done when:** `npm test` shows 0 failures.
### 1.9 · GitHub Actions CI (1 h)
**Gemini prompt**

`Add .github/workflows/ci.yml: on push and pull_request to main, Node 20, npm ci, npm run lint,`

`npx jest --ci. Cache npm. Do not add secrets. Also install and build static/symmetry-app if its`

`tests need it. Show me the file.`

` `

`Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change`

`unrelated files. Add or update tests, run npm run check and show me the result.`

**Done when:** a green check appears on GitHub for the latest commit.
### 2.6 · Demo data: PAY-318 (2 h)
1. Agree the story set with Charvi first.

**Gemini prompt**

`Update @scripts/seed-jira.js to seed (labelled as seed data, safe to re-run with --reset):`

`BUG-512 "Customer charged twice after bank timeout" and BUG-488 "Automatic retry created a`

`duplicate payment" (component Checkout, label payments), and story PAY-318 "Pay by card at`

`checkout": "As a customer, I can pay by card. If the payment fails, I see an error and can try`

`again." Acceptance criteria: valid card accepted; success shows confirmation; failure shows an`

`error with Try again. Link the story to both bugs (Relates). Keep the old wallet data behind a`

`--wallet flag. Update the seed test.`

` `

`Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change`

`unrelated files. Add or update tests, run npm run check and show me the result.`

**Done when:** one command rebuilds PAY-318 and the risk panel shows the 2 past bugs.
### 4.5 · Real MCP run with an AI agent (4 h)
1. Use Kiro or Gemini CLI as the MCP client (add the Symmetry MCP server to ~/.gemini/settings.json under mcpServers, or Kiro’s MCP settings).

2. Site admin: Admin → Apps → Sites → Connected apps → enable the Symmetry MCP tools.

3. Connect the client to the app’s MCP server and sign in.

4. Run the prompt in the agent chat. Screen-record it (this is the video’s MCP scene and the Judge replay).

**Gemini prompt**

`Using the Symmetry MCP tools: call get_open_questions for PAY-318 and answer each question as a`

`typical developer would. After the PM approves, call get_agreed_examples, then report_tests with`

`these 5 tests: test_timeout_response (expects FAILED), test_retry_after_timeout (expects a new`

`charge), test_late_success_marks_paid, test_card_declined_shows_error, test_valid_card_accepted.`

`Then call get_test_check and show me the result.`

` `

`Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change`

`unrelated files. Add or update tests, run npm run check and show me the result.`

**Done when:** the agent’s answers appear in the reveal and get_test_check shows 2 contradictions; spec task 7.4 ticked.
### 3.3 · Story changed after the round started (3 h)
**Gemini prompt**

`In @src/services/roundService.js and @src/storage/stateMachine.js: when a round starts, store a hash of the story summary, description and acceptance criteria.`

`On every read of the round and before approval, compare with the current story. If it changed:`

`set the round to STALE, show "The story changed after this round started" with Restart and`

`Continue anyway (PM only), and block approval until the PM confirms. Audit the decision. Unit`

`tests for unchanged, changed, and PM confirm.`

` `

`Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change`

`unrelated files. Add or update tests, run npm run check and show me the result.`

**Done when:** editing PAY-318 during a round shows the warning and blocks approval.
### 4.1 + 4.2 · Example versions and stale test reports (7 h)
**Gemini prompt**

`Read @src/services/jiraWriter.js @src/services/agreedExamplesReader.js @src/mcp/getAgreedExamples.js`

`@src/mcp/reportTests.js @src/mcp/schemas.js @src/services/testCheckService.js. Add versions to agreed examples: the first approval is version 1; any later edit by the PM`

`creates version 2 and keeps version 1 in history (audit). get_agreed_examples returns only the`

`current version and its number. report_tests gets a required example_version; if it is older`

`than the current version, store the report as STALE_REPORT and tell the agent to re-read the`

`examples. Show the version in the Agree and Test check screens. Update schemas, tests and the`

`MCP tool descriptions. Then finish mcp-tools task 5.4.`

` `

`Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change`

`unrelated files. Add or update tests, run npm run check and show me the result.`

**Done when:** approve → v1; edit → v2 with v1 kept; a report against v1 shows STALE_REPORT.
### 3.4 · Impact level backed by evidence (3 h)
**Gemini prompt**

`Read @src/ai/prompts/answerComparison.v1.js @src/ai/tasks/answerComparison.js @src/ai/schemaValidator.js.`

`Extend the comparison result with impact: CRITICAL, HIGH, MEDIUM, LOW or NEEDS_REVIEW and a`

`one-line reason. HIGH or CRITICAL is only allowed when it cites a source from the context (a`

`past bug key, a Confluence page or the story text); otherwise downgrade to NEEDS_REVIEW. Show it`

`on the reveal as "High impact · backed by BUG-512". Validate with the schema; add tests for the`

`downgrade rule. Bump the prompt to answerComparison.v2.`

` `

`Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change`

`unrelated files. Add or update tests, run npm run check and show me the result.`

**Done when:** the PAY-318 timeout question shows High impact backed by BUG-512.
### 4.4 · Three-part status bar (1 h)
**Gemini prompt**

`On the Test check screen (@src/frontend/components/TestCheckResult.jsx and @static/symmetry-app/src/views/TestCheckView.jsx) show three separate statuses: Agreement`

`(Approved / Open / Stale), Reported tests (Not reported / Consistent / Contradictions /`

`Incomplete / Stale report) and Code: Not inspected. Never show an all-green "verified" state`

`while any contradiction is open. Add a test for that rule.`

` `

`Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change`

`unrelated files. Add or update tests, run npm run check and show me the result.`

**Done when:** the PAY-318 run shows Approved · Contradictions · Code: not inspected.
### 3.5 · Accuracy test script (4 h)
1. Wait for Shilpa’s tests/eval/answer_pairs.jsonl (27 Nov) and Sukdda’s test_pairs.jsonl.

**Gemini prompt**

`Using @src/ai/tasks/answerComparison.js and @src/ai/tasks/testMatcher.js, create scripts/eval/compare_eval.js and test_match_eval.js plus "eval" in package.json. Read`

`the JSONL files, run the real comparison and test-match tasks, and print recall of DIFFERENT,`

`false-agreement rate, false-alert rate and citation validity. Append date, prompt version,`

`model and numbers to docs/eval-log.md. Add a --context story_only|full flag for the context`

`test. Never invent numbers.`

` `

`Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change`

`unrelated files. Add or update tests, run npm run check and show me the result.`

**Done when:** `npm run eval` writes a dated entry to docs/eval-log.md.
### R1 · AI model route and cost cap (2 h)
1. Get a Gemini API key; run `forge variables set --encrypt GEMINI_API_KEY <key>` (never commit it).

**Gemini prompt**

`Read @src/ai/gateway.js @src/ai/providers/gemini.js @src/ai/providers/forgeLlm.js @manifest.yml.`

`Change the AI gateway provider order: Gemini first when GEMINI_API_KEY is set, Forge LLM only`

`when a project setting enables it (default off, because Forge LLM is charged to the app owner),`

`OpenAI as optional backup. Declare the Gemini host under permissions.external.fetch in`

`manifest.yml. Add a cap of 12 AI calls per round and 3 retries; when the cap is hit, return the`

`safe fallback. Judge mode must make zero AI calls. Update gateway tests.`

` `

`Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change`

`unrelated files. Add or update tests, run npm run check and show me the result.`

**Done when:** a full PAY-318 round runs on Gemini and the call count per round is logged and capped.
### R2 · Teamwork Graph evidence (3 h)
**Gemini prompt**

`Read @src/services/contextService.js @src/services/riskService.js. In the risk panel and the reveal, label each past bug with where it came from: "via Teamwork`

`Graph" or "via Jira search (fallback)". Log which path was used. Add a test for both labels.`

`Then install on a fresh developer site and check the Teamwork Graph path works with the`

`declared read:graph scope; write the result in docs/teamwork-graph.md.`

` `

`Plan first and wait for my OK. Cite the Forge docs for any module or API. Do not change`

`unrelated files. Add or update tests, run npm run check and show me the result.`

**Done when:** the PAY-318 risk panel shows BUG-512 “via Teamwork Graph” on a fresh site.
### R3 · Marketplace listing (5 h, start by 2 Dec)
1. Charvi creates the Marketplace vendor (partner) account.

2. Emma prepares the app for distribution and answers the privacy and security questions (what data is stored, where, for how long; which AI provider is called).

3. Write the listing: name, tagline “Align intent. Verify execution.”, 3 highlights, screenshots, support email, privacy policy link.

4. Submit for review and save the review ticket link for Shilpa.

**Done when:** the listing is submitted and the review ticket link is in docs/devpost/.
### R4 · Rovo agent scene (1 h)
1. Open Rovo Chat on the dev site.

2. Ask: “Start a Symmetry round for PAY-318”, then later “What is the result of the Symmetry round on PAY-318?”

3. Screen-record both; send to Charvi.

**Done when:** both answers work live and the clip is with Charvi.
# 8. Definition of done for every task
1. The “Done when” line is true and checked on your dev site.

2. Tests added or updated; `npm test` and lint pass; CI green.

3. Committed and pushed the same day, in a small commit.

4. Status updated in this plan and the team sheet.
