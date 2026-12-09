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
      <div className="mx-auto flex max-w-xl gap-1 px-5 py-2 font-mono text-xs">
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
