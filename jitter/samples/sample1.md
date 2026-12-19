# Sample 1 (`Sample1.mp4`) — Frame-by-Frame Jitter Animation Breakdown

- **Total Duration**: `01:12` (72 seconds)
- **Aspect Ratio**: `16:9` (1920×1080)
- **Style**: Light-mode SaaS fintech explainer (`#F7F7F9` canvas, white elevated cards, coral-red `#EF4444` primary accent, subtle corner dot grids, `<<<<<<<` drifting chevron accents, and 2.5D tilted UI camera moves).

---

## Global Motion & Jitter Rules Observed
1. **Camera / Container**: UI screens are rarely flat 100% of the time—they enter tilted (`rotateX`/`rotateY`/`rotateZ` ~10–18°), pan across features, and flatten (`0°`) when showing the full dashboard.
2. **Depth of Field**: Background or secondary rows use subtle Gaussian blur while the active card/modal is crisp and scaled up (`1.03–1.08`).
3. **Guided Cursor + Avatar**: A black pointer cursor with a circular portrait badge glides along eased Bezier paths (`cubic-bezier(0.22, 1, 0.36, 1)`), triggering hover lifts and click pulses (`scale 0.95 -> 1.0`).
4. **Decorative Background**: Corner dot matrices, thin vertical/curved connector lines with animated colored light streaks (coral, teal, amber), and sliding `<<<<<<<` chevrons keep dead space alive.

---

## Scene-by-Scene Breakdown

### Scene 1 (`00:00 – 00:04`) — Converging Feature Pills
- **Visual**: White pill cards with red/orange icons (`Logistics`, `Insurance`, `Corporate Travel`, `Office Supplies`, `Accounting & Tax`, `Payment Links`, `Payroll`, `Bill Payments`, `Whatsapp for Business`, `Software Subscription`) float above thin curved vertical guide lines.
- **Animation**:
  - Colored light pulses (red, teal, orange) travel downward along the vertical/curved lines.
  - Pills stagger-fade and slide in (`Y +20px -> 0`, `opacity 0 -> 1`).
  - Red dashed lines converge downward at `00:04` to pull the viewer's eye into the logo reveal.

### Scene 2 (`00:05 – 00:07`) — Blueprint Logo Reveal ("Peko")
- **Visual**: Thin architectural/blueprint construction lines intersect on the canvas; the wordmark **Peko** draws in as an outline, then fills solid black.
- **Animation**:
  - Stroke trim (`stroke-dashoffset`) draws the guide lines and letter outlines (`00:05`).
  - Solid black fill wipes/fades in (`00:06`), guide lines retract upward, and dot-matrix grids fade in at bottom-left and top-right.

### Scene 3 (`00:07 – 00:14`) — Tilted Dashboard Tour & Full Reveal
- **Visual**: Main app shell (left sidebar + KPI cards `$53,456` / `$235,000` + pastel quick-action tiles + `Total Spends for March` bar chart + `Alerts` / `Recent Transactions` panel).
- **Animation**:
  - `00:07 – 00:09`: Camera starts zoomed-in and tilted (`~15°`) on the left sidebar (`Dashboard`, `Bill Payments`, `Softwares`, `Payroll`, `Corporate Travel`, `Accounting & Tax`, `Whatsapp for Business`, `More Services`) scrolling/panning down.
  - `00:09 – 00:10`: Camera pans right across the KPI cards and pastel icon tiles (`Postpaid`, `Air Tickets`, `Hotel Booking`).
  - `00:11 – 00:12`: Camera pans down to the `Total Spends for March` chart; all 12 red bars grow upward from `height: 0` with a fast left-to-right stagger.
  - `00:13 – 00:14`: Camera zooms out and flattens (`0°`) to show the complete dashboard cleanly.

### Scene 4 (`00:15 – 00:20`) — Tile Selection & Payment Modal Pop
- **Visual**: Tilted `Bill Payments` grid (`Telecom`, `Electricity`, `Water`, `Gas`, `Parking`, etc.) with `Your Beneficiaries` blurred on the right.
- **Animation**:
  - `00:15 – 00:17`: Cursor + male avatar glides over `Telecom` (tile lifts/scales up with shadow), then moves to `Parking` (tile lifts/scales up).
  - `00:18 – 00:20`: Clicking `Parking` pops open a centered white modal (`Choose Payment Method`, `Debit/Credit Card`, red `$145` CTA button) while the background grid blurs further.

### Scene 5 (`00:21 – 00:25`) — Orbiting App Icons & Toggle Card
- **Visual**: Centered white card (`Pay Now` green dot / `Exciting Discounts`) surrounded by a faint dashed circular orbit of 8 software logos (Microsoft 365, Google Workspace, Windows, Nord, AVG, McAfee, Adobe, etc.).
- **Animation**:
  - `00:21 – 00:22`: Logos pop outward from center into the circular ring with scale spring (`0 -> 1`).
  - `00:23 – 00:25`: Center card fades/scales in; cursor glides down to hover `Exciting Discounts`.

### Scene 6 (`00:26 – 00:32`) — HR Dashboard & Payroll Row Highlight
- **Visual**: Tilted `HR Dashboard` (`83 Active Employees`, `$367,053 Total Salary`) with pastel action tiles (`Employees`, `Salary`, `Leaves`, `Announcement`, `Benefits`, `Reimbursement`), followed by a stacked employee list.
- **Animation**:
  - `00:26 – 00:29`: Cursor + female avatar moves from `Employees` to `Salary`, then camera zooms out to show the full HR dashboard + `Activities` feed.
  - `00:30 – 00:32`: Cross-dissolve/zoom into a blurred vertical list of employee rows; cursor moves down to highlight `John Keith` (`$10,300 · Paid`) with a crisp red border while other rows stay blurred, then shifts down to `Priyanka Gupta` (`Pending`).

### Scene 7 (`00:33 – 00:38`) — Travel Booking Tab Switch & Results
- **Visual**: Tilted travel booking bar (`Air Ticket` / `Hotel Booking` / `Travel eSIM`), search fields (`DXB -> DEL`), and flight/hotel result cards.
- **Animation**:
  - `00:33 – 00:35`: Cursor clicks `Search Flights`; flight cards (`Emirates`, `Air India`, `IndiGo`) stagger-slide in below.
  - `00:36 – 00:38`: Cursor moves up to click `Hotel Booking` tab (red pill slides/activates); form switches to `Dubai` check-in/out; clicking `Search Hotels` brings in `JW Marriott Marquis Hotel` & `Taj Jumeirah Lakes Towers` cards; cursor hovers `Travel eSIM` to transition.

### Scene 8 (`00:39 – 00:43`) — "Float" eSIM Pop-out Cards
- **Visual**: Soft sky-blue radial gradient (`Float` title at top with Wi-Fi and SIM line icons); 4 circular people avatars in the center.
- **Animation**:
  - `00:39 – 00:40`: 4 circular portraits pop in with staggered spring scale.
  - `00:41 – 00:43`: 4 white eSIM pricing cards (`10GB $100`, `10GB $50`, `2GB $25`, `10GB $100` with country flags) slide/pop outward from behind each avatar.

### Scene 9 (`00:43 – 00:47`) — Accounting 4-Card Carousel Highlight
- **Visual**: `Accounting` header with 4 square white cards (`CFO Services`, `Dedicated Accountant`, `AI Powered Bookkeeping`, `Bank Reconciliation`).
- **Animation**:
  - `00:43 – 00:44`: Title and 4 cards slide in from bottom/right.
  - `00:45 – 00:47`: A crisp red-bordered spotlight/scale-up (`scale 1.08`) steps left-to-right across the 4 cards (`CFO Services` -> `Dedicated Accountant` -> `AI Powered Bookkeeping` -> `Bank Reconciliation`).

### Scene 10 (`00:48 – 00:52`) — Live Form Typing & Support Badge
- **Visual**: Tilted `Add Tax Details` form (`Organization Name`, `Address line 1`, `Postal Code`, `Country`, `State`).
- **Animation**:
  - `00:48 – 00:52`: Cursor + male avatar (with red `Dedicated Support Specialist` pill badge attached) glides across fields as text types in live (`ABC Organiza...`, `Your Address`, `Your Country`).

### Scene 11 (`00:53 – 00:57`) — WhatsApp Radial Hub
- **Visual**: Centered green WhatsApp icon with pulsing concentric dashed circles.
- **Animation**:
  - `00:53 – 00:54`: Center icon scales in; concentric rings expand outward.
  - `00:55 – 00:57`: 5 feature pills (`Realtime Analytics`, `Engagements`, `Smart Chatbots`, `Seamless Integration`, `Broadcast Messaging`) pop out radially around the hub.

### Scene 12 (`00:58 – 01:02`) — Efficiency Charts (Line Drop + Bar Growth)
- **Visual**: Two floating chart cards (`Reduce Operational Cost` pill + downward red line chart; `Maximize Efficiency` pill + 3 rising red/grey bar columns).
- **Animation**:
  - `00:58 – 01:00`: Red line graph draws downward (`stroke-dashoffset`) to a hollow circle endpoint; bars rise sequentially.
  - `01:01 – 01:02`: Camera gently zooms in on the charts.

### Scene 13 (`01:03 – 01:05`) — Additional Services Orbit
- **Visual**: Centered dual-founder portrait inside a glowing red ring.
- **Animation**:
  - 7 service pills (`Corporate Cards`, `Document Attestation`, `Vendor Payout`, `Rewards`, `E-Sign`, `Gift Cards`, `License Renewal`) pop out radially around the center portrait.

### Scene 14 (`01:06 – 01:12`) — Blueprint Outro & CTA
- **Visual**: Reverse/replay of the blueprint construction lines -> **Peko** wordmark -> coral-red `Signup Today` pill button -> `www.peko.one` typewriter/letter reveal.
- **Animation**:
  - `01:06 – 01:08`: Blueprint lines draw **Peko**, fill turns solid black, lines retract.
  - `01:09 – 01:12`: `Signup Today` button pops in (`scale 0.8 -> 1.0`), `www.peko.one` types/fades in below, and holds cleanly to `01:12`.
