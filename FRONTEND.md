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

### 7.1 Landing page: intro + scroll story (laptop first, then phone)

Reference: a full-screen **dot-matrix title over a halftone "halo" of dots** (NOMAD style), recoloured to the hackathon
site's **Base blue + white**. The halo ring *is* our logo, so the hero literally shows the product name.

**Hero (100vh, Base blue `#0000ff`): "Voice → chart"** (replaces the dot ring)

The hero's one picture tells the product in one glance: **you speak, a stock moves.** A full-width band of square
dots fills the bottom ~40% of the hero. On the left it is a **voice equalizer**; across the middle it **morphs** into a
**real stock price line**; on the right it ends in a live price tag.

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ◉ HALO.                         How it works  Agents  Stocks  GitHub [Open app] │
│                                                                            │
│            BASE · STOCKS MAXXING SEASON · AGENTIC STOCK FINANCE            │
│                    ▪▪▪ ▪  ▪ ▪▪▪  ▪    ▪▪▪   ← HALO, white dot-matrix        │
│                ───────────────────────────────                             │
│                     Trade stocks with your voice.                          │
│               Say what you want … nothing moves until you approve.         │
│                [ Talk to Calliope → ]  [ See a decision → ]                │
│                                                                            │
│  ▪   ▪ ▪   ▪▪  ▪                                   ▪▪▪▪▪▪▪   ┌──────────┐  │
│  ▪ ▪ ▪ ▪ ▪ ▪▪ ▪▪ ▪   ▪   ▪           ▪▪▪▪▪▪▪▪▪▪▪▪▪        ◉ │NVDA      │  │
│  ▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪ ▪▪▪ ▪▪   ▪▪▪▪▪▪▪                       │$132.41 ▲ │  │
│  ▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪▪                               └──────────┘  │
│  ↑ "Hey Calliope…" (voice)   ↑ morph zone   ↑ NVDA real NAV history  ↑ live │
└────────────────────────────────────────────────────────────────────────────┘
```

**1. Layout**
- Text block (chip, HALO, rule, headline, copy, buttons) moves up to the top ~58% of the hero, centred, unchanged.
- The **wave band** is one `<canvas>` across the full width, bottom ~40% of the hero, fading to transparent at its top
  edge so it never touches the buttons. No dots behind any text.
- The ring canvas (`halo-field.tsx`) is removed.

**2. The dots**
- A grid of square dots (9 px pitch on laptop, 7 px on phone), white → lavender → blue-300, same style as the HALO title.
- Each column *x* (0 → 1 across the screen) has a height from a blend of two signals:
  - **Voice (left, x < 0.35):** an equalizer: columns bounce with layered sine noise, like someone talking in bursts
    (talk ~1.6 s, pause ~0.6 s). Columns are filled bottom-up (bar style).
  - **Chart (right, x > 0.6):** a **price line**: only the dots on and just under the line light up (line + soft
    fill under it), like a dot-matrix stock chart.
  - **Morph zone (0.35–0.6):** smooth blend; the bars' tops "flow" into the line. During a voice burst, a pulse travels
    left → right along the band and nudges the end of the line — the visual "you spoke, the stock moved".

**3. Real data, not fake** (the user's "all must be real" rule)
- The line is **NVIDIA's real NAV history**: the last ~30 rounds of the NVDA Chainlink NAV feed on Base mainnet
  (`getRoundData`, read server-side and cached), normalised to the band height.
- The end tag shows the live NVDA price and day change from `getStocks()`; if the read fails, the band shows only the
  voice wave (no invented chart).
- Small mono caption under the tag: "NVDA · live Chainlink NAV on Base".

**4. Interaction (hover)**
- Moving the cursor over the band **raises the wave** under it (a soft bump, radius ~120 px) and brightens dots there.
- Hovering the chart side shows a dot-matrix **crosshair** with that round's price and date.
- The HALO title keeps its existing scatter-on-hover.
- Clicking the band scrolls to "How it works".

**5. Motion details**
- On load: the band rises from flat to full over ~900 ms, left to right, after the HALO letters type on.
- 30 fps cap, paused when the hero is off-screen (IntersectionObserver), DPR capped at 2.
- `prefers-reduced-motion`: a static frame (one voice shape + the chart), no pulse.

**6. Phone (≤ 640 px)**
- Band height ~30% of the hero, 7 px dots; voice part 0–0.3, chart 0.5–1; the price tag sits above the band, right-aligned.
- No hover; a tap on the band fires one voice pulse.

**7. Build steps**
1. `lib/stocks.ts`: `getNavHistory(ticker, rounds)`: reads past rounds from the mainnet feed, cached (`"use cache"`, 1 h).
2. `components/landing/voice-chart.tsx`: client canvas (props: `points: number[]`, `price`, `changePct`).
3. Hero: replace `HaloField` with `<VoiceChart>` inside the hero; move the text block up; delete `halo-field.tsx`.
4. Check at 1440×900, 1280×800 and 390×844 (screenshots), lint + build, commit, push.

**Scroll sections (white background, blue type; each reveals on scroll)**
| # | Section | Laptop layout | Content |
|---|---|---|---|
| 1 | **Problem → promise** | one big line, words light up blue as you scroll | "Stocks move while you sleep. Apps make you watch charts. HALO talks to you instead." |
| 2 | **How it works** | **sticky** phone mock on the left, 5 steps on the right; the chat in the phone advances with the step | Hey Calliope → Calliope proposes → Selene checks (amends $0.50→$0.45) → You approve (double-tap / "confirm 47") → Vault executes + ENS records |
| 3 | **Meet the agents** | two big cards side by side | CALLIOPE (Groq) / SELENE (OpenRouter), roles, ENS names `calliope.halo.eth` `selene.halo.eth`, what each can't do |
| 4 | **Real stocks, live** | live ticker marquee + 13-stock grid | live Coinbase NAV from `/api/stocks` (icons, price, change, Morpho badge) |
| 5 | **Borrow without selling** | left text, right animated LTV dot gauge | Morpho Blue, 77% liquidation line, Selene protects at 60%, voice alert |
| 6 | **Rules they can't break** | 3 columns | Selene's checks · your signature · the vault contract (3-signature rule, 24h delay to loosen, pause) |
| 7 | **Every decision on chain** | ENS tree drawn line by line | the real `d1.demo7612.halo.eth` → calliope / selene / you / tx records |
| 8 | **Talk anywhere** | 3 cards | phone, laptop, earbuds (taps) |
| 9 | **Built with + CTA** | blue band | Base · Coinbase Tokenized Stocks · Morpho · ENS · Base Verify · Groq · OpenRouter; big "Talk to Calliope" |
| — | Footer | | testnet note + required disclaimer |

**Laptop vs phone:** max content width 1200px, 12-column grid, sections 2-column ≥1024px; on phones everything stacks,
the sticky phone mock becomes inline cards, title scales to 100% width, hero ring shrinks with the viewport.

### 7.2 Onboarding (mobile, 6 steps, dot stepper on top)
1. **Welcome:** HALO type-on animation → "Start".
2. **Eligibility:** "I'm not a US person" + country check result.
3. **Passkey:** "Sign in with Face ID" (Base Account) → wallet chip + "Gas is on us".
4. **Meet the agents:** the halo ring plays Calliope's and Selene's greetings with captions; "Try: say *Hey Calliope*".
5. **Controls check:** earbuds detected? → "Double-tap now" (dot lights up on success) / else "Tap ✅ or say *confirm 12*".
6. **Your rules:** speak or tap through presets → rules card (dot gauges per limit) → Selene's gap check → Face ID → "Saved to `alice.halo.eth`" chip → deposit test USDC.

### 7.3 Listen (home, the heart of the app)
> **3D version:** the halo ring becomes the **debate stage** with Calliope and Selene as 3D orbs and the proposal card floating between them (Section 7A.1). The 2D layout below is the fallback.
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
> **3D version:** the **Dot City** at the top, list below (Section 7A.2), with the vault and loan halo ring underneath (7A.3).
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
> **3D version:** each agent card shows its **3D orb** large and rotating, with its ENS records floating as chips around it.
- Identity cards for `calliope.halo.eth` and `selene.halo.eth`: avatar, role, status, allowed actions, caps, `agent-context` text, address, "View on explorer".
- Admin-only: **Pause agent** (kill switch) with a confirm sheet.

### 7.9 Alerts
- **Info / warning:** blue banner + agents speak.
- **Urgent / liquidation:** full-screen white sheet with a red dot gauge, the dot-matrix headline `LIQUIDATED`, plain-English explanation, what's left, "Acknowledge" button (or single tap); repeats every 2 minutes until acknowledged.

### 7.10 Demo panel (hidden route `/demo`, labelled "SIMULATION" sticker)
- Price shock (−9% / −22%), freeze feed, buyer-bot x402 payment, hacked-agent trade, pause Calliope.

---

## 7A. The 3D layer: agents, holdings, vault 🧊

**Style rule:** 3D, but still blue-and-white and still made of **dots**. Everything is built from small glowing cubes/points (voxels), so the 3D world matches the dot-matrix type. Matte white surfaces, electric-blue emissive dots, a soft blue rim light, a light bloom glow. No realistic metal, no dark gaming look (except listening mode).

### 7A.1 The agents as 3D beings
| | 🟣 **Calliope** | 🔵 **Selene** |
|---|---|---|
| Shape | A **sphere of ~4,000 blue voxel dots**, slightly fluid, like a living speaker | A **lavender moon** of dots with a **thin orbiting ring** of dots (Selene = the Moon) |
| Idle | Slow breathing (dots drift in and out) | Slow rotation, ring orbits |
| Listening to you | Dots ripple with your voice volume | Leans in slightly (moves 5% closer) |
| Thinking | A wave of light runs across the dots | Ring speeds up, dots "scan" top to bottom |
| Speaking | Surface displaces with her voice amplitude (lip-sync from the TTS audio level) | Same, in lavender; ring pulses with each word |
| Agree | Both orbs drift together, a **blue bridge of dots** forms between them | |
| Counter / disagree | Orbs push slightly apart, a small dot "spark" jumps between them | |
| Signed + executed | Selene's ring closes into a **seal**, a beam of dots shoots down into your vault | |
| Blocked | Dots scatter and fall, then re-form (red flash only on the vault) | |
| Paused (kill switch) | Dots freeze and turn gray, ENS chip shows `paused` | |

**The debate stage (Listen screen):** Calliope on the left, Selene on the right, the **proposal card floats between them** in 3D (slight tilt, follows the phone's tilt via gyroscope). Your approve tap sends a ripple from the card into the vault below.

### 7A.2 Holdings: the "Dot City"
Your portfolio as a small **3D city of voxel towers** on a white grid:
- **One tower per stock**, made of stacked blue dots. **Height = value**, the stock's icon floats on top, ticker in dot-matrix on the base.
- **Day change:** the top dots glow brighter when up, dim and drip down a little when down.
- **Your 15% cap is a glass plane**: towers that go above it glow and get a ⚠ chip. You *see* your rules.
- **Cash reserve** = a low flat block of white dots; **loan** = a thin blue chain linking the towers to the vault.
- **Interact:** drag to rotate, pinch to zoom, **tap a tower** → it lifts up and the holding sheet opens (value, cost, P&L, weight gauge, "Ask about this").
- **Live:** when a trade executes, new dots **rain down** onto the tower and it grows; a sale lifts dots off and they fly into the vault as USDC.
- A **2D list stays under the city** for quick reading and accessibility.

**Holding detail:** a **3D token coin** (white coin, blue dot-matrix ticker, slow spin, tilts with the phone) above a clean price chart.

### 7A.3 The vault and the loan
- Your **vault is a glass cube** sitting under the city; holdings show as tiny coins inside.
- **Loan level = a halo ring around the vault** that fills with blue dots: 30% calm, 45% brighter, **60% the ring turns red and pulses**, 75% the ring cracks (liquidation animation, then rebuilds smaller).
- Borrowing: USDC dots stream out of the pool into your wallet; repaying streams them back.

### 7A.4 Decision log in 3D
- `d42.alice.halo.eth` as a **floating node** with four child nodes (`calliope`, `selene`, `you`, `tx`) connected by dotted lines. Tap a node to read its ENS records. The full history is a slowly rotating **constellation** of decisions (blue = executed, gray = rejected, red = blocked/liquidated).

### 7A.5 Landing hero in 3D
- The voice-market wave becomes a **field of 3D voxel bars** (instanced) gently rolling like a market, with Calliope and Selene orbs floating above it and the HALO dot text in front. Mouse/scroll parallax.

### 7A.6 How it's built
| Need | Choice |
|---|---|
| 3D engine | **React Three Fiber** (Three.js for React) + **drei** helpers |
| Thousands of dots fast | `InstancedMesh` / `Points` with a custom shader (one draw call per object) |
| Agent motion | Vertex shader with noise + an audio-level uniform (from the Web Audio analyser / TTS level) |
| Glow | `@react-three/postprocessing` Bloom (low intensity) |
| Glass (cap plane, vault) | Simple transparent material; transmission glass only on laptop |
| Animation | `@react-spring/three` or Motion for 3D state changes |
| Gyroscope tilt | `DeviceOrientation` (with iOS permission prompt) |

### 7A.7 Performance and fallbacks
- **Lazy-loaded:** 3D loads after the first screen is visible (dynamic import), so the app opens fast.
- **Budget:** under 30,000 dots per scene on phones, pixel ratio capped at 1.5, 60 fps target, render paused when the tab is hidden or nothing moves.
- **Quality switch:** High (laptop) · Low (phone: no bloom, fewer dots) · **Off**.
- **Fallback to 2D** automatically when WebGL is missing, battery saver is on, or `prefers-reduced-motion` is set: the 2D halo ring, dot gauges and list from the sections above.
- Every 3D view has the same information as text next to it (screen readers never depend on 3D).

### 7A.8 Priority (time is short)
| Priority | 3D piece |
|---|---|
| **Must** | Calliope + Selene orbs with all states (the hero of the demo) |
| **Must** | Dot City holdings with tap-to-open |
| Should | Vault + loan halo ring |
| Could | 3D landing hero |
| Could | Decision constellation, holding coin |

If time runs out: keep the agent orbs and the Dot City; everything else falls back to the 2D designs.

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
| 3D | React Three Fiber + drei + postprocessing (Section 7A.6) |
| Audio visuals | Web Audio `AnalyserNode` → wave bars and ring |
| Icons | Lucide |

---

## 12. Frontend build order (fits the main plan)
| Day | Frontend work |
|---|---|
| **Dec 9** | Tokens + fonts, `<DotText>`, buttons, Listen screen (ring, wave, captions, bubbles, proposal card), onboarding steps 1–5, **3D agent orbs (Calliope + Selene, idle / listening / speaking)** |
| **Dec 10** | Portfolio + **3D Dot City**, passkey flow, onboarding step 6 (rules + deposit), real proposal → approve → tx toast, **orb states: agree / counter / signed / blocked** |
| **Dec 11** | Loan screen + gauges + **3D vault and loan halo**, alerts (incl. liquidation sheet), Log + decision detail, Rules (ENS), Agents (3D portraits), Demo panel, listening (night) mode |
| **Dec 12** | Landing page (**3D hero** if time), polish, motion, 2D fallbacks check, PWA icons/splash, accessibility pass, screenshots for the Loom |

**Definition of done:** every screen works at 375 px and 1440 px, every spoken line has a caption, every action has a button, and nothing uses red except danger.
