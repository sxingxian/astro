import type { schema } from "@astro/db";

export type Provider = (typeof schema.AI_PROVIDERS)[number];
export type Failure = "timeout" | "server" | "quota" | "auth" | "other";

/**
 * Cloudflare's Workers AI binding (env.AI on both Workers): only the call Astro makes. It needs no key and no
 * address; the Worker's own Cloudflare account pays, from its free daily allowance.
 */
export interface WorkersAi {
  run(model: string, inputs: Record<string, unknown>, options?: { gateway?: { id: string } }): Promise<unknown>;
}

export interface ProviderService {
  provider: Provider;
  model: string;
  /** Only for openai_compatible: its own https address. */
  baseUrl: string | null;
  timeoutMs: number;
}

const PROMPT = "Reply with the single word OK.";
const TEST: Ask = { user: PROMPT, maxTokens: 5 };

interface Ask {
  system?: string;
  user: string;
  maxTokens: number;
  temperature?: number;
  json?: boolean;
}

/** Each company's own address, used when AI Gateway refuses the call itself (not set up, or asking for a token). */
const DIRECT = { anthropic: "https://api.anthropic.com", openai: "https://api.openai.com/v1", gemini: "https://generativelanguage.googleapis.com" } as const;

/**
 * The request for one completion, through AI Gateway or, with `direct`, straight to the company. Keys always go in a
 * header, never in the address.
 */
function request(s: ProviderService, key: string, gatewayUrl: string, a: Ask, direct = false): { url: string; headers: Record<string, string>; body: unknown } {
  const gw = gatewayUrl.replace(/\/$/, "");
  const base = { anthropic: direct ? DIRECT.anthropic : `${gw}/anthropic`, openai: direct ? DIRECT.openai : `${gw}/openai`, gemini: direct ? DIRECT.gemini : `${gw}/google-ai-studio` };
  const json = { "content-type": "application/json" };
  const temp = a.temperature === undefined ? {} : { temperature: a.temperature };
  const chat = [...(a.system ? [{ role: "system", content: a.system }] : []), { role: "user", content: a.user }];
  switch (s.provider) {
    case "anthropic":
      return { url: `${base.anthropic}/v1/messages`, headers: { ...json, "x-api-key": key, "anthropic-version": "2023-06-01" }, body: { model: s.model, max_tokens: a.maxTokens, ...temp, ...(a.system ? { system: a.system } : {}), messages: [{ role: "user", content: a.user }] } };
    case "openai":
      return { url: `${base.openai}/chat/completions`, headers: { ...json, authorization: `Bearer ${key}` }, body: { model: s.model, max_completion_tokens: a.maxTokens, ...temp, messages: chat, ...(a.json ? { response_format: { type: "json_object" } } : {}) } };
    case "gemini":
      // AI Gateway's name for Google AI Studio.
      return {
        url: `${base.gemini}/v1beta/models/${encodeURIComponent(s.model)}:generateContent`,
        headers: { ...json, "x-goog-api-key": key },
        body: { ...(a.system ? { systemInstruction: { parts: [{ text: a.system }] } } : {}), contents: [{ parts: [{ text: a.user }] }], generationConfig: { maxOutputTokens: a.maxTokens, ...temp, ...(a.json ? { responseMimeType: "application/json" } : {}) } }
      };
    case "openai_compatible":
      return { url: `${(s.baseUrl ?? "").replace(/\/$/, "")}/chat/completions`, headers: { ...json, authorization: `Bearer ${key}` }, body: { model: s.model, max_tokens: a.maxTokens, ...temp, messages: chat, ...(a.json ? { response_format: { type: "json_object" } } : {}) } };
    case "workers_ai":
      throw new Error("Workers AI is called through its binding, not over the web");
    default:
      throw new Error(`unknown provider ${String(s.provider)}`);
  }
}

/** The reply's text, from each provider's own shape. */
function textOf(provider: Provider, body: unknown): string | null {
  const b = body as {
    content?: { type?: string; text?: string }[];
    choices?: { message?: { content?: string } }[];
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  if (provider === "workers_ai") {
    const w = body as { response?: unknown; choices?: { message?: { content?: string } }[] } | null;
    const r = w?.response ?? w?.choices?.[0]?.message?.content;
    const text = typeof r === "string" ? r : r && typeof r === "object" ? JSON.stringify(r) : null;
    return text && text.trim() ? text : null;
  }
  const t = provider === "anthropic" ? b.content?.find((c) => typeof c.text === "string")?.text : provider === "gemini" ? b.candidates?.[0]?.content?.parts?.[0]?.text : b.choices?.[0]?.message?.content;
  return typeof t === "string" && t.trim() ? t : null;
}

/** Tokens a reply used, as the provider bills them: in (the prompt) and out (the reply, thinking included). */
export type Usage = { in: number; out: number };

/** The usage each provider reports, or null when it reports none (some Workers AI models). */
export function usageOf(body: unknown): Usage | null {
  const b = body as { usage?: Record<string, unknown>; usageMetadata?: Record<string, unknown> } | null;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
  if (b?.usageMetadata) return { in: n(b.usageMetadata.promptTokenCount), out: n(b.usageMetadata.candidatesTokenCount) + n(b.usageMetadata.thoughtsTokenCount) };
  const u = b?.usage;
  if (u && (typeof (u.prompt_tokens ?? u.input_tokens) === "number" || typeof (u.completion_tokens ?? u.output_tokens) === "number")) return { in: n(u.prompt_tokens ?? u.input_tokens), out: n(u.completion_tokens ?? u.output_tokens) };
  return null;
}
/** About four characters to a token, for a provider that doesn't say. */
const estimate = (chars: number) => Math.ceil(chars / 4);

/** Sorts a failed call so the caller knows whether to fall back, cool down, or tell the owner the key is wrong. */
export function classifyFailure(status: number, body: string): Failure {
  if (status === 402 || status === 429 || /insufficient_quota|credit balance|quota/i.test(body)) return "quota";
  if (status === 401 || status === 403) return "auth";
  if (status === 408 || status === 504) return "timeout";
  if (status >= 500) return "server";
  return "other";
}

/** Removes the key, and any piece of it 8 characters or longer, from text that may echo it (error bodies). */
export function redact(text: string, key: string): string {
  if (!key) return text;
  let out = text.split(key).join("[redacted]");
  if (key.length < 8) return out;
  for (let i = 0; i + 8 <= key.length; i++) {
    for (let j = key.length; j >= i + 8; j--) {
      const piece = key.slice(i, j);
      if (out.includes(piece)) {
        out = out.split(piece).join("[redacted]");
        break;
      }
    }
  }
  return out;
}

/** One tiny request to check the address, model and key work. The error, if any, is short and never holds the key. */
export async function testService(s: ProviderService, key: string, fetchFn: typeof fetch, gatewayUrl: string, ai?: WorkersAi): Promise<{ ok: boolean; ms: number; error?: string; failure?: Failure; usage?: Usage }> {
  const r = await send(s, key, fetchFn, gatewayUrl, TEST, ai);
  return r.ok ? { ok: true, ms: r.ms, usage: usageOf(r.body) ?? { in: estimate(TEST.user.length + (TEST.system?.length ?? 0)), out: estimate(textOf(s.provider, r.body)?.length ?? 0) } } : { ok: false, ms: r.ms, failure: r.failure, error: r.error };
}

type Call = { ok: true; status: number; body: unknown } | { ok: false; failure: Failure; error: string };

/**
 * A Workers AI call through the Worker's own binding. It skips AI Gateway, so it works before any gateway is set up
 * (asking for one that doesn't exist fails with "2001: Please configure AI Gateway"); usage shows under Workers AI.
 * The binding takes no abort signal, so a timer stands in.
 */
async function sendWorkersAi(s: ProviderService, ai: WorkersAi | undefined, a: Ask): Promise<Call & { ms: number }> {
  if (!ai) return { ok: false, ms: 0, failure: "other", error: "Workers AI isn't connected to this Worker (the AI binding is missing)." };
  const messages = [...(a.system ? [{ role: "system", content: a.system }] : []), { role: "user", content: a.user }];
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { name: "TimeoutError" })), s.timeoutMs);
  });
  try {
    const run = ai.run(s.model, { messages, max_tokens: a.maxTokens, ...(a.temperature === undefined ? {} : { temperature: a.temperature }) });
    const body = await Promise.race([run, timeout]);
    return { ok: true, ms: Date.now() - started, status: 200, body };
  } catch (e) {
    const ms = Date.now() - started;
    if (e instanceof Error && e.name === "TimeoutError") return { ok: false, ms, failure: "timeout", error: `No answer within ${Math.round(s.timeoutMs / 1000)} s` };
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    return { ok: false, ms, ...workersAiFailure(message) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sorts a Workers AI error by its message (the binding gives no status). A model that needs Workers Paid (5035) is
 * "auth" so it rests for an hour like a bad key, with a plain note; the daily free allowance running out is "quota".
 */
export function workersAiFailure(message: string): { failure: Failure; error: string } {
  if (/5035|workers paid|upgrade/i.test(message)) return { failure: "auth", error: `This model needs the Workers Paid plan. Choose one that runs on the free plan. (${message})`.slice(0, 300) };
  if (/neuron|allocation|quota|rate limit|too many|429|4006|3036|3040|capacity/i.test(message)) return { failure: "quota", error: message };
  if (/no such model|not found|5007|invalid model/i.test(message)) return { failure: "other", error: `Cloudflare doesn't know this model. Copy its name from the model list, starting @cf/. (${message})`.slice(0, 300) };
  if (/5\d\d|internal|unavailable/i.test(message)) return { failure: "server", error: message };
  return { failure: "other", error: message };
}

/** Gemini refuses calls from places it doesn't serve, such as Cloudflare's Hong Kong data centre. */
const LOCATION_REFUSED = /User location is not supported/i;

/** AI Gateway's own refusal (no gateway by that name, or one that wants a Cloudflare token), not the company's answer. */
const GATEWAY_REFUSED = /"name"\s*:\s*"AiGatewayError"/;

/**
 * Sends one completion through AI Gateway. If the gateway itself refuses (it isn't set up yet, or it asks for a
 * Cloudflare token), sends it once more straight to the company, so the service still works without the gateway.
 */
async function send(s: ProviderService, key: string, fetchFn: typeof fetch, gatewayUrl: string, a: Ask, ai?: WorkersAi): Promise<Call & { ms: number }> {
  if (s.provider === "workers_ai") return sendWorkersAi(s, ai, a);
  const first = await sendOnce(s, key, fetchFn, request(s, key, gatewayUrl, a));
  if (first.ok || !("refused" in first) || s.provider === "openai_compatible") return first;
  const second = await sendOnce(s, key, fetchFn, request(s, key, gatewayUrl, a, true));
  return { ...second, ms: first.ms + second.ms };
}

async function sendOnce(s: ProviderService, key: string, fetchFn: typeof fetch, { url, headers, body }: ReturnType<typeof request>): Promise<Call & { ms: number; refused?: true }> {
  const started = Date.now();
  try {
    const res = await fetchFn(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(s.timeoutMs), redirect: "manual" });
    const ms = Date.now() - started;
    if (res.status >= 300 && res.status < 400) return { ok: false, ms, failure: "other", error: `${res.status} The service redirected elsewhere. Check the address.` };
    if (res.ok) return { ok: true, ms, status: res.status, body: await res.json().catch(() => null) };
    const text = (await res.text().catch(() => "")).slice(0, 2000);
    const said = LOCATION_REFUSED.test(text) ? `${res.status} Google refused the request because of the Cloudflare location it came from (not your key). The next try usually works.` : `${res.status} ${text}`;
    return { ok: false, ms, failure: classifyFailure(res.status, text), error: redact(said, key).slice(0, 300), ...(GATEWAY_REFUSED.test(text) ? { refused: true as const } : {}) };
  } catch (e) {
    const ms = Date.now() - started;
    const name = e instanceof Error ? e.name : "";
    if (name === "TimeoutError" || name === "AbortError") return { ok: false, ms, failure: "timeout", error: `No answer within ${Math.round(s.timeoutMs / 1000)} s` };
    return { ok: false, ms, failure: "other", error: redact(e instanceof Error ? e.message : "Request failed", key).slice(0, 300) };
  }
}

/** One completion for a paid reading, asking for JSON where the provider supports it. Errors never hold the key. */
export async function generate(
  s: ProviderService & { maxTokens: number; temperature: number },
  key: string,
  fetchFn: typeof fetch,
  gatewayUrl: string,
  prompt: { system: string; user: string },
  ai?: WorkersAi
): Promise<{ ok: true; text: string; usage: Usage } | { ok: false; failure: Failure; error: string; usage?: Usage }> {
  const r = await send(s, key, fetchFn, gatewayUrl, { ...prompt, maxTokens: s.maxTokens, temperature: s.temperature, json: true }, ai);
  if (!r.ok) return { ok: false, failure: r.failure, error: r.error };
  const text = textOf(s.provider, r.body);
  // Billed whether or not the reply is usable, so it's counted either way.
  const usage = usageOf(r.body) ?? { in: estimate(prompt.system.length + prompt.user.length), out: estimate(text?.length ?? 0) };
  if (text !== null) return { ok: true, text, usage };
  // Models that think first can spend the whole limit thinking and send nothing back.
  const b = r.body as { choices?: { finish_reason?: string }[]; candidates?: { finishReason?: string }[]; stop_reason?: string } | null;
  const end = b?.choices?.[0]?.finish_reason ?? b?.candidates?.[0]?.finishReason ?? b?.stop_reason;
  return { ok: false, failure: "other", usage, error: /length|max_tokens/i.test(end ?? "") ? "The reply ran out of room before any text (the model spent it thinking)." : `The reply had no text${end ? ` (${end})` : ""}` };
}
