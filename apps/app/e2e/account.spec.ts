import { expect } from "@playwright/test";
import { problems, signUpVerified, test, uniqueEmail } from "./helpers";

test("Account is a short list of settings; each opens a popup and the row shows what was saved", async ({ page }) => {
  await signUpVerified(page, uniqueEmail("acct-list"));
  await page.goto("/account");
  await expect(page.getByRole("button", { name: /^2-step sign-in/ })).toContainText("Off");
  await expect(page.getByRole("button", { name: /^Birthday/ })).toContainText("Not set");

  // A row opens its popup; saving there shows in the row once it closes.
  await page.getByRole("button", { name: /^Birthday/ }).click();
  const popup = page.getByRole("dialog", { name: "Birthday" });
  await popup.getByLabel("Month").selectOption({ label: "Mar" });
  await popup.getByLabel("Day").selectOption("09");
  await popup.getByRole("button", { name: "Save birthday" }).click();
  await expect(popup.getByRole("status")).toBeVisible();
  await popup.getByRole("button", { name: "Close" }).click();
  await expect(popup).toBeHidden();
  await expect(page.getByRole("button", { name: /^Birthday/ })).toContainText("09 Mar");

  // Check-ins switch in their row; deleting the account is a popup with its confirmation.
  await expect(page.getByRole("switch", { name: /7-day check-ins/ })).toBeVisible();
  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByRole("dialog", { name: "Delete account" }).getByLabel("Current password")).toBeVisible();
  await page.keyboard.press("Escape");

  // Links from other screens open their popup directly.
  await page.goto("/account#birthday");
  await expect(page.getByRole("dialog", { name: "Birthday" })).toBeVisible();

  for (const [w, h] of [[360, 780], [1280, 900]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    expect(await problems(page, w)).toEqual([]);
    await page.screenshot({ path: `/tmp/acct-after-${w}.png`, fullPage: true });
  }
});
