# Chapter 1 · Friday Night (`00:00 – 00:25`)

- **Story Beat**: Pull the viewer in with a moment everyone has lived. No product yet.
- **Visual Blend**: Combines **Sample 2's** dark atmospheric problem-opening (`#0A0E0D` canvas + subtle radial glow + trajectory/alert graphics) with **Sample 1's** crisp floating UI modal card & cursor/tap interaction.

---

## Scene 1 (`00:00 – 00:08`) — Chloe Pays £180
- **Voiceover**: *"Friday night. Chloe is buying concert tickets. One hundred and eighty pounds. She taps Pay. The bank is slow."*
- **Caption**: `One purchase. £180.`
- **SFX**: `03-whoosh-in.wav` at `00:00`, `01-ui-click.wav` on **Pay** tap (`00:04.5`).
- **Jitter Composition & Keyframes (`1920×1080`)**:
  1. **Background (`00:00`)**: Dark `#0B0F17` canvas with subtle radial blue/purple ambient glow (Sample 2 style) + faint corner dot grid (Sample 1 motif).
  2. **Phone / Checkout Card (`00:00 – 00:03`)**: Rounded white checkout card (`Concert Tickets · £180.00`) enters from bottom (`Y: +80px -> 0`, `opacity: 0 -> 1`, `scale: 0.94 -> 1.0`, `450ms` ease-out) tilted slightly in 2.5D (`rotateY: -6deg`).
  3. **Tap & Spinner (`00:04.5 – 00:08`)**: Cursor/finger taps the **Pay £180** button (`scale: 0.95 -> 1.0`); button switches to a rotating bank spinner while a dashed amber line stretches across the bottom ("Waiting on bank...").

---

## Scene 2 (`00:08 – 00:15`) — Charged Twice (£360)
- **Voiceover**: *"The app says: payment failed, try again. She does. Two payments. Three hundred and sixty pounds."*
- **Caption**: `One purchase. Two charges.`
- **SFX**: `06-alert-double.wav` at `00:08.5`, `01-ui-click.wav` at `00:10.5`, `06-alert-double.wav` at `00:12.5`.
- **Jitter Composition & Keyframes**:
  1. **Error Banner (`00:08.5`)**: Checkout card flashes a coral-red banner (`Payment failed. Try again.`) with a red `!` badge popping in (`scale: 0 -> 1.1 -> 1.0`, Sample 2 Scene 4 alert style).
  2. **Second Tap (`00:10.5`)**: Cursor clicks `Try again`.
  3. **Double Bank Alert Pop-Out (`00:12 – 00:15`)**: Background card blurs (`blur: 0 -> 6px`, Sample 1 depth-of-field); two crisp notification cards pop forward (`Bank Alert: -£180.00` and `Bank Alert: -£180.00`) stacking with a bold red total pill: `£360.00 charged`.

---

## Scene 3 (`00:15 – 00:25`) — Same Words, Four Readers
- **Voiceover**: *"Nobody was careless. The PM, the developer, the tester and the AI agent all read the same story and nodded. Agreeing out loud is not the same as understanding the same thing."*
- **Caption**: `Same words. Different understanding.`
- **SFX**: `03-whoosh-in.wav` at `00:15.5`, `02-pop-in.wav` staggered 4× (`00:17`, `00:18`, `00:19`, `00:20`).
- **Jitter Composition & Keyframes**:
  1. **Center Story Card (`00:15.5`)**: Jira story card (`jira.svg` badge + `PLAT-33512 · Pay by card at checkout`) slides into center (`scale: 0.9 -> 1.0`) with the AC highlighted: *"If the payment fails, show 'Payment failed. Try again.'"*
  2. **4 Reader Badges (Sample 1 + Sample 2 Orbit)**: 4 circular badges pop out radially around the story card—**Sarah (PM)**, **James (Dev)**, **Olivia (QA)**, and **AI Agent** (`claude.svg` / `kiro.png` / `cursor.svg` / `github-copilot.svg` rotating subtly)—each with a thin curved connector line drawing from the story (`stroke-dashoffset`).
  3. **Diverging Thought Bubbles (`00:21 – 00:25`)**: All 4 nod (`✓`), then 3 different colored path lines branch outward in different directions (teal, amber, coral) to visually prove: *Same words. Different understanding.*
