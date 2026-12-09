> **AI makes software development faster. MindMerge makes sure we're building the right thing.**

## Inspiration

**Discover the hidden assumption before it becomes a costly defect.**

It is one of the most common problems in software, in every industry and every team. A product manager, a developer, a tester and an AI coding agent can read the same Jira story, agree with every word, and still picture different outcomes. Nobody checks that they share the same understanding, so the gap surfaces late, as a defect, rework or an unhappy customer. The later it surfaces, the more it costs.

Refinement meetings make this worse, not better. Everyone nods, the first confident reading wins, and **agreeing out loud is mistaken for understanding the same thing.**

In our demo story, the bank takes too long to reply, the app says *"Payment failed. Try again."*, and Chloe is charged twice. Everyone followed the story. **They just never read it the same way.**

AI coding agents now build straight from Jira stories. They never ask *"what did you mean?"*, and the tests they write agree with their own reading. AI makes software development faster; it also makes a misread story ship faster.

So we asked: **what if a team's minds could merge before any estimation or development begins?**

## What it does

MindMerge for Jira is the **Human-AI Intent Guardrail**: people and AI coding agents agree on what a story means, then MindMerge checks the agent built that meaning. Steps 1–4 happen **before estimation**; step 5 **after coding**. Only risky stories get a round; everything else goes straight to estimation.

1. **Discover:** 8 explainable rules flag risky stories, such as past bugs in the same area, missing acceptance criteria, payment or security terms, and unhappy paths. AI then points out gaps the rules miss, like *"what if the customer closes the bank's security check?"* It never changes the score. The PM starts or skips the round.
2. **Answer:** PM, developer, QA and the AI agent answer privately.
3. **Reveal:** answers grouped by outcome: *"Same story, three different outcomes."*
4. **Merge:** the PM approves versioned Given / When / Then. Then the team estimates.
5. **Verify:** the agent's tests are checked against the agreement and corrected.

## Why it's different

**Teams already trust planning poker:** everyone sizes a story privately, then reveals, so nobody is swayed by the first voice. **Nobody does that for hidden assumptions. MindMerge does, before they become escaped defects.**

The idea is not just AI writing questions. It is the full chain: *independent human and AI readings → hidden disagreement found → human-approved intent → versioned agreement → alignment checked after coding.*

- **Story quality checkers** check the wording. **MindMerge** checks whether people, and the AI agent, understand it the same way.
- **Planning poker** aligns the effort. **MindMerge** surfaces hidden assumptions, with the same private-answer-then-reveal ritual, before estimation.
- **AI coding agents** speed up building. **MindMerge** makes the agent help agree the intent before it builds.
- **Test generation and code review** check the build. **MindMerge** checks the agent's tests against what the team approved.

## How we built it

Native to Jira, built entirely on **Atlassian Forge**.

[Upload MindMerge_Architecture.png here]

- **Atlassian MCP:** five tools let any MCP-capable coding agent take part, all behind one permission check.
- **Rovo agent:** start a round or explain a reveal from chat.
- **Teamwork Graph:** finds related past bugs, with Jira search as a fallback.
- **Forge:** issue panel, project and global pages, queues, an issue-created trigger, and Forge storage for rounds and versioned agreements.
- **AI where it helps:** suggests gaps the risk rules miss, writes the questions and compares answers by meaning. Risk scoring stays plain rules; AI advises and never changes a score.
- **Privacy on the server:** answers are redacted per viewer; hidden answers never reach the browser.

## Bonus prizes: how MindMerge qualifies

### Best app with Atlassian MCP (our lead entry)

MindMerge is a Forge app that exposes **five tools through the Atlassian MCP server using the `rovo:mcp` module**. Through them, the AI coding agent works as a member of the team, not as a tool on the side.

- `get_open_questions`: reads the questions for its story
- `submit_answer`: answers privately, like every teammate
- `get_agreed_examples`: reads the approved agreement and version
- `report_tests`: reports its tests against that version
- `get_test_check`: gets contradictions back to fix

**Built for trust:** one permission check on every tool, issue-level access, answers hidden until the reveal, and the agreement version travels with every report, so a stale report never shows as current. If nothing is approved yet, the agent is told the story isn't aligned, so it asks instead of guessing. **See it working:** in the demo video at 1:20 (the agent answers), 1:55 (not aligned yet: ask, don't guess), 2:20 (reads version 1 and reports tests), 2:32 (contradictions found, corrected and re-checked) and 2:55 (connecting an agent in three steps).

### Best Agents (Rovo)

MindMerge includes a **`rovo:agent` module**: the MindMerge agent, with two actions, `start_round` and `get_round_result`. Anyone on the team can start a round on a story, or get a round's result, straight from Rovo chat. **See it:** in the demo video at 3:18.

### Best apps with Teamwork Graph integration

MindMerge **consumes data from the Teamwork Graph API** to find past bugs related to a story. Those bugs raise the risk score and appear as the reason behind each question (*"Why asked: BUG-512"*), with Jira search as a fallback. **See it:** in the demo video at 1:02.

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

## Impact: what we measure

A strong problem needs evidence, not claims of savings. In our pilot rounds with real teams we record:

- **Stories and participants:** [__] stories, [__] people across PM, development and QA, plus the AI agent.
- **Real disagreements found:** [__] meaningful differences uncovered at the reveal.
- **Scope changed:** [__] stories whose requirements changed after the reveal, before estimation.
- **Contradictions caught:** [__] agent test contradictions detected and resolved before release.
- **Time cost:** [__] minutes per person per round (median).

## What we learned

**Agreeing on the words of a story is not agreeing on what it means.** Longer documents and better prompts don't close that gap; asking everyone the same concrete question, privately, does. The best guardrail fits the work teams already do and leaves the final decision with a person.

## What's next for MindMerge for Jira: The Human-AI Intent Guardrail

- **Now · Prove it:** pilot with payments and security teams, set baselines, list on the Marketplace.
- **Next · Learn:** risk weights from past outcomes, Confluence specs, test checks on every pull request.
- **Later · Close the loop:** check the code itself, cross-team stories, misreading insights.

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

**Building faster matters. Building the right thing matters more.** MindMerge bridges the gap between what is written, what is understood and what is built.

**Different minds. One intent.** Thank you, Atlassian, Devpost and the judges. We'd love your feedback, and to build what comes next with you. *Emma · Shilpa · Charvi*
