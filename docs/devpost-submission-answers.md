# MindMerge for Jira: Devpost submission answers

Paste each section into the matching Devpost field. The installation link in section 1 is already filled in. The project story goes in "About the project" from [`devpost.md`](devpost.md).

---

## Project name

MindMerge for Jira: The Human-AI Intent Guardrail

## Elevator pitch

The PM, dev, QA and AI coding agent all read the same Jira story differently. MindMerge asks each privately, reveals where they disagree and locks one approved intent before code is written.

## Built with

atlassian-forge, forge-ui-kit, forge-custom-ui, forge-llm, forge-events, forge-storage, forge-triggers, atlassian-mcp, rovo-mcp, rovo-agent, jira-cloud, jira-rest-api, jira-issue-properties, confluence, claude, model-context-protocol, javascript, node.js, react, vite, tailwind-css, jest, fast-check, eslint

---

## 1. Testing instructions or credentials

**No credentials are needed.** MindMerge installs on your own Jira Cloud site. It needs no API keys, environment variables or outside accounts, and no data leaves Atlassian.

**Quick paths**
- **2 minutes:** install, then play the MindMerge Challenge (steps 1–2).
- **15 minutes:** the full loop on your own story, including an AI coding agent over MCP (steps 3–8).
- **Extras:** Bug Check (step 9) and the Rovo agent (step 10).

**What you need**
- A Jira Cloud site where you are an admin. A free site with one user is enough.
- For MCP (steps 4–8): Claude Code, Kiro, Claude Desktop, Codex, VS Code Copilot or any MCP client that supports remote servers.
- For the Rovo agent (step 10): Rovo turned on for your site.

**Step 1. Install (2 minutes)**
1. Open the installation link: https://developer.atlassian.com/console/install/e6cf59f9-ca46-4804-878f-b7df50d22356?signature=AYABeDClHvPVh%2B1CPa6kMlVQCjkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB2Be6q5%2F9%2Bs29wBy%2BkQCR7AAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFRdk%2F3LpVQLSXdt%2FwIBEIA78%2B31jIQCd8inlgtSBa8YnmlJYHxUbHV93oLiYPHQPfLjBunQ7i0yqoa3OjxXjeP6Ih6tWImzNwfp%2BrgAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH6JmsCaGUTgG24SEN%2BoYEeAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMQsQ1%2FSWa1o%2FRWQnTAgEQgDt4GMqWkH2%2BB50r9crN4Ib21Iwx3fYyFBgycmAYBt8folCoxRP0u7ElqJvr%2B4xcryz7iiIk1h3nl7Q6PgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAVGP0q0bvSYt7RWOBjmdnNwAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyCg17RGnPD%2Bq2IXhwCARCAO3OzaSdAioLLi1WCfFBtPBlqi03Ad%2Be2lw87St1iRZ9Mit%2BGXwXjIvBQRKkyotG8AQRnEa4oJc0fX8bXAgAAAAAMAAAQAAAAAAAAAAAAAAAAACrfi9w289GaCtLeb54wa9X%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIluQp091Z9weBRld47Docp9DHzBtjADOuPDlN8gEAo7kk%2FKN8FuaRI0vrxxpAEOp7LIbZLnC4Qu1h4%2B4zzNUsQBVo%3D&product=jira
2. Choose your site, select **Jira** and approve the permissions.
3. In Jira, open **Apps → MindMerge for Jira**.

**Step 2. The MindMerge Challenge (about 90 seconds, no setup)**
1. In the sidebar, click **MindMerge Challenge** and start the sample intent alignment. The story is SUB-77, *"Customers can cancel their subscription anytime."* It looks complete.
2. Answer the 5 questions privately. Four simulated teammates answer too: Sarah (PM), James (developer), Olivia (QA) and an AI coding agent.
3. Open the reveal. You will see where the team disagreed, why each difference matters, and what the PM approved.

The Challenge uses sample data only and never changes your Jira issues.

**Step 3. Create a test story**
Create a Story in any Jira project:
- **Summary:** Cancel subscription with refund
- **Description:** As a customer, I want to cancel my subscription so that I am not charged again. If the refund fails, let me try again.

Leave the acceptance criteria empty. With no criteria, money involved and a failure case with no detail, it scores above the threshold of 6.

**Step 4. Connect your AI coding agent (about 5 minutes)**
Do this before inviting the agent: MindMerge only lets you invite an AI player whose agent has already connected.
1. **One-time admin step.** MCP tools are off by default. Go to **Atlassian Administration → Apps → Sites → your site → Connected apps → MindMerge → View app details → Tools**, and turn on all 5 tools. The labels may differ slightly, because Rovo MCP is in Preview.
2. **Add the server to your agent.** In MindMerge, open **MCP tools** in the sidebar, pick your agent and use the **Copy** button to get the exact command for your agent, with the server address already filled in. Run it, then sign in with your Atlassian account.
3. **First call.** Ask the agent: *"Call get_agreed_examples for [YOUR-STORY-KEY]."* It replies: *"No approved examples exist. This story has not been aligned yet."* That is the "ask, don't guess" guardrail, and the call also marks your account as connected.

**Step 5. Start an alignment**
1. Open **Intent Alignments**. Your story is listed with its risk score and the reasons for it.
2. Click **Start alignment**. MindMerge writes the questions in a few seconds.
3. You are the PM. Review, edit or remove questions, then approve them.
4. Invite players. On a one-user site, invite **your own account as the AI player**, since one account can hold a human role and the AI role. You can also invite other users.
5. Open the alignment for answers.

**Step 6. Answer**
1. **As a person:** choose an outcome for each question, or write your own. Nobody else can see it.
2. **As the AI agent:** ask it, *"Call get_open_questions for [KEY], then answer each question with submit_answer."* Its answers stay private until the reveal too.
3. The reveal opens when everyone has answered, or when the PM closes the alignment.

**Step 7. Reveal and Merge**
1. **Reveal:** each question is marked AGREED, DIFFERENT or UNCLEAR, with the reason, the impact and the answers side by side. You can override any verdict.
2. **Merge:** review the drafted Given/When/Then examples, edit them and approve. They are saved to the Jira issue as **version 1**, with a summary in the MindMerge panel on the issue.
3. Optional: edit the story description. The agreement is now marked **Out of date**.

**Step 8. Verify the agent's tests**
1. Ask the agent: *"Call get_agreed_examples for [KEY], write tests for it, call report_tests with the example version, then call get_test_check."*
2. Open **Test Check** to see each example marked COVERED, MISSING or CONTRADICTS. To see a contradiction, report a test that does the opposite of an example.

**Step 9. Bug Check**
1. Create a Bug in the same project, for example *"Customer charged again after cancelling."*
2. In the MindMerge panel on the bug, under **Which story is this bug about?**, pick the suggested story if one is shown, or enter the story key from step 3.
3. Under **What do you think is broken?**, write your own reading. Nobody else sees it until the check is done.
4. MindMerge compares your reading with the bug report and the agreed examples, and returns SAME, DIFFERENT or UNCLEAR.

**Step 10. Rovo agent (needs Rovo on your site)**
Open Rovo Chat, choose the **MindMerge** agent and ask:
- "Start a MindMerge intent alignment for [KEY]."
- "What is the result of the MindMerge intent alignment on [KEY]?"

Rovo can start alignments and read results. Only the PM can approve.

**If something doesn't appear**
- **The AI is slow or unavailable:** MindMerge falls back to a built-in question checklist, so an alignment always works.
- **The invite says the agent is not connected:** finish step 4 and make the first call.
- **The MCP tools are not found:** check that step 4.1 was done on the same site, with an account that can open the issue.
- **Your story isn't listed:** its score is below 6. Add money or a failure case, or leave out the acceptance criteria.

---

## 2. App ID

Paste without backticks:

ari:cloud:ecosystem::app/1821caa6-467f-4397-a4e2-eb9147c1c451

---

## 3. How the project meets the main technology requirement

MindMerge is **one Forge app with 19 modules**. It runs entirely on Atlassian Forge, on the Node.js 24 runtime, with no external server and no outside network access.

- **Forge**
  - Custom UI global page (React) for the full app, and UI Kit for the issue panel and the reveal page.
  - 5 event queues run the slow AI work in the background, so screens stay fast.
  - Forge storage holds alignments, answers, versions and the audit log.
- **Jira**
  - Scores stories for risk and adds a MindMerge panel to each issue.
  - Saves approved Given/When/Then examples on the issue as a versioned issue property.
  - An issue-created trigger starts Bug Check when a bug is created.
  - Reads use the person's own Jira permissions, and invitations go out as Jira email notifications.
- **Rovo MCP (`rovo:mcp`):** gives AI coding agents 5 tools.
  - `get_open_questions` and `submit_answer`: the agent joins the alignment and answers privately.
  - `get_agreed_examples`: the agent reads the approved version. Before approval it is told the story is not aligned yet.
  - `report_tests` and `get_test_check`: the agent's tests are checked against that version.
- **Rovo agent (`rovo:agent`):** the MindMerge agent in Rovo Chat, with two actions: start an intent alignment and read its result.
- **Forge LLM:** six AI tasks.
  - It writes questions, compares answers (AGREED / DIFFERENT / UNCLEAR) and drafts examples.
  - It also matches tests, compares bug readings and suggests extra risks.
  - It runs inside Atlassian, so no data goes to outside AI providers.
- **Related past bugs:** found through Jira issue links and search. They make the risk score and the questions specific to each story.
- **Confluence (read only):** linked pages give the questions extra context.

---

## 4. Why we chose this track

**Apps for Software Teams**

Software teams lose time, money and trust when the PM, the developer, QA and now AI agents each read the same Jira story differently. Usually nobody finds out until the defect ships. In our demo, a slow bank reply was treated as a failed payment, and the customer was charged twice.

MindMerge works where software teams already plan: inside Jira, before estimation.
- Everyone answers a few targeted questions privately.
- The team sees exactly where they disagree.
- The PM approves one version.
- Tests and bugs are then checked against that version.

Other tools check the words. MindMerge checks the understanding.

**Best app with Atlassian MCP (our selected entry)**

AI coding agents now write code and tests in minutes, from the same unclear stories as everyone else. When a story is vague, an agent doesn't ask. It guesses. Atlassian MCP lets MindMerge sit directly inside the agent's workflow:
- **It joins as a teammate.** The agent answers the questions privately, like everyone else.
- **It asks instead of guessing.** Until the PM approves, it is told: *"No approved examples exist. This story has not been aligned yet."*
- **It is held to the agreement.** It reports its tests against a specific version, and contradictions come back to it to fix.

It does all this under the same permission, privacy and audit rules as people. MCP isn't an add-on for us. It's how MindMerge keeps AI agents building what the team agreed.

**Best Agents (Rovo), also eligible**

MindMerge ships a Rovo agent (`rovo:agent`) with two actions, `start_round` and `get_round_result`, so anyone can start an intent alignment on a Jira story and check its progress from Rovo Chat. The agent never shows answers before the reveal and sends people to the Jira panel to answer and approve, so people stay in charge of the decision.

---

## 5. Best Marketplace published app: bonus prize URL

Leave this field blank if it's optional. If an answer is required:

Not published yet. A Marketplace listing is planned after our pilot with real teams in January 2027.

---

## 6. Our experience building with Forge

**What worked well**
- **Rovo MCP made the agent integration simple.** We defined 5 actions in the manifest, and they became MCP tools for Claude Code, Kiro and other clients. There was no server to host and no sign-in to build, and every call runs with the user's own Jira permissions.
- **Forge LLM kept all data inside Atlassian.** We removed every external AI provider and outbound call, which made our privacy story simple and true.
- **Event queues** let us move slow AI work out of the request, so the UI stays fast and failed jobs can be retried safely.
- **Forge storage and issue properties** gave us versioned agreements without running a database of our own.
- **`forge tunnel` and `forge logs`** made debugging quick.

**What we struggled with**
- **Rovo MCP is in Preview.** The admin step to turn tools on was hard to find, and the labels didn't always match the docs.
- **Testing a team workflow alone.** An alignment needs a PM, a developer, QA and an agent. We built simulated teammates and a sample-data Challenge so one person can try it.
- **Function time limits.** We split the AI work across 5 queue consumers so long AI calls don't time out.
- **Two UI models.** Custom UI for the main app and UI Kit for the issue panel meant two styles of components to keep consistent.
- **Teamwork Graph setup.** We built support for finding related past bugs through Teamwork Graph, but could not get the graph queries working in production before the deadline. We shipped with Jira issue links and search instead, and kept Teamwork Graph as an optional setting to switch on later.
- **Rules we found late:** only one `llm` module per app, and scope changes need a reinstall.

**What we would improve**
- Turn on MCP tools from the CLI for development sites.
- A local emulator for MCP and Rovo actions, to test without deploying.
- Built-in test personas for multi-user apps.
- Step-by-step examples for setting up Teamwork Graph queries from a Forge app.
- More guidance on Forge LLM models, limits and costs.

---

## 7. AI tools we used

- **Forge LLM (inside the product):** writes questions, compares answers, drafts examples, checks tests, compares bug readings and suggests extra risks.
- **Claude Code:** generated and refactored code, wrote tests, and was a real MCP client for testing our tools.
- **Kiro:** spec-driven development (requirements, design and task lists), and an MCP client for testing the agent tools.
- **Claude:** product design, UI prototypes, code review, the demo script, the pitch deck and the Devpost text.
- **Gemini:** planning and implementation prompts during development.

Every AI suggestion was reviewed by the team before it went into the product.
