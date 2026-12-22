# MindMerge for Jira

> **AI makes software development faster. MindMerge makes sure we're building the right thing.**
>
> **Different minds. One intent.** MindMerge checks that the people and AI coding agents building a Jira story picture the same outcome, **before anyone writes code**. Then it checks that tests and bugs match what the team agreed.

**Our vision:** every team, and every AI agent, building from one shared intent, before a single line of code is written.

Built on **Atlassian Forge** for Codegeist 2026 · Category: Apps for Software Teams · Bonus prize entry: **Best app with Atlassian MCP** (also uses the Rovo agent).

| | |
|---|---|
| **Devpost** | https://devpost.com/software/symmetry-for-jira |
| **Demo video** | [Watch the 4.5-minute demo on YouTube](https://www.youtube.com/watch?v=aAXRr14Hb_4) |
| **Install** | [Install MindMerge on your Jira Cloud site](https://developer.atlassian.com/console/install/e6cf59f9-ca46-4804-878f-b7df50d22356?signature=AYABeDClHvPVh%2B1CPa6kMlVQCjkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB2Be6q5%2F9%2Bs29wBy%2BkQCR7AAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFRdk%2F3LpVQLSXdt%2FwIBEIA78%2B31jIQCd8inlgtSBa8YnmlJYHxUbHV93oLiYPHQPfLjBunQ7i0yqoa3OjxXjeP6Ih6tWImzNwfp%2BrgAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH6JmsCaGUTgG24SEN%2BoYEeAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMQsQ1%2FSWa1o%2FRWQnTAgEQgDt4GMqWkH2%2BB50r9crN4Ib21Iwx3fYyFBgycmAYBt8folCoxRP0u7ElqJvr%2B4xcryz7iiIk1h3nl7Q6PgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAVGP0q0bvSYt7RWOBjmdnNwAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyCg17RGnPD%2Bq2IXhwCARCAO3OzaSdAioLLi1WCfFBtPBlqi03Ad%2Be2lw87St1iRZ9Mit%2BGXwXjIvBQRKkyotG8AQRnEa4oJc0fX8bXAgAAAAAMAAAQAAAAAAAAAAAAAAAAACrfi9w289GaCtLeb54wa9X%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIluQp091Z9weBRld47Docp9DHzBtjADOuPDlN8gEAo7kk%2FKN8FuaRI0vrxxpAEOp7LIbZLnC4Qu1h4%2B4zzNUsQBVo%3D&product=jira) |
| **Presentation** | [Deck (PDF)](docs/MindMerge_Deck_v1.pdf) · [Deck (PowerPoint)](docs/MindMerge_Deck_v1.pptx) |
| **System design** | [System design v1](docs/MindMerge_System_Design_v1.docx) · [Architecture diagram](docs/MindMerge_Architecture.png) |

---

## The problem

The PM, the developer, the QA engineer and the AI coding agent all read the same story, agree with every word, and each picture a different outcome. A bank timeout becomes "failed" for one and "pending" for another, and the customer is charged twice. AI coding agents make it worse: they fill the gaps with a guess and write tests that pass against that guess.

MindMerge finds the disagreement while it is still a five-minute conversation.

## How it works

We call one pass an **intent alignment**. It has five steps, all inside Jira.

| Step | What happens |
|---|---|
| **1. Discover** | Nine explainable rules score each story from 0 to 20. A score of 6 or more suggests an intent alignment. AI can add up to two extra risks but never changes the score. Admins can switch individual rules off in Settings. |
| **2. Answer** | MindMerge writes 1 to 5 "what happens if…" questions (aiming for 3), each with a source. The PM, developer, QA, any custom roles and the AI agent answer **privately**. The server hides every answer until the reveal. |
| **3. Reveal** | An AI judge groups answers by expected outcome (AGREED, DIFFERENT, UNCLEAR) on anonymised answers, with the evidence side by side. Humans can override any verdict. |
| **4. Merge** | The PM approves Given / When / Then examples. They are saved on the Jira issue as a versioned issue property. If the story changes later, the agreement is marked **Out of date**. |
| **5. Verify** | **Test Check** compares reported tests with the agreed examples (COVERED, MISSING, CONTRADICTS, UNMATCHED). **Bug Check** compares a developer's private reading of a bug with QA's report and the agreement (SAME, DIFFERENT, UNCLEAR). |

MindMerge checks reported tests against the agreement. It does not run tests or review code.

### Working in the app

- **Intent Alignments page (global page).** Shows **Stories to align**: the stories that score at or above the threshold, loaded in batches of 25 with pagination and rows-per-page controls. Stories are listed from a cache, so the page stays fast when you come back to it.
- **Story details.** Open the details of any story from the list, with an **Open issue in Jira** button. Bug Check has the same button.
- **Invite players.** The invite dialog is a scrollable modal. The PM can invite people, custom roles and the AI agent, and saved teams ("invite presets") make repeat invites quick. The same person cannot be invited twice in the same human role. Invitations and alignment-open messages are sent as Jira email notifications.
- **Email links.** The alignment email includes a button and a direct link to the alignment, so invitees land on the right question.
- **Settings (admins).** Light or dark theme, which Discover rules are on, whether AI risk suggestions run on risky stories, custom roles and saved teams, and **Reset alignments** to clear the alignments on the site. Only users allowed to edit settings can change them.

---

## Try it in 90 seconds: the MindMerge Challenge

1. Open **Apps → MindMerge for Jira** in Jira.
2. Click **MindMerge Challenge** in the sidebar and start the sample intent alignment.
3. Answer 5 questions about the story *"Customers can cancel their subscription anytime"* (SUB-77) next to simulated teammates: Sarah (PM), James (developer), Olivia (QA) and an AI coding agent.
4. Open the reveal to see where they disagreed, then the draft agreement and a preview of the MCP and Test Check flow.

The Challenge uses bundled sample data. It needs no setup and never writes to a real Jira issue.

---

## Connect your AI coding agent (MCP)

MindMerge runs its own MCP server through the Forge `rovo:mcp` module. Any MCP client that supports remote servers can connect.

### The five tools

| Tool | What the agent does |
|---|---|
| `get_open_questions` | Reads the questions it was invited to answer for a story. |
| `submit_answer` | Answers privately, like every teammate. |
| `get_agreed_examples` | Reads the approved examples and their version. If nothing is approved, it is told: *"No approved examples exist. This story has not been aligned yet."* |
| `report_tests` | Reports its tests against a version of the agreement (up to 50 per call). |
| `get_test_check` | Gets back which examples are covered, missing or contradicted, so it knows what to fix. |

The agent goes through the same checks as a person. It must be invited as an AI player, it only sees Jira issues its user can see, it never sees other answers before the reveal, and every call is written to the audit log.

### Set up (about 5 minutes)

1. **A site admin turns the tools on, once.** Go to **Atlassian Administration → Apps → Sites → your site → Connected apps → MindMerge → View app details → Tools** and turn on all 5 tools. MCP tools are off by default, and the labels can differ slightly because Rovo MCP is in Preview.
2. **Copy the server URL.** In MindMerge, open **MCP tools** in the sidebar and pick your agent. The URL has the form `https://mcp.atlassian.com/forge/<appId>`. Use the Copy button so you get the right one for your installation.
3. **Add it to your agent and sign in with your Atlassian account.**

   Claude Code:
   ```bash
   claude mcp add --transport http mindmerge "https://mcp.atlassian.com/forge/<appId>"
   ```

   Kiro (`mcp.json`, from the command palette: **Kiro: Open user MCP config (JSON)**):
   ```json
   {
     "mcpServers": {
       "mindmerge": {
         "url": "https://mcp.atlassian.com/forge/<appId>"
       }
     }
   }
   ```
   If Kiro reports a scope error, add `"oauthScopes": []` to the entry. The in-app guides also cover Claude Desktop, Codex and VS Code.
4. **Make the first call**, for example: *"Call get_agreed_examples for PROJ-123."* MindMerge only lets a PM invite an AI player whose agent has already connected, and this call marks the account as connected.

A person can hold a human role and the AI role in the same alignment, so one admin on a one-user site can test the whole loop alone.

### Agent skill (optional)

[`skills/mindmerge/SKILL.md`](skills/mindmerge/SKILL.md) is an open-source skill file that teaches a coding agent how to use the five tools: read the approved version first, stop and ask when the story is not aligned yet, answer questions privately, report tests with the version number, and fix contradictions. It is plain Markdown, so you can add it to any agent.

- **Claude Code:** copy the folder to `~/.claude/skills/mindmerge/`.
- **Kiro and other agents:** copy the text into your steering or instructions file.

### Rovo agent

In Rovo Chat, choose the **MindMerge** agent to start an intent alignment on a story (`start_round`) or to read how it is going (`get_round_result`). Answering, the reveal and approval happen in the Jira panel. Results never include answers before the reveal.

---

## Architecture

MindMerge runs entirely on Atlassian Forge. There is no external server and no outside network access.

```mermaid
flowchart LR
  Jira["Jira issue panel (UI Kit)"] -->|"asUser() reads"| Context["Context and risk service"]
  Global["Global page (Custom UI)"] -->|"Resolvers"| Services["Alignment, resolution and settings services"]
  Agent["AI coding agent (Kiro, Claude Code, Codex...)"] -->|"MCP"| Tools["5 guarded MCP tools"]
  Rovo["Rovo Chat agent"] -->|"2 actions"| Services
  Tools --> Services
  Services -->|"Forge Events queues"| Workers["Workers: questions, comparison, drafts, test match, bug compare"]
  Workers -->|"AI gateway + schema validation"| LLM["Forge LLM"]
  Services -->|"asApp() after PM approval"| Prop["Jira issue property: agreed examples v1, v2..."]
  Context -->|"Jira links and JQL (Teamwork Graph optional)"| TWG["Related bugs and stories"]
  Services <--> Store["Forge KVS: alignments, answers, audit log"]
```

| Forge feature | Used for |
|---|---|
| `jira:issuePanel` (UI Kit) | Run an alignment, Test Check or Bug Check on a story or bug |
| `jira:globalPage` (Custom UI, React + Vite) | The full app |
| `jira:projectPage` (UI Kit) | Full-width reveal view |
| `rovo:mcp` + 5 `action` modules | The MCP tools |
| `rovo:agent` + 2 `action` modules | The Rovo Chat agent |
| `llm` (Forge LLM, Claude) | Six AI tasks, all inside Atlassian |
| `consumer` queues (`@forge/events`) | Question writing, comparison, drafting, test matching, bug comparison |
| `trigger` on `avi:jira:created:issue` | Start a Bug Check when a bug is created |

### Security and privacy

- **Blind answers are enforced on the server.** One function (`src/services/privacy.js`) builds every answer view and returns only the caller's own answers until the reveal. The same function serves the UI resolvers and the MCP tools.
- **Jira and Confluence are read with `asUser()`**, so nobody sees a story they could not open in Jira. `asApp()` is used only for internal storage and for the PM-approved write of the agreed examples. `src/services/jiraWriter.js` is the only module allowed to write to Jira, and a static test enforces it.
- **People decide.** Only the PM can approve a write-back, and the approver's account ID is stored and audited. Every AI verdict shows its evidence and can be overridden.
- **AI safety.** Jira text, Confluence text and answers are wrapped as untrusted data, the model is given no tools, and player names and roles are removed before comparison. Responses are checked against a JSON schema, retried once, then replaced by a safe default.
- **Data stays inside Atlassian.** All AI runs on Forge LLM, and `manifest.yml` declares no `permissions.external` block. Notifications use Jira's own notification API (`send:notification:jira`), so no outside email or webhook service is called.
- **Sandbox isolation.** Challenge data is stored as sandbox records and never touches real issues.

---

## Install and run

### For judges

Use the [**installation link**](https://developer.atlassian.com/console/install/e6cf59f9-ca46-4804-878f-b7df50d22356?signature=AYABeDClHvPVh%2B1CPa6kMlVQCjkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB2Be6q5%2F9%2Bs29wBy%2BkQCR7AAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFRdk%2F3LpVQLSXdt%2FwIBEIA78%2B31jIQCd8inlgtSBa8YnmlJYHxUbHV93oLiYPHQPfLjBunQ7i0yqoa3OjxXjeP6Ih6tWImzNwfp%2BrgAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH6JmsCaGUTgG24SEN%2BoYEeAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMQsQ1%2FSWa1o%2FRWQnTAgEQgDt4GMqWkH2%2BB50r9crN4Ib21Iwx3fYyFBgycmAYBt8folCoxRP0u7ElqJvr%2B4xcryz7iiIk1h3nl7Q6PgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAVGP0q0bvSYt7RWOBjmdnNwAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyCg17RGnPD%2Bq2IXhwCARCAO3OzaSdAioLLi1WCfFBtPBlqi03Ad%2Be2lw87St1iRZ9Mit%2BGXwXjIvBQRKkyotG8AQRnEa4oJc0fX8bXAgAAAAAMAAAQAAAAAAAAAAAAAAAAACrfi9w289GaCtLeb54wa9X%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIluQp091Z9weBRld47Docp9DHzBtjADOuPDlN8gEAo7kk%2FKN8FuaRI0vrxxpAEOp7LIbZLnC4Qu1h4%2B4zzNUsQBVo%3D&product=jira), choose your Jira Cloud site, then follow the **Testing instructions** on the Devpost page. The steps cover the Challenge, a real intent alignment, MCP, Bug Check and the Rovo agent. They are also in [`docs/devpost-submission-answers.md`](docs/devpost-submission-answers.md).

### For developers

**Prerequisites:** Node.js 22 or 24 (the app runs on `nodejs24.x`), the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/) (`npm install -g @forge/cli`), and a Jira Cloud site. Run `forge login` once.

```bash
npm install
npm run install:ui            # dependencies for the Custom UI
npm run build:ui              # builds static/symmetry-app/build, which the manifest uses
forge lint                    # validate manifest.yml
forge deploy --non-interactive -e development
forge install --non-interactive --site <your-site>.atlassian.net --product jira --environment development
```

After you change scopes in `manifest.yml`, redeploy and upgrade the installation with `forge install --upgrade`. To develop with hot reload, run `forge tunnel`, and `npm run dev:ui` for the Custom UI.

**Optional Forge variables** (`forge variables set -e <environment> NAME value`):

| Variable | Purpose |
|---|---|
| `TWG_RELATED_BUGS_QUERY_KEY` | Teamwork Graph query for past bugs. Without it, MindMerge uses Jira links and JQL. |
| `TWG_RELATED_STORIES_QUERY_KEY` | Teamwork Graph query that suggests the story a new bug belongs to. |
| `FORGE_LLM_MODEL` | Override the Forge LLM model. Leave unset to use the default. |
| `SYMMETRY_DEV_TOOLS` | `true` on development only. Adds "simulated teammates" for solo testing. It is ignored on production. |

**Seed demo data (optional).** The seed script creates the checkout story *"Pay by card at checkout"* and two past bugs, which is the story used in the demo video. Create a `.env` file in the repository root with `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` (a Jira Cloud API token) and `JIRA_PROJECT_KEY`, then run:

```bash
node --env-file=.env scripts/seed-jira.js --dry-run     # show what would be created
node --env-file=.env scripts/seed-jira.js --reset       # create it again from scratch
```

> **Never commit `.env`.** It is in `.gitignore`. If a token is ever committed, revoke it at id.atlassian.com straight away.

### Tests

```bash
npm test          # Jest: 3,300+ unit and static-compliance tests
npm run lint      # ESLint
forge lint        # manifest check
npm run guide:images:check   # checks the generated guide images are up to date
```

---

## Documents

| File | What it is |
|---|---|
| [`docs/devpost.md`](docs/devpost.md) | Devpost project text |
| [`docs/devpost-submission-answers.md`](docs/devpost-submission-answers.md) | Testing instructions and other submission answers |
| [`docs/MindMerge_Deck_v1.pdf`](docs/MindMerge_Deck_v1.pdf) | Presentation deck |
| [`docs/MindMerge_System_Design_v1.docx`](docs/MindMerge_System_Design_v1.docx) | System design, architecture and trade-offs |
| [`docs/Image galary/`](docs/Image%20galary/) | The 15 Devpost gallery images and captions |

---

## Project layout

```
manifest.yml               Forge app definition (modules, scopes, queues, LLM)
src/
  index.js                 Backend entry point (resolver for the UI)
  mcp/                     The 5 MCP tools and their shared guard
  symmetry-mcp-tools.js    Entry points for the 5 MCP tools
  rovo-agent.js            Rovo agent entry points (start_round, get_round_result)
  rovo/                    Rovo agent action logic and tests
  resolvers/               Backend functions called by the UI
  services/                Alignment, risk, resolution, test check, bug check, Jira access, settings
  ai/                      AI gateway, prompts, tasks, schema validation
  workers/ triggers/       Queue consumers and the bug-created trigger
  storage/                 Forge KVS repository and the status state machine
  judge/                   Sandbox data for the MindMerge Challenge
  dev/                     Simulated teammates, enabled only by SYMMETRY_DEV_TOOLS on development
  lib/                     Shared helpers (ADF text, errors, input limits, story hashing)
  frontend/                UI Kit issue panel, reveal page and views
static/symmetry-app/       Custom UI (React + Vite) for the global page
resource/agent/            Rovo agent prompt
skills/mindmerge/          SKILL.md for coding agents that use the MindMerge MCP tools
scripts/                   Demo seed script and the guide image generator
docs/                      Devpost text, deck, system design, architecture, gallery images and supporting documents
```

**A note on names.** The product was first called "Symmetry", and in the code an alignment is still called a "round". Those identifiers (`symmetry-*` module keys, `src/symmetry-mcp-tools.js`, the `symmetry.agreedExamples` issue property, `start_round`, `round#` storage keys) are referenced by the manifest, saved data and connected agents, so they are kept unchanged. All text that people see says **MindMerge** and **intent alignment**.

---

*Shilpa · Emmanuel · Charvi*
