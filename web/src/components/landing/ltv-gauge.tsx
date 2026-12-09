"use client";

import { useEffect, useRef, useState } from "react";

const DOTS = 25;
const SEQ = [
  { v: 0.2, say: "Borrow $35 against your Nvidia, without selling it." },
  { v: 0.48, say: "Nvidia fell 25%. Your loan is at 48 percent." },
  { v: 0.62, say: "Heads up: 62 percent. Morpho liquidates at 77." },
  { v: 0.31, say: "Protected: sold a little, repaid on Morpho. Back to 31 percent." },
];

/** Animated loan-to-value dot gauge with Morpho's 77% liquidation line. */
export function LtvGauge() {
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold: 0.4 });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setI((x) => (x + 1) % SEQ.length), 2600);
    return () => clearInterval(id);
  }, [on]);
  const s = SEQ[i];
  const filled = Math.round(s.v * DOTS);
  const danger = s.v >= 0.6;
  return (
    <div ref={ref} className="rounded-3xl bg-blue-50 p-6 sm:p-8">
      <div className="flex items-baseline justify-between font-mono text-xs text-gray-500">
        <span>LOAN LEVEL (LTV)</span>
        <span className={danger ? "text-danger" : "text-blue"}>{Math.round(s.v * 100)}%</span>
      </div>
      <div className="relative mt-4 flex gap-1.5">
        {Array.from({ length: DOTS }, (_, k) => (
          <span
            key={k}
            className="h-5 flex-1 transition-colors duration-500"
            style={{ background: k < filled ? (danger ? "var(--danger)" : "var(--blue)") : "var(--gray-100)" }}
          />
        ))}
        <span className="absolute -top-2 bottom-[-8px] w-0.5 bg-ink" style={{ left: "77%" }} />
      </div>
      <div className="mt-2 flex justify-between font-mono text-[10px] text-gray-500">
        <span>0%</span>
        <span style={{ marginLeft: "62%" }}>77% Morpho liquidation</span>
      </div>
      <p className="mt-5 min-h-12 text-lg text-ink">
        <span className="mr-2 font-mono text-[11px] uppercase text-blue">selene</span>
        {s.say}
      </p>
    </div>
  );
}
