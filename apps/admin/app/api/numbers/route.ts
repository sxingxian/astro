import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { json, mutation, requireCan } from "@/lib/http";
import { copyToDraft, discardDraft, publishDraft, readPoints, saveDraft, weightsState } from "@/lib/numbers";
import { stepUp } from "@/lib/step-up";

export const dynamic = "force-dynamic";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), personal: z.unknown(), date: z.unknown() }),
  z.object({ action: z.literal("publish"), code: z.string().max(6) }),
  z.object({ action: z.literal("discard") }),
  z.object({ action: z.literal("copy"), version: z.number().int().min(0).max(100_000) })
]);

/** Owner only. Saving, discarding or copying a draft changes nothing for anyone; publishing needs a fresh code. */
export const POST = mutation(body, async ({ request, user, body: b }) => {
  requireCan(user, "numbers.edit");
  const db = getDb();
  const audit = (e: Parameters<typeof logAudit>[2]) => logAudit(user, request, e, db);
  if (b.action === "save") await saveDraft(db, user, readPoints(b), audit);
  if (b.action === "discard") await discardDraft(db, user, audit);
  if (b.action === "copy") await copyToDraft(db, user, b.version, audit);
  if (b.action === "publish") {
    await stepUp(user, b.code);
    await publishDraft(db, user, new Date(), audit);
  }
  return json(await weightsState(db, user));
});
