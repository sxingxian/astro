import { challengeView } from "@astro/app-core/paid/challenge";
import { aiReady, alertCap, call, serviceRow } from "@astro/app-core/paid/services";
import { resetAndMigrate } from "@astro/db/testing";
import { spendDay } from "@astro/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, freshIp, http, person } from "./helpers";
import { fakeQueue, MASTER, paidEnv, seedPaidSetup } from "./paid-fixtures";

const today = () => spendDay(new Date());
const spent = async () => Number((await admin<{ micro_usd: string }[]>`select micro_usd from ai_spend where day = ${today()}`)[0]?.micro_usd ?? 0);
const setCap = (usd: number) => admin`insert into app_setting (key, value) values ('ai_daily_cap_usd', ${usd}::text::jsonb) on conflict (key) do update set value = excluded.value`;
// A reply that used 2,000 tokens in and 1,000 out.
const reply = (async () => new Response(JSON.stringify({ content: [{ type: "text", text: "OK" }], usage: { input_tokens: 2000, output_tokens: 1000 } }), { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
const mails: { to: string; subject: string }[] = [];

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
afterAll(closeAll);
beforeEach(async () => {
  mails.length = 0;
  await admin`delete from ai_spend`;
  await setCap(20);
});

describe("the daily AI spending cap", () => {
  it("adds each call's cost from its tokens and the service's prices; free services add nothing", async () => {
    const [a] = await seedPaidSetup();
    const deps = { db: http, fetch: reply, masterKey: MASTER, gatewayUrl: "http://127.0.0.1:8799/gateway" };
    await call(deps, (await serviceRow(http, a!))!, { system: "s", user: "u" });
    expect(await spent()).toBe(0); // the seeded services are priced at 0

    await admin`update ai_service set price_in_micro = 3000000, price_out_micro = 15000000 where id = ${a!}`; // $3 / $15 per 1M
    await call(deps, (await serviceRow(http, a!))!, { system: "s", user: "u" });
    await call(deps, (await serviceRow(http, a!))!, { system: "s", user: "u" });
    expect(await spent()).toBe(2 * (6000 + 15000)); // 2 × $0.021
  });

  it("at the cap, AI readings and paid challenges stop selling; the owner is emailed once; raising the cap reopens them", async () => {
    await seedPaidSetup();
    const owner = await person();
    await admin`insert into staff_role (user_id, role) values (${owner.uid}, 'owner') on conflict do nothing`;
    const now = new Date();
    expect(await aiReady(http, now)).toBe(true);

    await admin`insert into ai_spend (day, micro_usd) values (${today()}, 20000000)`; // $20.00 of $20.00
    expect(await aiReady(http, now)).toBe(false);
    expect(await challengeView(http, { id: crypto.randomUUID(), kind: "ai", status: "ready", userId: owner.uid } as never, now)).toMatchObject({ offer: "paused" });

    // Staff see why; customers just see "paused".
    const env = paidEnv(fakeQueue());
    const options = await (await createApp({ db: () => http }).request("/api/ask/options", { headers: { "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", cookie: owner.cookie } }, env)).json();
    expect(options).toMatchObject({ state: "paused", checks: expect.arrayContaining([{ id: "cap", ok: false, spent: 20000000, cap: 20000000 }]) });

    const mail = async (m: { to: string; subject: string }) => void mails.push({ to: m.to, subject: m.subject });
    expect(await alertCap({ db: http, mail }, now)).toBe(true);
    expect(await alertCap({ db: http, mail }, now)).toBe(false); // once a day
    expect(mails.map((m) => m.subject)).toEqual(["Astro: today's AI spending cap is reached"]);

    await setCap(25);
    expect(await aiReady(http, now)).toBe(true);
  });

  it("a new UTC day starts from nothing", async () => {
    await seedPaidSetup();
    await admin`insert into ai_spend (day, micro_usd) values (${today()}, 99000000)`;
    expect(await aiReady(http, new Date())).toBe(false);
    expect(await aiReady(http, new Date(Date.now() + 24 * 60 * 60_000))).toBe(true);
  });
});
