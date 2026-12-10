// Voice ID worker: turns a few seconds of 16 kHz audio into a speaker embedding (x-vector)
// with Microsoft's WavLM speaker-verification model, running on the device.
import { AutoProcessor, WavLMForXVector, env } from "@huggingface/transformers";

const MODEL = "Xenova/wavlm-base-plus-sv";
env.allowLocalModels = false;

type Loaded = { processor: Awaited<ReturnType<typeof AutoProcessor.from_pretrained>>; model: WavLMForXVector };
let loading: Promise<Loaded> | null = null;

function load() {
  loading ??= (async () => {
    const progress = (p: { status?: string; progress?: number; file?: string }) => {
      if (p.status === "progress" && p.file?.endsWith(".onnx")) postMessage({ type: "progress", pct: p.progress ?? 0 });
    };
    const [processor, model] = await Promise.all([
      AutoProcessor.from_pretrained(MODEL),
      WavLMForXVector.from_pretrained(MODEL, { dtype: "q8", progress_callback: progress }) as Promise<WavLMForXVector>,
    ]);
    postMessage({ type: "ready" });
    return { processor, model };
  })();
  loading.catch(() => (loading = null));
  return loading;
}

self.onmessage = async (e: MessageEvent<{ type: "load" } | { type: "embed"; id: number; audio: Float32Array }>) => {
  const m = e.data;
  try {
    const { processor, model } = await load();
    if (m.type !== "embed") return;
    const inputs = await processor(m.audio);
    const out = (await model(inputs)) as { embeddings: { data: Float32Array } };
    postMessage({ type: "embedding", id: m.id, embedding: Float32Array.from(out.embeddings.data) });
  } catch (err) {
    postMessage({ type: "error", id: m.type === "embed" ? m.id : -1, message: err instanceof Error ? err.message : String(err) });
  }
};
