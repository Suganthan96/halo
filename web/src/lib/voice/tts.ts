// Two agent voices with the browser's speechSynthesis (SPEC.md section 2).
export type Agent = "calliope" | "selene";

const PROFILE: Record<Agent, { pitch: number; rate: number; prefer: RegExp[] }> = {
  // Calliope: bright, a little faster
  calliope: {
    pitch: 1.15,
    rate: 1.05,
    prefer: [/samantha/i, /google us english/i, /aria/i, /jenny/i, /female/i],
  },
  // Selene: lower, calmer
  selene: {
    pitch: 0.9,
    rate: 0.97,
    prefer: [/karen/i, /moira/i, /google uk english female/i, /sonia/i, /serena/i, /tessa/i],
  },
};

let voicesCache: SpeechSynthesisVoice[] = [];

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve([]);
  const now = window.speechSynthesis.getVoices();
  if (now.length) return Promise.resolve((voicesCache = now));
  return new Promise((resolve) => {
    const done = () => resolve((voicesCache = window.speechSynthesis.getVoices()));
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1200);
  });
}

function pickVoice(agent: Agent, other?: SpeechSynthesisVoice): SpeechSynthesisVoice | undefined {
  const english = voicesCache.filter((v) => v.lang?.toLowerCase().startsWith("en"));
  for (const re of PROFILE[agent].prefer) {
    const v = english.find((x) => re.test(x.name) && x !== other);
    if (v) return v;
  }
  return english.find((x) => x !== other) ?? english[0];
}

const chosen: Partial<Record<Agent, SpeechSynthesisVoice>> = {};

export async function speak(
  agent: Agent,
  text: string,
  hooks?: { onStart?: () => void; onBoundary?: () => void },
): Promise<void> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  await loadVoices();
  chosen.calliope ??= pickVoice("calliope");
  chosen.selene ??= pickVoice("selene", chosen.calliope);
  const u = new SpeechSynthesisUtterance(text);
  const v = chosen[agent];
  if (v) u.voice = v;
  u.pitch = PROFILE[agent].pitch;
  u.rate = PROFILE[agent].rate;
  return new Promise((resolve) => {
    // Some browsers never fire onend (or have no voices): finish after a generous estimate.
    const words = text.split(/\s+/).length;
    const guard = setTimeout(() => resolve(), 1500 + (words / 2.6) * 1000 / u.rate);
    const done = () => {
      clearTimeout(guard);
      resolve();
    };
    u.onstart = () => hooks?.onStart?.();
    u.onboundary = () => hooks?.onBoundary?.();
    u.onend = done;
    u.onerror = done;
    window.speechSynthesis.speak(u);
  });
}

/**
 * iOS only lets a page speak if the first speak() happens inside a tap. Call this synchronously
 * from the click handler, before any await.
 */
export function unlockSpeech() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  window.speechSynthesis.speak(u);
  void loadVoices();
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
