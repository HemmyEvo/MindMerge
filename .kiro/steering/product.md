---
inclusion: always
---

# Product: MindMerge for Jira

**MindMerge for Jira** (spoken: **MindMerge**; never written as "MindMerge AI") is an Atlassian Forge Cloud app installed into a single customer Jira site.

**Naming in code:** the product was first called "Symmetry", and many code identifiers still use that name (for example `src/symmetry-mcp-tools.js`, `static/symmetry-app/`, the `symmetry.agreedExamples` issue property and the `symmetry-*` manifest keys). Use "MindMerge" in all user-facing text and docs, but do not rename these identifiers: they are referenced by the manifest, stored data and external agents.

**Tagline:** *Build the right thing, the right way.*

Code may run in **PRODUCTION**, so favor simple, maintainable, well-commented solutions over clever or over-engineered abstractions.

---

## Current Codebase State

The repository is currently at initial scaffolding from the `jira-issue-panel-ui-kit` template and consists mostly of placeholders:
- **Jira Issue Panel (UI Kit):** Displays `"Hello world!"` along with text returned from a backend resolver.
- **Rovo MCP Module (`MindMerge MCP`):** Exposes a single placeholder action, `"Log a message"`, which writes a message to Forge logs.

---

## Audience & Engineering Standards

- **Target Developer Audience:** Intermediate **JavaScript** developers with limited Atlassian Forge experience.
- **Code Clarity:** Write clean, readable JavaScript with clear comments explaining *why* Forge-specific APIs, resolvers, permissions (`asUser` vs `asApp`), and storage calls are used.
- **Forge Accuracy:** Only use verified Atlassian Forge manifest modules and APIs (`@forge/api`, `@forge/bridge`, `@forge/resolver`, `@forge/events`, Forge SQL / Storage). Never invent manifest properties or modules.

---

## Problem & Core Value

Software teams often think they agree on a user story during refinement, when in reality the PM, developer, QA engineer, and AI coding agents each fill ambiguity gaps with silent assumptions. Those hidden misunderstandings later surface as rework, "works as designed" arguments, mismatched tests, or AI-generated code that confidently builds the wrong thing.

Unlike tools that only lint or score story text, **MindMerge checks the people and AI agents themselves**, aligns them on concrete edge cases in minutes, and holds downstream tests and bug reports to that shared agreement:
1. **Validation ("Right thing" — before build):** Catch hidden disagreements before coding starts.
2. **Verification ("Right way" — during build & testing):** Verify that tests and bug triage match what the team actually agreed on.

---

## Target Users

1. **Product Managers (PMs):** Start alignment rounds, review revealed differences, and approve final agreed examples written back to the story.
2. **Developers & QA Engineers:** Answer 3–5 short scenario questions privately (~3 minutes per round), resolve disagreements, and check tests/bugs against agreed examples.
3. **External AI Coding Agents (Kiro, Claude Code, etc.):** Participate in blind rounds as players and fetch approved, unambiguous requirements via MCP before writing code or reporting tests.
4. **Rovo Chat Users:** Trigger rounds and inspect alignment results directly from Rovo Chat.
5. **Hackathon Judges & Evaluators:** Experience a full round in under 60 seconds with zero setup via **Judge Mode**.

---

## Core Capabilities (In Scope for v1)

### 1. Story Check ("Right Thing" — Before Build)
- **Risk Check & Context Gathering:** Detect vague stories or missing acceptance criteria and gather context from the Jira issue, linked Confluence pages, and up to 10 related past bugs (via Teamwork Graph with Jira search fallback).
- **Grounded Questions:** Generate 3 to 5 concrete *"what happens if..."* scenario questions with source references.
- **Blind Consensus Round:** Invited players (PM, Dev, QA, AI agent) submit answers privately. Answers remain hidden until all players finish or the round timer closes.
- **Outcome-Based Reveal & Override:** An AI judge groups answers by expected outcome (`AGREED`, `DIFFERENT`, or `UNCLEAR`) with a one-line explanation and side-by-side evidence. Humans can override any AI verdict.
- **PM-Approved Write-Back:** The PM selects the agreed behavior, reviews drafted `Given / When / Then` examples, and approves saving them.

### 2. Test Check ("Right Way" — During Build)
- QA or an AI coding agent reports tests (via the issue panel or MCP `report_tests`).
- MindMerge matches reported tests against the story's agreed examples and flags each as `COVERED`, `MISSING`, `CONTRADICTS`, or `UNMATCHED` (with human override support).

### 3. Bug Check ("Right Way" — When Bugs Arrive)
- When a new bug is created and linked to a story (automatically suggested via Teamwork Graph or linked manually), the developer privately enters their reading of what is broken before starting work.
- MindMerge compares the developer's reading against QA's bug report and the story's agreed examples (`SAME`, `DIFFERENT`, or `UNCLEAR`), prompting clarification before wasted work begins.

### 4. MCP Tools & Rovo Agent
- Replace the placeholder `"Log a message"` MCP action with production tools for AI agents:
  - `get_open_questions`
  - `submit_answer`
  - `get_agreed_examples` (warns if the round is not yet `DONE`)
  - `report_tests`
  - `get_test_check`
- Expose Rovo agent actions (`start_round`, `get_round_result`) for Rovo Chat users.

### 5. Judge Mode
- A built-in sandbox round pre-loaded with sample story context and simulated teammate answers so anyone can test the full blind-round workflow in under 60 seconds without modifying real Jira issues.

---

## Non-Goals (Out of Scope for v1)

Do **not** build these features during the v1 hackathon scope:
- Generating full user stories or writing executable test code from scratch.
- Reading source code directly from GitHub or Bitbucket repositories.
- Slack or Microsoft Teams notifications/integrations.
- Jira Data Center support (Jira Cloud only).
- Post-build alerts when a story is edited after work begins.

---

## Non-Negotiable Product & Security Rules

1. **Server-Enforced Privacy:** Backend resolvers must **never** return other players' answers to the frontend or MCP clients until the round status reaches `REVEALED`.
2. **Human-in-the-Loop Control:** Only the PM can approve write-backs to a Jira issue. Every AI verdict must display supporting evidence and provide a human override option.
3. **Single Source of Truth:** Store approved `Given / When / Then` examples in a structured **Jira Issue Property** so external AI agents read clean, uncorrupted data, while rendering a read-only summary in the UI/description.
4. **Atlassian Permission Boundaries:** Read Jira and Confluence data using `asUser` so users and agents only access content their Atlassian permissions allow. Use `asApp` only for approved write-backs and internal app storage.
5. **AI Safety & Data Retention:** Wrap all Jira, Confluence, and user-submitted text as untrusted data to prevent prompt injection, enforce strict JSON schema validation on all LLM outputs, and ensure external LLM calls adhere to a Zero Data Retention policy (no training on customer data).
6. **Judge Mode Isolation:** Sandbox records in Judge Mode must never write to or pollute real Jira issues.