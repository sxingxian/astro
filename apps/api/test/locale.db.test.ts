import { zhApp, zhEmail } from "@astro/copy/zh";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { availableReaders } from "@astro/app-core/paid/reader/checkout";
import { admin, closeAll, dbUrl, env, execution, freshIp, http, person, tcp } from "./helpers";
import { readerWithProfile } from "./paid-fixtures";

// Plan 5 Part 4a: each person reads Astro in their own language (English or Chinese).

const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }) });
const run = execution();
const get = (path: string, cookie?: string) => app.request(path, { headers: cookie ? { cookie } : {} }, env);
const send = async (method: string, path: string, body: unknown, cookie?: string, headers: Record<string, string> = {}) => {
  const res = await app.request(path, { method, headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), ...(cookie ? { cookie } : {}), ...headers }, body: JSON.stringify(body) }, env, run.ctx);
  await run.settle();
  return res;
};
type Session = { locale: string; wording: { app: Record<string, string> }; maintenance: { title: string } };
const session = async (cookie?: string) => (await (await get("/api/session", cookie)).json()) as Session;
const localeCookie = (res: Response) => /astro-locale=([^;]*)/.exec(res.headers.getSetCookie().join("\n"))?.[1];

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  await admin`insert into text_version (kind, locale, snapshot) values ('app', 'en', '{"app.today.title":"Today, in English"}'::jsonb)`;
  await admin`insert into text_version (kind, locale, snapshot) values ('app', 'zh', '{"app.today.title":"今天，中文"}'::jsonb)`;
});
afterAll(closeAll);

describe("the session's language", () => {
  it("an account in Chinese gets Chinese wording only, and the pause notice in Chinese", async () => {
    const p = await person();
    await admin`update "user" set locale = 'zh' where id = ${p.uid}`;
    const s = await session(p.cookie);
    expect(s.locale).toBe("zh");
    expect(s.wording.app).toEqual({ "app.today.title": "今天，中文" });
    expect(s.maintenance.title).toBe(zhApp["app.maintenance.title"]);
  });

  it("an account in English gets English, whatever its browser's cookie says", async () => {
    const p = await person();
    const s = await session(`${p.cookie}; astro-locale=zh`);
    expect(s.locale).toBe("en");
    expect(s.wording.app).toEqual({ "app.today.title": "Today, in English" });
  });

  it("a guest's cookie decides; anything but zh is English", async () => {
    expect((await session("astro-locale=zh")).locale).toBe("zh");
    expect((await session("astro-locale=fr")).locale).toBe("en");
    expect((await session("astro-locale=%3Cscript%3E")).locale).toBe("en");
    expect((await session()).locale).toBe("en");
  });

  it("a guest who hasn't chosen gets the browser's language: Simplified Chinese, else English", async () => {
    const as = async (lang: string, cookie?: string) => ((await (await app.request("/api/session", { headers: { "accept-language": lang, ...(cookie ? { cookie } : {}) } }, env)).json()) as Session).locale;
    expect(await as("zh-CN,zh;q=0.9,en;q=0.8")).toBe("zh");
    expect(await as("zh-Hans-SG")).toBe("zh");
    expect(await as("zh")).toBe("zh");
    expect(await as("en-GB,zh-CN;q=0.5")).toBe("en");
    expect(await as("zh-TW")).toBe("en");
    expect(await as("zh-CN", "astro-locale=en")).toBe("en"); // a choice beats the browser
  });
});

describe("PUT /api/locale", () => {
  it("saves an account's language, re-signs its pass and remembers it in the browser", async () => {
    const p = await person();
    const res = await send("PUT", "/api/locale", { locale: "zh" }, p.cookie);
    expect(res.status).toBe(200);
    const [u] = await admin<{ locale: string }[]>`select locale from "user" where id = ${p.uid}`;
    expect(u!.locale).toBe("zh");
    expect(localeCookie(res)).toBe("zh");
    const setCookie = res.headers.getSetCookie().join("\n");
    expect(setCookie).toMatch(/astro-locale=zh;[^\n]*HttpOnly/);
    // The last pass set (the one the browser keeps) already says Chinese: no wait for the old one to expire.
    const pass = [...setCookie.matchAll(/astro\.pass=([^;]*)/g)].at(-1)?.[1];
    expect((await session(`${p.cookie}; astro.pass=${pass}`)).locale).toBe("zh");
  });

  it("a guest gets the cookie only", async () => {
    const res = await send("PUT", "/api/locale", { locale: "zh" });
    expect(res.status).toBe(200);
    expect(localeCookie(res)).toBe("zh");
  });

  it("refuses other sites and other languages", async () => {
    expect((await send("PUT", "/api/locale", { locale: "zh" }, undefined, { origin: "https://evil.example" })).status).toBe(403);
    expect((await send("PUT", "/api/locale", { locale: "fr" })).status).toBe(400);
    expect((await send("PUT", "/api/locale", null)).status).toBe(400);
  });
});

describe("sign-up and emails", () => {
  it("stores the browser's language at sign-up and sends the verification email in it", async () => {
    const email = `zh-${Date.now()}@example.com`;
    const res = await send("POST", "/api/auth/sign-up/email", { email, password: "correct horse battery staple", name: "朋友", timeZone: "Asia/Shanghai", locale: "zh", callbackURL: "/today" });
    expect(res.status).toBe(200);
    const [u] = await admin<{ locale: string }[]>`select locale from "user" where email = ${email}`;
    expect(u!.locale).toBe("zh");
    const [mail] = await admin<{ subject: string }[]>`select subject from mail_outbox where "to" = ${email} order by created_at desc limit 1`;
    expect(mail!.subject).toBe(zhEmail["email.verify.subject"]);
  });

  it("anything else at sign-up is English", async () => {
    const email = `xx-${Date.now()}@example.com`;
    await send("POST", "/api/auth/sign-up/email", { email, password: "correct horse battery staple", name: "Friend", timeZone: "UTC", locale: "klingon", callbackURL: "/today" });
    const [u] = await admin<{ locale: string }[]>`select locale from "user" where email = ${email}`;
    expect(u!.locale).toBe("en");
  });

  it("a reset email to a Chinese account is in Chinese", async () => {
    const p = await person();
    await admin`update "user" set locale = 'zh' where id = ${p.uid}`;
    const email = `${p.uid}@example.com`;
    await send("POST", "/api/auth/request-password-reset", { email, redirectTo: "/reset-password" });
    const [mail] = await admin<{ subject: string }[]>`select subject from mail_outbox where "to" = ${email} order by created_at desc limit 1`;
    expect(mail!.subject).toBe(zhEmail["email.reset.subject"]);
  });
});

describe("reader languages", () => {
  it("a reader saves the languages they read in, and Ask lists them", async () => {
    const r = await readerWithProfile(person, { name: "Mei" });
    await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
    const res = await send("PUT", "/api/desk/languages", { languages: ["zh", "en"] }, r.cookie);
    expect(res.status).toBe(200);
    const [p] = await admin<{ languages: string[] }[]>`select languages from reader_profile where user_id = ${r.uid}`;
    expect(p!.languages).toEqual(["en", "zh"]);
    const asker = await person();
    const listed = (await availableReaders(tcp, asker.uid)).find((x) => x.id === r.uid);
    expect(listed?.languages).toEqual(["en", "zh"]);
  });

  it("needs at least one known language, and a reader", async () => {
    const r = await readerWithProfile(person, { name: "Wen" });
    await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
    expect((await send("PUT", "/api/desk/languages", { languages: [] }, r.cookie)).status).toBe(400);
    expect((await send("PUT", "/api/desk/languages", { languages: ["fr"] }, r.cookie)).status).toBe(400);
    const plain = await person();
    expect((await send("PUT", "/api/desk/languages", { languages: ["zh"] }, plain.cookie)).status).toBe(404);
  });
});
