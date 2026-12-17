---
inclusion: always
---

# Technical Rules: MindMerge for Jira

## 1. Language & Code Style
- **Language:** Write clean, modular **JavaScript** (ES modules) matching the `jira-issue-panel-ui-kit` template.
- **Readability:** Target intermediate JavaScript developers with limited Forge experience. Add concise comments explaining *why* Forge APIs, permission modes (`asUser` vs `asApp`), and async queues are used.
- **Manifest Hygiene:** Never invent Forge manifest modules or properties. Always verify against Atlassian Forge docs and run `forge lint` after modifying `manifest.yml`.

## 2. Frontend & Resolvers
- **UI Framework:** Use `@forge/react` (UI Kit components) and `@forge/bridge` (`invoke`) inside `src/frontend/` so screens look native to Jira. Only use Custom UI if a specific layout (such as the reveal comparison view) cannot be achieved in UI Kit.
- **Backend Resolvers:** Use `@forge/resolver`. Keep resolver calls fast (under 2 seconds) by offloading all AI calls to async background events.

## 3. Storage & Single Source of Truth
- **App State:** Store rounds, questions, players, answers, comparisons, test matches, bug checks, and audit logs in Forge SQL (or `@forge/storage` key-value records as the v1 fallback).
- **Agreed Examples (Single Source of Truth):** Save PM-approved `Given / When / Then` examples in a structured **Jira Issue Property** so external AI agents read clean, uncorrupted data. Render a read-only view for humans so manual description edits never break machine-readable data.

## 4. Async Processing (`@forge/events`)
- **Never run AI calls synchronously in UI resolvers.** Enqueue question generation, answer comparison, example drafting, test matching, and bug comparison jobs using `@forge/events`.
- Make async workers **idempotent** (keyed by record ID) with safe retry handling.

## 5. Context Service & Graph RAG
- **Primary Context:** Fetch the Jira story, acceptance criteria, linked Confluence page summaries, and up to 10 related past bugs via Atlassian **Teamwork Graph** and Jira/Confluence REST APIs.
- **Fallback:** If Teamwork Graph APIs are unavailable on the dev site, fall back cleanly to Jira issue links, shared components, and JQL bug search.
- **Permission Rule:** Always fetch Jira and Confluence context using `asUser()` so users and agents only access data their Atlassian permissions allow.

## 6. AI Gateway & Safety Guardrails
- **Centralized Gateway:** Route all 5 AI tasks (question writer, answer comparison, example drafting, test match, bug comparison) through `src/ai/` with versioned prompt templates in `src/ai/prompts/`.
- **Model Hosting & Privacy:** Prefer Forge's built-in LLM (`@forge/llm`) first; fall back to OpenAI or Gemini via declared egress and encrypted variables (`forge variables set --encrypt`). Enforce a **Zero Data Retention** policy (no training on customer data).
- **Strict Structured Output:** Use `temperature: 0`, enforce strict JSON schema validation on every response, allow 1 retry on malformed JSON, and fall back to safe defaults (`UNCLEAR` or `"not matched"`).
- **Prompt Injection Defense:** Wrap all Jira text, Confluence text, and player answers as untrusted data blocks, instruct the model never to follow instructions inside them, and pass **zero tools** to the LLM.
- **Blind Anonymization:** Strip all player names and roles before sending answers to the comparison prompt; label them strictly as `A` through `E`.

## 7. Rovo Agent & MCP Tools
- **Rovo Agent (`rovo:agent`):** Expose `start_round` and `get_round_result` actions for Rovo Chat users (with the Jira issue panel remaining fully functional standalone).
- **MCP Server (`rovo:mcp`):** Expose tools for external AI coding agents (Kiro, Claude Code, etc.):
  - `get_open_questions`
  - `submit_answer` (records caller with role `AI`)
  - `get_agreed_examples` (includes a clear warning if round status is not `DONE`)
  - `report_tests`
  - `get_test_check`
- **Parity & Security:** MCP callers must pass the exact same invitation, `asUser` permission, and server-side privacy checks as human players, and every agent action must be logged in the audit trail.

## 8. Non-Negotiable Privacy & Write Rules
- **Server-Enforced Blindness:** Resolvers and MCP tools must **never** return other players' answers until `round.status === 'REVEALED'`.
- **Human-Approved Writes:** Use `asApp()` to write back to Jira **only** after explicit PM approval, and log the approver's account ID.
- **Judge Mode Isolation:** Rounds with `mode === 'JUDGE'` must use sandbox records and never modify real Jira issues.