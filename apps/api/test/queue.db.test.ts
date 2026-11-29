import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handleQueue } from "../src/index";
import { closeAll, dbUrl, env, http } from "./helpers";
import { fakeQueue, MASTER } from "./paid-fixtures";

function batch(body: unknown) {
  const seen: string[] = [];
  const message = { id: "m1", timestamp: new Date(), attempts: 1, body, ack: () => void seen.push("ack"), retry: () => void seen.push("retry") };
  return { seen, batch: { queue: "astro-readings", messages: [message], ackAll: () => undefined, retryAll: () => undefined } as unknown as MessageBatch<never> };
}
const q = fakeQueue();
const deps = { db: http, fetch, now: () => new Date(), masterKey: MASTER, gatewayUrl: "http://127.0.0.1:8799/gateway", send: q.binding.send, sendMany: async () => undefined, mail: async () => undefined, appUrl: env.APP_URL, stripeFor: () => ({ key: "rk_live_local" }), sendSweep: async () => undefined };

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
afterAll(closeAll);

describe("the readings queue", () => {
  it("acknowledges a message once its step has run (here: a reading that doesn't exist, so nothing to do)", async () => {
    const b = batch({ readingId: "00000000-0000-4000-8000-000000000000", step: "write", tries: 0 });
    await handleQueue(b.batch, deps);
    expect(b.seen).toEqual(["ack"]);
  });

  it("retries a step that fails, and every message while paid readings aren't set up", async () => {
    const bad = batch({ readingId: "not-a-uuid", step: "write", tries: 0 });
    await handleQueue(bad.batch, deps);
    expect(bad.seen).toEqual(["retry"]);
    const off = batch({ readingId: "00000000-0000-4000-8000-000000000000", step: "write", tries: 0 });
    await handleQueue(off.batch, null);
    expect(off.seen).toEqual(["retry"]);
  });
});
