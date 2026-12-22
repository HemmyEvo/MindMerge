# Chapter 6 · Trust, But Verify (`02:20 – 02:55`)

- **Story Beat**: Close the loop after coding. Stay honest about what is checked (`reported test expectations, not executable code`).
- **Visual Blend**: **Sample 2's** telemetry/contradiction highlight + **Sample 1's** clean card status transitions (`CONTRADICTS` -> `COVERED`).

---

## Scene 12 (`02:20 – 02:32`) — Agent Reads v1 & Reports Tests
- **Voiceover**: *"The coding agent reads version one. But its earlier test draft still reflects the old assumption. It submits those reported expectations to MindMerge for comparison."*
- **Caption**: `Agreement v1 → reported tests`
- **SFX**: `03-whoosh-in.wav` at `02:20`, `09-soft-tick.wav` during `report_tests`.
- **Jitter Composition & Keyframes**:
  1. **Split View (`02:20 – 02:32`)**: Left card shows `get_agreed_examples` returning `Agreement v1` (green badge). Right terminal card shows the agent's earlier test expectations (`timeout -> failed`, `retry -> new charge`) being sent via `report_tests`.
  2. **Connector Arrow**: A glowing arrow draws left-to-right from `Agreement v1` into `Test Check`.

---

## Scene 13 (`02:32 – 02:55`) — Test Check: Detect, Correct, Re-Check
- **Voiceover**: *"MindMerge identifies two contradictions: timeout marked failed, and retry creating another charge. The agent revises those reported expectations, then submits again. Zero contradictions detected; one unmatched case still needs human review. MindMerge checks reported test expectations, not executable code."*
- **Caption**: `Detect. Correct. Re-check.`
- **SFX**: `06-alert-double.wav` at `02:33`, `09-soft-tick.wav` at `02:40`, `08-success-chime.wav` at `02:45`.
- **Screenshots / Media**: `../screenshot pages/11-test-check.png`.
- **Jitter Composition & Keyframes**:
  1. **2 Contradictions (`02:32 – 02:39`)**: `11-test-check.png` enters tilted and zooms onto the two red `CONTRADICTS` rows (timeout marked failed; retry creating another charge).
  2. **Agent Revises & Re-Submits (`02:40 – 02:44`)**: Quick terminal overlay shows the agent updating the test expectations and calling `report_tests` again.
  3. **0 Contradictions + Honest Scope (`02:45 – 02:55`)**: `Test Check` flips to green `0 contradictions` (`COVERED`), one amber `UNMATCHED` row highlighted for human review, and a crisp callout pill: `Code: not inspected`.
