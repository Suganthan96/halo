// US market clock (SPEC.md section 7): NYSE regular hours 9:30–16:00 America/New_York, Mon–Fri.

// Full-day closures and early closes (13:00 ET) for late 2026 – 2027.
const HOLIDAYS = new Set([
  "2026-11-26", "2026-12-25", "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26",
  "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
]);
const EARLY_CLOSE = new Set(["2026-11-27", "2026-12-24", "2027-11-26"]);

type NyParts = { date: string; weekday: number; minutes: number };

function nyParts(d: Date): NyParts {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  const hour = Number(p.hour) % 24;
  return { date: `${p.year}-${p.month}-${p.day}`, weekday: wd, minutes: hour * 60 + Number(p.minute) };
}

function sessionFor(date: string, weekday: number): { open: number; close: number } | null {
  if (weekday === 0 || weekday === 6 || HOLIDAYS.has(date)) return null;
  return { open: 9 * 60 + 30, close: EARLY_CLOSE.has(date) ? 13 * 60 : 16 * 60 };
}

export type MarketStatus = {
  open: boolean;
  /** ISO time of the next open or close */
  nextChange: string;
  nextChangeKind: "open" | "close";
  note?: string;
};

export function marketStatus(now = new Date()): MarketStatus {
  const p = nyParts(now);
  const s = sessionFor(p.date, p.weekday);
  if (s && p.minutes >= s.open && p.minutes < s.close) {
    return {
      open: true,
      nextChange: new Date(now.getTime() + (s.close - p.minutes) * 60_000).toISOString(),
      nextChangeKind: "close",
      note: EARLY_CLOSE.has(p.date) ? "Early close at 1:00 PM New York" : undefined,
    };
  }
  // Walk forward minute-by-day to find the next open.
  for (let addDays = 0; addDays < 10; addDays++) {
    const probe = new Date(now.getTime() + addDays * 86_400_000);
    const q = nyParts(probe);
    const sq = sessionFor(q.date, q.weekday);
    if (!sq) continue;
    if (addDays === 0 && p.minutes >= sq.open) continue;
    const minutesUntil = addDays * 1440 + (sq.open - p.minutes);
    return {
      open: false,
      nextChange: new Date(now.getTime() + minutesUntil * 60_000).toISOString(),
      nextChangeKind: "open",
      note: HOLIDAYS.has(p.date) ? "US market holiday" : undefined,
    };
  }
  return { open: false, nextChange: now.toISOString(), nextChangeKind: "open" };
}

/** Within `windowMin` minutes after today's open or close (New York), for the briefing / closing push. */
export function sessionEvent(now = new Date(), windowMin = 60): { kind: "open" | "close"; date: string } | null {
  const p = nyParts(now);
  const s = sessionFor(p.date, p.weekday);
  if (!s) return null;
  if (p.minutes >= s.open && p.minutes < s.open + windowMin) return { kind: "open", date: p.date };
  if (p.minutes >= s.close && p.minutes < s.close + windowMin) return { kind: "close", date: p.date };
  return null;
}
