## Inspiration

**Discover the disagreement before you discover the defect.**

A product manager, a developer, a tester and an AI coding agent can read the same Jira story, agree with every word, and still picture different outcomes. Nobody finds out until a customer does.

In our demo story, the bank takes too long to reply, the app says "Payment failed. Try again.", and Chloe is charged twice. Everyone followed the story. They just never read it the same way.

AI coding agents now build straight from Jira stories. They never ask "what did you mean?", and the tests they write agree with their own reading. **AI makes software development faster. It also makes a misread story ship faster.**

So we asked: what if a team could see its different readings *before* anyone estimates or writes code?

## What it does

MindMerge for Jira is the **Human-AI Intent Guardrail**. It gets people and AI coding agents to agree on what a story means, then checks that the agent built that meaning.

1. **Discover.** Eight simple, explainable rules score each story (past bugs, money or security, missing criteria, unhappy paths and more). Only risky stories get a round. The PM can start or skip any round, with a reason.
2. **Answer.** Targeted questions, each linked to the bug or page that prompted it. The PM, developer, QA and the AI agent (through MCP) answer privately.
3. **Reveal.** Answers are grouped by outcome, not wording: *"Same story, three different outcomes."*
4. **Merge.** The PM decides. The agreement is saved to the story as versioned Given / When / Then examples. **Then** the team estimates.
5. **Verify.** After coding, the agent reports its tests. MindMerge flags any test that contradicts the agreement, sends it back, and re-checks the corrected report.

**Not every story needs a round. Every critical misunderstanding deserves to be found.**

## How we built it

MindMerge is native to Jira and built entirely on Atlassian Forge.

- **Forge:** issue panel, project page and global page (Custom UI), resolvers, queues, an issue-created trigger and Forge storage for rounds and versioned agreements.
- **Atlassian MCP:** five tools let any MCP-capable coding agent take part: `get_open_questions`, `submit_answer`, `get_agreed_examples`, `report_tests` and `get_test_check`, all behind one permission check.
- **Rovo agent:** start a round or explain a reveal from chat.
- **Teamwork Graph:** finds related past bugs, with Jira search as a fallback.
- **AI:** writes the questions and compares answers by meaning. Risk scoring uses plain rules, with no AI.
- **Privacy:** answers are redacted per viewer on the server. Hidden answers never reach the browser.

## Challenges we ran into

- Telling a real difference in behaviour apart from a difference in wording.
- Keeping answers truly private until everyone has answered, enforced on the server, not just hidden in the UI.
- Treating the AI agent as a participant with its own reading, not as an assistant.
- Keeping the story, the agreement version and the agent's test report in step when any of them changes.
- Adding a guardrail without adding a meeting: only risky stories get a round.

## Accomplishments that we're proud of

- **One loop from refinement to release:** discover, answer, reveal, merge, then verify after coding.
- **A versioned, human-approved agreement** that coding agents read through MCP, so people and agents build from the same meaning.
- **A correction loop:** contradictions are found, sent back, and re-checked. A stale test report can never show as current.
- **The MindMerge Challenge:** judges can answer a sample story in 60 seconds and see how differently a team reads it.
- **Honest by design:** MindMerge says "Code: not inspected". It checks what the tests expect, not the code itself.

## What we learned

**Agreeing on the words of a story is not agreeing on what it means.**

Better prompts and longer documents don't fix this. Asking everyone the same concrete question, privately, does. The best guardrail fits into the work teams already do, and keeps the final decision with a person.

## What's next for MindMerge for Jira: The Human-AI Intent Guardrail

- **Now (Jan–Feb 2027):** pilot with payments and security teams, set baselines, and list on the Atlassian Marketplace.
- **Next:** learn risk weights from past outcomes, use Confluence specs as context, and check reported tests on every pull request.
- **Later:** check the code itself, support stories that span several teams, and show which areas get misread most.

**North Star:** *Risky stories released as agreed.* This is the share of stories that needed a round and were released with no contradiction and no reopened bug against the agreed version.

## Try it in 60 seconds

1. Install MindMerge from the link in the testing instructions.
2. Open **MindMerge Challenge** from the Apps menu and answer one question about a discount code.
3. See how your answer compares with the sample team's.

Then open **PAY-318** to walk through the full round.

**AI makes software development faster. MindMerge makes sure we're building the right thing.**

**Different minds. One intent.**

Thank you, Atlassian, Devpost and the judges. We'd love your feedback, and to build what comes next with you.

*Emma · Shilpa · Charvi*
