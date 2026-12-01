import { z } from "zod";
import { deleteService } from "@/lib/ai";
import { alertOwnerDeleted } from "@/lib/ai-routes";
import { inTransaction, logAudit } from "@/lib/audit";
import { json, mutation, requireCan } from "@/lib/http";
import { stepUp } from "@/lib/step-up";

export const dynamic = "force-dynamic";

/** Deletes a service and its key (owner, fresh code). Its role spots are left empty; the owner is emailed. */
export const POST = mutation(z.object({ id: z.uuid(), code: z.string().max(6) }), async ({ request, user, body }) => {
  await stepUp(user, body.code);
  const gone = await inTransaction(async (tx) => {
    const d = await deleteService(tx, body.id);
    await logAudit(user, request, { action: "ai.service_delete", entity: "ai_service", entityId: body.id, summary: { serviceId: body.id, provider: d.provider, name: d.name, company: d.company, model: d.model, spots: d.spots.join(", ") } }, tx);
    return d;
  });
  await alertOwnerDeleted(user, gone.name);
  return json({ spots: gone.spots });
}, (user) => requireCan(user, "ai.edit"));
