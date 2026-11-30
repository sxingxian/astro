import { existingGuestHash } from "@astro/app-core/draw/guest";
import { addCount } from "@astro/app-core/trust";
import { who, type App } from "../context";
import { fail, failure, sameOrigin } from "../mutate";

/** Day totals the app reports (Plan 5 Part 2). Only a day and a number are kept: never who, or from where. */
export function countRoutes(app: App) {
  app.post("/count/share", async (c) => {
    if (!sameOrigin(c)) return fail(c, 403, "forbidden");
    try {
      // A member or a guest who has drawn (guest cookie); nothing else can add to the total.
      if (!(await who(c)) && !(await existingGuestHash(c.req.raw.headers))) return fail(c, 401, "signed_out");
      await addCount(c.get("db")(), "share_image", new Date(c.get("now")()));
      return c.body(null, 204);
    } catch (e) {
      return failure(c, e);
    }
  });
}
