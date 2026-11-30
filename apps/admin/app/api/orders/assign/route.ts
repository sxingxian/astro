import { z } from "zod";
import { assignReading } from "@/lib/assign";
import { getMailer } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { json, mutation } from "@/lib/http";
import { getOrder } from "@/lib/orders";
import { emailT } from "@/lib/text";

export const dynamic = "force-dynamic";

/** Owner or admin: gives a reader reading (or its follow-up) to a reader, or moves it to another. */
export const POST = mutation(z.object({ id: z.uuid(), readerId: z.string().min(1).max(64) }), async ({ request, user, body }) => {
  const db = getDb();
  await assignReading(db, { sendMail: (m) => getMailer().send(m), audit: (e) => logAudit(user, request, e, db), appUrl: getEnv().APP_URL, emailT: await emailT(db) }, user, body.id, body.readerId, new Date());
  return json({ order: await getOrder(db, user, body.id) });
});
