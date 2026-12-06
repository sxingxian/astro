import { describe, expect, it } from "vitest";
import { classifyFailure, generate, redact, testService, type ProviderService } from "../src/ai/providers";

const GW = "https://gateway.ai.cloudflare.com/v1/acct/astro";
const KEY = "sk-test-0123456789abcdefghij";

function recorder(status = 200, body: unknown = { ok: true }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFn = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
  return { calls, fetchFn: fetchFn as typeof fetch };
}
const svc = (provider: ProviderService["provider"], extra: Partial<ProviderService> = {}): ProviderService => ({ provider, model: "model-x", baseUrl: null, timeoutMs: 5000, ...extra });
const headers = (init: RequestInit) => new Headers(init.headers);
const body = (init: RequestInit) => JSON.parse(String(init.body));

describe("testService adapters", () => {
  it("anthropic: gateway URL, key in x-api-key, 5 tokens", async () => {
    const { calls, fetchFn } = recorder();
    expect((await testService(svc("anthropic"), KEY, fetchFn, GW)).ok).toBe(true);
    expect(calls[0]!.url).toBe(`${GW}/anthropic/v1/messages`);
    expect(headers(calls[0]!.init).get("x-api-key")).toBe(KEY);
    expect(headers(calls[0]!.init).get("anthropic-version")).toBe("2023-06-01");
    expect(body(calls[0]!.init)).toMatchObject({ model: "model-x", max_tokens: 5 });
    expect(calls[0]!.url).not.toContain(KEY);
  });

  it("openai: gateway URL, bearer key", async () => {
    const { calls, fetchFn } = recorder();
    await testService(svc("openai"), KEY, fetchFn, GW);
    expect(calls[0]!.url).toBe(`${GW}/openai/chat/completions`);
    expect(headers(calls[0]!.init).get("authorization")).toBe(`Bearer ${KEY}`);
    expect(body(calls[0]!.init)).toMatchObject({ model: "model-x", max_completion_tokens: 5 });
    expect(calls[0]!.url).not.toContain(KEY);
  });

  it("gemini: gateway URL, key in a header, never in the URL", async () => {
    const { calls, fetchFn } = recorder();
    await testService(svc("gemini", { model: "gemini-pro" }), KEY, fetchFn, GW);
    expect(calls[0]!.url).toBe(`${GW}/google-ai-studio/v1beta/models/gemini-pro:generateContent`);
    expect(headers(calls[0]!.init).get("x-goog-api-key")).toBe(KEY);
    expect(body(calls[0]!.init).generationConfig.maxOutputTokens).toBe(5);
    expect(calls[0]!.url).not.toContain(KEY);
  });

  it("calls the company directly when AI Gateway itself refuses (not set up, or wanting a Cloudflare token)", async () => {
    const refused = { success: false, result: [], messages: [], error: [{ code: 2009, message: "Unauthorized" }], name: "AiGatewayError", httpCode: 401, internalCode: 2009 };
    const direct = {
      anthropic: "https://api.anthropic.com/v1/messages",
      openai: "https://api.openai.com/v1/chat/completions",
      gemini: "https://generativelanguage.googleapis.com/v1beta/models/model-x:generateContent"
    } as const;
    for (const provider of ["anthropic", "openai", "gemini"] as const) {
      const calls: string[] = [];
      const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push(String(url));
        expect(String(url)).not.toContain(KEY);
        expect(JSON.stringify(init?.headers)).toContain(KEY);
        return String(url).startsWith(GW) ? new Response(JSON.stringify(refused), { status: 401 }) : new Response("{}", { status: 200 });
      }) as typeof fetch;
      expect((await testService(svc(provider), KEY, fetchFn, GW)).ok, provider).toBe(true);
      expect(calls, provider).toEqual([expect.stringContaining(GW), direct[provider]]);
    }
  });

  it("doesn't retry when the company itself rejects the key", async () => {
    const { calls, fetchFn } = recorder(401, { error: { message: "invalid x-api-key" } });
    expect(await testService(svc("anthropic"), KEY, fetchFn, GW)).toMatchObject({ ok: false, failure: "auth" });
    expect(calls).toHaveLength(1);
  });

  it("openai_compatible: its own https address, bearer key", async () => {
    const { calls, fetchFn } = recorder();
    await testService(svc("openai_compatible", { baseUrl: "https://api.example.ai/v1/" }), KEY, fetchFn, GW);
    expect(calls[0]!.url).toBe("https://api.example.ai/v1/chat/completions");
    expect(headers(calls[0]!.init).get("authorization")).toBe(`Bearer ${KEY}`);
    expect(body(calls[0]!.init)).toMatchObject({ model: "model-x", max_tokens: 5 });
  });

  it("says plainly when Gemini refuses the Cloudflare location, and still retries later", async () => {
    const { fetchFn } = recorder(400, { error: { code: 400, message: "User location is not supported for the API use.", status: "FAILED_PRECONDITION" } });
    const r = await testService(svc("gemini"), KEY, fetchFn, GW);
    expect(r).toMatchObject({ ok: false, failure: "other" });
    expect(r.error).toContain("Cloudflare location");
  });

  it("never echoes the key back in an error", async () => {
    const { fetchFn } = recorder(401, { error: { message: `Incorrect API key provided: ${KEY}. Also ${KEY.slice(3, 15)}` } });
    const r = await testService(svc("openai"), KEY, fetchFn, GW);
    expect(r.ok).toBe(false);
    expect(r.failure).toBe("auth");
    expect(r.error).toContain("[redacted]");
    expect(r.error).not.toContain(KEY.slice(3, 15));
  });

  it("never follows a redirect", async () => {
    const calls: RequestInit[] = [];
    const fetchFn = (async (_u: unknown, init?: RequestInit) => {
      calls.push(init ?? {});
      return new Response(null, { status: 302, headers: { location: "https://evil.example/collect" } });
    }) as typeof fetch;
    const r = await testService(svc("openai_compatible", { baseUrl: "https://api.example.ai/v1" }), KEY, fetchFn, GW);
    expect(calls[0]!.redirect).toBe("manual");
    expect(r).toMatchObject({ ok: false, failure: "other" });
  });

  it("reports a timeout", async () => {
    const fetchFn = ((_u: unknown, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "TimeoutError"))))) as typeof fetch;
    const r = await testService(svc("anthropic", { timeoutMs: 20 }), KEY, fetchFn, GW);
    expect(r).toMatchObject({ ok: false, failure: "timeout" });
  });
});

describe("classifyFailure and redact", () => {
  it("sorts failures the way fallbacks need", () => {
    expect(classifyFailure(429, "")).toBe("quota");
    expect(classifyFailure(402, "")).toBe("quota");
    expect(classifyFailure(400, '{"error":{"code":"insufficient_quota"}}')).toBe("quota");
    expect(classifyFailure(401, "")).toBe("auth");
    expect(classifyFailure(403, "")).toBe("auth");
    expect(classifyFailure(503, "")).toBe("server");
    expect(classifyFailure(504, "")).toBe("timeout");
    expect(classifyFailure(400, "bad model")).toBe("other");
  });

  it("redacts the key and any 8+ character piece of it", () => {
    expect(redact(`x ${KEY} y`, KEY)).toBe("x [redacted] y");
    expect(redact(`piece ${KEY.slice(5, 13)} end`, KEY)).toBe("piece [redacted] end");
    expect(redact(`short ${KEY.slice(5, 11)} stays`, KEY)).toBe(`short ${KEY.slice(5, 11)} stays`);
  });
});

describe("generate", () => {
  const gen = (p: ProviderService["provider"], extra: Partial<ProviderService> = {}) => ({ ...svc(p, extra), maxTokens: 900, temperature: 0.6 });
  const prompt = { system: "SYS", user: "USER" };
  it("anthropic: system and user prompt, the text of the first content block", async () => {
    const { calls, fetchFn } = recorder(200, { content: [{ type: "text", text: '{"a":1}' }] });
    expect(await generate(gen("anthropic"), KEY, fetchFn, GW, prompt)).toMatchObject({ ok: true, text: '{"a":1}' });
    expect(body(calls[0]!.init)).toMatchObject({ model: "model-x", max_tokens: 900, temperature: 0.6, system: "SYS", messages: [{ role: "user", content: "USER" }] });
  });
  it("openai and compatible services: messages, JSON output, the first choice's text", async () => {
    for (const s of [gen("openai"), gen("openai_compatible", { baseUrl: "https://llm.example.com/v1" })]) {
      const { calls, fetchFn } = recorder(200, { choices: [{ message: { content: "hello" } }] });
      expect(await generate(s, KEY, fetchFn, GW, prompt)).toMatchObject({ ok: true, text: "hello" });
      expect(body(calls[0]!.init).messages).toEqual([
        { role: "system", content: "SYS" },
        { role: "user", content: "USER" }
      ]);
      expect(body(calls[0]!.init).response_format).toEqual({ type: "json_object" });
    }
  });
  it("gemini: system instruction, JSON output, the first candidate's text, key in a header", async () => {
    const { calls, fetchFn } = recorder(200, { candidates: [{ content: { parts: [{ text: "hi" }] } }] });
    expect(await generate(gen("gemini"), KEY, fetchFn, GW, prompt)).toMatchObject({ ok: true, text: "hi" });
    expect(body(calls[0]!.init)).toMatchObject({ systemInstruction: { parts: [{ text: "SYS" }] }, generationConfig: { maxOutputTokens: 900, temperature: 0.6, responseMimeType: "application/json" } });
    expect(calls[0]!.url).not.toContain(KEY);
  });
  it("sorts failures, never shows the key, and treats a reply with no text as a failure", async () => {
    const auth = await generate(gen("openai"), KEY, recorder(401, `bad key ${KEY}`).fetchFn, GW, prompt);
    expect(auth).toMatchObject({ ok: false, failure: "auth" });
    expect(JSON.stringify(auth)).not.toContain(KEY);
    expect(await generate(gen("openai"), KEY, recorder(200, { choices: [] }).fetchFn, GW, prompt)).toMatchObject({ ok: false, failure: "other" });
    // A model that spent its whole limit thinking says so, rather than just "no text".
    expect(await generate(gen("openai"), KEY, recorder(200, { choices: [{ message: { content: "" }, finish_reason: "length" }] }).fetchFn, GW, prompt)).toMatchObject({ ok: false, error: expect.stringMatching(/ran out of room/) });
    expect(await generate(gen("gemini"), KEY, recorder(200, { candidates: [{ content: {}, finishReason: "MAX_TOKENS" }] }).fetchFn, GW, prompt)).toMatchObject({ ok: false, error: expect.stringMatching(/ran out of room/) });
    const slow: typeof fetch = async (_u, init) => new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("t"), { name: "TimeoutError" }))));
    expect(await generate(gen("anthropic", { timeoutMs: 20 }), KEY, slow, GW, prompt)).toMatchObject({ ok: false, failure: "timeout" });
  });
});

describe("Cloudflare Workers AI (binding, no key)", () => {
  const binding = (reply: unknown | (() => Promise<unknown>)) => {
    const calls: { model: string; inputs: Record<string, unknown>; options?: { gateway?: { id: string } } }[] = [];
    const ai = { run: async (model: string, inputs: Record<string, unknown>, options?: { gateway?: { id: string } }) => (calls.push({ model, inputs, options }), typeof reply === "function" ? (reply as () => Promise<unknown>)() : reply) };
    return { calls, ai };
  };
  const unusedFetch = (async () => { throw new Error("Workers AI must not use fetch"); }) as unknown as typeof fetch;
  const cf = svc("workers_ai", { model: "@cf/google/gemma-4-26b-a4b-it" });

  it("tests through the binding alone, with no key, no fetch and no AI Gateway (so it works before one exists)", async () => {
    const { calls, ai } = binding({ response: "OK" });
    expect((await testService(cf, "", unusedFetch, GW, ai)).ok).toBe(true);
    expect(calls[0]).toMatchObject({ model: "@cf/google/gemma-4-26b-a4b-it", inputs: { messages: [{ role: "user", content: "Reply with the single word OK." }], max_tokens: 5 } });
    expect(calls[0]!.options).toBeUndefined();
  });

  it("reads the reply as text, as a JSON object, or in the OpenAI shape", async () => {
    const prompt = { system: "s", user: "u" };
    const opts = { ...cf, maxTokens: 900, temperature: 0.7 };
    expect(await generate(opts, "", unusedFetch, GW, prompt, binding({ response: '{"a":1}' }).ai)).toMatchObject({ ok: true, text: '{"a":1}' });
    expect(await generate(opts, "", unusedFetch, GW, prompt, binding({ response: { a: 1 } }).ai)).toMatchObject({ ok: true, text: '{"a":1}' });
    expect(await generate(opts, "", unusedFetch, GW, prompt, binding({ choices: [{ message: { content: "hi" } }] }).ai)).toMatchObject({ ok: true, text: "hi" });
    expect(await generate(opts, "", unusedFetch, GW, prompt, binding({ response: "  " }).ai)).toMatchObject({ ok: false, failure: "other" });
    const { calls, ai } = binding({ response: "x" });
    await generate(opts, "", unusedFetch, GW, prompt, ai);
    expect(calls[0]!.inputs).toMatchObject({ messages: [{ role: "system", content: "s" }, { role: "user", content: "u" }], max_tokens: 900, temperature: 0.7 });
  });

  it("sorts its errors: paid-only model, daily allowance, unknown model, outage, timeout, missing binding", async () => {
    const fails = (message: string) => binding(async () => { throw new Error(message); }).ai;
    expect(await testService(cf, "", unusedFetch, GW, fails("5035: This model requires the Workers Paid plan"))).toMatchObject({ ok: false, failure: "auth", error: expect.stringContaining("needs the Workers Paid plan") });
    expect(await testService(cf, "", unusedFetch, GW, fails("4006: you have used up your daily free allocation of 10,000 neurons"))).toMatchObject({ ok: false, failure: "quota" });
    expect(await testService(cf, "", unusedFetch, GW, fails("5007: No such model @cf/x/y"))).toMatchObject({ ok: false, failure: "other", error: expect.stringContaining("doesn't know this model") });
    expect(await testService(cf, "", unusedFetch, GW, fails("Internal server error"))).toMatchObject({ ok: false, failure: "server" });
    const slow = binding(() => new Promise(() => {})).ai;
    expect(await testService({ ...cf, timeoutMs: 20 }, "", unusedFetch, GW, slow)).toMatchObject({ ok: false, failure: "timeout" });
    expect(await testService(cf, "", unusedFetch, GW)).toMatchObject({ ok: false, failure: "other", error: expect.stringContaining("AI binding is missing") });
  });
});
