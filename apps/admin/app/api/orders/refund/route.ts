import { HttpError } from "@astro/server";
import { z } from "zod";
import { getMailer } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { json, mutation, requireCan } from "@/lib/http";
import { getOrder, refundOrder } from "@/lib/orders";
import { stepUp } from "@/lib/step-up";
import { emailT } from "@/lib/text";

export const dynamic = "force-dynamic";

/** Owner or admin, with a fresh code: refunds an order in full. astro-api makes the refund from its queue. */
export const POST = mutation(z.object({ id: z.uuid(), reason: z.string().trim().min(3).max(300), code: z.string().max(6) }), async ({ request, user, body }) => {
  requireCan(user, "orders.refund");
  await stepUp(user, body.code);
  const queue = getEnv().READINGS;
  if (!queue) throw new HttpError(503, "queue_not_connected");
  const db = getDb();
  await refundOrder(db, { send: async (m) => void (await queue.send(m)), sendMail: (m) => getMailer().send(m), audit: (e) => logAudit(user, request, e, db), emailT: await emailT(db) }, user, body.id, body.reason, new Date());
  return json({ order: await getOrder(db, user, body.id) });
});
