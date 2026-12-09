# HALO: frontend plan

**Look:** blue and white, simple, airy and confident. Inspired by the Stocks Maxxing page (electric blue, white space, pill buttons, a tilted blue "sticker", bar-wave visuals, a dot stepper) and a **dot-matrix display type** like the "NOMAD" sample (letters made of small square dots).
**Rule:** inspired by, not copied. No Base logo, no Base page layout clone, our own wordmark and visuals.

---

## 1. Design principles
1. **White first.** Most screens are white with lots of space; blue is for the one thing that matters on each screen.
2. **One accent colour.** Electric blue does all the work. Red appears **only** for liquidation and danger.
3. **Dots are the signature.** Dot-matrix headings, a dotted halo ring, dot gauges, a dot stepper: one visual language everywhere.
4. **Voice is visible.** Every spoken line is also shown as text (captions), so the app works on mute and for accessibility.
5. **Calm, never casino.** No flashing prices or confetti. Numbers are big, clear and explained.
6. **Mobile first**, then laptop. Thumb-reachable approve/reject buttons.

---

## 2. Colour tokens

| Token | Hex | Use |
|---|---|---|
| `--blue` | `#0000FF` | Primary: buttons, sticker, active dots, Calliope |
| `--blue-press` | `#0000CC` | Pressed / hover |
| `--blue-500` | `#4040FF` | Charts, waveform bars |
| `--blue-300` | `#A3A3FF` | Faded bars, secondary dots |
| `--lavender` | `#E3E3FF` | Selene's bubble, soft fills |
| `--blue-50` | `#F4F4FF` | Section backgrounds, cards |
| `--white` | `#FFFFFF` | Page |
| `--ink` | `#0A0A14` | Main text |
| `--gray-500` | `#8A8A99` | Secondary text (like the hero subtitle) |
| `--gray-100` | `#EDEDF0` | Secondary pill buttons ("Submit Project" style), dividers |
| `--mint` | `#C9F2D9` | Tiny accents in the waveform only (like the green ticks in the reference) |
| `--danger` | `#FF2D2D` | **Only** liquidation / blocked / loan > 60% |
| `--night` | `#05050F` | Listening mode background (dark, NOMAD-style) |

**Agents:** 🟣 Calliope = solid `--blue` with white text. 🔵 Selene = `--lavender` with `--blue` text. You can tell them apart at a glance, still blue-and-white.

---

## 3. Typography

| Role | Font | Notes |
|---|---|---|
| **Display** (logo, hero, big numbers, screen titles) | **Dot-matrix** | Custom `<DotText>` component (Section 5) for the exact NOMAD look: square dots with gaps. Fallback web font: **Doto** (Google Fonts, dot-matrix) |
| **Sticker** (tilted blue label) | **Inter Tight Black / ExtraBold**, uppercase, tight tracking | Like "MAXXING" |
| **UI + body** | **Geist** (or Inter) | Clean grotesk, like the reference nav and subtitle |
| **Numbers** (prices, %, addresses, ENS names) | **Geist Mono** | Tabular figures so numbers don't jump |

**Scale (mobile → desktop):** hero dot text 56 → 120 px · H1 32 → 48 · H2 24 → 32 · body 16 → 18 · small 13 · mono 14.
Dot-matrix is used **only for short words** (HALO, CALLIOPE, SELENE, $1,240, 41%, LISTENING); never for paragraphs.

---

## 4. Signature visuals

| Visual | What it is | Where |
|---|---|---|
| **HALO wordmark** | "HALO" in dot-matrix blue; the **O** is a dotted ring (the halo) | Nav, splash, app icon |
| **Voice-market wave** | Rows of vertical bars (blue → lavender → faint mint ticks) that look like a candlestick chart **and** a voice waveform. On the landing page it drifts slowly; in the app it reacts live to your voice (Web Audio analyser) | Landing hero, Listen screen |
| **The halo ring** | A circle of ~48 square dots around a central orb. Idle: dots breathe softly. Listening: dots light up with your voice. Calliope speaking: solid blue dots. Selene speaking: lavender dots. Thinking: a dot runs around the ring | Listen screen (the heart of the app) |
| **Blue sticker** | A blue box rotated −2°, white uppercase text | Hero tagline, key labels ("TESTNET", "APPROVED") |
| **Dot stepper** | Filled blue dots joined by a line; future steps are hollow grey dots | "How it works", onboarding, decision timeline |
| **Dot gauge** | A row of 15 square dots, filled by value | Loan level (0–75%), weight vs cap, rule limits |

---

## 5. The `<DotText>` component (dot-matrix headings)
- Renders text as an **SVG grid of square dots** from a bitmap font (5×7 for small text, 9×13 for the hero).
- Props: `text`, `dotSize`, `gap`, `color`, `glow` (soft blur for dark mode), `animate` ("type-on", "scan", "shimmer").
- **Type-on animation:** dots switch on left to right in about 400 ms, like an LED sign.
- **Numbers:** `<DotNumber>` animates digit changes (dots morph from the old digit to the new).
- **Accessibility:** `role="img"` + `aria-label` = the text; respects `prefers-reduced-motion`.
- Fallback: if the bitmap is missing a glyph, render that word in the Doto font.

---

## 6. Components

| Component | Look |
|---|---|
| **Button: primary** | Pill, `--blue`, white text, 48–56 px tall ("Apply Now" style) |
| **Button: secondary** | Pill, `--gray-100`, ink text, optional ↗ icon ("Submit Project" style) |
| **Button: approve / reject** | Large pills side by side at the bottom: ✅ Approve (blue), ❌ Reject (gray). 64 px tall on mobile |
| **Agent bubble** | Calliope: blue bubble, left, avatar = blue dot "C". Selene: lavender bubble, right-aligned under Calliope's, avatar = dotted "S" |
| **Proposal card** | White card, 1 px `--gray-100` border, 24 px radius: action in dot-matrix (`BUY $20 NVDAc`), Selene's reason, risk numbers, sources chips, spoken code ("say **confirm 47**"), 2-minute countdown ring, approve/reject |
| **ENS chip** | Mono text pill with a small dotted ring: `calliope.halo.eth` ↗ |
| **Status pill** | `● Market open` / `○ Market closed · opens 8:00 PM IST` / `TESTNET` sticker |
| **Holding row** | Stock icon, ticker (mono), name, value, day %, a small dot gauge for weight vs your cap |
| **Alert banner** | Blue for info, **red only for liquidation** |
| **Toast** | Bottom pill: "Done · tx ↗" |
| **Earbud indicator** | 🎧 icon + "Taps on" / "Taps off" |
| **Captions bar** | Live text of what the agents are saying |

---

## 7. Screens

### 7.1 Landing page (laptop first, also mobile)
```
┌───────────────────────────────────────────────────────────────┐
│  Talk, borrow and protect stocks 24/7 on Base. │ Watch demo ›   ✕ │ ← announcement bar (gray-50, thin border)
├───────────────────────────────────────────────────────────────┤
│ ●HALO      How it works  Agents  Guardrails  ENS      [Launch app ›] │
│                                                               │
│ ▌▌▌▌▌▌▌▌▌▌▌▌  (voice-market wave, left)    (wave, right) ▌▌▌▌▌▌▌ │
│                    ▪▪ ▪ ▪  ▪▪▪  ▪▪▪                            │
│                    H A L O   ← dot-matrix, blue               │
│              ┌───────────────────────────┐                     │
│              │ TWO AGENTS IN YOUR EAR    │ ← blue sticker, −2° │
│              └───────────────────────────┘                     │
│   Grow, borrow against and protect your stocks, by voice.     │
│   Calliope proposes · Selene decides · You approve            │
│        [ Launch app ]   [ Watch demo ↗ ]                       │
│                                                               │
│   Built with:  Base · ENS · Coinbase Tokenized Stocks ·       │
│                Groq · OpenRouter        (text only, gray)     │
│                                                               │
│   ●────────●────────◉────────○────────○   (how it works)      │
│  Calliope   Selene    You     Calliope    ENS                 │ ← bold ink label
│  proposes   decides   approve executes    records             │ ← gray caption
└───────────────────────────────────────────────────────────────┘
```
Details taken from the reference:
- **Announcement bar** above the nav: one sentence + a blue "Watch demo ›" link + close ✕.
- **Nav:** logo left, centred links (with ▾ for dropdown menus where needed), blue pill CTA right with ›.
- **Hero wave** sits *behind* the title and fades to white in the centre so the text stays readable; bars are blue → lavender with faint mint/amber tick lines above and below, and one deeper "dip" on the left like a price drop.
- **Subtitle** in gray, one key value in blue (e.g. "**2 agents** · **3 signatures** · every decision on ENS").
- **Two pill CTAs** side by side: blue primary + gray secondary with ↗.
- **"Built with" row** as a slowly scrolling marquee with faded edges (like the Partners row), text-only names.
- **Dot stepper with labels:** filled blue dots for done steps, the current step has a soft blue halo, future steps are hollow gray; under each dot a bold label and a gray caption. On scroll it advances.

Sections below the hero:
1. **How it works**: the 5-step dot stepper; scrolling fills each dot and shows a sample line from each agent.
2. **Meet the agents**: two cards (CALLIOPE / SELENE in dot-matrix), role, AI provider, ENS name chip, live status.
3. **Talk anywhere**: phone, laptop, earbuds with the controls table as three small cards.
4. **Borrow without selling**: a dot gauge animating 20% → 48% → 41% with the agents' lines.
5. **Rules they can't break**: three layers (Selene, your signature, the contract) + "Pause an agent everywhere" kill switch.
6. **Every decision on-chain**: an animated ENS tree `d42.alice.halo.eth → calliope / selene / you / tx`.
7. **Market clock**: open/close in your time zone.
8. **FAQ** + footer: "Testnet build on Base Sepolia. Real prices, stand-in tokens. Not financial advice. Not for US persons."

### 7.2 Onboarding (mobile, 6 steps, dot stepper on top)
1. **Welcome:** HALO type-on animation → "Start".
2. **Eligibility:** "I'm not a US person" + country check result.
3. **Passkey:** "Sign in with Face ID" (Base Account) → wallet chip + "Gas is on us".
4. **Meet the agents:** the halo ring plays Calliope's and Selene's greetings with captions; "Try: say *Hey Calliope*".
5. **Controls check:** earbuds detected? → "Double-tap now" (dot lights up on success) / else "Tap ✅ or say *confirm 12*".
6. **Your rules:** speak or tap through presets → rules card (dot gauges per limit) → Selene's gap check → Face ID → "Saved to `alice.halo.eth`" chip → deposit test USDC.

### 7.3 Listen (home, the heart of the app)
```
┌──────────────────────────────┐
│ ●HALO   ● Market open  🎧 Taps on │
│                              │
│          ·  ·  ·  ·          │
│       ·              ·       │
│     ·     (  orb  )    ·     │  ← halo ring of dots
│       ·              ·       │
│          ·  ·  ·  ·          │
│   ▌▌▌▌▌▌▌▌▌ live voice wave  │
│   LISTENING  (dot-matrix)    │
│   Say "Hey Calliope"         │
│ ┌──────────────────────────┐ │
│ │ C  Nvidia fell 6%. Buy $50?│ │  ← Calliope (blue)
│ │      S  $50 breaks your 15% │ │  ← Selene (lavender)
│ │         limit. $20 is safe. │ │
│ └──────────────────────────┘ │
│ ┌ PROPOSAL ────────────────┐ │
│ │ BUY $20 NVDAc            │ │
│ │ Nvidia 15% ▪▪▪▪▪▪▪▪▪▪▫▫▫▫▫ │ │
│ │ Loan 38% → 38%  ·  1:52 ⏱ │ │
│ │ or say "confirm 47"      │ │
│ │ [ ✅ Approve ] [ ❌ Reject ]│ │
│ └──────────────────────────┘ │
│ Listen  Portfolio  Loan  Log  Rules │  ← bottom tabs
└──────────────────────────────┘
```
- Tap the orb = push-to-talk fallback.
- **Listening mode** (screen kept awake): switches to `--night` with a glowing blue dot ring and dot-matrix clock, like the NOMAD sample: dark, calm, low battery.

### 7.4 Portfolio
- Total value in big `<DotNumber>` (`$1,240.18`), day change in mono, market clock pill.
- Donut of holdings (blue shades) or a **dot-grid allocation** (100 dots coloured by stock).
- Holding rows with a weight-vs-cap dot gauge; cash reserve row.
- "Ask about this" button on each row → starts a voice turn.

### 7.5 Loan
- **Loan level dot gauge** 0 → 75% with markers at 30 / 45 / 60 / 75 (blue → deeper blue → red only past 60%).
- Borrowed, interest, next repayment, "repaid by agent earnings this week".
- **Stress test** bars: "if stocks fall 10% / 20% overnight → loan 42% / 47%".
- Buttons: Borrow (voice or form), Repay.
- Base Verify badge: "Verified human ✓ (full limit)" or "Verify to unlock 30%".

### 7.6 Log (decision history)
- List of decisions `d42 · Bought $20 NVDAc · executed · 2h ago` with status chips (executed / blocked / rejected / automatic / liquidated).
- Detail: a vertical **dot stepper** Calliope → Selene → You → Tx, each step showing its ENS subname chip (`selene.d42.alice.halo.eth ↗`), records, sources, tx link; "Play" re-reads the debate aloud.

### 7.7 Rules (ENS)
- Header: `alice.halo.eth` chip + **"Rules on ENS ✅ in sync"**.
- Each rule as a row with a dot gauge and its ENS key in mono (`xyz.halo.maxWeightBps = 1500`).
- Pending raises with a 24-hour countdown.
- Trusted agents: Calliope / Selene cards with status; "Remove from my vault".
- "Change by voice" button.

### 7.8 Agents
- Identity cards for `calliope.halo.eth` and `selene.halo.eth`: avatar, role, status, allowed actions, caps, `agent-context` text, address, "View on explorer".
- Admin-only: **Pause agent** (kill switch) with a confirm sheet.

### 7.9 Alerts
- **Info / warning:** blue banner + agents speak.
- **Urgent / liquidation:** full-screen white sheet with a red dot gauge, the dot-matrix headline `LIQUIDATED`, plain-English explanation, what's left, "Acknowledge" button (or single tap); repeats every 2 minutes until acknowledged.

### 7.10 Demo panel (hidden route `/demo`, labelled "SIMULATION" sticker)
- Price shock (−9% / −22%), freeze feed, buyer-bot x402 payment, hacked-agent trade, pause Calliope.

---

## 8. Motion
| Moment | Animation | Duration |
|---|---|---|
| Page load | HALO dots type on; sticker drops in with a small tilt bounce | 400 + 300 ms |
| Hero | Wave bars drift slowly (CSS transform, GPU) | infinite, subtle |
| Listening | Ring dots react to mic volume | live |
| Agent speaking | Ring fills blue (Calliope) / lavender (Selene); captions type in | live |
| Proposal appears | Card slides up 16 px + fade | 200 ms |
| Approved | Approve button fills, ring does one full blue sweep, toast | 600 ms |
| Blocked | Card shakes 4 px twice, red dot flashes once | 300 ms |
| Numbers change | Dot digits morph | 300 ms |

All motion off with `prefers-reduced-motion`.

---

## 9. Responsive and PWA
- **Breakpoints:** mobile < 640 px (bottom tabs) · tablet 640–1024 · laptop > 1024 (left sidebar with tabs, Listen in the centre, proposal card on the right).
- **PWA:** manifest with name "HALO", theme colour `#0000FF`, background `#FFFFFF`; icon = white dotted halo ring on a blue rounded square; splash = HALO type-on.
- Safe areas for notches; 44 px minimum touch targets.

## 10. Accessibility
- Contrast: blue `#0000FF` on white passes AA for text; gray secondary text ≥ `#767680` on white for body copy.
- Captions for everything spoken; every voice action also has a button.
- Never colour alone: statuses have icons and words.
- Keyboard: Enter = approve focus, Esc = reject focus, visible focus rings (blue 2 px).

---

## 11. Tech
| Need | Choice |
|---|---|
| Framework | Next.js (App Router) + TypeScript |
| Styling | Tailwind CSS with the tokens above as CSS variables |
| Components | Our own (buttons, cards, chips) + Radix primitives for sheets/dialogs |
| Motion | Motion (Framer Motion) for cards; CSS/SVG for dots and waves |
| Dot-matrix | Custom `<DotText>` / `<DotNumber>` (SVG) + Doto fallback via `next/font` |
| Fonts | Geist, Geist Mono, Inter Tight (sticker) via `next/font` |
| Charts | Custom SVG (dot gauges, donut, stress bars), no heavy chart library |
| Audio visuals | Web Audio `AnalyserNode` → wave bars and ring |
| Icons | Lucide |

---

## 12. Frontend build order (fits the main plan)
| Day | Frontend work |
|---|---|
| **Dec 9** | Tokens + fonts, `<DotText>`, buttons, Listen screen (ring, wave, captions, bubbles, proposal card), onboarding steps 1–5 |
| **Dec 10** | Portfolio, passkey flow, onboarding step 6 (rules + deposit), real proposal → approve → tx toast |
| **Dec 11** | Loan screen + gauges, alerts (incl. liquidation sheet), Log + decision detail, Rules (ENS), Agents, Demo panel, listening (night) mode |
| **Dec 12** | Landing page, polish, motion, PWA icons/splash, accessibility pass, screenshots for the Loom |

**Definition of done:** every screen works at 375 px and 1440 px, every spoken line has a caption, every action has a button, and nothing uses red except danger.
