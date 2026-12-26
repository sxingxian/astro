import { listReadings, type JournalItem } from "@astro/app-core/journal";
import { cardKeywords } from "@astro/cards";
import { MONTHS } from "@astro/copy/dates";
import { rowsOf, sql } from "@astro/db";
import { localDay } from "@astro/draw";
import { z } from "zod";
import { who, type App, type C } from "../context";
import { fail, mutation } from "../mutate";

/**
 * Superior Niko's questions, for a person who linked it themselves. Look only: today's cards and the latest readings,
 * by card name. Never notes, questions, paid readings, birth details, or readings marked private (which are left out of
 * the download and share images too). Answers are in English, as Superior Niko is.
 */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // 31: no 0/O, 1/I/L
const CODE = 8;
const HOURLY = 120;
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const enc = new TextEncoder();
const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
/** A code is short, so its hash is keyed: the table alone can't be used to guess it. */
async function codeHash(c: C, code: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(c.get("env").PASS_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(`niko-code:${code}`)));
}
function newCode() {
  let s = "";
  // 248 = 31 × 8: higher bytes are thrown away, so every letter is equally likely.
  while (s.length < CODE) for (const b of crypto.getRandomValues(new Uint8Array(CODE))) if (b < 248 && s.length < CODE) s += ALPHABET[b % 31];
  return s;
}
const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll("+", "-").replaceAll("/", "_").replace("=", "");

const SPREADS: Record<JournalItem["spread"], string> = {
  one: "Card of the day", three: "Three pairs", season: "Seasonal spread", oracle_one: "Oracle card", oracle_three: "Oracle three", oracle_own: "Your own oracle deck",
  sao: "Situation, action, outcome", mbs: "Mind, body, spirit", paths: "Two paths", celtic: "Celtic Cross"
};
const names = (r: JournalItem) => r.cardNames.map((n) => n.replace(", reversed", " (reversed)")).join(", ");
const list = (words: readonly string[]) => `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
const day = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

export function answer(readings: JournalItem[], ask: "today" | "recent", today: string): { say: string; rows: [string, string][] } {
  const all = readings.filter((r) => !r.private && !r.paid && r.cardNames.length);
  if (ask === "recent") {
    const last = all[0];
    if (!last) return { say: "There are no readings in your Astro journal yet.", rows: [] };
    return { say: `Your last reading was ${last.localDay === today ? "today" : `on ${day(last.localDay)}`}: ${names(last)}.`, rows: all.slice(0, 7).map((r) => [day(r.localDay), names(r)]) };
  }
  const now = all.filter((r) => r.localDay === today && !r.own);
  if (!now.length) return { say: "You haven’t drawn a card in Astro today.", rows: [] };
  const one = now.find((r) => r.spread === "one" || r.spread === "oracle_one");
  if (!one) return { say: `Today you drew ${names(now[0]!)}.`, rows: now.length > 1 ? now.map((r) => [SPREADS[r.spread], names(r)]) : [] };
  const words = one.spread === "one" ? ` Its words are ${list(cardKeywords(one.cards[0]!.id))}.` : "";
  return { say: `Your card today is ${names(one)}.${words}`, rows: now.length > 1 ? now.map((r) => [SPREADS[r.spread], names(r)]) : [] };
}

export function nikoRoutes(app: App) {
  // ---------- the person, from their account ----------
  app.get("/account/niko", async (c) => {
    const w = await who(c);
    if (!w) return fail(c, 401, "signed_out");
    const [row] = rowsOf<{ at: string | null }>(await c.get("db")().execute(sql`select linked_at as at from niko_link where user_id = ${w.uid} and token_hash is not null`));
    return c.json({ linkedAt: row?.at ? new Date(row.at).toISOString() : null });
  });
  app.post(
    "/account/niko",
    mutation(z.object({}), async (c, { user }) => {
      const code = newCode();
      const hash = await codeHash(c, code);
      await c.get("db")().execute(sql`insert into niko_link (user_id, code_hash, code_expires_at) values (${user.uid}, ${hash}, now() + interval '10 minutes')
        on conflict (user_id) do update set code_hash = excluded.code_hash, code_expires_at = excluded.code_expires_at`);
      return c.json({ code }, 201); // shown once; only its hash is kept
    }, { fresh: true })
  );
  app.post(
    "/account/niko/end",
    mutation(z.object({}), async (c, { user }) => {
      await c.get("db")().execute(sql`delete from niko_link where user_id = ${user.uid}`);
      return c.json({ ok: true });
    })
  );

  // ---------- Superior Niko's server, with its own token (no cookie is read here) ----------
  // Tries aren't counted: a limit for all would let anyone block everyone, and guessing one of 31^8 codes in ten minutes is hopeless.
  app.post("/niko/exchange", async (c) => {
    const parsed = z.object({ code: z.string().max(20) }).safeParse(await c.req.json().catch(() => null));
    const code = parsed.success ? parsed.data.code.toUpperCase().replace(/[\s-]/g, "") : "";
    if (!new RegExp(`^[${ALPHABET}]{${CODE}}$`).test(code)) return fail(c, 400, "wrong_code");
    const token = newToken();
    const [hash, tokenHash] = await Promise.all([codeHash(c, code), sha256(token)]);
    const rows = rowsOf(await c.get("db")().execute(sql`update niko_link set code_hash = null, code_expires_at = null, token_hash = ${tokenHash}, linked_at = now(), hour = null, asked = 0
      where code_hash = ${hash} and code_expires_at > now() returning user_id`));
    return rows.length ? c.json({ token }, 201) : fail(c, 400, "wrong_code");
  });
  /** Whose token this is, counted; null when it is nobody's or the person's account is switched off. */
  const holder = async (c: C) => {
    const token = /^Bearer ([\w-]{43})$/.exec(c.req.header("authorization") ?? "")?.[1];
    if (!token) return null;
    const [row] = rowsOf<{ uid: string; tz: string; asked: number }>(await c.get("db")().execute(sql`update niko_link l
      set asked = case when l.hour = date_trunc('hour', now()) then l.asked + 1 else 1 end, hour = date_trunc('hour', now())
      from "user" u where l.token_hash = ${await sha256(token)} and u.id = l.user_id and u.disabled_at is null returning u.id as uid, u.time_zone as tz, l.asked`));
    return row ?? null;
  };
  app.post("/niko/ask", async (c) => {
    const w = await holder(c);
    if (!w) return fail(c, 401, "ended");
    if (Number(w.asked) > HOURLY) return fail(c, 429, "too_many");
    const parsed = z.object({ ask: z.enum(["today", "recent"]) }).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return fail(c, 400, "invalid_input");
    const { items } = await listReadings(c.get("db")(), w.uid, { limit: 30 });
    return c.json(answer(items, parsed.data.ask, localDay(new Date(c.get("now")()), w.tz)));
  });
  app.delete("/niko", async (c) => {
    const w = await holder(c);
    if (!w) return fail(c, 401, "ended");
    await c.get("db")().execute(sql`delete from niko_link where user_id = ${w.uid}`);
    return c.json({ ok: true });
  });
}
