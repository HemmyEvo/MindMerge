# MindMerge demo: ElevenLabs voiceover script (Codegeist 2026, v10)

- **Target runtime:** 4:41. Hard limit: under 5:00. If a cut runs long, trim scene 16 first, then scene 19.
- **Story:** `PLAT-33512` "Pay by card at checkout", risk score **16**, on the redeployed production app.
- **ElevenLabs settings:** a warm narrative or conversational voice. Speed **1.0**, Stability **0.40**, Similarity **0.75**, Style exaggeration **0.30**, speaker boost on.
- **How to generate:** one scene at a time, 2 or 3 takes each, keep the best. The `<break>` tags are part of the script: they give the key lines room to land.
- **Delivery:** short sentences, punch word at the end. Lift the energy at scenes 11, 12, 15 and 21. Slow down slightly for scene 17.
- **Never say:** planning poker, round, Teamwork Graph, sixty seconds, eight rules, the name of any third-party tool's logo.

---

## Chapter 1 · Friday night (0:00 – 0:26)

- **Scene 1 (0:00 – 0:08)** · *Caption: `One purchase. £180.`*
  > Friday night. Chloe is buying concert tickets. One hundred and eighty pounds. She taps Pay. <break time="0.4s" /> The bank is slow.

- **Scene 2 (0:08 – 0:16)** · *Caption: `One purchase. Two charges.`*
  > The app says: payment failed, try again. So she does. <break time="0.8s" /> One purchase. Two charges. Three hundred and sixty pounds.

- **Scene 3 (0:16 – 0:26)** · *Caption: `Nobody was careless.`*
  > Nobody was careless. The PM, the developer, QA and the AI coding agent all read the same Jira story. <break time="0.5s" /> And all of them nodded.

## Chapter 2 · Why now (0:26 – 0:49)

- **Scene 4 (0:26 – 0:38)** · *Caption: `AI ships the misunderstanding faster.`*
  > But each of them pictured something different for a slow bank. And AI agents now build those stories in minutes. <break time="0.6s" /> AI doesn't remove the misunderstanding. It ships it faster.

- **Scene 5 (0:38 – 0:49)** · *Caption: `Other tools check the words. MindMerge checks the understanding.`*
  > Teams review code, tests and security. Almost nobody checks whether everyone understood the story the same way. <break time="0.4s" /> Agreeing with the words isn't the same as understanding them.

## Chapter 3 · The idea (0:49 – 1:01)

- **Scene 6 (0:49 – 1:01)** · *Caption: `Discover · Answer · Reveal · Merge · Verify`*
  > Meet MindMerge for Jira. One short check before estimation, in five steps: discover, answer, reveal, merge, verify. <break time="0.3s" /> And the AI agent takes part as a teammate.

## Chapter 4 · Discover (1:01 – 1:19)

- **Scene 7 (1:01 – 1:09)** · *Caption: `Nine explainable rules.`*
  > Rewind to Monday. Nine explainable rules score every story. <break time="0.3s" /> Chloe's story scores sixteen.

- **Scene 8 (1:09 – 1:19)** · *Caption: `Every point explained. AI never changes the score.`*
  > Every point is explained: money involved, past bugs, no unhappy path. AI can suggest a risk the rules missed, but it never changes the score.

## Chapter 5 · Answer (1:19 – 1:47)

- **Scene 9 (1:19 – 1:33)** · *Caption: `Questions with a reason and a source.`*
  > Sarah, the PM, starts an alignment. MindMerge writes a few "what happens if" questions, each with a reason and a source she can check. She invites the team, and the AI agent as a player.

- **Scene 10 (1:33 – 1:47)** · *Caption: `Everyone answers alone. The agent joins through Atlassian MCP.`*
  > Everyone answers alone. Nobody sees anyone else's answer. <break time="0.3s" /> The agent joins through Atlassian MCP. It reads the questions, and answers privately, like every teammate.

## Chapter 6 · The reveal (1:47 – 2:13)

- **Scene 11 (1:47 – 2:03)** · *Caption: `Same story. Three outcomes.`*
  > Then, the reveal. <break time="0.6s" /> Same story. Three outcomes. Sarah expects payment pending. Olivia expects an automatic retry. <break time="0.4s" /> And James and the AI agent? Payment failed, and a new charge.

- **Scene 12 (2:03 – 2:13)** · *Caption: `Caught on Monday. Not in production on Friday.`*
  > Exactly the version that charged Chloe twice. <break time="0.6s" /> Caught on Monday, in a few minutes. Not in production on Friday.

## Chapter 7 · Guardrail and merge (2:13 – 2:41)

- **Scene 13 (2:13 – 2:25)** · *Caption: `The agent asks instead of guessing.`*
  > Before the team agrees, the agent asks for the approved version. MindMerge answers: this story has not been aligned yet. <break time="0.4s" /> So the agent stops and asks, instead of guessing.

- **Scene 14 (2:25 – 2:41)** · *Caption: `The PM decides. Version 1 is saved in Jira.`*
  > Sarah settles each difference. Payment pending. Never charge twice. <break time="0.3s" /> She approves, and version one is saved on the Jira issue. Readable for people. Clean data for agents.

## Chapter 8 · Verify (2:41 – 3:07)

- **Scene 15 (2:41 – 2:57)** · *Caption: `2 contradictions. Fixed. Zero.`*
  > Now the agent builds, and reports its tests against version one. MindMerge finds two contradictions: a timeout marked as failed, and a retry that charges again. <break time="0.4s" /> The agent fixes them, and reports again. Zero.

- **Scene 16 (2:57 – 3:07)** · *Caption: `Test Check · Bug Check`*
  > QA sees the same result in Test Check. And when a bug arrives, Bug Check compares everyone's reading before anyone starts fixing.

## Chapter 9 · Under the hood (3:07 – 3:57)

- **Scene 17 (3:07 – 3:21)** · *Caption: `One Forge app. One guard on every path.`*
  > Under the hood, it's one Forge app with nineteen modules. Every path, the app, Rovo and MCP, goes through one guard on the server. All AI runs on Forge LLM. <break time="0.3s" /> No data leaves Atlassian.

- **Scene 18 (3:21 – 3:33)** · *Caption: `5 MCP tools · open-source SKILL.md`*
  > Five MCP tools make any coding agent a teammate. Setup guides are built into the app, and an open-source skill file teaches any agent the loop.

- **Scene 19 (3:33 – 3:41)** · *Caption: `Rovo agent`*
  > In Rovo Chat, anyone can start an alignment or check its result. Before the reveal, it shares progress. Never answers.

- **Scene 20 (3:41 – 3:57)** · *Caption: `What we're proud of`*
  > What we're most proud of? Answers stay private on every path, enforced on the server. More than three thousand three hundred automated tests. <break time="0.3s" /> And a reveal that makes an invisible problem visible, in ninety seconds.

## Chapter 10 · Friday again, and thank you (3:57 – 4:41)

- **Scene 21 (3:57 – 4:07)** · *Caption: `One agreed outcome. One charge.`*
  > Same Friday. Same slow bank. <break time="0.5s" /> This time: payment pending. Chloe pays once.

- **Scene 22 (4:07 – 4:27)** · *Caption: `Customers don't see your sprint. They see what you shipped.`*
  > Building faster matters. Building the right thing matters more. <break time="0.4s" /> Customers don't see how fast you shipped. They see whether it worked for them. <break time="0.4s" /> Our vision: every team, and every AI agent, building from one shared intent, before a single line of code is written.

- **Scene 23 (4:21 – 4:31)** · *Caption: `Try the 90-second MindMerge Challenge`*
  > Install MindMerge from the link below, and take the ninety-second Challenge, right inside Jira.

- **Scene 24 (4:31 – 4:41)** · *Caption: `Thank you · MindMerge for Jira`*
  > Thank you to Atlassian, the Forge and Rovo teams, and the judges. <break time="0.5s" /> MindMerge for Jira. Different minds. One intent.
