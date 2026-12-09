"use client";

import { useEffect, useRef } from "react";

export type RingMode = "off" | "idle" | "hearing" | "thinking" | "calliope" | "selene";

const N = 48;

/** The dotted halo ring (FRONTEND.md section 4). 2D version; the 3D orbs build on it later. */
export function HaloRing({
  mode,
  getLevel,
  size = 280,
}: {
  mode: RingMode;
  getLevel: () => number;
  size?: number;
}) {
  const dots = useRef<(SVGRectElement | null)[]>([]);
  const core = useRef<SVGRectElement | null>(null);
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    let raf = 0;
    let t = 0;
    let smooth = 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const loop = () => {
      t += 1;
      const m = modeRef.current;
      const lvl = m === "hearing" || m === "idle" ? getLevel() : m === "calliope" || m === "selene" ? 0.35 + 0.35 * Math.abs(Math.sin(t / 6)) : 0;
      smooth += (lvl - smooth) * 0.25;
      for (let i = 0; i < N; i++) {
        const el = dots.current[i];
        if (!el) continue;
        let on = 0.25;
        let scale = 1;
        let fill = "var(--blue)";
        if (m === "off") {
          on = 0.18;
          fill = "var(--blue-300)";
        } else if (m === "idle") {
          on = 0.35 + 0.15 * Math.sin(t / 40 + i / 4) + smooth * 0.5;
        } else if (m === "hearing") {
          const wave = Math.sin(i / 2 + t / 5) * 0.5 + 0.5;
          on = 0.35 + smooth * (0.4 + 0.6 * wave);
          scale = 1 + smooth * wave * 0.6;
        } else if (m === "thinking") {
          const head = (t / 2) % N;
          const d = Math.min(Math.abs(i - head), N - Math.abs(i - head));
          on = d < 6 ? 1 - d / 7 : 0.15;
          scale = d < 2 ? 1.3 : 1;
        } else {
          fill = m === "selene" ? "var(--blue-300)" : "var(--blue)";
          const wave = Math.sin(i / 3 - t / 4) * 0.5 + 0.5;
          on = 0.55 + 0.45 * wave * smooth * 1.4;
          scale = 1 + 0.35 * wave * smooth;
        }
        if (reduce) scale = 1;
        el.style.opacity = String(Math.max(0.08, Math.min(1, on)));
        el.style.transform = `scale(${scale.toFixed(3)})`;
        el.setAttribute("fill", fill);
      }
      if (core.current) {
        const s = m === "off" ? 0.8 : 1 + smooth * 0.25;
        core.current.style.transform = `scale(${reduce ? 1 : s.toFixed(3)}) rotate(45deg)`;
        core.current.setAttribute("fill", m === "selene" ? "var(--lavender)" : m === "off" ? "var(--gray-100)" : "var(--blue)");
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [getLevel]);

  const c = 100;
  const r = 78;
  const d = 7;
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} aria-hidden className="max-w-full">
      {Array.from({ length: N }, (_, i) => {
        const a = (i / N) * Math.PI * 2 - Math.PI / 2;
        const x = Math.round((c + r * Math.cos(a)) * 100) / 100; // fixed precision: same on server and browser
        const y = Math.round((c + r * Math.sin(a)) * 100) / 100;
        return (
          <g key={i} transform={`rotate(${(i / N) * 360} ${x} ${y})`}>
            <rect
              ref={(el) => {
                dots.current[i] = el;
              }}
              x={x - d / 2}
              y={y - d / 2}
              width={d}
              height={d}
              fill="var(--blue)"
              style={{ transformOrigin: `${x}px ${y}px`, transformBox: "view-box" }}
            />
          </g>
        );
      })}
      <rect
        ref={core}
        x={c - 18}
        y={c - 18}
        width={36}
        height={36}
        fill="var(--blue)"
        style={{ transformOrigin: `${c}px ${c}px`, transformBox: "view-box", transition: "fill 200ms" }}
      />
    </svg>
  );
}
