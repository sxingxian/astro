import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { nudgeSweep } from "@astro/app-core/paid/sweep";
import { handleQueue } from "../src/index";
import { admin, closeAll, dbUrl, env, http, person } from "./helpers";
import { awaitingReading, MASTER } from "./paid-fixtures";

// The sweep runs without a cron trigger (Workers Free allows 5 per account, all in use): each sweep queues the next,
// 5 minutes later; a one-row lease keeps it to one chain; app activity restarts a chain that stopped.

const later: { delaySeconds: number }[] = [];
const sendSweep = async (delaySeconds: number) => void later.push({ delaySeconds });
const deps = { db: http, fetch, now: () => new Date(), masterKey: MASTER, gatewayUrl: "http://127.0.0.1:8799/gateway", send: async () => undefined, sendMany: async () => undefined, mail: async () => undefined, appUrl: env.APP_URL, stripeFor: () => ({ key: "rk_live_local" }), sendSweep };

function sweepBatch() {
  const seen: string[] = [];
  const message = { id: "s1", timestamp: new Date(), attempts: 1, body: { kind: "sweep" }, ack: () => void seen.push("ack"), retry: () => void seen.push("retry") };
  return { seen, batch: { queue: "astro-readings", messages: [message], ackAll: () => undefined, retryAll: () => undefined } as unknown as MessageBatch<never> };
}

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  later.length = 0;
  await admin`update sweep_lease set next_at = to_timestamp(0)`;
});
afterAll(closeAll);

describe("the sweep without a cron trigger", () => {
  it("a sweep message runs the sweep and queues the next one 5 minutes later", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid);
    await admin`update paid_reading set created_at = now() - interval '2 hours' where id = ${r.id}`;
    const b = sweepBatch();
    await handleQueue(b.batch, deps);
    expect(b.seen).toEqual(["ack"]);
    expect(later).toEqual([{ delaySeconds: 300 }]);
    expect((await admin<{ status: string }[]>`select status from paid_reading where id = ${r.id}`)[0]?.status).toBe("expired");
  });

  it("keeps to one chain: a second sweep message inside the 5 minutes is dropped", async () => {
    await handleQueue(sweepBatch().batch, deps);
    const again = sweepBatch();
    await handleQueue(again.batch, deps);
    expect(again.seen).toEqual(["ack"]);
    expect(later).toHaveLength(1);
  });

  it("app activity restarts a chain that has stopped, and leaves a running one alone", async () => {
    await nudgeSweep(http, sendSweep, new Date());
    expect(later).toEqual([{ delaySeconds: 0 }]);
    later.length = 0;
    await handleQueue(sweepBatch().batch, deps);
    later.length = 0;
    await nudgeSweep(http, sendSweep, new Date());
    expect(later).toEqual([]);
  });

  it("starting a checkout nudges the sweep", async () => {
    const { createApp } = await import("../src/index");
    const { fakeQueue, fakeStripe, paidEnv, seedPaidSetup } = await import("./paid-fixtures");
    const { freshIp } = await import("./helpers");
    await seedPaidSetup();
    const q = fakeQueue();
    const p = await person();
    const res = await createApp({ db: () => http, fetch: fakeStripe().fetch, now: () => Date.now() }).request(
      "/api/ask",
      { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", cookie: p.cookie }, body: JSON.stringify({ question: "What should I focus on?", spread: "one" }) },
      paidEnv(q)
    );
    expect(res.status).toBe(200);
    expect(q.sent).toContainEqual({ kind: "sweep" });
  });
});
