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

const WAKE =
  /\b(?:hey|hi|hay|okay|ok)?[\s,]*(?:calliope|kalliope|caliope|kaliope|calliopy|callie ?ope|cali ?ope|collie ?ope)\b[\s,.!?]*/i;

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
  /** Full command after the wake word */
  onCommand: (text: string) => void;
  /** Any final phrase while armed (used for "confirm 47" without the wake word) */
  onPhrase?: (text: string) => void;
  onError?: (msg: string) => void;
};

export class WakeRecognizer {
  private sr: SR | null = null;
  private running = false;
  private paused = false;
  private awake = false;
  private wakeTimer: ReturnType<typeof setTimeout> | null = null;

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
    sr.lang = "en-US";
    sr.continuous = true;
    sr.interimResults = true;
    sr.onresult = (e) => this.handle(e);
    sr.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        this.running = false;
        this.ev.onError?.("Microphone permission was blocked.");
      }
    };
    // Chrome stops after silence; keep it alive while running.
    sr.onend = () => {
      if (this.running && !this.paused) {
        try {
          sr.start();
        } catch {}
      }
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
    try {
      this.sr?.start();
    } catch {}
  }

  /** Treat the next phrase as a command without a wake word (e.g. after a question). */
  arm(ms = 8000) {
    this.setAwake(ms);
  }

  private setAwake(ms = 8000) {
    this.awake = true;
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.wakeTimer = setTimeout(() => (this.awake = false), ms);
  }

  private handle(e: SREvent) {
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
      } else if (res.isFinal) {
        this.ev.onPhrase?.(text);
      }
    }
  }

  private finish(command: string) {
    this.awake = false;
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.ev.onCommand(command);
  }
}
