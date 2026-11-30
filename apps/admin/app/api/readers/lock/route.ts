import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { json, mutation } from "@/lib/http";
import { setLock } from "@/lib/reader-admin";

export const dynamic = "force-dynamic";

/** Owner: locks a reader to "always check with AI", or lets them choose. */
export const POST = mutation(z.object({ readerId: z.string().min(1).max(64), locked: z.boolean() }), async ({ request, user, body }) => {
  const db = getDb();
  await setLock(db, { audit: (e) => logAudit(user, request, e, db) }, user, body.readerId, body.locked);
  return json({ ok: true });
});
