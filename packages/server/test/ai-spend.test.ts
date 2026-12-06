import { describe, expect, it } from "vitest";
import { costMicro, generate, usageOf, usd } from "../src";

describe("what an AI reply cost", () => {
  it("reads each provider's token counts", () => {
    expect(usageOf({ usage: { prompt_tokens: 1200, completion_tokens: 800 } })).toEqual({ in: 1200, out: 800 }); // OpenAI, Groq, Workers AI
    expect(usageOf({ usage: { input_tokens: 1000, output_tokens: 500 } })).toEqual({ in: 1000, out: 500 }); // Anthropic
    expect(usageOf({ usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 300, thoughtsTokenCount: 700 } })).toEqual({ in: 900, out: 1000 }); // Gemini: thinking is billed as output
    expect(usageOf({ response: "hi" })).toBeNull();
    expect(usageOf({ usage: { prompt_tokens: -5, completion_tokens: "x" } })).toEqual({ in: 0, out: 0 });
  });

  it("prices tokens per million, rounding up so the day's total never runs low", () => {
    const groq = { priceInMicro: 150_000, priceOutMicro: 600_000 }; // $0.15 / $0.60 per 1M tokens
    expect(costMicro(groq, { in: 2000, out: 1000 })).toBe(900); // $0.0009
    expect(costMicro(groq, { in: 1, out: 0 })).toBe(1);
    expect(costMicro({ priceInMicro: 0, priceOutMicro: 0 }, { in: 99_999, out: 99_999 })).toBe(0); // a free tier
    expect(usd(1_240_000)).toBe("$1.24");
  });

  it("counts a reply's tokens, estimating when the provider doesn't say, and counts a reply with no text too", async () => {
    const reply = (body: unknown) => (async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
    const s = { provider: "openai" as const, model: "m", baseUrl: null, timeoutMs: 5000, maxTokens: 100, temperature: 0.7 };
    const prompt = { system: "x".repeat(400), user: "y".repeat(400) };
    expect(await generate(s, "sk-test-12345678", reply({ choices: [{ message: { content: "OK" } }], usage: { prompt_tokens: 10, completion_tokens: 2 } }), "http://gw", prompt)).toMatchObject({ ok: true, usage: { in: 10, out: 2 } });
    expect(await generate(s, "sk-test-12345678", reply({ choices: [{ message: { content: "z".repeat(40) } }] }), "http://gw", prompt)).toMatchObject({ ok: true, usage: { in: 200, out: 10 } });
    expect(await generate(s, "sk-test-12345678", reply({ choices: [{ message: { content: "" }, finish_reason: "length" }], usage: { prompt_tokens: 50, completion_tokens: 100 } }), "http://gw", prompt)).toMatchObject({ ok: false, usage: { in: 50, out: 100 } });
  });
});
