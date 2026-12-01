import { z } from "zod";
import { addService, replaceKey, updateService } from "@/lib/ai";
import { alertOwner, apiKey, serviceFields } from "@/lib/ai-routes";
import { inTransaction, logAudit } from "@/lib/audit";
import { getEnv } from "@/lib/env";
import { HttpError, json, mutation, requireCan } from "@/lib/http";
import { stepUp } from "@/lib/step-up";

export const dynamic = "force-dynamic";

/** Adds a service with its key, or edits one, with a new key if given. Both need a fresh code: an edit can point a
 * stored key at another address. */
export const POST = mutation(serviceFields.extend({ id: z.uuid().optional(), key: apiKey.optional(), code: z.string().max(6).optional() }), async ({ request, user, body }) => {
  const { id, key, code, ...input } = body;
  if (id) {
    // An edit may carry a new key too, so one code covers the whole save.
    await stepUp(user, code ?? "");
    const replaced = await inTransaction(async (tx) => {
      await updateService(tx, user.id, id, input);
      await logAudit(user, request, { action: "ai.service_update", entity: "ai_service", entityId: id, summary: { serviceId: id, provider: input.provider, name: input.name, company: input.company, model: input.model, enabled: input.enabled } }, tx);
      if (!key) return null;
      const done = await replaceKey(tx, user.id, id, key, getEnv().AI_KEY_ENCRYPTION_KEY);
      await logAudit(user, request, { action: "ai.key_change", entity: "ai_service", entityId: id, summary: { serviceId: id, provider: done.provider, last4: done.last4 } }, tx);
      return done;
    });
    if (replaced) await alertOwner(user, replaced.name, replaced.last4);
    return json({ id });
  }
  // Workers AI has no key; every other type needs one.
  if (!key && input.provider !== "workers_ai") throw new HttpError(400, "key_required");
  await stepUp(user, code ?? "");
  const added = await inTransaction(async (tx) => {
    const a = await addService(tx, user.id, input, key ?? null, getEnv().AI_KEY_ENCRYPTION_KEY);
    await logAudit(user, request, { action: "ai.service_add", entity: "ai_service", entityId: a.id, summary: { serviceId: a.id, provider: input.provider, name: input.name, company: input.company, model: input.model } }, tx);
    if (a.last4) await logAudit(user, request, { action: "ai.key_change", entity: "ai_service", entityId: a.id, summary: { serviceId: a.id, provider: input.provider, last4: a.last4 } }, tx);
    return a;
  });
  if (added.last4) await alertOwner(user, input.name, added.last4);
  return json({ id: added.id, last4: added.last4 });
}, (user) => requireCan(user, "ai.edit"));
