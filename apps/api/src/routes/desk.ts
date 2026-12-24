import { answerFollowUp, sendReply, saveDraft, setGuidanceRole } from "@astro/app-core/paid/reader/reply";
import { accept, claim, deskLists, deskRequest, pass, release } from "@astro/app-core/paid/reader/desk";
import { readerPickSealed, readerRecordOwnDeck } from "@astro/app-core/paid/reader/draw";
import { DECKS, GUIDANCE_ROLES } from "@astro/cards";
import { deskEarnings } from "@astro/app-core/paid/reader/earnings";
import { deskProfile, monthTotal, saveProfile, setLanguages, setReadsOracle, setReadsZiwei, setSwitches } from "@astro/app-core/paid/reader/profile";
import { readerStatus } from "@astro/app-core/readers";
import { deskReviews, reportReview } from "@astro/app-core/reviews";
import { schema } from "@astro/db";
import { takeRateLimit } from "@astro/server";
import { z } from "zod";
import { who, type App, type C, type Who } from "../context";
import { fail, failure, mutation } from "../mutate";
import { notifyOf, sendOf } from "./ask";
import { guidelinesDoc } from "./reader";

/** Desk calls per reader per minute. */
const PER_MINUTE = 60;
const now = (c: C) => new Date(c.get("now")());
const limited = async (c: C, uid: string) => !(await takeRateLimit(c.get("db")(), `astro-desk:${uid}`, PER_MINUTE, 60_000, now(c)));

/** A desk read: signed in, within the rate limit. Not being a reader shows as 404 (from the desk functions). */
const read = (fn: (c: C, w: Who) => Promise<Response>) => async (c: C) => {
  try {
    const w = await who(c);
    if (!w) return fail(c, 401, "signed_out");
    if (await limited(c, w.uid)) return fail(c, 429, "rate_limited");
    return await fn(c, w);
  } catch (e) {
    return failure(c, e);
  }
};

/** A desk change: same-origin, signed in, a checked body, within the rate limit. */
const change = <S extends z.ZodType>(schema: S, fn: (c: C, w: Who, body: z.infer<S>) => Promise<Response>) =>
  mutation(schema, async (c, { user, body }) => {
    if (await limited(c, user.uid)) return fail(c, 429, "rate_limited");
    return fn(c, user, body);
  });

const empty = z.object({});
const reply = z.object({ paragraphs: z.array(z.string().max(1_200)).min(1).max(7), closing: z.string().max(300) });
const id = (c: C) => c.req.param("id") ?? "";
const ok = (c: C) => c.json({ ok: true });

/** The reader's Desk: requests, drawing the cards, writing and sending, earnings, profile and switches. */
export function deskRoutes(app: App) {
  app.get(
    "/desk",
    read(async (c, w) => {
      const db = c.get("db")();
      const s = await readerStatus(db, w.uid);
      if (!s.reader) return fail(c, 404, "not_found");
      if (!s.accepted) return c.json({ accepted: false, guidelinesVersion: s.guidelinesVersion, guidelines: await guidelinesDoc(c), profile: null, switches: null, lists: null, monthTotal: [] });
      const [{ profile, switches }, total] = await Promise.all([deskProfile(db, w.uid), monthTotal(db, w.uid, now(c))]);
      const lists = profile?.approved ? await deskLists(db, w.uid, now(c)) : { offered: [], queue: [], mine: [] };
      return c.json({ accepted: true, guidelinesVersion: s.guidelinesVersion, guidelines: null, profile, switches, lists, monthTotal: total });
    })
  );

  app.get(
    "/desk/earnings",
    read(async (c, w) => {
      const db = c.get("db")();
      const s = await readerStatus(db, w.uid);
      if (!s.reader) return fail(c, 404, "not_found");
      return c.json(await deskEarnings(db, w.uid));
    })
  );

  // The reader's own reviews (Plan 5 Part 3): from 3, by month, never which reading or who wrote it.
  app.get(
    "/desk/reviews",
    read(async (c, w) => {
      const db = c.get("db")();
      if (!(await readerStatus(db, w.uid)).reader) return fail(c, 404, "not_found");
      return c.json(await deskReviews(db, w.uid));
    })
  );
  app.post(
    "/desk/reviews/:ref/report",
    change(z.object({ note: z.string().trim().min(1).max(180) }), async (c, w, body) => {
      const out = await reportReview(c.get("db")(), w.uid, c.req.param("ref") ?? "", body.note, now(c));
      return out === "ok" ? ok(c) : fail(c, out === "missing" ? 404 : 409, out === "missing" ? "not_found" : "already_reported");
    })
  );

  app.put(
    "/desk/profile",
    change(z.object({ displayName: z.string().trim().min(2).max(40), bio: z.string().trim().max(300), focus: z.array(z.enum(schema.READER_FOCUS)).max(3) }), async (c, w, body) => {
      await saveProfile(c.get("db")(), notifyOf(c, c.get("env")), w.uid, body, now(c));
      return ok(c);
    })
  );

  app.put(
    "/desk/languages",
    change(z.object({ languages: z.array(z.enum(["en", "zh"])).min(1).max(2) }), async (c, w, body) => {
      await setLanguages(c.get("db")(), w.uid, body.languages, now(c));
      return ok(c);
    })
  );

  app.put(
    "/desk/oracle",
    change(z.object({ on: z.boolean() }), async (c, w, body) => {
      await setReadsOracle(c.get("db")(), w.uid, body.on, now(c));
      return ok(c);
    })
  );

  app.put(
    "/desk/ziwei",
    change(z.object({ on: z.boolean() }), async (c, w, body) => {
      await setReadsZiwei(c.get("db")(), w.uid, body.on, now(c));
      return ok(c);
    })
  );

  app.put(
    "/desk/switches",
    change(z.object({ takingRequests: z.boolean(), checkDefault: z.boolean() }), async (c, w, body) => {
      await setSwitches(c.get("db")(), w.uid, body, now(c));
      return ok(c);
    })
  );

  app.get(
    "/desk/:id",
    read(async (c, w) => c.json(await deskRequest(c.get("db")(), w.uid, id(c), w.locale, c.get("env").ziweiKey)))
  );

  for (const [verb, act] of [["accept", accept], ["pass", pass], ["claim", claim], ["release", release]] as const)
    app.post(
      `/desk/:id/${verb}`,
      change(empty, async (c, w) => {
        await act(c.get("db")(), w.uid, id(c), now(c));
        return ok(c);
      })
    );

  app.post(
    "/desk/:id/pick",
    change(z.object({ stage: z.enum(["single", "majors", "minors"]), positions: z.array(z.number().int().min(0).max(79)).min(1).max(3), partial: z.boolean().optional() }), async (c, w, body) =>
      c.json(await readerPickSealed(c.get("db")(), w.uid, id(c), body.stage, body.positions, now(c), body.partial))
    )
  );

  app.post(
    "/desk/:id/own-deck",
    change(z.object({ deck: z.enum(DECKS).default("astro"), positions: z.array(z.object({ card: z.string().min(1).max(40), reversed: z.boolean() })).min(1).max(6) }), async (c, w, body) => {
      await readerRecordOwnDeck(c.get("db")(), w.uid, id(c), { positions: body.positions }, now(c), body.deck);
      return ok(c);
    })
  );

  // G14: the reader reads the person's guidance card as the theme or the advice (until it's sent).
  app.put(
    "/desk/:id/guidance",
    change(z.object({ role: z.enum(GUIDANCE_ROLES) }), async (c, w, body) => {
      await setGuidanceRole(c.get("db")(), w.uid, id(c), body.role, now(c));
      return ok(c);
    })
  );

  app.put(
    "/desk/:id/draft",
    change(reply, async (c, w, body) => {
      await saveDraft(c.get("db")(), w.uid, id(c), body, now(c));
      return ok(c);
    })
  );

  app.post(
    "/desk/:id/send",
    change(reply.extend({ check: z.boolean() }), async (c, w, body) => {
      const env = c.get("env");
      const status = await sendReply({ db: c.get("db")(), send: sendOf(env), notify: notifyOf(c, env) }, w.uid, id(c), { reply: { paragraphs: body.paragraphs, closing: body.closing }, check: body.check }, now(c));
      return c.json({ status });
    })
  );

  app.post(
    "/desk/:id/follow-up",
    change(z.object({ answer: z.string().max(2_000), check: z.boolean() }), async (c, w, body) => {
      const env = c.get("env");
      const status = await answerFollowUp({ db: c.get("db")(), send: sendOf(env), notify: notifyOf(c, env) }, w.uid, id(c), body.answer, body.check, now(c));
      return c.json({ status });
    })
  );
}
