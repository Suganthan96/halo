// Earbud taps through the Media Session API (ported from earbud-test).
// Double tap = approve, triple tap = reject, single tap = stop / repeat / acknowledge.
export type Tap = "single" | "double" | "triple";

function toneWavUrl(seconds = 2, freq = 220, amp = 0.004, rate = 8000) {
  const n = seconds * rate;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++)
    v.setInt16(44 + i * 2, Math.sin((2 * Math.PI * freq * i) / rate) * amp * 32767, true);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

export class EarbudTaps {
  private audio: HTMLAudioElement | null = null;
  private presses = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private keyHandler = (e: KeyboardEvent) => {
    if (e.key === "MediaTrackNext") this.emit("double");
    else if (e.key === "MediaTrackPrevious") this.emit("triple");
    else if (e.key === "MediaPlayPause") this.press();
  };

  constructor(private onTap: (t: Tap) => void) {}

  /** Must be called from a user gesture (a button click). */
  async start() {
    if (typeof window === "undefined") return false;
    this.audio = new Audio(toneWavUrl());
    this.audio.loop = true;
    this.audio.volume = 0.02;
    try {
      await this.audio.play();
    } catch {
      return false;
    }
    window.addEventListener("keydown", this.keyHandler);
    if (!("mediaSession" in navigator)) return false;
    navigator.mediaSession.metadata = new MediaMetadata({ title: "HALO", artist: "Calliope & Selene" });
    const keepPlaying = () => {
      navigator.mediaSession.playbackState = "playing";
      this.audio?.play().catch(() => {});
    };
    const set = (a: MediaSessionAction, fn: () => void) => {
      try {
        navigator.mediaSession.setActionHandler(a, fn);
      } catch {}
    };
    // Most earbuds: double tap → next track, triple tap → previous track.
    set("nexttrack", () => this.emit("double"));
    set("previoustrack", () => this.emit("triple"));
    // Single taps arrive as play/pause; count quick presses as a fallback.
    set("play", () => {
      this.press();
      keepPlaying();
    });
    set("pause", () => {
      this.press();
      keepPlaying();
    });
    set("stop", () => keepPlaying());
    navigator.mediaSession.playbackState = "playing";
    return true;
  }

  stop() {
    this.audio?.pause();
    this.audio = null;
    window.removeEventListener("keydown", this.keyHandler);
  }

  private press() {
    this.presses++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const n = this.presses;
      this.presses = 0;
      this.emit(n >= 3 ? "triple" : n === 2 ? "double" : "single");
    }, 450);
  }

  private emit(t: Tap) {
    this.onTap(t);
  }
}
