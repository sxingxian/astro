import { z } from "zod";
import { getDb } from "@/lib/db";
import { json, mutation } from "@/lib/http";
import { createPreview } from "@/lib/text";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const body = z.object({ kind: z.enum(["app", "meanings", "terms", "privacy", "guidelines"]), locale: z.enum(["en", "zh"]).default("en") });

/** Saves the current drafts as a 30-minute preview and returns its id for ?astro-preview=. */
export const POST = mutation(body, async ({ request, user, body }) => json(await createPreview(getDb(), user, body.kind, new Date(), (entry) => logAudit(user, request, entry), body.locale)));
