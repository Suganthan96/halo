"use client";

import { useEffect, useRef, useState } from "react";

export type ChartPoint = { price: number; t: number };

type Props = {
  /** Real NAV history, oldest first. Empty → voice wave only (no invented chart). */
  points: ChartPoint[];
  symbol?: string;
  price?: number;
  changePct?: number;
};

// Horizontal zones (fraction of width)
const VOICE_END = 0.32; // pure voice up to here
const CHART_START = 0.58; // pure chart from here
const LINE_FROM = 0.22; // the price line is mapped across [LINE_FROM, LINE_TO]
const LINE_TO = 0.9;
const LO = 0.14; // chart height range inside the band (bottom → top)
const HI = 0.8;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Normalised chart height (0..1 of band) at x (0..1 of width). */
function makeLine(points: ChartPoint[]) {
  if (points.length < 2) return null;
  const ps = points.map((p) => p.price);
  const min = Math.min(...ps);
  const max = Math.max(...ps);
  const span = max - min || 1;
  const norm = ps.map((p) => LO + ((p - min) / span) * (HI - LO));
  const at = (x: number) => {
    const u = clamp((x - LINE_FROM) / (LINE_TO - LINE_FROM)) * (norm.length - 1);
    const i = Math.floor(u);
    const f = u - i;
    return norm[i] + ((norm[Math.min(i + 1, norm.length - 1)] ?? norm[i]) - norm[i]) * f;
  };
  const indexAt = (x: number) => Math.round(clamp((x - LINE_FROM) / (LINE_TO - LINE_FROM)) * (norm.length - 1));
  return { at, indexAt, end: norm[norm.length - 1] };
}

/**
 * Hero band: a voice equalizer on the left that morphs into a real stock price line on the right.
 * "You speak, a stock moves."
 */
export function VoiceChart({ points, symbol = "NVDA", price, changePct }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; i: number } | null>(null);
  const line = makeLine(points);

  useEffect(() => {
    const canvas = ref.current;
    const host = wrap.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !host || !ctx) return;
    const L = makeLine(points);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let visible = true;
    const t0 = performance.now() / 1000;
    let burstAt = t0 + 0.9; // first "Hey Calliope" right after the title types on
    const mouse = { x: -1, y: -1, on: false };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (now: number) => {
      ctx.clearRect(0, 0, w, h);
      const s = w < 640 ? 7 : 9;
      const cols = Math.floor(w / s);
      const rows = Math.floor(h / s);
      const ox = (w - cols * s) / 2;
      const oy = h - rows * s;

      // Speech bursts: ~1.6 s talking, ~0.8 s pause, repeating; a pulse runs along the band each burst.
      if (now - burstAt > 2.4) burstAt += 2.4 * Math.floor((now - burstAt) / 2.4);
      const ph = now - burstAt;
      const talking = ph >= 0 && ph < 1.6;
      const env = talking ? Math.max(0.2, Math.pow(Math.sin((Math.PI * ph) / 1.6), 0.6)) : 0.2;
      const pulseX = ph >= 0.3 && ph < 1.9 ? VOICE_END + ((ph - 0.3) / 1.6) * (LINE_TO - VOICE_END + 0.04) : -1;
      const grow = reduce ? 1 : clamp((now - t0 - 0.35) / 1.1);

      for (let c = 0; c < cols; c++) {
        const x = (c + 0.5) / cols;
        const colGrow = clamp(grow * 1.7 - x * 0.7);
        if (colGrow <= 0) continue;
        const wc = smooth(VOICE_END, CHART_START, x);
        const wv = 1 - wc;

        // Voice: layered noise per column, shaped by the speech envelope.
        const n =
          Math.abs(Math.sin(c * 0.9 + now * 7.1) * 0.5 + Math.sin(c * 0.37 - now * 4.3) * 0.32 + Math.sin(c * 2.3 + now * 11) * 0.18);
        let vH = (0.08 + env * (0.25 + 0.6 * n)) * (1 - x * 0.8);
        // Chart: the real price line (flat at mid-height if there's no data).
        let cH = L ? L.at(x) : 0;

        // Cursor bump
        if (mouse.on) {
          const dx = (ox + c * s - mouse.x) / 120;
          const bump = Math.exp(-dx * dx) * 0.16;
          vH += bump;
          cH += bump * 0.5;
        }
        // Pulse travelling from the voice into the chart
        let glow = 0;
        if (pulseX > 0) {
          const d = (x - pulseX) / 0.035;
          glow = Math.exp(-d * d);
          cH += glow * 0.03;
        }
        vH *= colGrow;
        cH = LO * 0.5 + (cH - LO * 0.5) * colGrow;

        for (let r = 0; r < rows; r++) {
          const y = (r + 0.5) / rows; // 0 bottom → 1 top
          // Voice bars: filled bottom-up
          const bar = y < vH ? 0.55 + 0.45 * (y / Math.max(vH, 0.01)) : 0;
          // Chart: bright line + faint fill underneath
          let ch = 0;
          if (L) {
            const k = (y - cH) / 0.045;
            ch = Math.max(Math.exp(-k * k), y < cH ? 0.16 + 0.12 * (y / cH) : 0);
          }
          let I = Math.max(wv * bar, wc * ch) + glow * (L ? Math.exp(-(((y - cH) / 0.12) ** 2)) : y < vH + 0.1 ? 1 : 0) * 0.6;
          I *= 1 - smooth(0.82, 1, y) * 0.85; // fade out toward the top of the band
          if (I < 0.07) continue;
          const size = s * (0.34 + 0.38 * Math.min(1, I));
          const a = Math.min(1, 0.18 + I * 0.85);
          ctx.fillStyle = I > 0.8 ? `rgba(255,255,255,${a})` : I > 0.4 ? `rgba(227,227,255,${a})` : `rgba(163,163,255,${a})`;
          ctx.fillRect(ox + c * s + (s - size) / 2, oy + (rows - 1 - r) * s + (s - size) / 2, size, size);
        }
      }

      // Crosshair on the chart side
      if (L && mouse.on && mouse.x / w > CHART_START - 0.05) {
        const i = L.indexAt(mouse.x / w);
        const xi = LINE_FROM + (i / (points.length - 1)) * (LINE_TO - LINE_FROM);
        const cx = Math.floor((xi * w - ox) / s);
        for (let r = 0; r < rows; r += 2) {
          ctx.fillStyle = "rgba(255,255,255,0.55)";
          ctx.fillRect(ox + cx * s + s * 0.35, oy + r * s + s * 0.35, s * 0.3, s * 0.3);
        }
      }
      // Live end point
      if (L) {
        const ex = ox + Math.round((LINE_TO * w - ox) / s) * s + s / 2;
        const ey = oy + (1 - L.end) * rows * s;
        const pr = 4 + (talking ? 2 * env : 0);
        ctx.fillStyle = "#fff";
        ctx.fillRect(ex - pr, ey - pr, pr * 2, pr * 2);
      }
    };

    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || ms - last < 33) return;
      last = ms;
      draw(ms / 1000);
    };

    resize();
    if (reduce) draw(t0 + 0.8);
    else raf = requestAnimationFrame(loop);

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
      mouse.on = true;
      if (L && mouse.x / r.width > CHART_START - 0.05) {
        const i = L.indexAt(mouse.x / r.width);
        setTip((p) => (p?.i === i ? p : { i, x: LINE_FROM + (i / (points.length - 1)) * (LINE_TO - LINE_FROM), y: 0 }));
      } else setTip(null);
    };
    const onLeave = () => {
      mouse.on = false;
      setTip(null);
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") burstAt = performance.now() / 1000; // tap = one voice pulse
    };
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    window.addEventListener("resize", resize);
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerleave", onLeave);
    host.addEventListener("pointerdown", onDown);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", resize);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("pointerdown", onDown);
    };
  }, [points]);

  const tipPoint = tip ? points[tip.i] : null;
  const up = (changePct ?? 0) >= 0;

  return (
    <div ref={wrap} className="relative h-full w-full select-none">
      <canvas ref={ref} aria-hidden className="absolute inset-0 h-full w-full" />

      {/* Labels under the two halves */}
      <p className="absolute bottom-2 left-[4%] font-mono text-[10px] uppercase tracking-widest text-white/60 sm:text-[11px]">
        “Hey Calliope…”
      </p>

      {line && price !== undefined && (
        <div
          className="absolute right-[2%] flex flex-col items-end gap-1 sm:right-[3%]"
          style={{ bottom: `calc(${(line.end * 100).toFixed(1)}% + 18px)` }}
        >
          <div className="rounded-xl bg-white px-3 py-1.5 font-mono text-xs text-blue shadow-[0_8px_30px_rgba(0,0,60,0.25)] sm:text-sm">
            {symbol} ${price.toFixed(2)}{" "}
            {changePct !== undefined && (
              <span className={up ? "text-blue" : "text-danger"}>
                {up ? "▲" : "▼"}
                {Math.abs(changePct).toFixed(2)}%
              </span>
            )}
          </div>
          <span className="font-mono text-[10px] text-white/60">live Chainlink NAV on Base</span>
        </div>
      )}

      {tipPoint && tip && (
        <div
          className="pointer-events-none absolute top-2 -translate-x-1/2 rounded-lg bg-ink/80 px-2 py-1 font-mono text-[11px] text-white"
          style={{ left: `${tip.x * 100}%` }}
        >
          ${tipPoint.price.toFixed(2)} ·{" "}
          {new Date(tipPoint.t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
        </div>
      )}
    </div>
  );
}
