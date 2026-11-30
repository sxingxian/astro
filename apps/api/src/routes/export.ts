import { exportPage } from "@astro/app-core/export";
import { addCount } from "@astro/app-core/trust";
import { z } from "zod";
import { who, type App } from "../context";
import { fail, failure, mutation } from "../mutate";

const query = z.object({ part: z.enum(["account", "readings", "paid"]), cursor: z.string().max(200).optional(), private: z.literal("1").optional() });

/** "Download my data" (Plan 5 Part 2): the app fetches pages and builds the file itself; nothing is stored here. */
export function exportRoutes(app: App) {
  app.get("/export", async (c) => {
    // Read by the app's own fetch: another site starting it is told apart by Sec-Fetch-Site (browsers that send none pass).
    const site = c.req.header("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") return fail(c, 403, "forbidden");
    try {
      const w = await who(c);
      if (!w) return fail(c, 401, "signed_out");
      const q = query.safeParse(c.req.query());
      if (!q.success) return fail(c, 400, "invalid_input");
      const page = await exportPage(c.get("db")(), w.uid, q.data.part, q.data.cursor ?? null, q.data.private === "1");
      c.header("cache-control", "no-store");
      return c.json(page);
    } catch (e) {
      return failure(c, e);
    }
  });

  /** The app tells us once a download finished, for the day total (no person recorded). */
  app.post(
    "/export/done",
    mutation(z.object({}), async (c) => {
      await addCount(c.get("db")(), "data_download", new Date(c.get("now")()));
      return c.json({ ok: true });
    })
  );
}
