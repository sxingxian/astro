import { z } from "zod";
import { getMailer } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { markPaid } from "@/lib/earnings";
import { json, mutation, requireCan } from "@/lib/http";
import { stepUp } from "@/lib/step-up";
import { emailT } from "@/lib/text";

export const dynamic = "force-dynamic";

/** Owner, with a fresh code: marks a reader's month paid (the money moved outside Astro). */
export const POST = mutation(
  z.object({ readerId: z.string().min(1).max(64), month: z.string().regex(/^\d{4}-\d{2}-01$/), note: z.string().trim().max(200).default(""), code: z.string().max(6) }),
  async ({ request, user, body }) => {
    requireCan(user, "earnings.pay");
    await stepUp(user, body.code);
    const db = getDb();
    await markPaid(db, { sendMail: (m) => getMailer().send(m), audit: (e) => logAudit(user, request, e, db), emailT: await emailT(db) }, user, body.readerId, body.month, body.note);
    return json({ ok: true });
  }
);
