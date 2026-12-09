// Spoken approval code: a plain "yes" never approves; you say "confirm 47" (SPEC.md section 2).

export function newCode(): number {
  return 10 + Math.floor(Math.random() * 90);
}

const ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

/** Words or digits → number ("forty seven", "47", "four seven" → 47) */
export function parseNumber(s: string): number | null {
  const t = s.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").trim();
  const digits = t.match(/\d+/);
  if (digits) return Number(digits[0]);
  const words = t.split(/[\s-]+/).filter(Boolean);
  if (!words.length) return null;
  // "four seven" → 47
  if (words.length === 2 && words.every((w) => w in ONES && ONES[w] < 10)) {
    return ONES[words[0]] * 10 + ONES[words[1]];
  }
  let total = 0;
  let found = false;
  for (const w of words) {
    if (w in TENS) {
      total += TENS[w];
      found = true;
    } else if (w in ONES) {
      total += ONES[w];
      found = true;
    }
  }
  return found ? total : null;
}

export type SpokenDecision = { kind: "approve"; code: number | null } | { kind: "reject" } | null;

/** Reads "confirm 47" / "reject" / "cancel" from a phrase. */
export function readDecision(phrase: string): SpokenDecision {
  const t = phrase.toLowerCase();
  if (/\b(reject|cancel|no thanks|don'?t do it|stop that)\b/.test(t)) return { kind: "reject" };
  const m = t.match(/\b(?:confirm|conform|confirmed|approve)\b\s*(.*)$/);
  if (m) return { kind: "approve", code: parseNumber(m[1]) };
  return null;
}
