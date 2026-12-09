# MindMerge for Jira — Different minds. One intent.

> **AI makes software development faster. MindMerge asks the question that must come first: do the people and AI agents building a feature actually expect the same behaviour?**

**The Human–AI Intent Guardrail · Atlassian Codegeist 2026 · Apps for Software Teams**

**The problem in one sentence:** Software teams lack a reliable way to verify that humans and AI coding agents share the same understanding of requirements before development begins.

**The idea in one line:** **Planning poker aligns effort. MindMerge aligns understanding.**

---

## Inspiration

### Friday, 9:04 PM. One £180 purchase. Two charges.

Chloe buys concert tickets. She taps **Pay**. The bank receives the request, but the application never gets the response. Ten seconds later, the interface says **“Payment failed. Try again.”** Chloe retries. Two charges appear for one purchase.

This is a **fictional, illustrative FinTech scenario**, not a documented customer incident or a measured loss. But the underlying engineering failure is real: **a timeout is not necessarily a failed payment**. If a team fails to specify how unknown payment outcomes and retries work, the system can create an independent duplicate charge.

Now rewind to Monday. The Jira story said, “If payment fails, show an error and allow retry.” Sarah the PM expected **pending**. James the developer expected **failed**. Olivia in QA expected a **safe retry of the same logical operation**. The AI coding agent read “retry” as a **new payment operation**.

They were all reading the same words. They were not imagining the same system.

This is the gap MindMerge exists to close. Refinement may check whether a story looks ready, while a coding agent may confidently implement and test its own assumptions. **Written clarity does not guarantee shared understanding.**

### Our guiding question

> **“Do the people and AI agents responsible for this feature actually expect the same behaviour?”**

Teams already understand planning poker: people estimate independently, then reveal, to avoid anchoring. We adapted that ritual from *estimating work* to *checking meaning*. The difference is consequential: **find the disagreement before discovering the defect.**

## What it does

**MindMerge for Jira** is a risk-triggered, human-approved **intent alignment and reported-test verification workflow**. It does not replace product refinement, Jira, QA or code review. It connects them with an explicit, versioned agreement.

### 1. Discover — check only stories that need it

Eight explainable, configurable risk rules examine signals such as known bugs, missing acceptance criteria, important failure paths and high-impact operations. A high-risk story can trigger a short round **before estimation**. The PM can start or skip a round with an audit reason. AI can suggest additional questions; it does not silently rewrite the rule-based risk score.

Where enabled, relevant Jira history, linked Confluence material or Teamwork Graph context can explain **why a question matters**. A historical issue such as `KAN-15` (“Customer charged twice after bank timeout”) can accompany a timeout question rather than being a generic AI guess. **Never assume every environment has Teamwork Graph enabled; Jira search is a supported fallback.**

### 2. Answer — independent interpretation before discussion

The PM, developer, QA and AI coding agent respond separately to focused *“what happens if?”* scenarios. Answers remain private until the round is closed, enforced **on the server**, not merely hidden in the UI. The AI coding agent joins through the Atlassian MCP interface as a participant—not as an authority deciding what the humans intended.

### 3. Reveal — compare behaviour, not vocabulary

MindMerge compares **observable expectations**: payment state, retry operation identity, customer message, and later reconciliation. *“Keep pending”* and *“outcome unresolved”* may be compatible; *“mark failed and create a new charge”* is not. It shows the raw answers, explainable conflicts, supporting evidence and uncertainty.

**The wow moment:** **One Jira story. Four readers. Three expected outcomes.** The problem becomes visible before anyone estimates or codes it.

### 4. Merge — one approved, versioned intent

The PM resolves the disagreement and approves clear **Given / When / Then** acceptance examples in Jira. For the payment demo:

- **Timeout:** if the provider does not respond, the payment outcome stays **unresolved/pending**, not definitively failed.
- **Retry:** a retry of the same logical purchase **must not initiate an independent duplicate charge**.
- **Delayed confirmation:** reconcile the provider's final outcome, update the order and notify the customer.

The PM reviews and approves the change. The agreement has a version and becomes the reference for humans and coding agents. A subsequent relevant story edit marks earlier agreement/report state **stale**, rather than silently treating it as current.

### 5. Verify → correct → recheck — after development

The coding agent reads **Agreement v1** through MCP. It submits a report of its test expectations. In our **controlled demo**, an earlier draft still assumes that a timeout means `FAILED` and that a retry starts a new charge. MindMerge identifies **two contradictory reported expectations**. The agent updates the report, and the follow-up comparison shows **zero detected contradictions**, with **one unmatched scenario still awaiting human review**.

**Important boundary:** This checks **reported test expectations against approved intent**. It does **not** prove executable tests pass, inspect implementation code or guarantee production safety. We show that limitation in the product rather than hiding it.

## Why it's different

| Existing practice | The question it usually answers | MindMerge adds |
|---|---|---|
| Story-quality review | “Is this written clearly?” | “Do the readers expect the same behaviour?” |
| Planning poker | “How much effort will this take?” | Private interpretation, reveal and agreement **before** estimation |
| Acceptance-criteria generation | “What tests could we write?” | Human approval of the **disputed meaning**, not just generated criteria |
| AI coding and test generation | “Can we build and test this quickly?” | Coding agents participate in agreement and have **reported expectations checked** afterward |

MindMerge does not claim to have invented requirements refinement, blind voting, BDD or semantic comparison. **Its differentiation is the complete, Jira-native chain:** **independent human–AI readings → evidence-backed disagreement → human-approved versioned intent → agent-reported test check → correction.**

## How we built it

Our architecture is **Forge-first**, bringing the workflow directly to Jira. The implementation design includes:

- **Jira + Atlassian Forge:** issue-level context, app UI, round orchestration, server-side authorization and versioned persistence.
- **Atlassian MCP (`rovo:mcp`):** five designed tools connect coding agents to the same intent lifecycle: `get_open_questions`, `submit_answer`, `get_agreed_examples`, `report_tests` and `get_test_check`.
- **Rovo agent:** start a round and retrieve its result from conversational actions where enabled.
- **Teamwork Graph / Jira fallback:** related historical work and defect evidence for grounded risk questions, according to installation capabilities.
- **Context-aware AI:** scenario suggestions and structured behavioural comparison. Deterministic rules handle risk scoring and state, with AI output validated before presentation.
- **Trust boundaries:** permissions on every tool, PM-only approval, private answers until reveal, version checks, protected audit history and explicit data-egress disclosure for external providers.

**Architecture:** [Add a verified repository-hosted architecture image before submission.]

**Implementation status note:** The slide deck and demo script describe the **intended workflow**. For the final submission, retain each integration claim only if the deployed Forge build actually demonstrates it. Show actual MCP invocations, not mock terminal output, when claiming the MCP bonus.

## Bonus prizes — our targeted entries

### Primary: Best app with Atlassian MCP

The core idea makes MCP functional rather than decorative. An AI coding agent joins the same independent interpretation round as people, retrieves only the approved version of intent, submits its test expectations and receives contradictions. Our **five-tool interface** is designed around permission checks, versioning and a refusal to invent approval when no agreement exists.

**Demo evidence:** Agent answer → pre-approval “not aligned yet” response → read v1 → report contradictions → corrected report → MCP connection walkthrough. **Final video timestamps: [UPDATE AFTER RECORDING].**

### Best Agents — Rovo

The MindMerge Rovo agent can offer `start_round` and `get_round_result` actions, so Jira users can enter the workflow from chat. **Include this entry only if the relevant qualifying Forge module is deployed and demonstrated.**

### Best apps with Teamwork Graph integration

When the Teamwork Graph API is available and authorized, connected issues can provide historical context for why a question was generated. **Show a real response from the graph and how it changes a specific round.** Jira search alone is not evidence of Teamwork Graph integration.

### Marketplace category

Marketplace publication is a separate eligibility requirement, **not** automatically met by building a Forge app. Only enter if the listing requirement is fulfilled by the competition deadline.

The official rules permit at most **one grand prize and one bonus prize** per submission. We prioritize a genuine working integration over trying to claim every bonus category.

## Who it's for — and why it matters beyond FinTech

MindMerge is **horizontal**: the workflow stays the same while the risk signals, source policies and people change by domain.

| Industry | Example disagreement | What early agreement protects |
|---|---|---|
| FinTech | Timeout: failed or unresolved? | Duplicate-payment behaviour |
| Healthcare | “Urgent” alert: immediately or in a queue? | Correct escalation requirements |
| Insurance | Which claim needs manual review? | Consistent claim handling |
| E-commerce | Is a discount refundable after return? | Consistent pricing and refunds |
| Travel | Booking confirmation times out: retry? | Duplicate-reservation handling |
| Public services | When is an application complete? | Consistent processing rules |

This is **cross-industry potential, not proof of readiness for regulated use**. Healthcare, financial and government deployments require domain-specific evaluation, security review, policy sources and appropriate expert approval.

## Challenges we ran into

The hardest part is **not** generating questions. It is separating different words with the *same* observable outcome from confident answers with *different* outcomes. We also had to make privacy a server-side invariant, protect approval ownership, handle stories and test reports changing versions, and keep a new process short enough to fit a real sprint.

An additional challenge is honest AI assurance: a comparison of reported tests is useful, but it is **not** code inspection. The UI makes that distinction visible.

## Accomplishments that we're proud of

- A clearly defined, **risk-triggered** alignment ritual, deliberately placed before estimation.
- A complete narrative from hidden ambiguity to **approved acceptance examples** and post-development **reported-test contradiction detection**.
- A human-in-control workflow with privacy, authorization and version drift built into the design.
- An interactive **MindMerge Challenge** concept: answer a fresh sample scenario privately and see the team's interpretations in about 60 seconds.
- A technically credible boundary: **“Code not inspected.”** We would rather show uncertainty than give false confidence.

**Before publishing:** Change the bullets above from designed/demonstrated to **implemented** only after verifying the release build. Add a real screenshot and source link for each milestone you claim.

## Results and how we'll evaluate impact

We are **not inventing a “bugs prevented” figure**. Instead, we focus on reproducible evidence that supports the product's hypothesis:

| Evidence | What to report |
|---|---|
| Consequential disagreements | `[ACTUAL]` disagreements resolved before coding / `[ACTUAL]` stories |
| Behavioural comparison quality | Precision, recall, **false-agreement rate**, and adjudication method on held-out pairs |
| Question quality | `[ACTUAL]` practitioner usefulness ratings; source-grounding checks |
| Team effort | Median completion time and manual overrides |
| Agent correction | Verified tool call logs showing reported contradictions → correction → recheck |
| Context value | Comparison with and without Jira/Confluence/Graph evidence (ablation) |

**Proposed North Star:** **Consequential requirement disagreements resolved before coding, per month.** A companion quality metric is **Intent Alignment Rate**: in-scope risky stories with current approval and a current report showing no contradictions and no unmatched expectations, divided by all in-scope risky stories. Neither metric proves code correctness or financial loss prevented.

**Measured pilot results: [INSERT ACTUAL DATA OR OMIT THIS PARAGRAPH].** Do not publish placeholder brackets as results.

## What we learned

**A “Ready” Jira story isn't necessarily a shared mental model.** More documentation and faster code generation may leave the mismatch untouched. A short private-answer ritual can make assumptions visible. Then a human decision—not a model's popularity vote—defines the intended behaviour. Agents should consume that decision as a versioned contract, and their subsequent **reported expectations** should remain accountable to it.

## What's next for MindMerge for Jira: The Human–AI Intent Guardrail

**Now:** Prove the whole Forge flow on fresh installs; run real pilot rounds and labelled comparisons; demonstrate private answers, agent access and versioned correction. **Next:** Marketplace validation, richer Confluence context, optional PR-level test-report ingestion, broader team pilots. **Later:** executable test/code verification, cross-team alignment and industry-tailored rule packs validated with experts.

## Try the MindMerge Challenge

**Judge path (about 60 seconds once installed):** Open **MindMerge Challenge** → answer the discount-code question privately → reveal how the sample team interpreted it → inspect the different expected outcomes. Then open **KAN-19** for the full FinTech journey.

**Judging access / links**

- **Forge installation link:** `[INSERT VERIFIED INSTALLATION LINK]`
- **Demo video (public, under five minutes):** `[INSERT PUBLIC VIDEO LINK]`
- **Source repository:** https://github.com/HemmyEvo/symmetry-for-jira
- **Setup and MCP guide:** https://github.com/HemmyEvo/symmetry-for-jira#readme
- **Architecture and presentation deck:** `[INSERT VERIFIED PUBLIC LINK]`
- **MCP and bonus timestamps:** `[UPDATE AGAINST FINAL VIDEO]`

---

### Building faster matters. Building the right thing matters more.

**MindMerge for Jira bridges what is written, what is understood, and what is built—without confusing a reported match with proof that code is correct.**

**Different minds. One intent.**

*Emma · Shilpa · Charvi — Thank you, Atlassian, Devpost and the Codegeist judges.*
