import { expect, test } from "@playwright/test";
import { ownIp, signInAs } from "./helpers";
import { seedPerson } from "./seed";

// Plan 5 Part 2: totals for the owner (mockup T5).

test.beforeEach(async ({ page }) => ownIp(page));

test("the dashboard shows the Plan 5 totals, with no person in them", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-dash-${Date.now()}@example.com`, role: "owner", twoStep: true });
  await signInAs(context, baseURL, owner.id);
  for (const path of ["/admin", "/admin?range=7d"]) {
    await page.goto(path);
    const growth = page.getByRole("region", { name: "Plan 5" });
    await expect(growth.getByText("Totals only. No person is recorded and nothing comes from outside analytics.")).toBeVisible();
    for (const label of ["Coming back", "Guest draws", "Own-deck logs", "Share images", "Paid readings bought", "Data downloads", "Readings deleted"]) {
      await expect(growth.getByRole("region", { name: label }), `${path}: ${label}`).toBeVisible();
    }
  }
});
