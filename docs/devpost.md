# MindMerge for Jira: The Human-AI Intent Guardrail

> **AI makes software development faster. MindMerge makes sure we're building the right thing.**

**Different minds. One intent.** MindMerge checks that the PM, developer, QA and AI coding agent all picture the same outcome for a Jira story, before anyone writes code.

**Category:** Apps for Software Teams

**Bonus prizes:** Best app with Atlassian MCP (our selected entry) · Best Agents (Rovo), also eligible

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

The Challenge uses a subscription story with sample answers, needs no setup and never writes to your Jira issues. The walkthrough below follows a card payment story from a real alignment on our test site. The **Testing instructions** field has full steps for a real alignment, Bug Check, the Rovo agent and connecting your own coding agent over MCP.

---

## Inspiration

**Friday night.** Chloe buys concert tickets for £180. The bank is slow to reply, so the app says *"Payment failed. Try again."* She taps Pay again. **One purchase. Two charges.**

Nobody was careless. The PM, the developer, QA and the AI coding agent all read the same Jira story, and all of them nodded. But each pictured something different for a slow bank reply, and each built and tested what they pictured.

**Agreeing with the words isn't the same as understanding them.**

Teams already check their code, their tests and their security. Almost nobody checks whether everyone understood the story the same way. Now AI coding agents read those same stories and build them in minutes. When a story is unclear, the agent fills the gaps with its own guess and writes tests that pass against that guess.

**AI doesn't remove the misunderstanding. It ships it faster.**

Catching the gap while the story is being refined costs a few minutes of conversation. Catching it in production costs a fix, a refund and a customer's trust. We built MindMerge to catch it early, when it is cheap.

---

## What it does

MindMerge adds one short checkpoint before estimation, called an **intent alignment**. It runs inside Jira in five steps, and the AI coding agent takes part as a teammate.

**Discover → Answer → Reveal → Merge → Verify**

### 1. Discover: find the stories worth aligning

Nine explainable rules score every story from 0 to 20, and a score of 6 or more suggests an alignment. For example: vague acceptance criteria +3, money or personal data +3, links to past bugs +3, an unanswered comment +2, vague words such as "fast" +1.

The score comes from rules, not AI, so the same story always gets the same score. AI can add up to two risks the rules missed, but it **never changes the score**. Teams can turn rules on or off and change the threshold.

The **Intent Alignments** page ranks the riskiest stories and explains each score. The PM starts an alignment, or skips it with a recorded reason. Context comes from the story, linked Confluence pages and related past bugs found through Jira issue links and search. Teamwork Graph support is already built in as an optional setting, and we plan to switch it on after the pilot.

### 2. Answer: everyone answers alone

MindMerge writes a few concrete *"what happens if…"* questions. Each one says why it was asked and cites a source the team can check, such as a past bug. The PM can edit, add or remove questions first.

Then the PM, developer, QA, the AI agent and any custom roles answer **privately**. The server hides every answer until the reveal, so nobody copies or anchors on anyone else.

**In our demo story, PLAT-33512 "Pay by card at checkout" (risk score 16):** *"The bank doesn't reply within 10 seconds and the customer presses Pay. What should happen?"*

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

**Agreed in the demo:** **Given** the bank doesn't reply within 10 seconds, **when** the customer presses Pay, **then** show "Payment pending" and never charge twice.

If the story changes later, the agreement is marked **Out of date**. If it changes while an alignment is open, the PM must choose to continue or restart.

### 5. Verify: hold tests and bugs to the agreement

- **Test Check:** QA or the AI agent reports the tests it wrote. MindMerge marks each agreed example **COVERED**, **MISSING** or **CONTRADICTS**, and lists tests that match nothing as **UNMATCHED**. A report written against an older version is flagged as **stale**.
- **Bug Check:** when a bug is created, the developer writes their own reading of it privately. MindMerge compares it with QA's report and the agreed examples (**SAME**, **DIFFERENT** or **UNCLEAR**) before anyone starts fixing.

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

**Open-source skill file:** [`skills/mindmerge/SKILL.md`](https://github.com/HemmyEvo/MindMerge/blob/main/skills/mindmerge/SKILL.md) teaches any coding agent this loop: read the approved version first, stop and ask when a story isn't aligned, answer privately, report tests with the version, fix contradictions.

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

MindMerge runs entirely on **Atlassian Forge**, with no external server.

![MindMerge system architecture](https://raw.githubusercontent.com/HemmyEvo/MindMerge/main/docs/MindMerge_Architecture.png)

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
| Context | Jira REST API (Teamwork Graph support built in, optional) | Related past bugs and stories through issue links and search |
| Storage | Forge storage + Jira issue property | Alignments, answers and audit log; approved examples on the issue |

All AI tasks go through one gateway with versioned prompts, temperature 0, strict format checks and one retry. The codebase has **over 3,300 automated tests**, including checks that only one module can write to Jira and that no path shows answers before the reveal.

---

## How MindMerge meets the technology requirement

- **Built on Forge:** one Forge app on the Node.js 24 runtime, with no external server or outside network access.
- **Integrates Atlassian products and capabilities:**
  - **Jira:** issue panel, global page, project page, issue properties and the issue-created trigger;
  - **Rovo:** `rovo:mcp` and `rovo:agent`;
  - **Confluence:** linked page context;
  - **Forge LLM.**

### Bonus prizes

- **Best app with Atlassian MCP (our selected entry):** five tools through the `rovo:mcp` module make the coding agent a full teammate. It answers privately, is told to stop and ask until the PM approves, builds from a versioned agreement, reports its tests and gets contradictions back to fix, under the same permission, privacy and audit rules as people. An open-source [`SKILL.md`](https://github.com/HemmyEvo/MindMerge/blob/main/skills/mindmerge/SKILL.md) teaches any agent this loop.
- **Best Agents (Rovo), also eligible:** the MindMerge Rovo agent (`rovo:agent`) lets anyone start an intent alignment or check its result from Rovo Chat, using two actions: `start_round` and `get_round_result`. It follows the same privacy rules as the app: before the reveal it reports only progress, never anyone's answers, and only the PM can approve the agreed version.

---

## Challenges, accomplishments and what we learned

| Challenge | What we're proud of | What we learned |
|---|---|---|
| **Meaning versus wording.** Different words can mean the same outcome, and similar words opposite ones. | An AI judge compares expected outcomes on anonymous answers, with human override. | **"Ready" is not "understood."** |
| **Private answers on every path:** panel, app, Rovo and MCP. | One server function builds every answer view, and tests fail if any path skips it. | **Private answers reveal what meetings hide.** |
| **Making the agent a real teammate.** | Five MCP tools: the agent answers privately, reads the approved version, reports tests and fixes contradictions. | **Agents need an agreed target, not just a prompt.** |
| **Unreliable AI output and slow AI.** | Strict formats, one retry, safe defaults, a checklist fallback and background queues. | **A guardrail must cost minutes, not a meeting.** |
| **Making an invisible problem visible.** | A 90-second Challenge anyone can play with no setup. | **People believe the problem once they feel it.** |

---

## What's next for MindMerge for Jira

| When | Plan |
|---|---|
| **January 2027** | Pilot with real teams. Measure differences caught before coding, time per alignment and rework avoided. |
| **Next** | Atlassian Marketplace listing, Teamwork Graph for richer related-bug context, and richer Confluence context. |
| **Later** | Check Bitbucket pull requests against the agreed version, trace Jira Service Management incidents back to the agreement they broke, and add team alignment reports. |

**Our North Star: Intent Alignment Rate**, the share of risky stories that have a current approved agreement and tests that match it. We will set the baseline in the pilot.

---

## Links

- **Installation link:** [Install MindMerge on your Jira Cloud site](https://developer.atlassian.com/console/install/e6cf59f9-ca46-4804-878f-b7df50d22356?signature=AYABeDClHvPVh%2B1CPa6kMlVQCjkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB2Be6q5%2F9%2Bs29wBy%2BkQCR7AAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFRdk%2F3LpVQLSXdt%2FwIBEIA78%2B31jIQCd8inlgtSBa8YnmlJYHxUbHV93oLiYPHQPfLjBunQ7i0yqoa3OjxXjeP6Ih6tWImzNwfp%2BrgAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH6JmsCaGUTgG24SEN%2BoYEeAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMQsQ1%2FSWa1o%2FRWQnTAgEQgDt4GMqWkH2%2BB50r9crN4Ib21Iwx3fYyFBgycmAYBt8folCoxRP0u7ElqJvr%2B4xcryz7iiIk1h3nl7Q6PgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAVGP0q0bvSYt7RWOBjmdnNwAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyCg17RGnPD%2Bq2IXhwCARCAO3OzaSdAioLLi1WCfFBtPBlqi03Ad%2Be2lw87St1iRZ9Mit%2BGXwXjIvBQRKkyotG8AQRnEa4oJc0fX8bXAgAAAAAMAAAQAAAAAAAAAAAAAAAAACrfi9w289GaCtLeb54wa9X%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIluQp091Z9weBRld47Docp9DHzBtjADOuPDlN8gEAo7kk%2FKN8FuaRI0vrxxpAEOp7LIbZLnC4Qu1h4%2B4zzNUsQBVo%3D&product=jira)
- **Source code and setup guide:** https://github.com/HemmyEvo/MindMerge
- **Agent skill file:** https://github.com/HemmyEvo/MindMerge/blob/main/skills/mindmerge/SKILL.md
- **Presentation deck (PDF):** https://github.com/HemmyEvo/MindMerge/blob/main/docs/MindMerge_Deck_v1.pdf

---

Thank you, Atlassian, Devpost and the Codegeist 2026 judges, for the chance to build MindMerge and to explore a new way for people and AI to build software together.

**MindMerge for Jira. Different minds. One intent.**

*Shilpa · Emmanuel · Charvi*
