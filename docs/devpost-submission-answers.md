# MindMerge for Jira: Devpost submission answers

Copy each section into the matching Devpost field.

Before you paste, fill in or check the 3 items marked ⚠️.

---

## 1. Testing instructions or credentials

**What you need**
- A Jira Cloud site where you are an admin. A free site is enough.
- Rovo turned on for the site. This is only needed for the Rovo agent test (step 6).
- Optional, for the MCP test (step 7): Claude Code, Kiro, Claude Desktop, Codex, VS Code Copilot or any other MCP client.
- No API keys, environment variables or outside accounts. MindMerge runs entirely on Atlassian Forge, and no data leaves Atlassian.

**Step 1. Install (2 minutes)**
1. Open this installation link: ⚠️ [paste the Production installation link from Developer Console → MindMerge → Distribution]
2. Choose your site and select **Jira**, then approve the permissions.
3. In Jira, open **Apps → MindMerge for Jira**.

**Step 2. Fastest test: MindMerge Challenge (about 60 to 90 seconds, no setup)**
1. In the MindMerge sidebar, click **MindMerge Challenge** and start the sample round.
2. Answer the sample questions privately, the way a teammate would. Simulated teammates answer too.
3. Open the reveal. You will see how a sample PM, developer, QA engineer and AI coding agent answered the same questions, where they disagreed, and what the PM approved.

This uses sample data only and never changes your Jira issues.

**Step 3. Create a test story**
Create a Story in any Jira project, for example:
- **Summary:** Pay by card at checkout
- **Description:** As a customer, I want to pay by card at checkout so that my order is confirmed straight away. If payment fails, let the customer retry.

Leave the acceptance criteria empty. This story has money involved, an unhappy path and no criteria, so it should score above the threshold of 6.

**Step 4. Discover and start a round**
1. In MindMerge, open **Rounds**. Your story is listed under **Worth a round**, with its risk score and the reasons for it.
2. Click **Start round**. MindMerge writes the clarifying questions.
3. You are the PM because you started the round. Add at least one teammate: another user on your site, or your AI coding agent through MCP (step 7).

**Step 5. Answer, Reveal, Merge**
1. **Answer:** choose an outcome for each question, or write your own. Answers stay hidden until everyone has answered or the PM closes the round.
2. **Reveal:** each question is marked AGREED, DIFFERENT or UNCLEAR, with the reason and the impact.
3. **Merge:** as PM, approve one Given/When/Then example for each question. It is saved to the Jira issue as version 1. You can also see it in the MindMerge panel on the issue.
4. Optional: edit the story description. The agreement is now marked **Out of date**.

**Step 6. Rovo agent (needs Rovo on your site)**
Open Rovo Chat, choose the **MindMerge** agent and ask:
- "Start a MindMerge round on [ISSUE-KEY]."
- "What did the team agree for [ISSUE-KEY]?"

Rovo can start rounds and read results. Only the PM can approve.

**Step 7. MCP: connect your AI coding agent (about 5 minutes)**
1. **Admin step, one time.** MCP tools are off by default.
   1. Go to **Atlassian Administration → Apps → Sites → your site → Connected apps → MindMerge for Jira → View app details → Tools**.
   2. Turn on all 5 tools.
   3. Atlassian's labels for this screen can differ slightly, because Rovo MCP is in Preview.
2. **Add the MindMerge server to your agent.** In MindMerge, open **MCP tools** in the sidebar, pick your agent and copy the setup. For Claude Code:
   `claude mcp add --transport http mindmerge "https://mcp.atlassian.com/forge/1821caa6-467f-4397-a4e2-eb9147c1c451"`
   Then sign in with your Atlassian account when asked.
3. **Before the PM approves,** ask the agent: "Call get_agreed_examples for [ISSUE-KEY]." It is told the story is not agreed yet and that it should ask before building.
4. **During a round** where the agent is invited as the AI teammate, ask: "Call get_open_questions for [ISSUE-KEY] and answer with submit_answer." Its answer stays private until the reveal, like everyone else's.
5. **After approval,** ask the agent to call `get_agreed_examples`, write tests, then call `report_tests` with the example version, then `get_test_check`.
6. Open **Test Check** in MindMerge to see each approved example marked covered, missing or contradicted.

**If something does not appear**
- If the AI is unavailable, MindMerge falls back to a built-in question checklist, so a round always works.
- If the MCP tools are not found, check that step 7.1 was done on the same site, and that you signed in with an account that can open the issue.
- ⚠️ Optional: if you add a test account on your own Jira site, put its login here and state what it can access. Never post your own admin password.

---

## 2. App ID

`ari:cloud:ecosystem::app/1821caa6-467f-4397-a4e2-eb9147c1c451`

(From `manifest.yml`. Check that it matches Developer Console → MindMerge → Overview.)

---

## 3. How the project meets the main technology requirement

MindMerge is built on Atlassian Forge and uses these Atlassian products and capabilities:

- **Forge:** the whole app runs here.
  - UI: a Custom UI global page (React) and a UI Kit issue panel.
  - Resolvers, plus 5 async event queues that do the longer AI work in the background.
  - Forge storage for rounds, answers, versions and the audit log.
  - Runtime: nodejs24.x. No outbound network calls.
- **Jira:**
  - MindMerge reads stories, scores them for risk and adds a panel to each issue.
  - Approved Given/When/Then examples are saved to the issue as a versioned issue property.
  - A Jira trigger runs Bug Check when a bug is created.
  - Reads use the person's own Jira permissions.
- **Rovo MCP (`rovo:mcp`):** exposes 5 tools to outside AI coding agents such as Claude Code, Kiro, Codex and VS Code Copilot:
  - `get_open_questions` and `submit_answer`: the agent takes part in a round and answers privately.
  - `get_agreed_examples`: the agent reads the approved version. Before approval it is told not to build.
  - `report_tests` and `get_test_check`: the agent's tests are checked against the approved version.
- **Rovo agent (`rovo:agent`):** the MindMerge agent in Rovo Chat. Its actions are `start_round` and `get_round_result`.
- **Forge LLM (`llm` module):** writes the questions, groups answers into AGREED / DIFFERENT / UNCLEAR, drafts examples and matches tests. It runs inside Atlassian, so no data goes to outside AI providers.
- **Teamwork Graph:** finds past bugs linked to a story. These raise its risk score and explain why each question is asked. If the graph is unavailable, MindMerge falls back to Jira search.
- **Confluence (read only):** linked pages can be used as context for a question.

---

## 4. Why we chose these tracks

**Apps for Software Teams**

Software teams lose time and trust when the PM, developer, QA and now AI agents each read the same Jira story differently. Usually nobody notices until the defect ships. In our example, a bank timeout was treated as a failed payment and the customer was charged twice.

MindMerge works where software teams already plan: inside Jira, before estimation. Everyone answers a few targeted questions privately. The team then sees where they disagree, and the PM approves one version. Afterwards, tests are checked against that version. It is planning poker for meaning, and it is built for software teams.

**Best app with Atlassian MCP**

AI coding agents now write code and tests at speed, and they build from the same unclear stories as everyone else. Atlassian MCP lets us put MindMerge directly into the agent's workflow:
- The agent joins the round as a teammate and answers privately.
- It cannot get approved examples until the PM approves. Until then it is told: "No approved examples exist. This story has not been aligned yet."
- It reports its tests against a specific version, and contradictions go back to it to fix.

MCP is not an add-on for us. It is how MindMerge keeps AI agents building what the team agreed.

---

## 5. Best Marketplace published app: Bonus Prize URL

⚠️ MindMerge is not yet published on the Atlassian Marketplace.
- If the field is optional, leave it blank.
- If an answer is required, write: "Not published yet. A Marketplace listing is planned after our January 2027 pilot."

---

## 6. Our experience building with Forge

**What worked well**
- **Rovo MCP made the agent integration simple.** We defined 5 actions in the manifest, and they became MCP tools for Claude Code, Kiro and other clients. There was no server to host and no authentication to build, and every call runs with the user's own Jira permissions.
- **Forge LLM let us keep data inside Atlassian.** We removed every external AI provider and outbound call, which made our privacy story simple to explain.
- **Async events (queues)** let us move slow AI steps out of the request, so the UI stays fast.
- **Forge storage and issue properties** gave us versioned agreements without a database of our own.
- **`forge tunnel` and `forge logs`** made debugging quick.

**What we struggled with**
- **Rovo MCP is in Preview.** The admin step to turn tools on in Atlassian Administration was hard to find, and the labels did not always match the docs.
- **Testing a multi-person workflow alone.** A round needs a PM, a developer, QA and an agent. We built simulated teammates and a sample-data Challenge so one person can test it.
- **Function time limits.** We had to split AI work into 5 queue consumers so long LLM calls would not time out.
- **Two UI models.** Custom UI for the main app and UI Kit for the issue panel meant two styles of component and data access to keep in sync.
- **Small rules we found late:** only one `llm` module per app, and changes to permission scopes need a reinstall.

**What we would improve**
- Turn on MCP tools from the CLI for development sites, without the admin screen.
- A local emulator for MCP and Rovo actions, so they can be tested without deploying.
- Built-in test personas for multi-user apps.
- More guidance on Forge LLM model choice, limits and costs.

---

## 7. AI tools we used

- **Forge LLM (inside the product):** writes questions, compares answers, drafts examples and checks tests.
- **Claude Code:** generated and refactored code, wrote tests, and was a real MCP client for testing our tools.
- **Kiro:** spec-driven development (requirements, design and task lists) and an MCP client for testing get_open_questions, submit_answer and get_agreed_examples.
- **Claude (chat):** product design, UI prototypes, code review, the demo script, the pitch deck and Devpost copy.
- ⚠️ **Gemini:** planning and implementation prompts during development. Keep only the tools the team actually used.

Every AI suggestion was reviewed by the team before it went into the product.
