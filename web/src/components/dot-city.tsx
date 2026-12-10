"use client";

import { useEffect, useRef } from "react";

export type CityHolding = { ticker: string; value: number; collateral: number; units: number; debt: number; ltv: number | null };

/**
 * Dot City (FRONTEND.md §4): each holding is a tower of square dots on an isometric grid that
 * slowly turns. Height = dollar value. Lavender floors are collateral locked in Morpho; blue are
 * free shares; a red-dotted ring marks a loan near Morpho's 77% line. Tap a tower to name it.
 */
export function DotCity({ holdings, cash, height = 220 }: { holdings: CityHolding[]; cash: number; height?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const data = useRef({ holdings, cash });
  useEffect(() => {
    data.current = { holdings, cash };
  }, [holdings, cash]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const css = getComputedStyle(document.documentElement);
    const BLUE = css.getPropertyValue("--blue").trim() || "#0000ff";
    const LAV = css.getPropertyValue("--blue-300").trim() || "#8f8fff";
    const DANGER = css.getPropertyValue("--danger").trim() || "#e5484d";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = cv.clientWidth;
      h = cv.clientHeight;
      cv.width = w * dpr;
      cv.height = h * dpr;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(cv);

    let hover = -1;
    const towers: { x: number; y: number; i: number }[] = [];
    const pick = (ev: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      const mx = ev.clientX - r.left, my = ev.clientY - r.top;
      let best = -1, bd = 40;
      for (const t of towers) {
        const d = Math.hypot(mx - t.x, my - t.y);
        if (d < bd) (bd = d), (best = t.i);
      }
      hover = best;
    };
    cv.addEventListener("pointermove", pick);
    cv.addEventListener("pointerdown", pick);
    cv.addEventListener("pointerleave", () => (hover = -1));

    let raf = 0, last = 0, t = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || now - last < 33) return;
      last = now;
      t += reduce ? 0 : 0.033;
      const { holdings: hs, cash: c } = data.current;
      const items = [...hs.map((x) => ({ ...x, cash: false })), ...(c >= 0.01 ? [{ ticker: "USDC", value: c, collateral: 0, units: 0, debt: 0, ltv: null, cash: true }] : [])];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      towers.length = 0;
      if (!items.length) return;

      const cols = Math.ceil(Math.sqrt(items.length));
      const cell = 3; // dots per side of a tower footprint
      const spacing = cell + 4;
      const max = Math.max(...items.map((x) => x.value), 0.01);
      const maxFloors = 14;
      const unit = Math.min(w / (cols * spacing * 1.7), 10);
      const ang = Math.PI / 4 + (reduce ? 0 : Math.sin(t * 0.25) * 0.35);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const iso = (x: number, y: number, z: number) => {
        const rx = x * ca - y * sa, ry = x * sa + y * ca;
        return { sx: w / 2 + rx * unit, sy: h * 0.72 + ry * unit * 0.5 - z * unit * 0.85, d: rx + ry };
      };

      // Ground grid of faint dots.
      const half = (cols * spacing) / 2 + 1;
      ctx.fillStyle = BLUE;
      for (let gx = -half; gx <= half; gx += 1)
        for (let gy = -half; gy <= half; gy += 1) {
          const p = iso(gx, gy, 0);
          ctx.globalAlpha = 0.07;
          ctx.fillRect(p.sx - 1, p.sy - 1, 2, 2);
        }

      const dots: { sx: number; sy: number; d: number; c: string; a: number; s: number }[] = [];
      items.forEach((it, i) => {
        const gx = (i % cols) * spacing - ((cols - 1) * spacing) / 2;
        const gy = Math.floor(i / cols) * spacing - ((Math.ceil(items.length / cols) - 1) * spacing) / 2;
        const floors = Math.max(3, Math.round(Math.sqrt(it.value / max) * maxFloors)); // sqrt: small positions stay visible
        const lockedShare = it.units + it.collateral > 0 ? it.collateral / (it.units + it.collateral) : 0;
        const lockedFloors = Math.round(floors * lockedShare);
        const rise = reduce ? 1 : Math.min(1, t / 1.2 - i * 0.08);
        const shown = Math.max(0, Math.round(floors * rise));
        const hot = hover === i;
        for (let z = 0; z < shown; z++)
          for (let a = 0; a < cell; a++)
            for (let b = 0; b < cell; b++) {
              const edge = a === 0 || b === 0 || a === cell - 1 || b === cell - 1;
              if (!edge && z < shown - 1) continue; // hollow inside, solid roof
              const p = iso(gx + a - 1, gy + b - 1, z + 1);
              const col = it.cash ? LAV : z < lockedFloors ? LAV : BLUE;
              dots.push({ ...p, c: col, a: (it.cash ? 0.45 : 0.55) + (z / floors) * 0.45 + (hot ? 0.2 : 0), s: hot ? 3.4 : 2.8 });
            }
        // Loan ring: dotted ring around the base, red when near Morpho's line.
        if (it.debt >= 0.005) {
          const danger = (it.ltv ?? 0) >= 0.65;
          for (let k = 0; k < 16; k++) {
            const th = (k / 16) * Math.PI * 2 + t;
            const p = iso(gx + Math.cos(th) * 2.4, gy + Math.sin(th) * 2.4, 0.3);
            dots.push({ ...p, c: danger ? DANGER : LAV, a: 0.85, s: 2.2 });
          }
        }
        const top = iso(gx, gy, shown + 1.6);
        towers.push({ x: top.sx, y: top.sy + 20, i });
        (it as { _label?: { x: number; y: number } })._label = { x: top.sx, y: top.sy };
      });
      dots.sort((p, q) => p.d - q.d);
      for (const d of dots) {
        ctx.globalAlpha = Math.min(1, d.a);
        ctx.fillStyle = d.c;
        ctx.fillRect(d.sx - d.s / 2, d.sy - d.s / 2, d.s, d.s);
      }
      ctx.globalAlpha = 1;
      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      items.forEach((it, i) => {
        const l = (it as { _label?: { x: number; y: number } })._label!;
        ctx.fillStyle = hover === i ? BLUE : "#6b7280";
        ctx.fillText(it.ticker, l.x, l.y - 4);
        if (hover === i) {
          const txt = `$${it.value.toFixed(2)}${it.debt >= 0.005 ? ` · loan $${it.debt.toFixed(2)}` : ""}`;
          ctx.fillStyle = BLUE;
          ctx.fillText(txt, l.x, l.y - 16);
        }
      });
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return (
    <div>
      <canvas ref={canvas} className="block w-full touch-none" style={{ height }} aria-label="Your holdings as a city of dots" />
      <p className="mt-1 text-center font-mono text-[10px] text-gray-500">
        height ∝ √value · <span className="text-blue-300">lavender</span> = locked in Morpho / cash · ring = loan
      </p>
    </div>
  );
}
