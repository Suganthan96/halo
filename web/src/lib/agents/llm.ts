// OpenAI-compatible chat call used by both agents: Calliope → Groq, Selene → OpenRouter.

type Msg = { role: "system" | "user" | "assistant"; content: string };

const PROVIDERS = {
  calliope: {
    url: "https://api.groq.com/openai/v1/chat/completions",
    key: () => process.env.GROQ_API_KEY,
    // Groq's free tier caps tokens per model per day: if one model is out, the next one answers.
    models: () =>
      (process.env.CALLIOPE_MODELS || process.env.CALLIOPE_MODEL || "openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b")
        .split(",")
        .map((s) => s.trim()),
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

/** Groq keys in order: each Groq account has its own daily limits, so a second key doubles the allowance. */
const groqKeys = () => [process.env.GROQ_API_KEY, process.env.GROQ_API_KEY_2].filter((k): k is string => Boolean(k));

export function agentsConfigured() {
  return Boolean(process.env.GROQ_API_KEY && process.env.OPENROUTER_API_KEY);
}

export type Source = { title: string; url: string };

/** A search engine's own page or a bare homepage isn't a source. */
const usefulSource = (url: string) => {
  try {
    const u = new URL(url);
    return !/(^|\.)(exa\.ai|google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com)$/i.test(u.hostname) && u.pathname.length > 1;
  } catch {
    return false;
  }
};

/**
 * Selene's web research: OpenRouter's web plugin searches, the model answers, and the pages it used come back as
 * url_citation annotations. Returns plain text (markdown links stripped) and the deduplicated sources.
 */
export async function researchWeb(messages: Msg[]): Promise<{ text: string; sources: Source[]; model: string }> {
  // Groq's free tier limits tokens per model per day: try the small model, then the large one, then OpenRouter.
  const models = (process.env.RESEARCH_MODELS || "openai/gpt-oss-20b").split(",").map((m) => m.trim());
  for (const k of groqKeys()) for (const m of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await researchGroq(messages, m, k);
      } catch (e) {
        const msg = (e as Error).message;
        console.error("research groq", m, msg.slice(0, 160));
        // Per-minute limit: wait the few seconds Groq asks for, once. A daily limit moves on to the next model.
        const wait = /per minute/i.test(msg) ? Number(msg.match(/try again in ([\d.]+)s/i)?.[1]) : NaN;
        if (attempt === 0 && wait > 0 && wait <= 20) await new Promise((r) => setTimeout(r, wait * 1000 + 300));
        else break;
      }
    }
  }
  return researchOpenRouter(messages);
}

/** Groq's built-in browser_search on gpt-oss: free tier, and executed_tools lists the pages searched and opened. */
async function researchGroq(messages: Msg[], model: string, key: string, timeoutMs = 45_000): Promise<{ text: string; sources: Source[]; model: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(PROVIDERS.calliope.url, {
      method: "POST",
      signal: ctrl.signal,
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model, messages, temperature: 0.3, tools: [{ type: "browser_search" }] }),
    });
    const json = (await res.json()) as {
      model?: string;
      choices?: { message?: { content?: string; executed_tools?: { type?: string; search_results?: { results?: { title?: string; url?: string }[] } }[] } }[];
      error?: { message?: string };
    };
    const msg = json.choices?.[0]?.message;
    if (!res.ok || !msg?.content) throw new Error(json.error?.message ?? String(res.status));
    const titles = new Map<string, string>();
    const opened: string[] = [];
    const found: string[] = [];
    for (const t of msg.executed_tools ?? []) {
      for (const r of t.search_results?.results ?? []) {
        if (!r.url || !/^https?:\/\//.test(r.url)) continue;
        if (t.type === "browser_search") {
          if (r.title) titles.set(r.url, r.title);
          found.push(r.url);
        } else opened.push(r.url); // pages it actually read
      }
    }
    const seen = new Set<string>();
    const sources: Source[] = [];
    for (const url of [...opened, ...found]) {
      if (seen.has(url) || sources.length >= 5 || !usefulSource(url)) continue;
      seen.add(url);
      sources.push({ url, title: (titles.get(url) || new URL(url).hostname).slice(0, 140) });
    }
    if (!sources.length) throw new Error("no sources");
    return { text: clean(msg.content), sources, model: `${json.model ?? model} + web` };
  } finally {
    clearTimeout(timer);
  }
}

function clean(t: string) {
  return t
    .replace(/【[^】]*】/g, "") // gpt-oss citation markers: shown as the source list instead
    .replace(/\[([^\]]*)\]\((https?:[^)]+)\)/g, "")
    .replace(/[*_#`]/g, "")
    .replace(/\s+([.,;:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

async function researchOpenRouter(messages: Msg[], timeoutMs = 35_000): Promise<{ text: string; sources: Source[]; model: string }> {
  const key = PROVIDERS.selene.key();
  if (!key) throw new Error("selene API key missing");
  const models = PROVIDERS.selene.models();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(PROVIDERS.selene.url, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        "HTTP-Referer": "https://github.com/Suganthan96/halo",
        "X-Title": "HALO",
      },
      body: JSON.stringify({ model: models[0], models, messages, temperature: 0.3, plugins: [{ id: "web", max_results: 5 }] }),
    });
    const json = (await res.json()) as {
      model?: string;
      choices?: { message?: { content?: string; annotations?: { type?: string; url_citation?: { url?: string; title?: string } }[] } }[];
      error?: { message?: string };
    };
    const msg = json.choices?.[0]?.message;
    if (!res.ok || !msg?.content) throw new Error(`selene research: ${json.error?.message ?? res.status}`);
    const seen = new Set<string>();
    const sources: Source[] = [];
    for (const a of msg.annotations ?? []) {
      const url = a.url_citation?.url;
      if (!url || !/^https?:\/\//.test(url) || seen.has(url) || !usefulSource(url)) continue;
      seen.add(url);
      sources.push({ url, title: (a.url_citation?.title || new URL(url).hostname).slice(0, 140) });
    }
    const text = msg.content
      .replace(/\[([^\]]*)\]\((https?:[^)]+)\)/g, "") // inline citation links: shown as the source list instead
      .replace(/[*_#`]/g, "")
      .replace(/\s+([.,;:])/g, "$1")
      .replace(/\s{2,}/g, " ")
      .trim();
    return { text, sources: sources.slice(0, 5), model: json.model ?? models[0] };
  } finally {
    clearTimeout(timer);
  }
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
  let useKey = key;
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
    return await Promise.race([deadline, agent === "selene" ? call() : callInTurn()]);
  } finally {
    clearTimeout(t);
  }

  /** Groq: one model at a time; a rate-limited, missing or garbled answer moves on to the next model. */
  async function callInTurn(): Promise<{ data: T; model: string }> {
    let last: unknown;
    for (const [ki, k] of groqKeys().entries()) {
      for (const m of models) {
        body.model = m;
        useKey = k;
        try {
          return await call();
        } catch (e) {
          last = e;
          if (ctrl.signal.aborted) throw e;
          console.error(`${agent} key${ki + 1} ${m}:`, (e as Error).message.slice(0, 140));
        }
      }
    }
    throw last;
  }

  async function call(): Promise<{ data: T; model: string }> {
    const res = await fetch(p.url, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        authorization: `Bearer ${useKey}`,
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
    const raw = json.choices[0].message.content
      .replace(/<think>[\s\S]*?<\/think>/g, "") // qwen's reasoning, if it shows it
      .trim()
      .replace(/^```(?:json)?\s*|\s*```$/g, "");
    return { data: JSON.parse(raw) as T, model: json.model ?? String(body.model) };
  }
}
