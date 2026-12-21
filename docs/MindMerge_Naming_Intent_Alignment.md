# MindMerge naming change: "Round" becomes "Intent alignment"

Decided 16 Dec 2026. Change only the words people see.

## Labels

| Where | Old | New |
|---|---|---|
| Name in headings, deck, video, Devpost | Round | Intent alignment |
| Sidebar | Rounds | Intent Alignments |
| Main button | Start round | Start alignment |
| Skip button | Skip round | Skip intent alignment |
| Status while open | Round in progress | Answering |
| Status after skipping | Skipped | Alignment skipped |
| Status sequence | | Answering → Ready to reveal → Revealed → Agreed |

Use the same short labels everywhere, including the Discover list: **Start alignment** and **Skip**.

## Rules for Emmanuel

- Do not rename module keys, function keys, resolver names or storage keys. Keep "round" in code, so existing installs and data keep working.
- MCP tool names stay as they are. The Rovo action `start_round` keeps its name, because users never see it.
- Change the visible text everywhere at once: app, deck, gallery captions, demo script, video and Devpost.

## Places to update

- App: sidebar, Rounds page title, buttons, status labels, Home "Team activity" row, story panel in Jira
- Rovo agent replies that say "round"
- Deck v2, demo script, Devpost text and submission answers
- Gallery images 7, 9 and 13 (retake after the change) and Captions.md
