"use client";

import { useCallback, useEffect, useState } from "react";
import { AgentOrbs } from "@/components/agent-orbs";
import type { RingMode } from "@/components/halo-ring";

// The same orbs as the app, playing one exchange on a loop: you talk, Calliope proposes,
// they think, Selene answers.
const SCRIPT: { mode: RingMode; ms: number; line: string }[] = [
  { mode: "hearing", ms: 2600, line: "You: “Buy fifty cents of Nvidia.”" },
  { mode: "calliope", ms: 2800, line: "Calliope: “Sure, half a dollar of NVDA.”" },
  { mode: "thinking", ms: 2200, line: "Selene checks it against your rules…" },
  { mode: "selene", ms: 3200, line: "Selene: “Lowered to $0.45, under your 15% cap.”" },
  { mode: "idle", ms: 1400, line: "Waiting for your yes." },
];

export function OrbsDemo() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setI((x) => (x + 1) % SCRIPT.length), SCRIPT[i].ms);
    return () => clearTimeout(t);
  }, [i]);
  const getLevel = useCallback(() => (SCRIPT[i].mode === "hearing" ? 0.35 + 0.35 * Math.abs(Math.sin(performance.now() / 140)) : 0.08), [i]);
  return (
    <div className="mx-auto max-w-xl">
      <AgentOrbs mode={SCRIPT[i].mode} getLevel={getLevel} height={260} />
      <p className="mt-4 h-6 text-center font-mono text-sm text-blue transition-opacity" aria-live="polite">
        {SCRIPT[i].line}
      </p>
    </div>
  );
}
