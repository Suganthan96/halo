import Link from "next/link";
import { DotText } from "@/components/dot-text";

// Step 1: app shell. The Listen screen (agents, voice, 3D) replaces this in the next steps.
export default function Home() {
  return (
    <main className="flex w-full flex-1 flex-col items-center justify-center gap-8 px-6 py-16 text-center">
      <span className="rounded-full border border-gray-100 px-3 py-1 font-mono text-xs text-gray-500">
        TESTNET · Base Sepolia
      </span>

      <DotText text="HALO" dot={14} gap={4} animate ghost="var(--blue-50)" />

      <div className="sticker max-w-full bg-blue px-5 py-2 text-balance font-sticker text-2xl font-black uppercase tracking-tight text-white sm:text-4xl">
        Two agents in your ear
      </div>

      <p className="max-w-xl text-lg text-gray-500 sm:text-xl">
        Grow, borrow against and protect your stocks, by voice.
        <br />
        <span className="text-blue">Calliope</span> proposes ·{" "}
        <span className="text-blue">Selene</span> decides · You approve
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/app"
          className="flex h-14 items-center rounded-full bg-blue px-8 text-lg font-medium text-white transition-colors hover:bg-blue-press"
        >
          Launch app
        </Link>
        <button className="h-14 rounded-full bg-gray-100 px-8 text-lg font-medium text-ink transition-colors hover:bg-lavender">
          Watch demo ↗
        </button>
      </div>
    </main>
  );
}
