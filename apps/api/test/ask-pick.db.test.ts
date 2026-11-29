import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { awaitingReading, fakeQueue, fakeStripe, paidEnv, seedPaidSetup, stripeSignature, steps } from "./paid-fixtures";

let queue = fakeQueue();
const app = () => createApp({ db: () => http, fetch: fakeStripe().fetch });
const post = (path: string, body: unknown, cookie: string) =>
  app().request(path, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie }, body: JSON.stringify(body) }, paidEnv(queue));

/** A reading paid for and ready to pick (through the real webhook). */
async function paidReading(uid: string, spread: "one" | "three" = "three") {
  const r = await awaitingReading(uid, { spread, amount: spread === "one" ? 400 : 700 });
  const payload = JSON.stringify({ id: `evt_${r.id}`, type: "checkout.session.completed", data: { object: { id: r.session, payment_status: "paid", amount_total: spread === "one" ? 400 : 700, currency: "sgd", payment_intent: "pi_x", metadata: { reading_id: r.id } } } });
  await app().request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, paidEnv(queue));
  return r.id;
}
const status = async (id: string) => (await admin<{ status: string; step: string | null; tries: number; picked_at: Date | null }[]>`select status, step, tries, picked_at from paid_reading where id = ${id}`)[0]!;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  queue = fakeQueue();
  await seedPaidSetup();
});
afterAll(closeAll);

describe("picking a paid reading's cards", () => {
  it("starts writing when the last card is picked, and sends exactly one message, even when the final pick is sent twice", async () => {
    const p = await person();
    const id = await paidReading(p.uid);
    const majors = await post(`/api/ask/${id}/pick`, { stage: "majors", positions: [1, 2, 3] }, p.cookie);
    expect(majors.status).toBe(200);
    expect(((await majors.json()) as { status: string }).status).toBe("picking");
    expect((await status(id)).status).toBe("picking");
    const last = { stage: "minors", positions: [4, 5, 6] };
    const [a, b] = await Promise.all([post(`/api/ask/${id}/pick`, last, p.cookie), post(`/api/ask/${id}/pick`, last, p.cookie)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await status(id)).toMatchObject({ status: "writing", step: "write", tries: 0 });
    expect((await status(id)).picked_at).not.toBeNull();
    expect(steps(queue.sent)).toEqual([{ readingId: id, step: "write", tries: 0 }]);
  });

  it("refuses picks on someone else's reading, and on a reading that isn't waiting for its cards", async () => {
    const p = await person();
    const other = await person();
    const id = await paidReading(p.uid, "one");
    expect((await post(`/api/ask/${id}/pick`, { stage: "single", positions: [3] }, other.cookie)).status).toBe(404);
    const waiting = await awaitingReading(p.uid);
    expect((await post(`/api/ask/${waiting.id}/pick`, { stage: "single", positions: [3] }, p.cookie)).status).toBe(409);
    expect((await post(`/api/ask/${id}/pick`, { stage: "single", positions: [3] }, p.cookie)).status).toBe(200);
    expect((await post(`/api/ask/${id}/pick`, { stage: "single", positions: [9] }, p.cookie)).status).toBe(409);
  });
});
