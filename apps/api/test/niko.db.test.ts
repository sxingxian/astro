import { pick, startDraw } from "@astro/app-core/draw/service";
import { setNote, setPrivate } from "@astro/app-core/journal";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, http, person, tcp } from "./helpers";

const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }) });
const origin = env.APP_URL;
type P = { cookie: string; uid: string };
const mine = (path: string, p: P | null, method = "POST") =>
  app.request(`/api/account/niko${path}`, { method, headers: { origin, "content-type": "application/json", ...(p ? { cookie: p.cookie } : {}) }, ...(method === "POST" ? { body: "{}" } : {}) }, env);
const niko = async (path: string, token: string | null, body?: unknown, method = "POST") => {
  const r = await app.request(`/api/niko${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }, env);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
  return { status: r.status, body: (await r.json()) as any };
};
const codeOf = async (p: P) => ((await (await mine("", p)).json()) as { code: string }).code;
const link = async (p: P) => (await niko("/exchange", null, { code: await codeOf(p) })).body.token as string;
const draw = async (p: P, days: number, card = days) => {
  const actor = { kind: "user" as const, userId: p.uid, timeZone: "Asia/Singapore" };
  const at = new Date(Date.now() - days * 86_400_000);
  const s = await startDraw(tcp, actor, "one", at);
  await pick(tcp, actor, s.sessionId, "single", [card], at);
  return s.sessionId;
};

beforeAll(async () => resetAndMigrate(dbUrl));
afterAll(closeAll);

describe("Superior Niko", () => {
  it("swaps a code once for a token that opens nothing else, keeps only hashes, and ends", async () => {
    const p = await person();
    expect((await mine("", null)).status).toBe(401);
    expect((await app.request("/api/account/niko", { method: "POST", headers: { cookie: p.cookie, origin: "https://evil.example" }, body: "{}" }, env)).status).toBe(403);
    const code = await codeOf(p);
    expect(code).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
    const first = await niko("/exchange", null, { code: `${code.slice(0, 4).toLowerCase()}-${code.slice(4)}` });
    expect(first.status).toBe(201);
    for (const bad of [code, "AAAAAAAA", "", "x".repeat(500)]) expect((await niko("/exchange", null, { code: bad })).status).toBe(400);
    const kept = JSON.stringify(await admin`select * from niko_link where user_id = ${p.uid}`);
    expect(kept).not.toContain(first.body.token);
    expect(((await (await mine("", p, "GET")).json()) as { linkedAt: string }).linkedAt).toBeTruthy();
    for (const path of ["/api/me", "/api/journal", "/api/account", "/api/export"]) expect((await app.request(path, { headers: { authorization: `Bearer ${first.body.token}` } }, env)).status).toBe(401);
    expect((await niko("/ask", null, { ask: "today" })).status).toBe(401);
    expect((await niko("/ask", first.body.token, { ask: "notes" })).status).toBe(400);
    expect((await niko("", first.body.token, undefined, "DELETE")).status).toBe(200);
    expect((await niko("/ask", first.body.token, { ask: "today" })).status).toBe(401);
  });

  it("refuses a code after ten minutes, and a person who is switched off", async () => {
    const p = await person();
    const code = await codeOf(p);
    await admin`update niko_link set code_expires_at = now() - interval '1 second' where user_id = ${p.uid}`;
    expect((await niko("/exchange", null, { code })).status).toBe(400);
    const token = await link(p);
    await admin`update "user" set disabled_at = now() where id = ${p.uid}`;
    expect((await niko("/ask", token, { ask: "today" })).status).toBe(401);
  });

  it("names today's card and the latest readings, never notes or private readings, and only the person's own", async () => {
    const p = await person();
    const token = await link(p);
    expect((await niko("/ask", token, { ask: "today" })).body).toEqual({ say: "You haven’t drawn a card in Astro today.", rows: [] });
    const old = await draw(p, 3);
    const hidden = await draw(p, 2);
    await draw(p, 0, 5);
    await setNote(tcp, p.uid, old, "My secret note");
    await setPrivate(tcp, p.uid, hidden, true);
    const today = (await niko("/ask", token, { ask: "today" })).body;
    expect(today.say).toMatch(/^Your card today is .+\. Its words are .+, .+ and .+\.$/);
    const recent = (await niko("/ask", token, { ask: "recent" })).body;
    expect(recent.rows).toHaveLength(2);
    expect(recent.say).toMatch(/^Your last reading was today: /);
    expect(JSON.stringify([today, recent])).not.toMatch(/secret/);
    expect((await niko("/ask", await link(await person()), { ask: "recent" })).body.rows).toEqual([]);
  });

  it("stops after 120 questions in an hour", async () => {
    const p = await person();
    const token = await link(p);
    await admin`update niko_link set asked = 120, hour = date_trunc('hour', now()) where user_id = ${p.uid}`;
    expect((await niko("/ask", token, { ask: "today" })).status).toBe(429);
  });

  it("goes with the account", async () => {
    const p = await person();
    await link(p);
    await admin`delete from "user" where id = ${p.uid}`;
    expect(await admin`select 1 from niko_link where user_id = ${p.uid}`).toHaveLength(0);
  });
});
