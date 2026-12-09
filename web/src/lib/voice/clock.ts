"use client";
// Market clock: announces the US market open/close (and a 5-minute heads-up) in the user's ear.
import { marketStatus } from "../market";

export function marketAnnouncements(onSay: (text: string) => void) {
  const said = new Set<string>();
  const tick = () => {
    const m = marketStatus();
    const ms = new Date(m.nextChange).getTime() - Date.now();
    const key = `${m.nextChangeKind}-${m.nextChange.slice(0, 16)}`;
    const local = new Date(m.nextChange).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (ms <= 5 * 60_000 && ms > 4 * 60_000 && !said.has(`5-${key}`)) {
      said.add(`5-${key}`);
      onSay(m.nextChangeKind === "open" ? `The US market opens in five minutes, at ${local}.` : `The US market closes in five minutes, at ${local}.`);
    }
    if (ms <= 60_000 && !said.has(`0-${key}`)) {
      said.add(`0-${key}`);
      setTimeout(
        () => onSay(m.nextChangeKind === "open" ? "The US market is now open. Prices will start moving." : "The US market is now closed. Prices hold until the next open."),
        Math.max(0, ms),
      );
    }
  };
  tick();
  const id = setInterval(tick, 30_000);
  return () => clearInterval(id);
}

export function marketLine() {
  const m = marketStatus();
  const t = new Date(m.nextChange).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
  return m.open ? `US market open · closes ${t}` : `US market closed · opens ${t}`;
}
