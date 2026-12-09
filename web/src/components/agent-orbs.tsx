"use client";

import { useEffect, useRef } from "react";
import type { RingMode } from "@/components/halo-ring";

/**
 * Calliope and Selene as two 3D dot orbs (FRONTEND.md §4): square dots on Fibonacci spheres,
 * perspective-projected and depth-sorted on a canvas. The agent who is talking swells and its
 * surface ripples with the voice; while they think, the orbs lean together and a band of light
 * passes between them. 30fps cap, paused offscreen, still for reduced motion.
 */
const N = 220;

function sphere(n: number) {
  const pts: [number, number, number][] = [];
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    pts.push([Math.cos(g * i) * r, y, Math.sin(g * i) * r]);
  }
  return pts;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function AgentOrbs({ mode, getLevel, height = 260 }: { mode: RingMode; getLevel: () => number; height?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const css = getComputedStyle(document.documentElement);
    const color = (v: string, f: string) => css.getPropertyValue(v).trim() || f;
    const BLUE = color("--blue", "#0000ff");
    const LAV = color("--blue-300", "#8f8fff");
    const GRAY = color("--gray-100", "#e5e5e5");
    const pts = sphere(N);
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

    // Smoothed per-orb state: size, energy, lean.
    const st = { c: 1, s: 1, ce: 0, se: 0, lean: 0, think: 0, lvl: 0 };
    let raf = 0, last = 0, t = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || now - last < 33) return;
      last = now;
      t += reduce ? 0 : 0.033;
      const m = modeRef.current;
      const raw = m === "hearing" || m === "idle" ? getLevel() : m === "calliope" || m === "selene" ? 0.45 + 0.4 * Math.abs(Math.sin(t * 7)) * Math.abs(Math.sin(t * 2.3)) : 0;
      st.lvl = lerp(st.lvl, raw, 0.3);
      const k = 0.12;
      st.c = lerp(st.c, m === "calliope" ? 1.18 : m === "selene" ? 0.82 : m === "off" ? 0.9 : 1, k);
      st.s = lerp(st.s, m === "selene" ? 1.18 : m === "calliope" ? 0.82 : m === "off" ? 0.9 : 1, k);
      st.ce = lerp(st.ce, m === "calliope" ? st.lvl : m === "hearing" ? st.lvl * 0.6 : 0, 0.25);
      st.se = lerp(st.se, m === "selene" ? st.lvl : m === "hearing" ? st.lvl * 0.6 : 0, 0.25);
      st.think = lerp(st.think, m === "thinking" ? 1 : 0, 0.08);
      st.lean = lerp(st.lean, m === "thinking" ? 1 : 0, 0.06);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const R = Math.min(h * 0.36, w * 0.2);
      const gap = R * lerp(1.25, 1.02, st.lean);
      const cy = h / 2;
      const orbs = [
        { cx: w / 2 - gap, scale: st.c, energy: st.ce, col: BLUE, spin: 1, phase: 0, side: 1 },
        { cx: w / 2 + gap, scale: st.s, energy: st.se, col: LAV, spin: -0.8, phase: 2, side: -1 },
      ];

      const draw: { x: number; y: number; z: number; s: number; a: number; c: string }[] = [];
      for (const o of orbs) {
        const ry = t * 0.35 * o.spin + o.phase;
        const rx = 0.35 + Math.sin(t * 0.2 + o.phase) * 0.1;
        const cyR = Math.cos(ry), syR = Math.sin(ry), cxR = Math.cos(rx), sxR = Math.sin(rx);
        const rad = R * o.scale;
        for (let i = 0; i < N; i++) {
          let [x, y, z] = pts[i];
          // Voice ripple: latitude waves travel over the surface while this agent talks.
          const ripple = 1 + o.energy * 0.22 * Math.sin(y * 9 - t * 12 + i * 0.02) + (m === "off" ? 0 : 0.015 * Math.sin(t * 1.5 + i));
          x *= ripple; y *= ripple; z *= ripple;
          // rotate Y then X
          const x1 = x * cyR + z * syR;
          const z1 = -x * syR + z * cyR;
          const y1 = y * cxR - z1 * sxR;
          const z2 = y * sxR + z1 * cxR;
          const persp = 2.6 / (2.6 - z2);
          const px = o.cx + x1 * rad * persp;
          const py = cy + y1 * rad * persp;
          const depth = (z2 + 1) / 2; // 0 back … 1 front
          // Thinking: a band of light sweeps across both orbs toward the other one.
          const band = st.think * Math.max(0, 1 - Math.abs(x1 * o.side + Math.sin(t * 3) * 1.1) * 2.5);
          let a = m === "off" ? 0.3 + depth * 0.5 : 0.2 + depth * 0.8;
          a = Math.min(1, a + band * 0.6 + o.energy * 0.25 * depth);
          const s = (1.6 + depth * 2.4) * (1 + band * 0.5 + o.energy * 0.3) * Math.min(1.3, rad / 70);
          draw.push({ x: px, y: py, z: z2, s, a, c: m === "off" ? GRAY : o.col });
        }
      }
      draw.sort((p, q) => p.z - q.z);
      for (const d of draw) {
        ctx.globalAlpha = d.a;
        ctx.fillStyle = d.c === GRAY ? BLUE : d.c;
        if (d.c === GRAY) ctx.globalAlpha = d.a * 0.55;
        ctx.fillRect(d.x - d.s / 2, d.y - d.s / 2, d.s, d.s);
      }
      ctx.globalAlpha = 1;

      // A thread of dots between them while Selene checks Calliope's plan.
      if (st.think > 0.05) {
        const x0 = orbs[0].cx + R * 0.95, x1 = orbs[1].cx - R * 0.95;
        for (let i = 0; i < 9; i++) {
          const u = (i / 8 + t * 0.8) % 1;
          ctx.globalAlpha = st.think * (0.3 + 0.7 * Math.sin(u * Math.PI));
          ctx.fillStyle = u < 0.5 ? BLUE : LAV;
          ctx.fillRect(lerp(x0, x1, u) - 2, cy - 2 + Math.sin(u * Math.PI * 2 + t * 4) * 4, 4, 4);
        }
        ctx.globalAlpha = 1;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [getLevel]);

  const who = mode === "calliope" ? 0 : mode === "selene" ? 1 : -1;
  return (
    <div className="w-full">
      <canvas ref={canvas} className="block w-full" style={{ height }} aria-hidden />
      <div className="-mt-2 grid grid-cols-2 font-mono text-xs">
        {[
          { n: "Calliope", r: "proposes" },
          { n: "Selene", r: "checks" },
        ].map((a, i) => (
          <p key={a.n} className={`text-center transition-colors ${who === i ? "text-blue" : "text-gray-500"}`}>
            {a.n} <span className="opacity-60">· {a.r}</span>
          </p>
        ))}
      </div>
    </div>
  );
}
