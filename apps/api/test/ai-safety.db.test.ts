import { aiReady, badRefunds, coolDown, retestPaused } from "@astro/app-core/paid/services";
import { performRefund } from "@astro/app-core/paid/refund";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { admin, closeAll, dbUrl, http, person } from "./helpers";
import { awaitingReading, MASTER, seedPaidSetup } from "./paid-fixtures";

// One reply every provider's parser reads as "OK", and one that fails, for the sweep's retests.
const reply = (status: number) => async () =>
  new Response(JSON.stringify({ content: [{ type: "text", text: "OK" }], choices: [{ message: { content: "OK" } }], candidates: [{ content: { parts: [{ text: "OK" }] } }] }), { status, headers: { "content-type": "application/json" } });
const deps = (status = 200) => ({ db: http, fetch: reply(status) as unknown as typeof fetch, masterKey: MASTER, gatewayUrl: "http://127.0.0.1:8799/gateway" });
const mails: { to: string; subject: string }[] = [];

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
afterAll(closeAll);
beforeEach(async () => {
  mails.length = 0;
  await admin`delete from paid_reading`;
});

/** An AI reading paid now and refunded for `reason`, Stripe refund not yet asked for. */
async function refunded(reason: string) {
  const p = await person();
  const r = await awaitingReading(p.uid);
  await admin`update paid_reading set status = 'refunding', refund_reason = ${reason}, paid_at = now(), payment_intent = ${`pi_${r.id}`} where id = ${r.id}`;
  return r.id;
}

describe("AI sales stop before a reading would fail", () => {
  it("a service that fails in a reading is rested until it passes a test, and the sweep's retest brings it back", async () => {
    const [a] = await seedPaidSetup();
    const now = new Date();
    expect(await aiReady(http, now)).toBe(true);
    // An unusable reply rests nothing by time, but with three companies one failed service stops sales.
    await coolDown(http, a!, { failure: "unusable", error: "bad shape" }, now);
    expect(await aiReady(http, new Date(now.getTime() + 60 * 60_000))).toBe(false);
    // A failing retest keeps it out; a passing one 15 minutes later brings sales back.
    expect(await retestPaused(deps(503), new Date(now.getTime() + 1000))).toBe(1);
    expect(await aiReady(http, new Date(now.getTime() + 2000))).toBe(false);
    expect(await retestPaused(deps(), new Date(now.getTime() + 5 * 60_000))).toBe(0); // not again within 15 minutes
    expect(await retestPaused(deps(), new Date(now.getTime() + 16 * 60_000))).toBe(1);
    expect(await aiReady(http, new Date(now.getTime() + 17 * 60_000))).toBe(true);
  });

  it("two AI refunds in 6 hours stop AI sales, email the owner once, and a full set of passing tests resumes them", async () => {
    await seedPaidSetup();
    const owner = await person();
    await admin`insert into staff_role (user_id, role) values (${owner.uid}, 'owner') on conflict do nothing`;
    const refundDeps = { db: http, stripeFor: () => ({ key: "rk_live_local", fetch: (async () => new Response(JSON.stringify({ id: `re_${Math.random()}`, status: "pending" }), { status: 200 })) as unknown as typeof fetch }), mail: async (m: { to: string; subject: string }) => void mails.push({ to: m.to, subject: m.subject }), appUrl: "http://127.0.0.1:8792", now: () => new Date() };

    await performRefund(refundDeps, await refunded("no_service"));
    expect(await aiReady(http, new Date())).toBe(true);
    // A refund the AI didn't cause (a hand refund) doesn't count.
    await performRefund(refundDeps, await refunded("manual"));
    expect(await badRefunds(http, new Date())).toBe(1);

    await performRefund(refundDeps, await refunded("checks_failed"));
    expect(await aiReady(http, new Date())).toBe(false);
    const ownerMail = mails.filter((m) => m.subject === "Astro: AI readings are paused");
    expect(ownerMail).toHaveLength(1);
    await performRefund(refundDeps, await refunded("stuck"));
    expect(mails.filter((m) => m.subject === "Astro: AI readings are paused")).toHaveLength(1); // once, not again

    // While stopped, the sweep retests every service in a role (3 a run); all passing resumes sales.
    const later = new Date(Date.now() + 1000);
    expect(await retestPaused(deps(), later)).toBe(3);
    expect(await aiReady(http, new Date(later.getTime() + 1000))).toBe(true);
  });
});
