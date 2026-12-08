# Mindmerge for Jira

Mindmerge helps product, engineering, QA, and AI coding agents align on a Jira story **before implementation starts** — and verify reported tests against agreed behaviour afterward.

When multiple roles read the same vague ticket independently, each assumes a different edge-case rule. Mindmerge spots risky stories, gathers **blind, independent answers** to targeted clarification questions, clusters disagreements with **evidence-grounded impact ratings**, records versioned **Given / When / Then** agreed examples on the Jira issue property, and exposes them to AI coding agents (Rovo / Kiro) over Forge MCP.

---

## Key Capabilities

1. **Risk Scoring (`contextService` + `riskService`)**: Flags missing acceptance criteria, vague terms (`"appropriate"`, `"fast"`), and related past bugs (via Teamwork Graph / Jira issue links & JQL fallback) before coding begins.
2. **Blind Clarification Rounds (`roundService`)**: PM, Dev, QA, and invited AI teammates answer clarification questions independently. No teammate's answers are visible until everyone answers or the PM closes the round (`CLOSED -> REVEALED`).
3. **Stale-Story Guard**: Hashes story summary, description, and acceptance criteria at round start; flags the round **STALE** if the story changes mid-round and blocks approval until the PM confirms **Continue anyway** or **Restart**.
4. **AI Comparison & Evidence-Backed Impact (`answerComparison.v2`)**: Clusters answers anonymously (`A..E`) into `AGREED`, `DIFFERENT`, or `UNCLEAR`, with impact levels (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `NEEDS_REVIEW`). Claims of `HIGH` or `CRITICAL` impact require a cited context source (bug key, Confluence page, or story ref) or are downgraded to `NEEDS_REVIEW`.
5. **Versioned Agreed Examples (`symmetry.agreedExamples` issue property)**: Stores approved Given/When/Then examples as versioned read-only truth (`v1`, `v2`, ...) directly on the Jira issue property (never rewriting the story description).
6. **Test Check & Stale Report Detection**: QA engineers and MCP agents report tests (`report_tests` with `example_version`). Checks against outdated example versions are recorded as `STALE_REPORT` with three-part verification status (`Agreement`, `Reported tests`, `Code: Not inspected`).
7. **Bug Check**: Links incoming bugs back to stories whose agreed examples may cover them.
8. **Judge Mode Sandbox (`JUDGE-SAMPLE`)**: Try the entire workflow in ~60 seconds with simulated teammates and zero writes to live Jira issues.

---

## Architecture

```mermaid
flowchart LR
  Jira["Jira Story / Bug (UI Kit Issue Panel)"] -->|"asUser() reads"| Context["Context & Risk Service"]
  Global["Global Page (Custom UI React App)"] -->|"Resolvers"| RoundSvc["Round & Resolution Services"]
  MCP["Coding Agent (Kiro / Rovo MCP)"] -->|"get_agreed_examples / report_tests"| McpTools["5 Guarded MCP Tools"]
  RoundSvc -->|"Forge Async Events"| Workers["AI Workers (Questions, Compare v2, Drafts, Test Match)"]
  Workers -->|"Gateway + Schema Validation"| AI["Forge LLM / Fallback Providers"]
  RoundSvc -->|"asApp() after asUser() EDIT check"| Prop["Jira Issue Property (symmetry.agreedExamples v1, v2...)"]
  RoundSvc <-->|"KVS / Custom Entities"| Store["Storage + Audit Log (zero answer text)"]
```

- **Auth & Privacy**: Every live read uses `api.asUser()`. Writes go exclusively through `src/services/jiraWriter.js` after permission verification. Player identities are stripped before any AI call (`A..E` labels only) and before `REVEALED`.
- **Two Views**:
  - **Issue Panel (`src/frontend/`)**: Atlassian `@forge/react` UI Kit components right inside Jira stories and bugs.
  - **Global App (`static/symmetry-app/`)**: Vite + React Custom UI hub (`Home`, `Start Round`, `Round Detail`, `Agreed Examples`, `Test Check`, `Bug Check`, `Judge Mode`).

---

## Quick Demo: 60-Second Judge Mode

1. Open **Apps -> Mindmerge** in Jira and click **Judge Mode** (or click **Try Judge Mode** inside any Jira Story panel).
2. Click **Start Judge Mode round** to launch an isolated `JUDGE-SAMPLE` sandbox round (nothing touches real Jira issues).
3. Answer the 4 checkout/discount clarification questions alongside **Sim PM**, **Sim Dev**, and **Sim QA**.
4. View the **Reveal** verdicts (`AGREED`, `DIFFERENT`, `UNCLEAR`), evidence-backed impact levels, draft Given/When/Then resolution, and the **Recorded MCP & Test Check preview**.

---

## Installation & Distribution

1. Install from the Atlassian Developer Console **Installation link** (Production) onto your Jira Cloud site, **or** deploy your own Forge copy:

```bash
npm install
npm run build:ui
forge deploy --non-interactive -e development
forge install --non-interactive --site <your-site>.atlassian.net --product jira --environment development
```

2. **(Optional) Seed the `PAY-318` checkout demo issues**:

```bash
cp .env.example .env
# Fill in JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN (Jira Cloud API token), JIRA_PROJECT_KEY
node --env-file=.env scripts/seed-jira.js --dry-run
node --env-file=.env scripts/seed-jira.js --reset
```

Use `--wallet` to seed the legacy wallet scenario instead of `PAY-318`.

---

## Development & Tests

```bash
npm run build:ui   # Build the Tailwind-enabled static/symmetry-app bundle
npm run lint       # ESLint across src/ and Custom UI
npm test           # Jest unit & static compliance test suite
forge lint         # Validate Forge manifest & resources
```
