"use client";

import { useEffect, useRef, useState } from "react";

/** Fades/slides children in when they scroll into view. */
export function Reveal({ children, delay = 0, className = "" }: { children: React.ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} data-shown={shown || undefined} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

/** Scroll progress (0..1) of an element through the viewport. */
export function useScrollProgress<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [p, setP] = useState(0);
  useEffect(() => {
    const on = () => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      setP(Math.min(1, Math.max(0, total > 0 ? -r.top / total : r.top < window.innerHeight * 0.5 ? 1 : 0)));
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
    };
  }, []);
  return [ref, p] as const;
}

/** A big statement whose words light up blue as you scroll through it. */
export function ScrollWords({ text }: { text: string }) {
  const [ref, p] = useScrollProgress<HTMLDivElement>();
  const words = text.split(" ");
  return (
    <div ref={ref} className="relative h-[180vh] bg-white">
      <div className="sticky top-0 flex h-screen items-center">
        <p className="mx-auto max-w-5xl px-6 font-sticker text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-6xl lg:text-7xl">
          {words.map((w, i) => (
            <span key={i} className="transition-colors duration-300" style={{ color: i / words.length < p * 1.15 ? "var(--blue)" : "color-mix(in srgb, var(--blue) 12%, white)" }}>
              {w}{" "}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
