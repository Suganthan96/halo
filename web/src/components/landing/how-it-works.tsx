"use client";

import { useScrollProgress } from "./reveal";

type Line = { who: "you" | "calliope" | "selene" | "chain"; text: string };

const STEPS: { title: string; body: string; lines: Line[] }[] = [
  {
    title: "Say “Hey Calliope”",
    body: "Talk on your phone, laptop or through your earbuds. No charts, no menus.",
    lines: [{ who: "you", text: "Hey Calliope, buy fifty cents of Nvidia." }],
  },
  {
    title: "Calliope proposes",
    body: "Calliope (Groq) reads your vault, live Coinbase prices and your rules, and suggests one move.",
    lines: [{ who: "calliope", text: "Sure, buying half a dollar of NVDA for you." }],
  },
  {
    title: "Selene checks and decides",
    body: "Selene (OpenRouter) runs your rules in code: limits, fresh price, cash, loan level. She can only make it safer.",
    lines: [{ who: "selene", text: "I lowered it to $0.45 to stay under your 15% limit for one stock." }],
  },
  {
    title: "You approve",
    body: "Tap Approve, double-tap your earbuds, or say the code. Your device signs the exact plan.",
    lines: [
      { who: "selene", text: "To approve, double-tap or say confirm and the code on your screen." },
      { who: "you", text: "Confirm 47." },
    ],
  },
  {
    title: "The vault acts, Basenames remember",
    body: "Three signatures or nothing moves. The trade runs on Base and the decision is written on chain as its own Basename, like 1-calliope.basetest.eth.",
    lines: [
      { who: "calliope", text: "Done. I bought 0.003489 NVDAc for $0.44." },
      { who: "chain", text: "1-calliope.basetest.eth  ·  proposal · verdict · approval · tx" },
    ],
  },
];

function Bubble({ l }: { l: Line }) {
  const cls =
    l.who === "calliope"
      ? "self-start bg-blue text-white rounded-tl-md"
      : l.who === "selene"
        ? "self-start ml-4 bg-lavender text-blue rounded-tl-md"
        : l.who === "chain"
          ? "self-center bg-ink text-white font-mono text-[11px]"
          : "self-end bg-gray-100 text-ink rounded-tr-md";
  return (
    <div className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm leading-snug ${cls}`}>
      {l.who !== "chain" && <span className="mr-1.5 font-mono text-[9px] uppercase opacity-70">{l.who}</span>}
      {l.text}
    </div>
  );
}

/** Laptop: sticky phone on the left, steps advance as you scroll. Phone: stacked cards. */
export function HowItWorks() {
  const [ref, p] = useScrollProgress<HTMLDivElement>();
  const active = Math.min(STEPS.length - 1, Math.floor(p * STEPS.length));
  const shown = STEPS.slice(0, active + 1).flatMap((s) => s.lines);

  return (
    <>
      {/* Laptop */}
      <div ref={ref} className="relative hidden lg:block" style={{ height: `${STEPS.length * 70 + 40}vh` }}>
        <div className="sticky top-0 mx-auto grid h-screen max-w-6xl grid-cols-2 items-center gap-16 px-8">
          <div className="mx-auto h-[600px] w-[300px] rounded-[44px] border-[10px] border-ink bg-white p-4 shadow-[0_30px_80px_rgba(0,0,255,0.15)]">
            <div className="flex items-center justify-between font-mono text-[10px] text-gray-500">
              <span>HALO</span>
              <span>🎧 taps on</span>
            </div>
            <div className="mt-6 flex flex-col gap-2">
              {shown.map((l, i) => (
                <div key={i} className="flex animate-[bubble_.35s_ease-out] flex-col">
                  <Bubble l={l} />
                </div>
              ))}
            </div>
          </div>
          <ol className="flex flex-col gap-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className={`transition-opacity duration-300 ${i === active ? "opacity-100" : "opacity-30"}`}>
                <div className="flex items-center gap-3">
                  <span className={`flex h-8 w-8 items-center justify-center rounded-full font-mono text-sm ${i <= active ? "bg-blue text-white" : "border border-gray-100 text-gray-500"}`}>
                    {i + 1}
                  </span>
                  <h3 className="font-sticker text-2xl font-extrabold tracking-tight text-ink">{s.title}</h3>
                </div>
                <p className="ml-11 mt-1 max-w-md text-gray-500">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>

      {/* Phone */}
      <ol className="mx-auto flex max-w-xl flex-col gap-4 px-5 lg:hidden">
        {STEPS.map((s, i) => (
          <li key={s.title} className="rounded-3xl border border-gray-100 p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue font-mono text-xs text-white">{i + 1}</span>
              <h3 className="font-sticker text-xl font-extrabold tracking-tight">{s.title}</h3>
            </div>
            <p className="mt-2 text-gray-500">{s.body}</p>
            <div className="mt-3 flex flex-col gap-2">
              {s.lines.map((l, j) => (
                <Bubble key={j} l={l} />
              ))}
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
