# Privacy Policy — MindMerge for Jira

**Effective Date:** December 20, 2026  
**Publisher:** MindMerge (Atilola Emmanuel)  
**Support & Privacy Contact:** atilolaemmanuel22@gmail.com  
**Repository:** https://github.com/HemmyEvo/MindMerge

---

## 1. Overview

MindMerge for Jira ("MindMerge", "we", "our") is an Atlassian Forge application designed to help software teams and AI coding agents align on Jira story intent before implementation begins.

MindMerge is built natively on **Atlassian Forge** and is designed to meet the **Runs on Atlassian** requirements: **all application data stays inside Atlassian's cloud infrastructure**. We do not operate external backend servers, external databases, or third-party tracking/analytics services.

---

## 2. Information We Access and Store

When installed on your Atlassian Jira site, MindMerge accesses and stores only the minimum data needed to provide its features:

1. **Atlassian Account Identifiers (`accountId`):**
   - Stored in Atlassian-hosted Forge Key-Value Storage (KVS) to identify the round host (Product Manager), invited participants, designated allowed hosts in Settings, and agreement approvers.
   - Display names and avatars are resolved on-demand through Atlassian's Jira REST API (`asUser()`) and are not exported outside Atlassian.
2. **Jira Issue & Project Content:**
   - Issue keys, summaries, descriptions, acceptance criteria, issue types, statuses, and linked bug keys read via Atlassian's Jira REST API (`asUser()`).
   - Approved **Given / When / Then** agreed examples are saved directly to the Jira issue's entity properties (`symmetry.agreedExamples`) without modifying your Jira issue description.
3. **Alignment Round & Verification Data:**
   - Generated questions, private participant answers (kept hidden from other participants until the Reveal stage), AI comparison verdicts, PM merge decisions, test check results, bug check readings, and app settings stored in Forge KVS.
4. **AI Processing:**
   - AI-powered features (question drafting, answer comparison, example drafting, test matching, and bug checking) run through Atlassian's native **Forge LLM** and **Rovo** platform capabilities. MindMerge does not send your Jira content to external third-party AI APIs.

---

## 3. How We Use Information

We use the data described above strictly to:
- Score stories for ambiguity risk and run blind intent-alignment rounds.
- Enforce role-based access (ensuring only invited participants and authorized hosts can view or act on a round, and keeping answers private until Reveal).
- Send in-platform Jira email notifications (`notify`) when teammates are invited to a round.
- Expose approved agreed examples and test verification tools to connected AI coding agents via Atlassian MCP (`rovo:mcp`) and Rovo.

We **never** sell, rent, or share customer data with third parties for advertising or profiling.

---

## 4. Data Storage, Security & Egress

- **Runs on Atlassian:** All compute and storage run inside Atlassian's Forge runtime and Forge KVS.
- **No External Egress:** MindMerge's `manifest.yml` declares no external egress domains.
- **User-Context Authorization:** Jira API reads and writes use `.asUser()` permission checks so users can only access Jira issues they are already permitted to view or edit in Jira.

---

## 5. Data Retention & Deletion

- **In-App Reset:** Jira administrators can delete all live alignment round data at any time from **Settings → Reset alignments**.
- **App Uninstallation:** When a Jira site administrator uninstalls MindMerge, Atlassian Forge automatically schedules deletion of the app's Forge storage for that site according to Atlassian's Forge data retention lifecycle.
- **Support Requests:** To request assistance with data deletion or privacy questions, contact **atilolaemmanuel22@gmail.com**.

---

## 6. Changes to This Policy

We may update this Privacy Policy as MindMerge evolves. Any updates will be published at this URL with a revised Effective Date.
