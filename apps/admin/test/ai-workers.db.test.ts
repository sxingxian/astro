import { createDb, eq, schema } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addService, replaceKey, runTest } from "@/lib/ai";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const db = createDb(url);
const MASTER = "0".repeat(64);
const actor = crypto.randomUUID();
const input = { provider: "workers_ai" as const, name: "Workers AI", company: "Google", model: "@cf/google/gemma-4-26b-a4b-it", enabled: true };
const noFetch = (async () => { throw new Error("Workers AI must not use fetch"); }) as unknown as typeof fetch;

beforeAll(async () => {
  await resetAndMigrate(url);
  await db.insert(schema.user).values({ id: actor, email: "o@example.com", name: "O", emailVerified: true });
});
afterAll(async () => {
  await db.$client.end();
});

describe("Cloudflare Workers AI services", () => {
  it("are added with no key and no address, and refuse one", async () => {
    const { id, last4 } = await addService(db, actor, input, null, MASTER);
    expect(last4).toBeNull();
    const [row] = await db.select().from(schema.aiService).where(eq(schema.aiService.id, id));
    expect(row).toMatchObject({ provider: "workers_ai", keyCiphertext: null, keyLast4: null, baseUrl: null });
    await expect(addService(db, actor, input, "sk-should-not-be-here", MASTER)).rejects.toMatchObject({ status: 400 });
    await expect(replaceKey(db, actor, id, "sk-should-not-be-here", MASTER)).rejects.toMatchObject({ status: 400 });
  });

  it("are tested through the binding and the result is recorded", async () => {
    const { id } = await addService(db, actor, input, null, MASTER);
    const ok = { run: async () => ({ response: "OK" }) };
    expect(await runTest(db, id, { masterHex: MASTER, gatewayUrl: "https://gateway.ai.cloudflare.com/v1/acct/astro", fetchFn: noFetch, ai: ok })).toMatchObject({ ok: true });
    const paidOnly = { run: async () => { throw new Error("5035: requires Workers Paid"); } };
    expect(await runTest(db, id, { masterHex: MASTER, gatewayUrl: "https://gateway.ai.cloudflare.com/v1/acct/astro", fetchFn: noFetch, ai: paidOnly })).toMatchObject({ ok: false, failure: "auth" });
    const [row] = await db.select().from(schema.aiService).where(eq(schema.aiService.id, id));
    expect(row).toMatchObject({ lastTestOk: false, lastError: expect.stringContaining("Workers Paid") });
  });

  it("other types still need a key", async () => {
    await expect(addService(db, actor, { ...input, provider: "openai", model: "gpt-x" }, null, MASTER)).rejects.toMatchObject({ status: 400 });
  });
});
