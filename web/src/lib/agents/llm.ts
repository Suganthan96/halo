// OpenAI-compatible chat call used by both agents: Calliope → Groq, Selene → OpenRouter.

type Msg = { role: "system" | "user" | "assistant"; content: string };

const PROVIDERS = {
  calliope: {
    url: "https://api.groq.com/openai/v1/chat/completions",
    key: () => process.env.GROQ_API_KEY,
    models: () => [process.env.CALLIOPE_MODEL || "openai/gpt-oss-120b"],
  },
  selene: {
    url: "https://openrouter.ai/api/v1/chat/completions",
    key: () => process.env.OPENROUTER_API_KEY,
    models: () =>
      (process.env.SELENE_MODELS || "meta/muse-ember-1.1:free,nvidia/nemotron-3.5-super-vl:free,google/gemma-4-31b-it:free")
        .split(",")
        .map((s) => s.trim()),
  },
} as const;

export type AgentProvider = keyof typeof PROVIDERS;

export function agentsConfigured() {
  return Boolean(process.env.GROQ_API_KEY && process.env.OPENROUTER_API_KEY);
}

/** Returns parsed JSON from the model, or throws. */
export async function chatJson<T>(agent: AgentProvider, messages: Msg[], timeoutMs = 20_000): Promise<{ data: T; model: string }> {
  const p = PROVIDERS[agent];
  const key = p.key();
  if (!key) throw new Error(`${agent} API key missing`);
  const models = p.models();
  const body: Record<string, unknown> = {
    messages,
    response_format: { type: "json_object" },
    temperature: 0.4,
  };
  if (agent === "selene") {
    body.models = models; // OpenRouter falls back through the list
    body.model = models[0];
  } else {
    body.model = models[0];
  }
  const ctrl = new AbortController();
  let t: ReturnType<typeof setTimeout> | undefined;
  // Hard deadline: aborting alone doesn't always end a response OpenRouter is holding open, so race a timer too.
  const deadline = new Promise<never>((_, reject) => {
    t = setTimeout(() => {
      ctrl.abort();
      reject(new Error(`${agent}: no answer in ${timeoutMs / 1000}s`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([deadline, call()]);
  } finally {
    clearTimeout(t);
  }

  async function call(): Promise<{ data: T; model: string }> {
    const res = await fetch(p.url, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        ...(agent === "selene" ? { "HTTP-Referer": "https://github.com/Suganthan96/halo", "X-Title": "HALO" } : {}),
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as {
      model?: string;
      choices?: { message?: { content?: string } }[];
      error?: { message?: string };
    };
    if (!res.ok || !json.choices?.[0]?.message?.content) {
      throw new Error(`${agent}: ${json.error?.message ?? res.status}`);
    }
    const raw = json.choices[0].message.content.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
    return { data: JSON.parse(raw) as T, model: json.model ?? models[0] };
  }
}
