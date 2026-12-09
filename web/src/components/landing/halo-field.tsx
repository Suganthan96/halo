"use client";

import { useEffect, useRef } from "react";

/**
 * The hero's halftone "halo": a breathing ring of square dots on Base blue.
 * Dots grow where the ring is dense, wobble like a voice level, and brighten near the cursor.
 */
export function HaloField({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let raf = 0;
    let visible = true;
    let last = 0;
    const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999 };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    // Deterministic per-cell noise for the outer spray of dots.
    const hash = (x: number, y: number) => {
      const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return s - Math.floor(s);
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      const s = w < 700 ? 7 : 9; // grid spacing
      const cx = w / 2;
      const cy = h * 0.47;
      const R = Math.min(w, h) * (w < 700 ? 0.42 : 0.37);
      const T = R * 0.3;
      const pulse = 0.88 + 0.12 * Math.sin(t * 1.4) * Math.sin(t * 0.53);
      mouse.x += (mouse.tx - mouse.x) * 0.08;
      mouse.y += (mouse.ty - mouse.y) * 0.08;

      for (let y = s / 2; y < h; y += s) {
        for (let x = s / 2; x < w; x += s) {
          const dx = x - cx;
          const dy = (y - cy) * 1.08;
          const d = Math.hypot(dx, dy);
          const a = Math.atan2(dy, dx);
          const ringR = R * (1 + 0.055 * Math.sin(3 * a + t * 0.6) + 0.035 * Math.sin(5 * a - t * 0.9) + 0.02 * Math.sin(9 * a + t * 1.7));
          const k = (d - ringR) / T;
          let I = Math.exp(-k * k * 2.1) * pulse;
          // Inner bright band and soft outer spray
          const kb = (d - ringR * 0.86) / (T * 0.35);
          I += 0.35 * Math.exp(-kb * kb) * (0.6 + 0.4 * Math.sin(a * 2 + t));
          const n = hash(Math.floor(x / s), Math.floor(y / s));
          if (d > ringR + T && n > 0.93) I += 0.35 * Math.exp(-(d - ringR) / (R * 0.9));
          // Cursor glow
          const md = Math.hypot(x - mouse.x, y - mouse.y);
          I += 0.55 * Math.exp(-(md * md) / (2 * 110 * 110)) * Math.min(1, I * 3);
          // Keep the text block readable: dim dots behind the title and copy.
          const ex = (x - cx) / Math.min(w * 0.42, 420);
          const ey = (y - h * 0.48) / (h * 0.36);
          const inside = ex * ex + ey * ey;
          if (inside < 1) I *= 0.18 + 0.5 * inside * inside;
          if (I < 0.08) continue;
          const size = Math.min(s * 0.62, s * 0.7 * I);
          if (size < 0.8) continue;
          const alpha = Math.min(0.6, 0.12 + I * 0.45);
          ctx.fillStyle = I > 0.7 ? `rgba(227,227,255,${alpha})` : `rgba(163,163,255,${alpha})`;
          ctx.fillRect(x - size / 2, y - size / 2, size, size);
        }
      }
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || now - last < 33) return; // ~30 fps is plenty
      last = now;
      draw(now / 1000);
    };

    resize();
    if (reduce) draw(0);
    else raf = requestAnimationFrame(loop);

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.tx = e.clientX - r.left;
      mouse.ty = e.clientY - r.top;
    };
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={className} />;
}
