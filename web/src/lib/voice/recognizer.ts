// "Hey Calliope" wake word + command capture using the Web Speech API.
// Picovoice Porcupine (on-device) can replace the wake-word part later (SPEC.md section 2).

/* Minimal types: SpeechRecognition is not in TypeScript's DOM lib everywhere. */
interface SRAlternative {
  transcript: string;
}
interface SRResult {
  isFinal: boolean;
  0: SRAlternative;
}
interface SREvent {
  resultIndex: number;
  results: ArrayLike<SRResult>;
}
interface SR {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SREvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}

// "Hey Calliope", plus the ways speech recognition often mishears it.
const WAKE =
  /\b(?:(?:hey|hi|hay|hello|okay|ok|a)[\s,]+)?(?:calliope|kalliope|caliope|kaliope|calliopy|calli ?ope|callie ?(?:ope|up|op)|cali ?ope|collie ?(?:ope|up)|calypso|kelly ?(?:ope|up|op)|kali ?(?:ope|op)|cal ?e ?ope|caliop|calio|kaliyo?pe|kalyope|kaly?u[gk]|kaliyu[gk]|calyu[gk]|kalyog)\b[\s,.!?]*/i;

export function speechSupported() {
  if (typeof window === "undefined") return false;
  return Boolean(
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition,
  );
}

export type RecognizerEvents = {
  /** Wake word heard */
  onWake: () => void;
  /** Live words while you speak (after the wake word) */
  onInterim: (text: string) => void;
  /** Anything heard before the wake word (shows the mic is working) */
  onHeard?: (text: string) => void;
  /** Full command: after the wake word or the Talk button (explicit), or any phrase in hands-free mode */
  onCommand: (text: string, explicit: boolean) => void;
  /** Any final phrase while armed (used for "confirm 47" without the wake word) */
  onPhrase?: (text: string) => void;
  onError?: (msg: string) => void;
  /** The mic is held by something else (Android allows one user): free it so recognition can run */
  onMicBusy?: () => void;
};

/** Brave hides itself from the user agent but adds navigator.brave. */
export function isBrave() {
  return typeof navigator !== "undefined" && "brave" in navigator;
}

export class WakeRecognizer {
  private sr: SR | null = null;
  private running = false;
  private paused = false;
  private awake = false;
  private wakeTimer: ReturnType<typeof setTimeout> | null = null;
  private errors: number[] = []; // recent error times, to stop restart loops
  private heard = false; // got at least one result (the speech service works here)
  /** Hands-free: every phrase is a command, no wake word or Talk tap needed. */
  handsFree = false;
  private explicit = false;

  constructor(private ev: RecognizerEvents) {}

  start() {
    if (this.running) return;
    const Ctor =
      (window as unknown as { SpeechRecognition?: new () => SR }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition;
    if (!Ctor) {
      this.ev.onError?.("Speech recognition isn't available in this browser. Use Chrome, Edge or Safari.");
      return;
    }
    const sr = new Ctor();
    // Use the device's English (e.g. en-IN, en-GB): it hears local accents better.
    sr.lang = /^en(-|$)/i.test(navigator.language) ? navigator.language : "en-US";
    sr.continuous = true;
    sr.interimResults = true;
    sr.onresult = (e) => this.handle(e);
    sr.onerror = (e) => {
      // "no-speech" and "aborted" are normal (silence, or we paused while an agent talks).
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        return this.fail(
          isBrave() && e.error === "service-not-allowed"
            ? "Brave blocks the browser's speech service, so voice input can't work here. Use Chrome or Safari, or type below."
            : "Microphone permission was blocked. Allow the mic for this site, or type below.",
        );
      }
      if (e.error === "network" && !this.heard) {
        // Brave (and some Chromium builds) expose the API but have no speech service behind it.
        return this.fail(
          isBrave()
            ? "Brave blocks the browser's speech service, so voice input can't work here. Use Chrome or Safari, or type below."
            : "The speech service can't be reached. Check your connection, or type below.",
        );
      }
      if (e.error === "audio-capture") this.ev.onMicBusy?.();
      const now = Date.now();
      this.errors = [...this.errors.filter((t) => now - t < 10_000), now];
      if (this.errors.length >= 5) this.fail(`Voice input keeps failing (${e.error}). You can type below.`);
    };
    // Chrome stops after silence; keep it alive while running.
    sr.onend = () => {
      if (this.running && !this.paused) this.restart(sr);
    };
    this.sr = sr;
    this.running = true;
    this.paused = false;
    sr.start();
  }

  stop() {
    this.running = false;
    this.awake = false;
    this.sr?.abort();
    this.sr = null;
  }

  /** Pause while an agent is speaking so it doesn't hear itself. */
  pause() {
    if (!this.running || this.paused) return;
    this.paused = true;
    this.sr?.abort();
  }

  resume() {
    if (!this.running || !this.paused) return;
    this.paused = false;
    if (this.sr) this.restart(this.sr);
  }

  /** start() can throw while the previous session is still closing; try again shortly. */
  private restart(sr: SR, tries = 0) {
    if (!this.running || this.paused || this.sr !== sr) return;
    try {
      sr.start();
    } catch {
      if (tries < 5) setTimeout(() => this.restart(sr, tries + 1), 250 * (tries + 1));
    }
  }

  private fail(msg: string) {
    this.running = false;
    this.sr?.abort();
    this.ev.onError?.(msg);
  }

  /** Treat the next phrase as a command without a wake word (e.g. after a question). */
  arm(ms = 8000) {
    this.setAwake(ms);
  }

  private setAwake(ms = 8000) {
    this.awake = true;
    this.explicit = true;
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.wakeTimer = setTimeout(() => (this.awake = false), ms);
  }

  private handle(e: SREvent) {
    this.heard = true;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      const text = res[0].transcript.trim();
      if (!text) continue;
      const m = text.match(WAKE);
      if (m) {
        const after = text.slice((m.index ?? 0) + m[0].length).trim();
        if (!this.awake) {
          this.ev.onWake();
          this.setAwake();
        }
        if (res.isFinal) {
          if (after) this.finish(after);
        } else if (after) {
          this.ev.onInterim(after);
        }
        continue;
      }
      if (this.awake) {
        if (res.isFinal) this.finish(text);
        else this.ev.onInterim(text);
      } else if (this.handsFree) {
        // Short noises ("ok", "hmm") aren't commands, unless a proposal is waiting (the screen decides).
        if (res.isFinal) {
          if (text.split(/\s+/).length >= 2) this.finish(text);
          else this.ev.onPhrase?.(text);
        } else this.ev.onInterim(text);
      } else {
        this.ev.onHeard?.(text);
        if (res.isFinal) this.ev.onPhrase?.(text);
      }
    }
  }

  private finish(command: string) {
    const explicit = this.explicit && this.awake;
    this.awake = false;
    this.explicit = false;
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.ev.onCommand(command, explicit);
  }
}
