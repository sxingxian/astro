import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { json, mutation } from "@/lib/http";
import { setZiweiApproval } from "@/lib/reader-admin";

export const dynamic = "force-dynamic";

/** Owner or admin: approves a reader's "Reads Zi Wei Dou Shu", or removes the approval. */
export const POST = mutation(z.object({ readerId: z.string().min(1).max(64), approve: z.boolean() }), async ({ request, user, body }) => {
  const db = getDb();
  await setZiweiApproval(db, { audit: (e) => logAudit(user, request, e, db) }, user, body.readerId, body.approve);
  return json({ ok: true });
});
