// Voice ID: your voiceprint, so Calliope and Selene only take orders from you.
// Picovoice Eagle runs on the device (WebAssembly). The voiceprint is stored only in this browser;
// no audio is uploaded for it.
import type { EagleProfile } from "@picovoice/eagle-web";

const ACCESS_KEY = process.env.NEXT_PUBLIC_PICOVOICE_ACCESS_KEY ?? "";
const MODEL = { publicPath: "/eagle/eagle_params.pv", customWritePath: "halo_eagle_3", version: 1 };
const STORE = "halo.voiceprint";
/** A command counts as yours when its best score in the window reaches this. */
export const MATCH = 0.5;
const RATE = 16000;

export const voiceIdAvailable = () => Boolean(ACCESS_KEY);

export function savedVoiceprint(): EagleProfile | null {
  if (typeof window === "undefined") return null;
  const b64 = localStorage.getItem(STORE);
  if (!b64) return null;
  try {
    return { bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) };
  } catch {
    return null;
  }
}

function saveVoiceprint(p: EagleProfile) {
  let s = "";
  p.bytes.forEach((b) => (s += String.fromCharCode(b)));
  localStorage.setItem(STORE, btoa(s));
}

export function forgetVoiceprint() {
  localStorage.removeItem(STORE);
}

/** Turns a mic source into 16 kHz Int16 PCM chunks. */
function tapPcm(ctx: AudioContext, src: MediaStreamAudioSourceNode, onPcm: (pcm: Int16Array) => void) {
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const ratio = ctx.sampleRate / RATE;
  let pos = 0;
  node.onaudioprocess = (e) => {
    const x = e.inputBuffer.getChannelData(0);
    const out: number[] = [];
    while (pos + ratio <= x.length) {
      const a = Math.max(0, Math.floor(pos));
      const b = Math.max(a + 1, Math.floor(pos + ratio));
      let s = 0;
      for (let i = a; i < b; i++) s += x[i];
      const v = Math.max(-1, Math.min(1, s / (b - a)));
      out.push(Math.round(v * 32767));
      pos += ratio;
    }
    pos -= x.length;
    if (out.length) onPcm(Int16Array.from(out));
  };
  const mute = ctx.createGain();
  mute.gain.value = 0;
  src.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination); // a ScriptProcessor only runs when connected to the output
  return () => {
    node.onaudioprocess = null;
    node.disconnect();
    mute.disconnect();
  };
}

/** Enrollment: record a few phrases, get a voiceprint. */
export class VoiceEnroller {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private untap: (() => void) | null = null;
  private profiler: import("@picovoice/eagle-web").EagleProfiler | null = null;
  private recording: Int16Array[] = [];
  private on = false;

  /** Call from a tap. */
  async open() {
    this.ctx = new AudioContext();
    const { EagleProfiler } = await import("@picovoice/eagle-web");
    const [stream, profiler] = await Promise.all([
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }),
      EagleProfiler.create(ACCESS_KEY, MODEL),
    ]);
    this.stream = stream;
    this.profiler = profiler;
    if (this.ctx.state === "suspended") await this.ctx.resume().catch(() => {});
    this.untap = tapPcm(this.ctx, this.ctx.createMediaStreamSource(stream), (pcm) => {
      if (this.on) this.recording.push(pcm);
    });
  }

  record() {
    this.recording = [];
    this.on = true;
  }

  /** Stop recording and learn from it. Returns how complete the voiceprint is (0–100). */
  async finish(): Promise<number> {
    this.on = false;
    const p = this.profiler;
    if (!p) return 0;
    const all = concat(this.recording);
    if (all.length < RATE) throw new Error("That was too short. Read the whole phrase.");
    const n = p.frameLength;
    let pct = 0;
    for (let i = 0; i + n <= all.length; i += n) pct = await p.enroll(all.subarray(i, i + n));
    pct = Math.max(pct, await p.flush());
    return Math.min(100, pct);
  }

  async save() {
    if (!this.profiler) return;
    saveVoiceprint(await this.profiler.export());
  }

  async close() {
    this.on = false;
    this.untap?.();
    this.stream?.getTracks().forEach((t) => t.stop());
    await this.ctx?.close().catch(() => {});
    await this.profiler?.release().catch(() => {});
    this.profiler = null;
  }
}

/** Listens alongside speech recognition and says whether the last thing said was you. */
export class VoiceVerifier {
  private eagle: import("@picovoice/eagle-web").Eagle | null = null;
  private queue: Int16Array[] = [];
  private queued = 0;
  private busy: Promise<void> = Promise.resolve();
  private scores: { t: number; s: number }[] = [];
  private untap: (() => void) | null = null;

  static async start(ctx: AudioContext, src: MediaStreamAudioSourceNode, profile: EagleProfile) {
    const v = new VoiceVerifier();
    const { Eagle } = await import("@picovoice/eagle-web");
    v.eagle = await Eagle.create(ACCESS_KEY, MODEL);
    v.untap = tapPcm(ctx, src, (pcm) => v.push(pcm, profile));
    return v;
  }

  private push(pcm: Int16Array, profile: EagleProfile) {
    const e = this.eagle;
    if (!e) return;
    this.queue.push(pcm);
    this.queued += pcm.length;
    const n = e.minProcessSamples;
    while (this.queued >= n) {
      const all = concat(this.queue);
      const frame = all.slice(0, n);
      this.queue = [all.slice(n)];
      this.queued = all.length - n;
      const t = Date.now();
      this.busy = this.busy.then(async () => {
        const r = await e.process(frame, profile).catch(() => null);
        if (r) this.scores.push({ t, s: r[0] });
        this.scores = this.scores.filter((x) => t - x.t < 15_000);
      });
    }
  }

  /** Best match over the last few seconds; null when there wasn't enough voice to tell. */
  async check(windowMs = 6000): Promise<number | null> {
    await this.busy;
    const now = Date.now();
    const recent = this.scores.filter((x) => now - x.t <= windowMs);
    return recent.length ? Math.max(...recent.map((x) => x.s)) : null;
  }

  async stop() {
    this.untap?.();
    await this.busy.catch(() => {});
    await this.eagle?.release().catch(() => {});
    this.eagle = null;
  }
}

function concat(parts: Int16Array[]) {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Int16Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
