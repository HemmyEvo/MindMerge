# MindMerge for Jira

> **AI makes software development faster. MindMerge makes sure we're building the right thing.**
>
> **Different minds. One intent.** MindMerge checks that the people and AI agents building a Jira story picture the same outcome, before anyone writes code.

**Category:** Apps for Software Teams
**Bonus prizes:** Best app with Atlassian MCP · Best Agents (Rovo) · Best apps with Teamwork Graph integration

---

## Try it in 60 seconds (for judges)

1. Install MindMerge from the installation link below on any Jira Cloud site.
2. Open **Apps → MindMerge for Jira**, then choose **MindMerge Challenge** in the left menu.
3. Answer a few short questions about a sample story.
4. Reveal the answers and see how differently a simulated PM, developer and QA engineer read the same story.

The Challenge is a sandbox. It uses bundled sample data, needs no setup, and never writes to a real Jira issue.

Full testing steps, including how to connect an AI coding agent over MCP, are in **Testing instructions** at the end of this page.

---

## Inspiration

Chloe buys concert tickets. Her bank takes the payment, but the app times out and shows *"Payment failed. Try again."* She retries. **One purchase, two charges.**

Nobody ignored the story. The PM, the developer, the QA engineer and the AI coding agent all read it, agreed with every word, and each pictured a different result for a timeout. Each of them built and tested what they pictured.

Teams already check code, tests and security. Almost nobody checks whether everyone **understood the story the same way**. AI coding agents make the gap wider: an agent reads the story, fills the gaps with its own guess, and then writes tests that pass against that guess.

Finding the disagreement during refinement costs a five-minute conversation. Finding it in production costs a fix, a refund and a customer. We built MindMerge to move that discovery to the cheap end.

---

## What it does

MindMerge adds one short checkpoint before estimation. It runs inside Jira in five steps, and the AI coding agent takes part as a teammate.

### 1. Discover: find the stories worth checking

Eight explainable rules score each story: past related bugs, thin or missing acceptance criteria, money, security or personal data, unhappy paths with no detail, vague words such as "fast", another system involved, an unanswered question in the comments, and an AI agent as assignee. The scoring uses no AI, so it is fast, repeatable and cannot be manipulated by text in the story. MindMerge ranks the riskiest stories in a project. The PM starts a round or skips it with a recorded reason.

Context comes from the Jira story, linked Confluence pages, and up to 10 related past bugs found through **Teamwork Graph**, with Jira links and JQL as a fallback.

### 2. Answer: everyone answers alone

MindMerge writes a few concrete *"what happens if…"* questions, each grounded in a source the team can check, for example a past bug. The PM can edit, add or remove questions before opening the round.

The PM, developer, QA engineer and the AI agent then answer privately. **The server hides every answer until the reveal**, so nobody can copy or anchor on someone else.

| Player | Answer to "the bank took the payment, but the app timed out" |
|---|---|
| PM | Keep the payment pending. |
| Developer | Mark the payment as failed. |
| QA | Allow a safe retry without a second charge. |
| AI coding agent | Start a new payment on retry. |

One story, four different outcomes.

### 3. Reveal: compare outcomes, not wording

An AI judge groups answers by the outcome they expect and marks each question **AGREED**, **DIFFERENT** or **UNCLEAR**, with a one-line reason and the answers side by side. Two answers worded differently but expecting the same result count as agreement. Before comparison, names and roles are stripped and answers are relabelled A to E, so the judge cannot favour the most senior person. Any verdict can be overridden by a person.

### 4. Merge: the PM approves one agreed version

The team settles each difference. MindMerge drafts **Given / When / Then** examples, the PM edits and approves them, and they are saved on the Jira issue as a structured, versioned issue property. People see a read-only summary. Agents read clean data that a manual description edit cannot corrupt.

**Agreed intent in the demo:**
- **Timeout:** keep the payment pending; never mark it failed automatically.
- **Retry:** retrying the same purchase must not create a second charge.
- **Late confirmation:** reconcile the original transaction, then update the order and the customer.

If the story text changes later, MindMerge marks the old agreement as out of date.

### 5. Verify: hold tests and bugs to the agreement

- **Test Check:** QA or the AI agent reports the tests it wrote. MindMerge marks every agreed example as **COVERED**, **MISSING** or **CONTRADICTS**, and lists tests that match nothing as **UNMATCHED**. Tests written against an older version of the agreement are flagged as stale.
- **Bug Check:** when a bug is created, MindMerge suggests the story it belongs to. The developer writes their own reading of the bug privately, and MindMerge compares it with QA's report and the agreed examples (**SAME**, **DIFFERENT** or **UNCLEAR**) before anyone starts fixing.

**In the demo:** the agent first reports tests that mark a timed-out payment as failed and let a retry charge again. MindMerge flags both as contradictions. The agent rewrites its tests, reports again, and every example comes back covered.

MindMerge checks reported tests against the agreement. It does not run tests or review code.

**Discover → Answer → Reveal → Merge → Verify.**

---

## The AI agent is a teammate: MCP at the core

MindMerge runs its own MCP server through the Forge `rovo:mcp` module. Any MCP client that supports remote servers can connect, and the app includes step-by-step setup guides for Kiro, Claude Code, Claude Desktop, Codex and VS Code. Through five tools, the agent goes through the same loop as everyone else:

| Tool | What the agent does |
|---|---|
| `get_open_questions` | Reads the questions it was invited to answer for a story. |
| `submit_answer` | Answers privately, like every teammate. |
| `get_agreed_examples` | Reads the approved examples and their version, with a warning if the round is not finished. |
| `report_tests` | Reports its tests against that version. |
| `get_test_check` | Gets back what is covered, missing or contradicted, so it knows what to fix. |

The agent goes through the same checks as a human player: it must be invited to the round as an AI player, it can only see issues its user can see in Jira, it never sees other answers before the reveal, and every call is written to the audit log.

**Rovo agent:** in Rovo Chat, users can ask MindMerge to start a round on a story (`start_round`) and to report a round's result (`get_round_result`). The result never includes answers before the reveal.

---

## Trust by design

- **Blind rounds enforced on the server.** One function builds every answer view. Before the reveal it returns only the caller's own answers, for UI resolvers and MCP tools alike.
- **Jira permissions respected.** Jira and Confluence content is read as the calling user (`asUser`), so no one sees a story they could not open in Jira.
- **People decide.** Only the PM can approve the write-back to Jira. The approver's account ID is stored with the examples and in the audit log. Every AI verdict shows its evidence and can be overridden.
- **Data stays inside Atlassian.** All AI runs on Forge LLM. The manifest declares no outside network access, and notifications use Jira's own email.
- **Prompt-injection defence.** Story text, Confluence text and answers are wrapped as untrusted data, and the model is given no tools.
- **Strict AI output.** Every model response is checked against a JSON schema, retried once, then replaced with a safe default such as UNCLEAR. A failed AI call never blocks a round: question writing falls back to a rule-based checklist.
- **Sandbox isolation.** MindMerge Challenge rounds never touch real Jira issues.

---

## Why it's different

Most tools check the quality of the story text, the code or the tests. **MindMerge checks whether the people and agents share the same understanding.**

| Existing approach | What it covers | What MindMerge adds |
|---|---|---|
| Story quality checkers | Is the text clear? | Did every reader picture the same outcome? |
| Planning poker | How big is it? | What it means, agreed before sizing |
| Acceptance-criteria generators | More test scenarios | One agreed answer where readers disagreed |
| AI coding agents | Fast implementation | A PM-approved, versioned target to build against |
| Test automation | Do the tests pass? | Do the tests check the behaviour the team agreed on? |

---

## How we built it

MindMerge runs entirely on **Atlassian Forge**. There is no external server.

[Insert architecture diagram]

| Part | Forge feature | What it does |
|---|---|---|
| Issue panel | `jira:issuePanel` (UI Kit) | Runs a round directly on a story. |
| Full app | `jira:globalPage` (Custom UI) | Home, ranked risky stories, rounds, reveal, agreed examples, Test Check, Bug Check, settings, agent setup guides and the Challenge. |
| Reveal view | `jira:projectPage` (UI Kit) | Full-width side-by-side comparison. |
| Agent tools | `rovo:mcp` + 5 `action` modules | The MCP tools listed above. |
| Rovo agent | `rovo:agent` + 2 actions | Start rounds and read results from Rovo Chat. |
| AI | `llm` module (Forge LLM, Claude) | Writes questions, compares answers, drafts examples, matches tests, compares bug readings. |
| Background work | 5 `consumer` queues (`@forge/events`) | Every AI job runs in the background so screens answer quickly. Jobs are idempotent and safe to retry. |
| Bug intake | `trigger` on `avi:jira:created:issue` | Starts a Bug Check when a bug is created. |
| Context | Teamwork Graph + Jira REST | Related past bugs and stories, with a JQL fallback. |
| Storage | Forge KVS + Jira issue property | Rounds, answers and audit in app storage. Approved examples on the issue. |

A single AI gateway handles all five AI tasks. It uses versioned prompt templates, temperature 0, strict schema checks and one repair retry. The codebase has **over 3,300 automated tests**. They include static checks that fail the build if any module other than the Jira writer sends a write to Jira, and blindness tests that run against the resolvers and MCP tools.

---

## How MindMerge meets the technology requirement

- **Built on Forge:** one Forge app with 19 Forge modules, running on the Forge Node.js 24 runtime.
- **Integrates Atlassian products and capabilities:** Jira (issue panel, global page, project page, issue properties, product event trigger), **Rovo** (`rovo:agent` and `rovo:mcp`), **Teamwork Graph** (related bugs and stories), Confluence (linked page context) and **Forge LLM**.

### Bonus prize write-ups

- **Best app with Atlassian MCP:** the AI coding agent is a full participant in the round, not only a reader of Jira. It answers blind, reads the approved version, reports tests against it and gets contradictions back to fix, under the same permission, privacy and audit rules as people.
- **Best Agents (Rovo):** the MindMerge Rovo agent starts rounds and reports results from Rovo Chat, and never reveals answers early.
- **Best apps with Teamwork Graph integration:** MindMerge uses Teamwork Graph to find past bugs related to a story, which ground the questions it asks, and to suggest which story a new bug belongs to. Both fall back to Jira links and JQL when the graph has no result.

---

## 🧩 Challenges, Accomplishments and Learnings

| Challenge | What we accomplished | What we learned |
|---|---|---|
| **Meaning vs wording.** Same outcome in different words, or similar words with opposite outcomes. | An AI judge compares expected outcomes, on anonymised answers (A to E), with human override. | **"Ready" is not "understood".** Agreeing with the words is not agreeing on the outcome. |
| **Blind answers on every path:** issue panel, full app, Rovo and MCP. | One server function builds every answer view; tests fail if any path skips it. | **Private answers reveal what meetings hide.** Once people talk, the loudest view tends to win. |
| **Making the AI agent a real teammate,** not just a reader of Jira. | Five MCP tools: the agent answers blind, reads the approved version, reports tests and fixes contradictions. | **Agents need an agreed target, not just a prompt.** A versioned agreement keeps them accountable. |
| **Unreliable model output.** | Strict JSON schemas, one retry, safe defaults, and a rule-based fallback for questions. | **Evidence builds trust.** Teams accept an AI verdict when they can see the answers behind it and change it. |
| **Stories change after agreement.** | Agreements and test reports carry a version; anything outdated is flagged, never silently trusted. | **An agreement is only useful while it is current.** |
| **Fast screens with slow AI.** | Every AI task runs as a background queue job, safe to retry. | **A guardrail must cost minutes, not a meeting,** or teams won't use it. |
| **Keeping data inside Atlassian.** | All AI runs on Forge LLM; no outside network access is declared. | **Trust is designed in from the start:** permissions, privacy and audit, not added later. |
| **Making an invisible problem tangible.** | A 60-second MindMerge Challenge anyone can play with zero setup. | **People believe the problem once they feel it.** |

## What's next for MindMerge for Jira

| When | Plan |
|---|---|
| **Now** | Pilot with real teams. Measure differences caught, time per round and rework avoided. |
| **Next** | Marketplace listing, richer Confluence context, pull-request checks against agreed examples, and team alignment reports. |
| **Later** | Cross-team rounds for shared services, and risk rules tuned for regulated industries such as finance and healthcare. |

---

## Built with

Atlassian Forge · Forge UI Kit · Custom UI (React, Vite) · Forge LLM · Forge Events · Forge KVS · Rovo Agent · Rovo MCP · Teamwork Graph · Jira REST API · Jira issue properties · JavaScript · Jest

## Links

- **Installation link:** [Insert production installation link]
- **Demo video (YouTube, under 5 minutes):** [Insert public YouTube link]
- **Source code:** https://github.com/HemmyEvo/symmetry-for-jira
- **Setup guide:** https://github.com/HemmyEvo/symmetry-for-jira#readme

---

## Testing instructions

**A. MindMerge Challenge (no setup, about 60 seconds)**
1. Install MindMerge with the installation link.
2. Open **Apps → MindMerge for Jira → MindMerge Challenge** and follow the screens.

**B. A real round on your own story (about 5 minutes)**
1. Open any Jira story and find the **MindMerge for Jira** panel.
2. Start a round, review the questions, invite one or more teammates, and open the round.
3. Each player answers in the panel. When everyone has answered, or the timer ends, open the reveal.
4. Resolve the differences, edit the drafted examples and approve them as the PM.
5. Open **Test Check** in the full app and report a test that contradicts an example to see it flagged.

**C. Connect an AI coding agent over MCP (about 5 minutes)**
1. A site admin turns on the five MindMerge tools: **Atlassian Administration → Apps → Sites → your site → Connected apps → MindMerge → View app details → Tools**.
2. In the full app, open the agent setup guide, choose your agent and copy the MCP server URL (`https://mcp.atlassian.com/forge/<appId>`).
3. Add the server to your agent's MCP settings, sign in with your Atlassian account and approve access.
4. Invite the agent's account to a round with the **AI** role, then ask the agent to call `get_open_questions` for the story key.

**D. Rovo agent**
In Rovo Chat, choose the **MindMerge** agent and ask it to start a round on a story key, or to report the result of a round.

---

*MindMerge for Jira: different minds, one intent.*

*Shilpa · Emmanuel · Charvi*
