import { randomUUID } from "node:crypto";
import { createHttpDb } from "@astro/db/http";
import { neonFetchOverPostgres, resetAndMigrate } from "@astro/db/testing";
import { serializeSignedCookie } from "better-call";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const adminRoleUrl = url.replace("migrator:migrator", "astro_admin:astro_admin");

const env = {
  ADMIN_URL: "http://127.0.0.1:8793/admin",
  BETTER_AUTH_SECRET: "test-better-auth-secret-0123456789abcdef",
  PASS_SECRET: "test-pass-secret-0123456789abcdefghij",
  DATABASE_URL: adminRoleUrl
};

const root = postgres(url, { max: 1, onnotice: () => {} });
const fake = neonFetchOverPostgres(adminRoleUrl);
const http = createHttpDb(adminRoleUrl, { fetch: fake.fetch });
const app = createApp({ db: () => http });

const get = (path: string, cookie?: string, e: Record<string, unknown> = env) => app.request(`/admin/api/v2${path}`, { headers: cookie ? { cookie } : {} }, e);

/** The portal's sign-in cookie exactly as Better Auth sets it on local http (signed by better-call itself). */
async function signed(token: string, secret = env.BETTER_AUTH_SECRET) {
  const header = await serializeSignedCookie("x", token, secret);
  return header.slice(2, header.indexOf(";") > 0 ? header.indexOf(";") : undefined);
}

async function staff(opts: { role?: "owner" | "admin" | "moderator" | null; twoFactor?: boolean; surface?: string; disabled?: boolean; revoked?: boolean; expired?: boolean } = {}) {
  const uid = randomUUID();
  const token = randomUUID().replace(/-/g, "");
  await root`insert into "user" (id, email, name, email_verified, two_factor_enabled, disabled_at) values (${uid}, ${`${uid}@example.com`}, '', true, ${opts.twoFactor ?? true}, ${opts.disabled ? new Date() : null})`;
  await root`insert into session (id, token, user_id, expires_at, surface) values (${randomUUID()}, ${token}, ${uid}, ${new Date(Date.now() + (opts.expired ? -1000 : 3_600_000))}, ${opts.surface ?? "admin"})`;
  const role = opts.role === undefined ? "owner" : opts.role;
  if (role) {
    // Only one active owner at a time: retire the previous one.
    if (role === "owner") await root`update staff_role set revoked_at = now() where role = 'owner' and revoked_at is null`;
    await root`insert into staff_role (user_id, role, revoked_at) values (${uid}, ${role}, ${opts.revoked ? new Date() : null})`;
  }
  return { uid, token, cookie: `astro-admin.session_token=${await signed(token)}` };
}

const passFrom = (res: Response) => /astro-admin\.pass=([^;]*)/.exec(res.headers.get("set-cookie") ?? "")?.[1];

beforeAll(async () => {
  await resetAndMigrate(url);
  await root`insert into ai_service (name, company, model, provider, key_ciphertext, key_iv, key_last4) values ('Main writer', 'Acme', 'm-1', 'openai', ${Buffer.from("secret-ciphertext")}, ${Buffer.from("iv-iv-iv-iv")}, 'wxyz')`;
});
afterAll(async () => {
  await root.end({ timeout: 1 });
  await fake.end();
});

describe("health", () => {
  it("answers, with the security headers and no caching", async () => {
    const res = await get("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
  });

  it("refuses to run with a missing or weak setting, without saying which", async () => {
    for (const broken of [{ ...env, PASS_SECRET: "short" }, { ...env, PASS_SECRET: env.BETTER_AUTH_SECRET }, { ...env, DATABASE_URL: undefined }, { ...env, ADMIN_URL: "http://evil.example/admin" }]) {
      const res = await get("/health", undefined, broken);
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: "misconfigured" });
    }
  });
});

describe("GET /ai", () => {
  it("is for signed-in staff only", async () => {
    expect((await get("/ai")).status).toBe(401);
    expect((await get("/ai", "astro-admin.session_token=abc.bad")).status).toBe(401);
    const forged = await staff();
    expect((await get("/ai", `astro-admin.session_token=${await signed(forged.token, "another-secret-0123456789abcdefghij")}`)).status).toBe(401);
  });

  it("never accepts an app session, an expired one, a disabled person or a revoked role", async () => {
    for (const o of [{ surface: "app" }, { expired: true }, { disabled: true }, { revoked: true }, { role: null }] as const) {
      const s = await staff(o);
      const res = await get("/ai", s.cookie);
      expect(res.status, JSON.stringify(o)).toBe(401);
      expect(passFrom(res)).toBe("");
    }
  });

  it("asks for two-step first, and is the owner's only", async () => {
    expect(await (await get("/ai", (await staff({ twoFactor: false })).cookie)).json()).toEqual({ error: "two_step_required" });
    for (const role of ["admin", "moderator"] as const) {
      const res = await get("/ai", (await staff({ role })).cookie);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "forbidden" });
    }
  });

  it("gives the owner the screen's data in one database request, never a key", async () => {
    const owner = await staff();
    const before = fake.calls();
    const res = await get("/ai", owner.cookie);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { services: { name: string; keyLast4: string }[]; slots: unknown[]; readiness: { ok: boolean; companies: number }; limits: Record<string, number>; spentToday: number };
    expect(body.services).toHaveLength(1);
    expect(body.services[0]).toMatchObject({ name: "Main writer", keyLast4: "wxyz" });
    expect(JSON.stringify(body)).not.toMatch(/key_?ciphertext|key_?iv|secret-ciphertext/i);
    expect(body.slots).toEqual([]);
    expect(body.readiness.ok).toBe(false);
    expect(body.limits.ai_max_tokens).toBeGreaterThan(0);
    expect(body.spentToday).toBe(0);
    // The session check, then the screen's reads as one batch.
    expect(fake.calls() - before).toBe(2);
    expect(res.headers.get("x-astro-pass")).toBe("refresh");
  });

  it("uses the five-minute pass on the next request: one database request", async () => {
    const owner = await staff();
    const pass = passFrom(await get("/ai", owner.cookie));
    expect(pass).toBeTruthy();
    const before = fake.calls();
    const res = await get("/ai", `${owner.cookie}; astro-admin.pass=${pass}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-astro-pass")).toBe("hit");
    expect(fake.calls() - before).toBe(1);
  });

  it("sets the pass for the portal's data paths only, HttpOnly and SameSite=Strict", async () => {
    const res = await get("/ai", (await staff()).cookie);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/Path=\/admin\/api/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Max-Age=300/);
  });

  it("ignores another person's pass", async () => {
    const owner = await staff();
    const other = await staff({ role: "admin" });
    const pass = passFrom(await get("/ai", owner.cookie));
    const res = await get("/ai", `${other.cookie}; astro-admin.pass=${pass}`);
    expect(res.status).toBe(403);
    expect(res.headers.get("x-astro-pass")).toBe("refresh");
  });
});
