"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/app", label: "Listen" },
  { href: "/app/stocks", label: "Stocks" },
  { href: "/app/log", label: "Decisions" },
];

export function TabBar() {
  const path = usePathname();
  return (
    <nav className="sticky top-0 z-20 border-b border-gray-100 bg-white/90 backdrop-blur">
      <Link
        href="/"
        aria-label="HALO home"
        className="absolute left-4 top-1/2 flex -translate-y-1/2 items-center gap-2 font-mono text-base tracking-tight text-ink hover:text-blue sm:left-6"
      >
        <span className="inline-block h-3.5 w-3.5 rounded-full border-[3px] border-blue transition-transform duration-500 hover:rotate-180" />
        <span className="hidden sm:inline">
          HALO<span className="text-blue">.</span>
        </span>
      </Link>
      <div className="mx-auto flex max-w-xl justify-center gap-1 px-5 py-2 font-mono text-xs sm:justify-start">
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={`rounded-full px-3 py-1.5 ${path === t.href ? "bg-blue text-white" : "text-gray-500 hover:text-blue"}`}
          >
            {t.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
