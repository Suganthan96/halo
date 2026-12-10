// Voice ID: your voiceprint, so Calliope and Selene only take orders from you.
// Microsoft's WavLM speaker-verification model (open source) runs on the device in a worker.
// Your voiceprint (a 512-number embedding, not audio) is stored only in this browser.

const STORE = "halo.voiceprint.v2";
const RATE = 16000;
/**
 * Cosine similarity at or above this counts as you. The model card suggests 0.86 for clean studio audio;
 * a laptop or phone mic in a room scores lower for the same person, so the bar is set for real mics.
 */
export const MATCH = 0.75;

export const voiceIdAvailable = () =>
  typeof window !== "undefined" && typeof Worker !== "undefined" && typeof AudioContext !== "undefined";

export type Voiceprint = Float32Array;

export function savedVoiceprint(): Voiceprint | null {
  if (typeof window === "undefined") return null;
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "null");
    return Array.isArray(v) && v.length ? Float32Array.from(v) : null;
  } catch {
    return null;
  }
}

function saveVoiceprint(v: Voiceprint) {
  localStorage.setItem(STORE, JSON.stringify(Array.from(v, (x) => +x.toFixed(6))));
}

export function forgetVoiceprint() {
  localStorage.removeItem(STORE);
}

// ---------- the model (one shared worker) ----------

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, { ok: (e: Float32Array) => void; fail: (err: Error) => void }>();
const progressListeners = new Set<(pct: number) => void>();
let ready = false;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./sv.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === "progress") progressListeners.forEach((f) => f(m.pct));
    else if (m.type === "ready") {
      ready = true;
      progressListeners.forEach((f) => f(100));
    } else if (m.type === "embedding") {
      waiting.get(m.id)?.ok(m.embedding);
      waiting.delete(m.id);
    } else if (m.type === "error") {
      if (m.id === -1) waiting.forEach((w) => w.fail(new Error(m.message)));
      else waiting.get(m.id)?.fail(new Error(m.message));
      if (m.id === -1) waiting.clear();
      else waiting.delete(m.id);
    }
  };
  return worker;
}

/** Start downloading the model (about 100 MB once, then cached by the browser). */
export function warmVoiceModel(onProgress?: (pct: number) => void) {
  if (onProgress) {
    progressListeners.add(onProgress);
    if (ready) onProgress(100);
  }
  getWorker().postMessage({ type: "load" });
  return () => {
    if (onProgress) progressListeners.delete(onProgress);
  };
}

function embed(audio: Float32Array): Promise<Float32Array> {
  const id = nextId++;
  return new Promise((ok, fail) => {
    waiting.set(id, { ok, fail });
    getWorker().postMessage({ type: "embed", id, audio }, [audio.buffer]);
  });
}

function normalize(v: Float32Array) {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}

export function similarity(a: Float32Array, b: Float32Array) {
  const x = normalize(a);
  const y = normalize(b);
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * y[i];
  return s;
}

// ---------- audio ----------

/** Turns a mic source into 16 kHz mono float chunks. */
function tapPcm(ctx: AudioContext, src: MediaStreamAudioSourceNode, onPcm: (pcm: Float32Array) => void) {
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
      out.push(s / (b - a));
      pos += ratio;
    }
    pos -= x.length;
    if (out.length) onPcm(Float32Array.from(out));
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

function concat(parts: Float32Array[]) {
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Keep only the parts with voice (drops silence), so the model hears speech, not the room. */
function voiced(audio: Float32Array) {
  const win = RATE / 50; // 20 ms
  const rms: number[] = [];
  for (let i = 0; i + win <= audio.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += audio[j] * audio[j];
    rms.push(Math.sqrt(s / win));
  }
  if (!rms.length) return new Float32Array(0);
  const sorted = [...rms].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.2)];
  const peak = sorted[Math.floor(sorted.length * 0.98)];
  const gate = Math.max(0.01, floor + (peak - floor) * 0.15);
  const keep: Float32Array[] = [];
  rms.forEach((r, k) => {
    if (r >= gate) keep.push(audio.subarray(k * win, (k + 1) * win));
  });
  return concat(keep);
}

/** Embedding of the speech in a clip (silence removed). Used by the enroller, verifier and tests. */
export async function embedSpeech(audio: Float32Array) {
  return normalize(await embed(voiced(audio)));
}

// ---------- enrollment ----------

export const ENROLL_PHRASES = 3;

/** Record three phrases, average their embeddings into your voiceprint. */
export class VoiceEnroller {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private untap: (() => void) | null = null;
  private recording: Float32Array[] = [];
  private on = false;
  private takes: Float32Array[] = [];

  /** Call from a tap. */
  async open() {
    this.ctx = new AudioContext();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (this.ctx.state === "suspended") await this.ctx.resume().catch(() => {});
    this.untap = tapPcm(this.ctx, this.ctx.createMediaStreamSource(this.stream), (pcm) => {
      if (this.on) this.recording.push(pcm);
    });
  }

  record() {
    this.recording = [];
    this.on = true;
  }

  /** Stop recording and learn from it. Returns how many good phrases are done. */
  async finish(): Promise<number> {
    this.on = false;
    const speech = voiced(concat(this.recording));
    if (speech.length < RATE * 1.2) throw new Error("I didn't hear enough. Read the whole phrase a little louder.");
    const e = normalize(await embed(speech));
    // A take that doesn't sound like the others (someone else, or noise) is asked again.
    if (this.takes.length && Math.max(...this.takes.map((t) => similarity(t, e))) < MATCH - 0.12) {
      throw new Error("That one sounded different from the others. Try it again in the same voice.");
    }
    this.takes.push(e);
    return this.takes.length;
  }

  save() {
    const n = this.takes[0].length;
    const mean = new Float32Array(n);
    for (const t of this.takes) for (let i = 0; i < n; i++) mean[i] += t[i] / this.takes.length;
    saveVoiceprint(normalize(mean));
  }

  async close() {
    this.on = false;
    this.untap?.();
    this.stream?.getTracks().forEach((t) => t.stop());
    await this.ctx?.close().catch(() => {});
  }
}

// ---------- checking commands ----------

/** Keeps the last few seconds of the mic and says how much the last thing said sounds like you. */
export class VoiceVerifier {
  private buf: Float32Array[] = [];
  private len = 0;
  private untap: (() => void) | null = null;
  private paused = false;

  constructor(private print: Voiceprint) {}

  /** While an agent is speaking: don't record (their voice would be checked as yours). */
  pause() {
    this.paused = true;
  }

  /** After an agent speaks: start fresh, so only what you say next is checked. */
  resume() {
    this.buf = [];
    this.len = 0;
    this.paused = false;
  }

  static start(ctx: AudioContext, src: MediaStreamAudioSourceNode, print: Voiceprint) {
    const v = new VoiceVerifier(print);
    warmVoiceModel();
    v.untap = tapPcm(ctx, src, (pcm) => {
      if (v.paused) return;
      v.buf.push(pcm);
      v.len += pcm.length;
      while (v.len > RATE * 10 && v.buf.length > 1) v.len -= v.buf.shift()!.length;
    });
    return v;
  }

  /** Similarity of the speech in the last few seconds to your voiceprint; null when there wasn't enough speech. */
  async check(seconds = 6): Promise<number | null> {
    const all = concat(this.buf);
    const speech = voiced(all.subarray(Math.max(0, all.length - RATE * seconds)));
    if (speech.length < RATE * 0.8) return null;
    try {
      return similarity(await embed(speech), this.print);
    } catch {
      return null;
    }
  }

  stop() {
    this.untap?.();
    this.buf = [];
  }
}
