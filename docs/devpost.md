> **AI makes software development faster. MindMerge makes sure we're building the right thing.**

## Inspiration

**Discover the hidden assumption before it becomes a costly defect.**

It is one of the most common problems in software, in every industry and every team. A product manager, a developer, a tester and an AI coding agent can read the same Jira story, agree with every word, and still picture different outcomes. Nobody checks that they share the same understanding, so the gap surfaces late, as a defect, rework or an unhappy customer. The later it surfaces, the more it costs.

In our demo story, the bank takes too long to reply, the app says *"Payment failed. Try again."*, and Chloe is charged twice. Everyone followed the story. **They just never read it the same way.**

AI coding agents now build straight from Jira stories. They never ask *"what did you mean?"*, and the tests they write agree with their own reading. AI makes software development faster; it also makes a misread story ship faster.

So we asked: **what if a team could see its different readings before anyone estimates or writes code?**

## What it does

MindMerge for Jira is the **Human-AI Intent Guardrail**: people and AI coding agents agree on what a story means, then MindMerge checks the agent built that meaning. Steps 1–4 happen **before estimation**; step 5 **after coding**.

| Step | What happens |
|---|---|
| **1 · Discover** | Eight explainable rules score each story. Only risky ones get a round; the PM can start or skip any. |
| **2 · Answer** | PM, developer, QA and the AI agent (via MCP) answer targeted questions privately. |
| **3 · Reveal** | Answers are grouped by outcome, not wording: *"Same story, three different outcomes."* |
| **4 · Merge** | The PM approves versioned Given / When / Then examples, saved to the story. Then the team estimates. |
| **5 · Verify** | The agent's reported tests are checked against the agreement. Contradictions go back and are re-checked. |

## How we built it

Native to Jira, built entirely on **Atlassian Forge**.

![MindMerge for Jira solution architecture](https://raw.githubusercontent.com/HemmyEvo/symmetry-for-jira/main/docs/MindMerge_Architecture.png)

- **Atlassian MCP:** five tools let any MCP-capable coding agent take part (`get_open_questions`, `submit_answer`, `get_agreed_examples`, `report_tests`, `get_test_check`), all behind one permission check.
- **Rovo agent:** start a round or explain a reveal from chat.
- **Teamwork Graph:** finds related past bugs, with Jira search as a fallback.
- **Forge:** issue panel, project and global pages, queues, an issue-created trigger, and Forge storage for rounds and versioned agreements.
- **AI where it helps:** writes the questions and compares answers by meaning. Risk scoring is plain rules.
- **Privacy on the server:** answers are redacted per viewer; hidden answers never reach the browser.

## Bonus prizes: how MindMerge qualifies

### Best app with Atlassian MCP (our lead entry)

MindMerge is a Forge app that exposes **five tools through the Atlassian MCP server using the `rovo:mcp` module**. Through them, the AI coding agent works as a member of the team, not as a tool on the side.

| MCP tool | What the coding agent does |
|---|---|
| `get_open_questions` | Reads the questions for a story it is assigned. |
| `submit_answer` | Answers privately, like every teammate. Its reading joins the reveal. |
| `get_agreed_examples` | Reads the PM-approved agreement, with its version number. |
| `report_tests` | Reports its test expectations against that version. |
| `get_test_check` | Gets matches and contradictions back, fixes them and reports again. |

**Built for trust:** one permission check on every tool, issue-level access, answers hidden until the reveal, and the agreement version travels with every report, so a stale report never shows as current. **See it working:** in the demo video at 1:05 (the agent answers), 1:46 (reads version 1 and reports tests) and 1:59 (contradictions found, corrected and re-checked).

### Best Agents (Rovo)

MindMerge includes a **`rovo:agent` module**: the MindMerge agent, with two actions, `start_round` and `get_round_result`. Anyone on the team can start a round on a story, or get a round's result, straight from Rovo chat. **See it:** in the demo video at 2:20.

### Best apps with Teamwork Graph integration

MindMerge **consumes data from the Teamwork Graph API** to find past bugs related to a story. Those bugs raise the risk score and appear as the reason behind each question (*"Why asked: BUG-512"*), with Jira search as a fallback. **See it:** in the demo video at 0:52.

## Challenges we ran into

- Separating a real difference in behaviour from a difference in wording.
- Keeping answers private until everyone has answered, enforced on the server, not just hidden in the UI.
- Treating the AI agent as a participant with its own reading, not as an assistant.
- Keeping the story, agreement version and test report in step when any of them changes.
- Adding a guardrail without adding a meeting.

## Accomplishments that we're proud of

- **One loop from refinement to release:** discover, answer, reveal, merge, then verify after coding.
- **One approved meaning for people and agents:** a versioned agreement the coding agent reads through MCP.
- **A real correction loop:** contradictions are flagged, sent back and re-checked; a stale report never shows as current.
- **The MindMerge Challenge:** judges answer a sample story in 60 seconds and see how differently a team reads it.
- **Honest by design:** MindMerge checks what tests expect and says plainly: *Code: not inspected.*

## What we learned

**Agreeing on the words of a story is not agreeing on what it means.** Longer documents and better prompts don't close that gap; asking everyone the same concrete question, privately, does. The best guardrail fits the work teams already do and leaves the final decision with a person.

## What's next for MindMerge for Jira: The Human-AI Intent Guardrail

| Horizon | Focus | What we'll do |
|---|---|---|
| **Now** | Prove it | Pilot with payments and security teams (Jan–Feb 2027), set baselines, list on the Atlassian Marketplace. |
| **Next** | Learn | Learn risk weights from past outcomes, use Confluence specs as context, check reported tests on every pull request. |
| **Later** | Close the loop | Check the code itself, cover stories that span several teams, show where misreadings cluster. |

**North Star:** *Risky stories released as agreed*, the share of stories that needed a round and shipped with no contradiction and no reopened bug against the agreed version.

## Try it in 60 seconds

1. Install MindMerge using the link below.
2. Open **MindMerge Challenge** from the Apps menu and answer one question about a discount code.
3. Compare your reading with the sample team's, then open **PAY-318** for the full round.

## Links

- **Install MindMerge (Forge):** [Add the Forge installation link]
- **Demo video:** [Add the public YouTube link]
- **Source code:** https://github.com/HemmyEvo/symmetry-for-jira
- **Setup and MCP connection guide:** https://github.com/HemmyEvo/symmetry-for-jira#readme
- **Presentation deck (PDF):** https://github.com/HemmyEvo/symmetry-for-jira/blob/main/docs/MindMerge_Deck_v10.pdf
- **Solution architecture (image):** https://github.com/HemmyEvo/symmetry-for-jira/blob/main/docs/MindMerge_Architecture.png

**Different minds. One intent.** Thank you, Atlassian, Devpost and the judges. We'd love your feedback, and to build what comes next with you. *Emma · Shilpa · Charvi*
