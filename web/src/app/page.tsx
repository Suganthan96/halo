import Link from "next/link";
import { Suspense } from "react";
import { DotText } from "@/components/dot-text";
import { EnsTree } from "@/components/landing/ens-tree";
import { HeroChart } from "@/components/landing/hero-chart";
import { HeroTitle } from "@/components/landing/hero-title";
import { HowItWorks } from "@/components/landing/how-it-works";
import { VoiceChart } from "@/components/landing/voice-chart";
import { LiveStocks } from "@/components/landing/live-stocks";
import { LtvGauge } from "@/components/landing/ltv-gauge";
import { Reveal, ScrollWords } from "@/components/landing/reveal";
import { OrbsDemo } from "@/components/landing/orbs-demo";
import { DISCLAIMER } from "@/lib/stocks";
import deployments from "@/lib/deployments.json";

const ERC8004 = (deployments as unknown as { erc8004: { identityRegistry: string; agents: Record<string, { agentId: number }> } }).erc8004;

const GITHUB = "https://github.com/Suganthan96/halo";

function Kicker({ n, children }: { n: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-blue">
      <div className="w-9 shrink-0">
        <DotText text={n} dot={4} gap={1} color="currentColor" />
      </div>
      <span aria-hidden className="h-px w-8 bg-current opacity-30" />
      <p className="font-mono text-xs uppercase tracking-widest">{children}</p>
    </div>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-3 font-sticker text-4xl font-extrabold leading-[1.05] tracking-tight text-ink sm:text-5xl lg:text-6xl">{children}</h2>;
}

function Pill({ href, children, solid }: { href: string; children: React.ReactNode; solid?: boolean }) {
  return (
    <Link
      href={href}
      className={`pill inline-flex h-12 items-center gap-2 rounded-full border px-6 text-base ${
        solid ? "border-white bg-white text-blue hover:bg-lavender" : "border-white/70 text-white hover:bg-white hover:text-blue"
      }`}
    >
      {children} <span aria-hidden className="arrow">→</span>
    </Link>
  );
}

export default function Home() {
  return (
    <main className="w-full">
      {/* ── Hero ─────────────────────────────────────────── */}
      <section className="relative flex h-[100svh] min-h-[620px] flex-col overflow-hidden bg-blue text-white">
        <nav className="relative z-10 mx-auto flex w-full max-w-6xl shrink-0 items-center justify-between px-5 py-4 lg:px-8">
          <Link href="/" className="flex items-center gap-2 font-mono text-lg tracking-tight">
            <span className="inline-block h-4 w-4 rounded-full border-[3px] border-white transition-transform duration-500 hover:rotate-180" />
            <span>
              HALO<span className="text-blue-300">.</span>
            </span>
          </Link>
          <div className="flex items-center gap-5 text-sm sm:gap-8">
            <a href="#how" className="hidden navlink sm:inline">How it works</a>
            <a href="#agents" className="hidden navlink md:inline">Agents</a>
            <a href="#stocks" className="hidden navlink md:inline">Stocks</a>
            <a href={GITHUB} target="_blank" rel="noreferrer" className="hidden navlink sm:inline">GitHub</a>
            <Link href="/app" className="pill rounded-full bg-white px-4 py-2 text-blue hover:bg-lavender">Open app</Link>
          </div>
        </nav>

        <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-5 py-4 text-center lg:absolute lg:inset-x-0 lg:top-[45%] lg:-translate-y-1/2 lg:py-0">
          <span className="mb-4 rounded-full border border-white/40 px-3 py-1 font-mono text-[11px] uppercase tracking-widest text-white/80">
            Base · Stocks Maxxing Season · Agentic Stock Finance
          </span>
          <HeroTitle />
          <div className="mt-2 h-px w-[min(80vw,460px,52vh)] bg-white/80" />
          <h1 className="mt-6 font-sticker text-3xl font-bold tracking-tight sm:text-5xl">Trade stocks with your voice.</h1>
          <p className="mt-4 max-w-2xl text-balance text-base text-white/80 sm:text-lg">
            Say what you want. One AI agent proposes, a second one checks it against your rules, and nothing moves until you
            approve. Real tokenized stocks on Base.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Pill href="/app" solid>Talk to Calliope</Pill>
            <Pill href="#how">See a decision</Pill>
          </div>
        </div>
        {/* Voice → chart band: you speak, a stock moves (real NVDA NAV history) */}
        <div className="relative mt-auto h-[clamp(180px,38vh,400px)] w-full shrink-0">
          <Suspense fallback={<VoiceChart points={[]} />}>
            <HeroChart />
          </Suspense>
        </div>
      </section>

      {/* ── 1. Problem → promise ─────────────────────────── */}
      <ScrollWords text="Stocks move while you sleep. Apps make you stare at charts. HALO talks to you instead, and nothing moves without your yes." />

      {/* ── 2. How it works ──────────────────────────────── */}
      <section id="how" className="pt-10">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <Reveal>
            <Kicker n="01">How it works</Kicker>
            <H2>One sentence in. One safe trade out.</H2>
          </Reveal>
        </div>
        <div className="mt-10 lg:mt-0">
          <HowItWorks />
        </div>
      </section>

      {/* ── 3. Agents ────────────────────────────────────── */}
      <section id="agents" className="dot-grid">
      <div className="mx-auto max-w-6xl px-5 py-24 lg:px-8 lg:py-32">
        <Reveal>
          <Kicker n="02">Meet the agents</Kicker>
          <H2>One talks. One says no.</H2>
        </Reveal>
        <Reveal delay={80}>
          <div className="mt-10">
            <OrbsDemo />
          </div>
        </Reveal>
        <div className="mt-12 grid gap-5 lg:grid-cols-2">
          {[
            {
              name: "CALLIOPE",
              ens: "calliope.basetest.eth",
              model: "Groq · gpt-oss-120b",
              role: "Your voice. Reads your vault, live prices and rules, and proposes one clear move. Sends the transaction.",
              cant: "Can’t sign a plan alone. Can’t touch your keys.",
              cls: "bg-blue text-white",
              id: ERC8004.agents.calliope.agentId,
            },
            {
              name: "SELENE",
              ens: "selene.basetest.eth",
              model: "OpenRouter · free models",
              role: "Your guardian. Runs every rule in code, cuts or refuses risky plans, and signs only what passes.",
              cant: "Can only make a plan safer, never bigger.",
              cls: "bg-lavender text-blue",
              id: ERC8004.agents.selene.agentId,
            },
          ].map((a, i) => (
            <Reveal key={a.name} delay={i * 120}>
              <article className={`flex h-full flex-col rounded-[2rem] p-8 lg:p-10 ${a.cls}`}>
                <div className="w-[min(100%,320px)]">
                  <DotText text={a.name} dot={7} gap={2} color="currentColor" />
                </div>
                <p className="mt-6 font-mono text-xs opacity-80">
                  <a
                    href={`https://www.base.org/name/${a.ens}`}
                    target="_blank"
                    rel="noreferrer"
                    className="underline decoration-dotted underline-offset-4 hover:opacity-100 hover:decoration-solid"
                  >
                    {a.ens} ↗
                  </a>{" "}
                  · {a.model}
                </p>
                <a
                  href={`/agents/${a.name.toLowerCase()}`}
                  className="mt-2 inline-block w-fit rounded-full border border-current px-2.5 py-0.5 font-mono text-[11px] opacity-90 hover:opacity-100"
                >
                  ERC-8004 agent #{a.id} ↗
                </a>
                <p className="mt-4 text-xl leading-snug">{a.role}</p>
                <p className="mt-auto pt-8 text-sm opacity-75">✕ {a.cant}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
      </section>

      {/* ── 4. Live stocks ───────────────────────────────── */}
      <section id="stocks" className="dot-grid py-24 lg:py-32">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <Reveal>
            <Kicker n="03">Real stocks, live</Kicker>
            <H2>Coinbase tokenized stocks, priced right now.</H2>
            <p className="mt-4 max-w-2xl text-lg text-gray-500">
              Live Chainlink NAV from Base mainnet, mirrored to Base Sepolia with the real timestamp. When the market is closed,
              prices hold, and Selene won’t trade on a stale one.
            </p>
          </Reveal>
        </div>
        <div className="mt-10">
          <Suspense fallback={<p className="text-center font-mono text-xs text-gray-500">Loading live prices…</p>}>
            <LiveStocks />
          </Suspense>
        </div>
      </section>

      {/* ── 5. Borrow ────────────────────────────────────── */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-24 lg:grid-cols-2 lg:px-8 lg:py-32">
        <Reveal>
          <Kicker n="04">Borrow without selling</Kicker>
          <H2>Cash from your stocks. A voice when it gets risky.</H2>
          <p className="mt-5 text-lg text-gray-500">
            Borrow real USDC on <b className="text-ink">Morpho Blue</b> against any of the 236 listed stocks. Selene watches your
            loan level and speaks up before Morpho’s 77% line. Say “protect my loan” and she sells just enough to repay, in one
            transaction. Borrowing unlocks once you verify with X through <b className="text-ink">Base Verify</b>.
          </p>
        </Reveal>
        <Reveal delay={150}>
          <LtvGauge />
        </Reveal>
      </section>

      {/* ── 6. Rules ─────────────────────────────────────── */}
      <section className="bg-blue-50 py-24 lg:py-32">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <Reveal>
            <Kicker n="05">Rules they can’t break</Kicker>
            <H2>Three signatures, or nothing moves.</H2>
          </Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {[
              ["Selene’s checks", "Trade, daily and per-stock limits, cash, fresh price, loan level, Morpho liquidity. Written in code, not prompts."],
              ["Your signature", "Your device signs the exact plan. Bigger amounts need you, not just the quick-approve key."],
              ["The vault contract", "Re-checks everything on chain. Loosening a rule waits 24 hours. A guardian can pause both agents instantly."],
            ].map(([t, b], i) => (
              <Reveal key={t} delay={i * 120}>
                <div className="h-full rounded-[2rem] bg-white p-8">
                  <span className="font-mono text-5xl text-blue">{i + 1}</span>
                  <h3 className="mt-4 font-sticker text-2xl font-extrabold tracking-tight">{t}</h3>
                  <p className="mt-3 text-gray-500">{b}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ── 7. ENS ───────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-5 py-24 lg:px-8 lg:py-32">
        <Reveal>
          <Kicker n="06">Every decision on chain</Kicker>
          <H2>Your history is a set of names only the vault can write.</H2>
          <p className="mt-4 max-w-2xl text-lg text-gray-500">
            Each approved plan becomes a real Basename, like 33-calliope.basetest.eth, with who proposed, what Selene decided, how
            you approved and what happened. Your rules live on your own Basename, and the vault reads them on every trade. This one is real, read live from Base Sepolia:
          </p>
        </Reveal>
        <div className="mt-12">
          <Suspense fallback={<p className="text-center font-mono text-xs text-gray-500">Reading Base Sepolia…</p>}>
            <EnsTree />
          </Suspense>
        </div>
      </section>

      {/* ── 8. Talk anywhere ─────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-5 pb-24 lg:px-8 lg:pb-32">
        <Reveal>
          <Kicker n="07">Talk anywhere</Kicker>
          <H2>Phone, laptop or earbuds.</H2>
        </Reveal>
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {[
            ["Phone", "Install HALO as an app. Tap the ring and talk."],
            ["Laptop", "Same agents, same vault, in the browser. Type when you can’t speak."],
            ["Earbuds", "“Hey Calliope.” Double-tap to approve. Alerts and the market bell come straight to your ear."],
          ].map(([t, b], i) => (
            <Reveal key={t} delay={i * 120}>
              <div className="h-full rounded-[2rem] border border-gray-100 p-8">
                <h3 className="font-sticker text-2xl font-extrabold tracking-tight">{t}</h3>
                <p className="mt-3 text-gray-500">{b}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── 9. Built with + CTA ──────────────────────────── */}
      <section className="relative overflow-hidden bg-blue py-24 text-white lg:py-32">
        <div className="mx-auto max-w-6xl px-5 text-center lg:px-8">
          <Reveal>
            <p className="font-mono text-xs uppercase tracking-widest text-white/70">Built with</p>
            <p className="mx-auto mt-4 max-w-3xl text-balance text-xl text-white/90">
              Base · Coinbase Tokenized Stocks · Morpho Blue · Circle USDC · Basenames · Base Verify · Builder Codes · Groq · OpenRouter
            </p>
            <div className="mx-auto mt-14 w-[min(80vw,520px)]">
              <DotText text="SAY HEY" dot={12} gap={3} sub={3} color="#ffffff" />
            </div>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <Pill href="/app" solid>Talk to Calliope</Pill>
              <Pill href={GITHUB}>Read the code</Pill>
            </div>
          </Reveal>
        </div>
      </section>

      <footer className="mx-auto max-w-6xl px-5 py-10 text-sm text-gray-500 lg:px-8">
        <p>
          Testnet build on Base Sepolia. Real: Circle USDC, Morpho Blue, Base Verify and live Coinbase prices. Testnet-only: the
          stock tokens (Coinbase’s exist only on Base mainnet). {DISCLAIMER} Not financial advice.
        </p>
      </footer>
    </main>
  );
}
