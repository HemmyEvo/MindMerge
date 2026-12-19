# MindMerge Demo — Key Pages to Capture

Recommended capture order for the Jitter demo video (`1920x1080` or `1440x900`, clean browser zoom `100%`, light or dark mode consistently).

---

## 1. Hook & Overview
| # | File name | Page / View | What to show to draw attention |
|---|---|---|---|
| 1 | `01-home.png` | **Home** | Hero ("Same story. Different code. One intent."), 3-step overview, Team activity tiles (`Answering`, `Your turn`, `Ready to reveal`, `Preparing`), and `Recent alignments`. |

## 2. Discovering Risky Stories
| # | File name | Page / View | What to show to draw attention |
|---|---|---|---|
| 2 | `02-stories-to-align.png` | **Intent Alignments** | Ranked story list (`Stories to align`) with risk scores (e.g., `PLAT-33512 · Pay by card at checkout`, score `10`), `Needs alignment` chip, and `Start alignment` buttons. |
| 3 | `03-story-details-modal.png` | **Story Details Modal** | Click `Details` next to Score `10` to show the exact risk breakdown (`+3`, `+2`), AI suggestions, and `Open issue in Jira` button. |

## 3. Starting & Preparing an Intent Alignment
| # | File name | Page / View | What to show to draw attention |
|---|---|---|---|
| 4 | `04-story-check-start.png` | **Story Check** | Selected story (`PLAT-33512`), risk rules breakdown, `Start intent alignment` and `Skip intent alignment` buttons. |
| 5 | `05-question-review.png` | **Question Review (Prepare)** | The 3 AI-generated "What happens if..." questions with `Answer choices` (A/B/C + free text), `Why we ask`, `Sources` chips, and `Edit` / `Add a question`. |
| 6 | `06-invite-players-modal.png` | **Invite Players Modal** | Compact `Players` card + open **Invite players** modal (`Add people` / `Saved team` tabs, roles, AI agent MCP status) and `Approve & open` controls. |

## 4. Private Answering & Reveal (The "Aha!" Moment)
| # | File name | Page / View | What to show to draw attention |
|---|---|---|---|
| 7 | `07-private-answering.png` | **Answering (Blind)** | Clean question view with answer choices and timer — showing how everyone answers privately without seeing others' answers. |
| 8 | `08-reveal-differences.png` | **Reveal** | Side-by-side anonymized answers (A, B, C) exposing where PM, Dev, QA, and AI disagreed (`DIFFERENT` verdict vs `AGREED`). |

## 5. Resolving & Saving Agreed Examples to Jira
| # | File name | Page / View | What to show to draw attention |
|---|---|---|---|
| 9 | `09-resolve-examples.png` | **Resolve & Approve** | PM picks the agreed behavior, AI drafts **Given / When / Then** examples, and PM clicks `Approve and save to Jira`. |
| 10 | `10-jira-issue-panel.png` | **Jira Issue View** | The Jira issue (`PLAT-33512`) showing the MindMerge panel inside Jira with `Agreed · ready to estimate` and saved examples. |

## 6. Verification & AI Connections
| # | File name | Page / View | What to show to draw attention |
|---|---|---|---|
| 11 | `11-test-check.png` | **Test Check** | Post-coding verification comparing reported tests against agreed examples (`COVERED`, `MISSING`, `CONTRADICTS`). |
| 12 | `12-bug-check.png` | **Bug Check** | Comparing developer reading vs QA report vs agreed examples, with `Open in Jira`. |
| 13 | `13-connections-mcp-rovo.png` | **Connections (Rovo & MCP)** | Rovo agent actions (`Start intent alignment (start_round)`) and MCP setup for AI coding agents (Kiro, Claude, Codex, Copilot). |

## 7. Interactive Challenge & Settings (Optional / Outro)
| # | File name | Page / View | What to show to draw attention |
|---|---|---|---|
| 14 | `14-mindmerge-challenge.png` | **MindMerge Challenge** | The 90-second `SUB-77` sandbox challenge ("Try it yourself"). |
| 15 | `15-settings.png` | **Settings** | Risk score threshold, theme toggle (Light / Dark), company roles, and Reset alignments. |

---

## Folder Map
- `jitter/screenshot pages/` — Raw full-page & modal PNGs (`01-home.png` ... `15-settings.png`)
- `jitter/scripts/` — Demo script, narration timings, and screenshot automation scripts
- `jitter/voices/` — ElevenLabs voiceover audio clips (`.mp3` / `.wav`)
- `jitter/sfx/` — UI clicks, transitions, whooshes, and subtle background music
- `jitter/scene/` — Jitter scene exports and project references
