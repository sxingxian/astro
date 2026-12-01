import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { json, mutation } from "@/lib/http";
import { setCommentShown } from "@/lib/reviews";

export const dynamic = "force-dynamic";

/** Owner, admin or moderator: removes a review's comment from view, or restores it. The stars stay. */
export const POST = mutation(z.object({ id: z.string().uuid(), shown: z.boolean() }), async ({ request, user, body }) => {
  const db = getDb();
  await setCommentShown(db, { audit: (e) => logAudit(user, request, e, db) }, user, body.id, body.shown, new Date());
  return json({ ok: true });
});
