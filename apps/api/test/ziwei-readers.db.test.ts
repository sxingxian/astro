import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, execution, freshIp, http, person, tcp } from "./helpers";
import { readerWithProfile } from "./paid-fixtures";

// Zi Wei Dou Shu Part D (spec 2026-12-09 §10): readers ask to read Zi Wei; the owner or an admin approves.
const clock = Date.parse("2026-12-10T04:00:00Z");
const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), now: () => clock });
const run = execution();
const put = async (path: string, body: unknown, cookie = "") =>
  app.request(path, { method: "PUT", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie }, body: JSON.stringify(body) }, env, run.ctx);
const get = (path: string, cookie = "") => app.request(path, { headers: { cookie } }, env);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (res: Response) => (await res.json()) as any;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
afterAll(closeAll);

describe("Reads Zi Wei on the Desk", () => {
  it("asks for approval when turned on, and drops the approval when turned off", async () => {
    const r = await readerWithProfile(person);
    await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
    expect((await json(await get("/api/desk", r.cookie))).profile).toMatchObject({ readsZiwei: false, ziweiApproved: false });
    expect((await put("/api/desk/ziwei", { on: true }, r.cookie)).status).toBe(200);
    expect((await json(await get("/api/desk", r.cookie))).profile).toMatchObject({ readsZiwei: true, ziweiApproved: false });
    await admin`update reader_profile set ziwei_approved_at = now(), ziwei_approved_by = ${r.uid} where user_id = ${r.uid}`;
    expect((await json(await get("/api/desk", r.cookie))).profile.ziweiApproved).toBe(true);
    // Turning it on again doesn't touch an approval; turning it off removes it.
    expect((await put("/api/desk/ziwei", { on: true }, r.cookie)).status).toBe(200);
    expect((await json(await get("/api/desk", r.cookie))).profile.ziweiApproved).toBe(true);
    expect((await put("/api/desk/ziwei", { on: false }, r.cookie)).status).toBe(200);
    expect((await json(await get("/api/desk", r.cookie))).profile).toMatchObject({ readsZiwei: false, ziweiApproved: false });
    const someone = await person();
    expect((await put("/api/desk/ziwei", { on: true }, someone.cookie)).status).toBe(404);
    expect((await put("/api/desk/ziwei", { on: "yes" }, r.cookie)).status).toBe(400);
  });
});
