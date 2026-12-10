"use client";

import { useEffect, useRef, useState } from "react";
import type { RingMode } from "@/components/halo-ring";

/**
 * Calliope and Selene as two chunky toy robots (blue and white, thick ink outlines), facing each other.
 * - The one who talks bounces and its mouth bars follow the voice; its antenna lights up.
 * - Listening: both eyes widen with the mic level.
 * - Thinking: they look at each other and a dotted arc of light runs between them.
 * - Off: dimmed, eyes closed.
 * One SVG, ~30fps, paused offscreen, still for reduced motion.
 */

const INK = "#0a0a14";
const BLUE = "#0000ff";
const BLUE_TOP = "#4040ff";
const BLUE_SIDE = "#0000b8";
const WHITE = "#ffffff";
const WHITE_TOP = "#f4f4ff";
const WHITE_SIDE = "#c9c9ff";
const SW = 5;

type Look = { front: string; top: string; side: string };

/** A box drawn as front + top + side faces (side on the right, receding up-right). */
function Box({ x, y, w, h, d, look, r = 4 }: { x: number; y: number; w: number; h: number; d: number; look: Look; r?: number }) {
  const dy = d * 0.6;
  return (
    <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
      <polygon points={`${x + w},${y} ${x + w + d},${y - dy} ${x + w + d},${y + h - dy} ${x + w},${y + h}`} fill={look.side} />
      <polygon points={`${x},${y} ${x + d},${y - dy} ${x + w + d},${y - dy} ${x + w},${y}`} fill={look.top} />
      <rect x={x} y={y} width={w} height={h} rx={r} fill={look.front} />
    </g>
  );
}

type BotState = { bob: number; tilt: number; eye: number; lookX: number; mouth: number[]; glow: number; on: boolean; blink: boolean };

function Bot({ look, eyes, label, s, mirror }: { look: Look; eyes: string; label: string; s: BotState; mirror?: boolean }) {
  const dim = s.on ? 1 : 0.8;
  const lx = (mirror ? -1 : 1) * s.lookX;
  const eyeH = s.blink || !s.on ? 2 : 14 * s.eye;
  return (
    <g opacity={dim}>
      {/* shadow */}
      <ellipse cx={86} cy={204} rx={58 - s.bob * 0.6} ry={9} fill={INK} opacity={0.12} />
      <g transform={`translate(0 ${-s.bob})`}>
        <g transform={mirror ? "translate(172 0) scale(-1 1)" : undefined}>
          {/* legs */}
          <Box x={52} y={176} w={22} h={22} d={8} look={look} r={3} />
          <Box x={92} y={176} w={22} h={22} d={8} look={look} r={3} />
          {/* arms */}
          <Box x={24} y={128} w={18} h={40} d={8} look={look} r={3} />
          <Box x={124} y={128} w={18} h={40} d={8} look={look} r={3} />
          {/* body */}
          <Box x={42} y={120} w={84} h={62} d={14} look={look} r={6} />
          {/* head (tilts toward the other robot while talking/thinking) */}
          <g transform={`rotate(${s.tilt} 86 110)`}>
            {/* antenna */}
            <line x1={92} y1={36} x2={92} y2={18} stroke={INK} strokeWidth={SW} strokeLinecap="round" />
            <rect x={84} y={6} width={16} height={14} rx={3} fill={s.glow > 0.05 ? BLUE_TOP : WHITE} stroke={INK} strokeWidth={SW - 1} opacity={0.55 + s.glow * 0.45} />
            {s.glow > 0.05 && <circle cx={92} cy={13} r={10 + s.glow * 10} fill={BLUE} opacity={0.18 * s.glow} />}
            <Box x={28} y={42} w={112} h={76} d={16} look={look} r={8} />
            {/* screen */}
            <rect x={40} y={54} width={88} height={52} rx={6} fill={INK} />
            {/* eyes */}
            {[64 + lx, 100 + lx].map((ex) => (
              <rect key={ex} x={ex - 6} y={74 - eyeH / 2 - 2} width={12} height={eyeH} rx={2} fill={eyes} />
            ))}
            {/* mouth: voice bars */}
            <g transform={`translate(${70 + lx * 0.5} 96)`}>
              {s.mouth.map((m, i) => (
                <rect key={i} x={i * 6} y={-Math.max(1.5, m * 9)} width={4} height={Math.max(1.5, m * 9) * 2} rx={1} fill={eyes} opacity={0.9} />
              ))}
            </g>
          </g>
        </g>
        {/* chest plate (not mirrored, so the text reads) */}
        <rect x={50} y={146} width={68} height={20} rx={4} fill={INK} />
        <text x={84} y={160} textAnchor="middle" fill={WHITE} fontSize={10} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fontWeight={600}>
          {label}
        </text>
      </g>
    </g>
  );
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const still = (on: boolean): BotState => ({ bob: 0, tilt: 0, eye: 1, lookX: 0, mouth: [0, 0, 0, 0, 0], glow: 0, on, blink: false });

export function AgentBots({ mode, getLevel, height = 240 }: { mode: RingMode; getLevel: () => number; height?: number }) {
  const modeRef = useRef(mode);
  const box = useRef<HTMLDivElement>(null);
  const [f, setF] = useState<{ c: BotState; s: BotState; think: number; t: number }>({ c: still(true), s: still(true), think: 0, t: 0 });

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    if (box.current) io.observe(box.current);
    const sm = { lvl: 0, c: 0, s: 0, think: 0, look: 0 };
    let raf = 0, last = 0, t = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || now - last < 33) return;
      last = now;
      if (!reduce) t += 0.033;
      const m = modeRef.current;
      const raw =
        m === "hearing" || m === "idle" ? getLevel() : m === "calliope" || m === "selene" ? 0.45 + 0.5 * Math.abs(Math.sin(t * 7)) * Math.abs(Math.sin(t * 2.3)) : 0;
      sm.lvl = lerp(sm.lvl, raw, 0.35);
      sm.c = lerp(sm.c, m === "calliope" ? 1 : 0, 0.15);
      sm.s = lerp(sm.s, m === "selene" ? 1 : 0, 0.15);
      sm.think = lerp(sm.think, m === "thinking" ? 1 : 0, 0.1);
      sm.look = lerp(sm.look, m === "thinking" || m === "calliope" || m === "selene" ? 1 : 0, 0.1);
      const on = m !== "off";
      const hear = m === "hearing" ? sm.lvl : 0;
      const bot = (talk: number, phase: number): BotState => ({
        on,
        bob: reduce ? 0 : (on ? 2 + Math.sin(t * 2 + phase) * 2 : 0) + talk * Math.abs(Math.sin(t * 9 + phase)) * 8 + sm.think * Math.abs(Math.sin(t * 5 + phase)) * 3,
        tilt: (on ? Math.sin(t * 1.3 + phase) * 1.5 : 0) + sm.look * 5,
        eye: 1 + hear * 0.5 + talk * 0.15,
        lookX: sm.look * 5,
        mouth: [0, 1, 2, 3, 4].map((i) => (talk > 0.05 ? talk * sm.lvl * (0.4 + 0.6 * Math.abs(Math.sin(t * (8 + i * 1.7) + i))) : hear * (0.3 + 0.7 * Math.abs(Math.sin(t * 6 + i))))),
        glow: Math.max(talk, sm.think * 0.6),
        blink: on && !reduce && (t + phase + 2) % 4.7 < 0.08,
      });
      setF({ c: bot(sm.c, 0), s: bot(sm.s, 1.7), think: sm.think, t });
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [getLevel]);

  const who = mode === "calliope" ? 0 : mode === "selene" ? 1 : -1;
  // dotted arc of light between them while Selene checks Calliope's plan
  const arc = "M142 30 Q240 -6 338 30";
  return (
    <div ref={box} className="w-full">
      <svg viewBox="0 -4 480 234" overflow="visible" className="mx-auto block w-full max-w-[520px]" style={{ height }} aria-hidden>
        {f.think > 0.03 && (
          <g opacity={f.think}>
            <path d={arc} fill="none" stroke={BLUE} strokeWidth={6} strokeLinecap="round" strokeDasharray="1 13" strokeDashoffset={-f.t * 40} />
          </g>
        )}
        <g transform="translate(48 18)">
          <Bot look={{ front: BLUE, top: BLUE_TOP, side: BLUE_SIDE }} eyes={WHITE} label="CALLIOPE" s={f.c} />
        </g>
        <g transform="translate(260 18)">
          <Bot look={{ front: WHITE, top: WHITE_TOP, side: WHITE_SIDE }} eyes={BLUE} label="SELENE" s={f.s} mirror />
        </g>
      </svg>
      <div className="mx-auto -mt-1 grid max-w-[520px] grid-cols-2 font-mono text-xs">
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
