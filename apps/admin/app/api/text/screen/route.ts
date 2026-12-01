import { getStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { fail, HttpError, json, requireCan } from "@/lib/http";
import { textScreen } from "@/lib/text";

export const dynamic = "force-dynamic";

/**
 * One tab's lines, for "Find a line" when the open tab has no match: the same read as opening that tab, fetched one
 * tab at a time by the browser (Workers Free: no request bigger than today's).
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const staff = await getStaff(request.headers);
    if (!staff?.twoFactorEnabled) return fail(401, "signed_out");
    requireCan(staff, "text.edit");
    const sp = new URL(request.url).searchParams;
    const tab = sp.get("tab");
    if (tab !== "landing" && tab !== "app" && tab !== "email") return fail(400, "invalid_input");
    const screen = await textScreen(getDb(), tab, sp.get("lang") === "zh" ? "zh" : "en");
    return json({ items: screen.items.map(({ key, group, label, default: d, draft, live, english }) => ({ key, group, label, text: draft ?? live ?? d, english })) });
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.code);
    console.error("text screen failed", e instanceof Error ? e.message : e);
    return fail(500, "server_error");
  }
}
