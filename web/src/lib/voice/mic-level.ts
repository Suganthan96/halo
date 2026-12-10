// Live microphone level (0..1) for the halo ring and voice wave.
export class MicLevel {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private data: Uint8Array<ArrayBuffer> | null = null;
  /** The mic as an audio node, for Voice ID to listen alongside. */
  source: MediaStreamAudioSourceNode | null = null;
  get context() {
    return this.ctx;
  }

  async start() {
    // Create the AudioContext inside the tap (before any await) so Safari/iOS don't start it suspended.
    this.ctx = new AudioContext();
    this.stream = await navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      // Some headsets/drivers reject the processing constraints: fall back to the plain mic.
      .catch(() => navigator.mediaDevices.getUserMedia({ audio: true }));
    // resume() can stay pending until the next tap (autoplay policy): don't block on it.
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
      const ctx = this.ctx;
      const kick = () => void ctx.resume().catch(() => {});
      addEventListener("pointerdown", kick, { once: true });
    }
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.source.connect(this.analyser);
    this.data = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
  }

  /** Current level 0..1 */
  level() {
    if (!this.analyser || !this.data) return 0;
    this.analyser.getByteTimeDomainData(this.data);
    let peak = 0;
    for (const x of this.data) peak = Math.max(peak, Math.abs(x - 128));
    return Math.min(1, (peak / 128) * 2.5);
  }

  /** 32 frequency bands 0..1 for the voice wave */
  bands(n = 32) {
    if (!this.analyser) return new Array(n).fill(0);
    const f = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    this.analyser.getByteFrequencyData(f);
    const out: number[] = [];
    const step = Math.floor(f.length / n) || 1;
    for (let i = 0; i < n; i++) out.push(f[i * step] / 255);
    return out;
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
    this.stream = null;
    this.ctx = null;
    this.analyser = null;
    this.source = null;
  }
}
