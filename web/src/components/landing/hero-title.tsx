"use client";

import { useEffect, useRef } from "react";
import { DotText } from "@/components/dot-text";

/**
 * The hero's dot-matrix HALO. Dots near the cursor scatter away and turn lavender,
 * then spring back when it leaves.
 */
export function HeroTitle() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = ref.current;
    const svg = host?.querySelector("svg");
    if (!host || !svg) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rects = Array.from(svg.querySelectorAll("rect"));
    const base = rects.map((r) => ({ x: +r.getAttribute("x")! + +r.getAttribute("width")! / 2, y: +r.getAttribute("y")! + +r.getAttribute("height")! / 2 }));
    const vb = svg.viewBox.baseVal;
    let raf = 0;
    let px = -1e9;
    let py = -1e9;

    const paint = () => {
      raf = 0;
      const R = vb.width * 0.11; // influence radius in SVG units
      rects.forEach((r, i) => {
        const dx = base[i].x - px;
        const dy = base[i].y - py;
        const d = Math.hypot(dx, dy);
        if (d > R) {
          if (r.style.transform) {
            r.style.transform = "";
            r.style.fill = "";
          }
          return;
        }
        const f = (1 - d / R) ** 2;
        const push = f * R * 0.35;
        r.style.transform = `translate(${(dx / (d || 1)) * push}px, ${(dy / (d || 1)) * push}px) scale(${1 + f * 0.6})`;
        r.style.fill = f > 0.25 ? "var(--lavender)" : "";
      });
    };
    const onMove = (e: PointerEvent) => {
      const b = svg.getBoundingClientRect();
      px = ((e.clientX - b.left) / b.width) * vb.width;
      py = ((e.clientY - b.top) / b.height) * vb.height;
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const onLeave = () => {
      px = py = -1e9;
      if (!raf) raf = requestAnimationFrame(paint);
    };
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div ref={ref} className="hero-title w-[min(80vw,460px,52vh)] cursor-crosshair py-2">
      <DotText text="HALO" dot={24} gap={5} sub={3} color="#ffffff" animate />
    </div>
  );
}
