"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const inFrame = () => typeof window !== "undefined" && window.self !== window.top;

/** "← HALO": inside the app's record viewer it closes the viewer instead of loading a second HALO in the frame. */
export function BackToHalo({ href = "/app", className = "font-mono text-xs text-blue" }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={className}
      onClick={(e) => {
        if (!inFrame()) return;
        e.preventDefault();
        window.parent.postMessage({ type: "halo:close-viewer" }, window.location.origin);
      }}
    >
      ← HALO
    </Link>
  );
}

/** The app page inside a frame (a link inside the record viewer led back to it): close the viewer instead. */
export function CloseIfFramed({ children }: { children: React.ReactNode }) {
  const [framed, setFramed] = useState(false);
  useEffect(() => {
    if (!inFrame()) return;
    window.parent.postMessage({ type: "halo:close-viewer" }, window.location.origin);
    queueMicrotask(() => setFramed(true));
  }, []);
  return framed ? null : <>{children}</>;
}
