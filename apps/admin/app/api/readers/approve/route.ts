import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { json, mutation } from "@/lib/http";
import { approveProfile } from "@/lib/reader-admin";

export const dynamic = "force-dynamic";

/** Owner: approves a reader's profile change (people then see it) or sends it back. */
export const POST = mutation(z.object({ readerId: z.string().min(1).max(64), decision: z.enum(["approve", "send_back"]) }), async ({ request, user, body }) => {
  const db = getDb();
  await approveProfile(db, { audit: (e) => logAudit(user, request, e, db) }, user, body.readerId, body.decision);
  return json({ ok: true });
});
