# MindMerge for Jira: The Human-AI Intent Guardrail

> **AI makes software development faster. MindMerge makes sure we're building the right thing.**

**Different minds. One intent.** MindMerge checks that everyone building a Jira story pictures the same outcome before anyone writes code. That includes the PM, the developer, QA and the AI coding agent.

**Category:** Apps for Software Teams
**Bonus prizes:** Best app with Atlassian MCP (primary) · Best Agents (Rovo) · Best apps with Teamwork Graph integration

---

## Our vision

AI is writing more of our software every day. But speed only helps when we build the right thing.

**Every team, and every AI agent, building from one shared intent, before a single line of code is written.**

MindMerge is the first step: a short, private check inside Jira that turns different readings of a story into one approved version that people and AI agents build and test against.

---

## Try it in 90 seconds

1. Install MindMerge from the installation link below.
2. In Jira, open **Apps → MindMerge for Jira → MindMerge Challenge**.
3. Read a story that looks complete: *"Customers can cancel their subscription anytime."* Answer 5 short questions about it, privately.
4. Reveal the answers. You will see how a PM, a developer, QA and an AI coding agent each read the same story, where they disagreed, and what the PM approved.

The Challenge uses sample data, needs no setup and never writes to your Jira issues. The **Testing instructions** field of this submission has the full steps for a real alignment, Bug Check, the Rovo agent and connecting your own AI coding agent over MCP.

---

## Inspiration

**Friday night.** Chloe buys concert tickets for £180. The bank is slow to reply, so the app says *"Payment failed. Try again."* She taps Pay again. **One purchase. Two charges.**

Nobody was careless. The PM, the developer, QA and the AI coding agent all read the same Jira story, and all of them nodded. But each pictured something different for a slow bank reply, and each built and tested what they pictured.

**Agreeing with the words is not the same as understanding the same thing.**

Teams already check their code, their tests and their security. Almost nobody checks whether everyone understood the story the same way. Now AI coding agents read those same stories and build them in minutes. When a story is unclear, the agent fills the gaps with its own guess and writes tests that pass against that guess.

**AI doesn't remove the misunderstanding. It ships it faster.**

Catching the gap while the story is being refined costs a few-minute conversation. Catching it in production costs a fix, a refund and a customer's trust. We built MindMerge to catch it early, when it is cheap.

---

## What it does

MindMerge adds one short checkpoint before estimation, called an **intent alignment**. It runs inside Jira in five steps, and the AI coding agent takes part as a teammate.

**Discover → Answer → Reveal → Merge → Verify**

### 1. Discover: find the stories worth aligning

Nine explainable rules score every story from 0 to 20. A score of 6 or more suggests an intent alignment. The rules look for:
- missing or vague acceptance criteria;
- missing edge cases;
- money, security or personal data;
- links to past bugs;
- an unanswered question in the comments;
- an unhappy path with no detail;
- another system involved;
- vague words such as "fast";
- an AI agent as the assignee.

The score comes from rules, not AI, so the same story always gets the same score. AI can add up to two risks the rules missed, but it **never changes the score**. Teams can turn rules on or off and change the threshold.

The **Intent Alignments** page ranks the riskiest stories and explains each score. The PM starts an alignment, or skips it with a recorded reason. Context comes from the story, linked Confluence pages and related past bugs. Past bugs come from **Teamwork Graph** where it is available, with Jira links and search as a fallback.

### 2. Answer: everyone answers alone

MindMerge writes a few concrete *"what happens if…"* questions. Each one says why it was asked and cites a source the team can check, such as a past bug. The PM can edit, add or remove questions first.

Then the PM, developer, QA, the AI agent and any custom roles answer **privately**. The server hides every answer until the reveal, so nobody copies or anchors on anyone else.

**In our demo story (risk score 16):** *"The bank doesn't reply within 10 seconds and the customer presses Pay. What should happen?"*

| Player | Answer |
|---|---|
| Sarah, PM | Show "Payment pending". Never charge the customer twice. |
| Olivia, QA | Retry the same payment automatically in the background. |
| James, developer, and the AI coding agent | Show "Payment failed". Pressing Pay again creates a new charge. |

**Same story. Three outcomes.** James and the agent picked exactly the version that charged Chloe twice.

### 3. Reveal: compare outcomes, not wording

An AI judge groups answers by the outcome they expect. It marks each question **AGREED**, **DIFFERENT** or **UNCLEAR**, with a one-line reason and the answers side by side. Two answers worded differently but expecting the same result count as agreement.

- **Anonymous:** names and roles are removed before the AI sees the answers, so seniority can't sway the verdict.
- **Evidence-backed:** a claim of high or critical impact must cite a source, such as a past bug, a Confluence page or the story. Otherwise it is marked "needs review".
- **Humans decide:** any verdict can be overridden.

### 4. Merge: the PM approves one agreed version

The team settles each difference. MindMerge drafts **Given / When / Then** examples, and the PM edits and approves them. They are saved on the Jira issue as a versioned record: version 1, then 2, and so on. People see a readable summary, and agents read clean data that a manual edit can't break.

**Agreed in the demo:** given a card payment times out after 10 seconds, then show "Payment pending" and never charge twice.

If the story changes later, the agreement is marked **Out of date**. If it changes while an alignment is open, the PM must choose to continue or restart.

### 5. Verify: hold tests and bugs to the agreement

- **Test Check:** QA or the AI agent reports the tests it wrote. MindMerge marks each agreed example **COVERED**, **MISSING** or **CONTRADICTS**, and lists tests that match nothing as **UNMATCHED**. A report written against an older version is flagged as **stale**.
- **Bug Check:** when a bug is created, MindMerge suggests which story it belongs to. The developer writes their own reading of the bug privately. MindMerge then compares that reading with QA's report and the agreed examples (**SAME**, **DIFFERENT** or **UNCLEAR**) before anyone starts fixing.

**In the demo:** the agent's tests mark a timeout as failed and let a retry charge again. MindMerge flags **2 contradictions**. The agent fixes its tests, reports again, and gets **0 contradictions**, with one unmatched case left for a human.

MindMerge checks what the tests expect. It does not run tests or review code, and it says so.

---

## The AI agent is a teammate: Atlassian MCP at the core

MindMerge has its own MCP server through the Forge `rovo:mcp` module. Any MCP client that supports remote servers can connect. The app has step-by-step setup guides for Kiro, Claude Code, Claude Desktop, Codex and VS Code Copilot.

Through five tools, the agent goes through the same loop as everyone else:

| Tool | What the agent does |
|---|---|
| `get_open_questions` | Reads the questions it was invited to answer |
| `submit_answer` | Answers privately, like every teammate |
| `get_agreed_examples` | Reads the approved examples and their version |
| `report_tests` | Reports its tests against that version |
| `get_test_check` | Gets back what is covered, missing or contradicted, so it knows what to fix |

**The agent asks instead of guessing.** Before the PM approves, `get_agreed_examples` answers: *"No approved examples exist. This story has not been aligned yet."*

The agent follows the same rules as people:
- it must be invited as an AI player;
- it sees only the issues its user can open in Jira;
- it never sees other answers before the reveal;
- every call is written to the audit log.

**Rovo agent.** In Rovo Chat, anyone can ask MindMerge to start an intent alignment or report its result. Before the reveal it reports only progress, never answers.

---

## Why it's different

Most tools check the story text, the code or the tests. **MindMerge checks whether the people and agents share the same understanding.**

| Existing approach | What it checks | What MindMerge adds |
|---|---|---|
| Story quality checkers | Is the text clear? | Did every reader picture the same outcome? |
| Acceptance-criteria generators | More scenarios | One agreed answer where readers disagreed |
| AI coding agents | Fast building | An approved, versioned target to build against |
| Test automation | Do tests pass? | Do the tests check what the team agreed? |

**Other tools check the words. MindMerge checks the understanding.**

---

## Trust by design

- **Private answers, enforced on the server.** One function builds every answer view: app screens, Rovo and MCP. Before the reveal, it returns only the caller's own answers.
- **Jira permissions respected.** Content is read as the signed-in user, so nobody sees a story they couldn't open in Jira.
- **People decide.** Only the PM can approve what is saved to Jira, and the approver is recorded in the audit log.
- **Data stays inside Atlassian.** All AI runs on Forge LLM. The app declares no outside network access, and notifications use Jira's own email.
- **Safe with untrusted text.** Story text, Confluence pages and answers are treated as data, not instructions, and the AI is given no tools.
- **Reliable AI output.** Every AI response is checked against a strict format, retried once, then replaced with a safe default such as UNCLEAR. If the AI fails, question writing falls back to a built-in checklist, so an alignment never gets stuck.

---

## How we built it

MindMerge runs entirely on **Atlassian Forge**, with no external server. The architecture diagram is in the image gallery.

| Part | Forge feature | What it does |
|---|---|---|
| Issue panel | `jira:issuePanel` (UI Kit) | Alignments, Test Check and Bug Check on a story or bug |
| Full app | `jira:globalPage` (Custom UI, React) | Home, risky stories, alignments, reveal, Test Check, Bug Check, settings, agent setup, Challenge |
| Reveal view | `jira:projectPage` (UI Kit) | Full-width side-by-side comparison |
| Agent tools | `rovo:mcp` + 5 actions | The MCP tools above |
| Rovo agent | `rovo:agent` + 2 actions | Start alignments and read results in Rovo Chat |
| AI | Forge LLM | Questions, comparison, drafting examples, test matching, bug comparison and risk suggestions |
| Background work | 5 Forge event queues | Slow AI jobs run in the background, safe to retry, so screens stay fast |
| Bug intake | Jira issue-created trigger | Starts a Bug Check when a bug is created |
| Context | Teamwork Graph + Jira REST API | Related past bugs and stories, with a search fallback |
| Storage | Forge storage + Jira issue property | Alignments, answers and audit log; approved examples on the issue |

All AI tasks go through one gateway with versioned prompts, temperature 0, strict format checks and one retry. The codebase has **over 3,300 automated tests**, including checks that only one module can write to Jira and that no path shows answers before the reveal.

---

## How MindMerge meets the technology requirement

- **Built on Forge:** one Forge app on the Node.js 24 runtime, with no external server or outside network access.
- **Integrates Atlassian products and capabilities:**
  - **Jira:** issue panel, global page, project page, issue properties and the issue-created trigger;
  - **Rovo:** `rovo:mcp` and `rovo:agent`;
  - **Teamwork Graph:** related past bugs and stories;
  - **Confluence:** linked page context;
  - **Forge LLM.**

### Bonus prizes

- **Best app with Atlassian MCP (primary entry):** the coding agent is a full participant, not just a reader of Jira. It answers privately, is told to stop and ask until the PM approves, builds from a versioned agreement, reports its tests and gets contradictions back to fix. It works under the same permission, privacy and audit rules as people.
- **Best Agents (Rovo):** the MindMerge agent in Rovo Chat starts intent alignments and reports their status and results, and never reveals answers early.
- **Best apps with Teamwork Graph integration:** MindMerge reads related past bugs from Teamwork Graph. They raise a story's risk score and ground the questions it asks. Teamwork Graph also suggests which story a new bug belongs to. If the graph returns nothing, MindMerge falls back to Jira links and search.

---

## Challenges, accomplishments and learnings

| Challenge | What we accomplished | What we learned |
|---|---|---|
| **Meaning versus wording.** Different words can mean the same outcome, and similar words can mean opposite outcomes. | An AI judge compares expected outcomes on anonymous answers, with human override. | **"Ready" is not "understood."** |
| **Private answers on every path:** panel, app, Rovo and MCP. | One server function builds every answer view, and tests fail if any path skips it. | **Private answers reveal what meetings hide.** |
| **Making the agent a real teammate.** | Five MCP tools: the agent answers privately, reads the approved version, reports tests and fixes contradictions. | **Agents need an agreed target, not just a prompt.** |
| **Unreliable AI output.** | Strict formats, one retry, safe defaults and a checklist fallback. | **Evidence builds trust.** Teams accept an AI verdict when they can see why and change it. |
| **Stories change after agreement.** | Agreements and test reports carry a version, and anything outdated is flagged. | **An agreement is only useful while it is current.** |
| **Fast screens, slow AI.** | Heavy AI work runs in background queues. | **A guardrail must cost minutes, not a meeting.** |
| **Keeping data inside Atlassian.** | All AI on Forge LLM, no outside network access. | **Trust is designed in from day one.** |
| **Making an invisible problem visible.** | A 90-second Challenge anyone can play with no setup. | **People believe the problem once they feel it.** |

---

## What's next for MindMerge for Jira

| When | Plan |
|---|---|
| **January 2027** | Pilot with real teams. Measure differences caught before coding, time per alignment and rework avoided. |
| **Next** | Atlassian Marketplace listing and richer Confluence context. |
| **Later** | Check Bitbucket pull requests against the agreed version, trace Jira Service Management incidents back to the agreement they broke, and add team alignment reports. |

**Our North Star: Intent Alignment Rate**, the share of risky stories that have a current approved agreement and tests that match it. We will set the baseline in the pilot.

---

## Links

- **Installation link:** [Install MindMerge on your Jira Cloud site](https://developer.atlassian.com/console/install/e6cf59f9-ca46-4804-878f-b7df50d22356?signature=AYABeDClHvPVh%2B1CPa6kMlVQCjkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB2Be6q5%2F9%2Bs29wBy%2BkQCR7AAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFRdk%2F3LpVQLSXdt%2FwIBEIA78%2B31jIQCd8inlgtSBa8YnmlJYHxUbHV93oLiYPHQPfLjBunQ7i0yqoa3OjxXjeP6Ih6tWImzNwfp%2BrgAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH6JmsCaGUTgG24SEN%2BoYEeAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMQsQ1%2FSWa1o%2FRWQnTAgEQgDt4GMqWkH2%2BB50r9crN4Ib21Iwx3fYyFBgycmAYBt8folCoxRP0u7ElqJvr%2B4xcryz7iiIk1h3nl7Q6PgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAVGP0q0bvSYt7RWOBjmdnNwAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyCg17RGnPD%2Bq2IXhwCARCAO3OzaSdAioLLi1WCfFBtPBlqi03Ad%2Be2lw87St1iRZ9Mit%2BGXwXjIvBQRKkyotG8AQRnEa4oJc0fX8bXAgAAAAAMAAAQAAAAAAAAAAAAAAAAACrfi9w289GaCtLeb54wa9X%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIluQp091Z9weBRld47Docp9DHzBtjADOuPDlN8gEAo7kk%2FKN8FuaRI0vrxxpAEOp7LIbZLnC4Qu1h4%2B4zzNUsQBVo%3D&product=jira)
- **Demo video:** https://www.youtube.com/watch?v=FkmiAYAXUfs
- **Source code and setup guide:** https://github.com/HemmyEvo/MindMerge
- **Presentation deck (PDF):** https://github.com/HemmyEvo/MindMerge/blob/main/docs/MindMerge_Deck_v1.pdf
- **Presentation deck (PowerPoint):** https://github.com/HemmyEvo/MindMerge/blob/main/docs/MindMerge_Deck_v1.pptx

---

Thank you, Atlassian, Devpost and the Codegeist 2026 judges, for the chance to build MindMerge and to explore a new way for people and AI to build software together.

**MindMerge for Jira. Different minds. One intent.**

*Shilpa · Emmanuel · Charvi*
