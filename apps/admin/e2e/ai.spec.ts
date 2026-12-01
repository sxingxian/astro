import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { msToNextStep, ownIp, signInAs } from "./helpers";
import { seedPerson } from "./seed";

const sql = postgres(process.env.DATABASE_URL_TEST ?? "", { max: 1, onnotice: () => {} });
test.afterAll(async () => sql.end());
test.beforeEach(async ({ page }) => ownIp(page));

const KEY = "sk-ant-test-THISISTHESECRET-9f3Q";

test("the owner adds a service; the key is encrypted, never shown again, and the owner is emailed", async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  const owner = await seedPerson({ email: `owner-ai-${Date.now()}@example.com`, role: "owner", twoStep: true });
  await signInAs(context, baseURL, owner.id);
  const bodies: string[] = [];
  page.on("response", async (r) => {
    if (r.url().includes("/admin/api/ai/")) bodies.push(await r.text().catch(() => ""));
  });

  await page.goto("/admin/ai");
  await expect(page.getByRole("heading", { name: "AI settings" })).toBeVisible();
  await expect(page.getByRole("status", { name: "Readiness" })).toContainText("Not ready");

  await page.getByRole("button", { name: "Add a service" }).click();
  const form = page.getByRole("dialog", { name: "Add a service" });
  await form.getByLabel("Type").selectOption("anthropic");
  // Choosing a type fills in its name and company.
  await expect(form.getByLabel("Name")).toHaveValue("Anthropic");
  await expect(form.getByLabel("Company")).toHaveValue("Anthropic");
  await form.getByLabel("Name").fill("Anthropic Claude");
  await form.getByLabel("Model").fill("claude-test");
  await form.getByLabel("Key").fill(KEY);
  await form.getByRole("button", { name: "Add and test" }).click();
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await dialog.getByLabel("6-digit code").fill(owner.totp!.generate());
  await dialog.getByRole("button", { name: "Add and test" }).click();
  await expect(form).toBeHidden();

  // Added, then tested straight away: every row has the same two actions.
  const row = page.getByRole("row", { name: /Anthropic Claude/ });
  await expect(row).toContainText("••••9f3Q");
  await expect(row).toContainText("Working");
  await expect(row.getByRole("button")).toHaveText(["Test", "Edit"]);
  await row.getByRole("button", { name: "Test Anthropic Claude" }).click();
  await expect(row).toContainText("Tested just now");

  // Edit: a new key, in the same popup, with one code.
  await row.getByRole("button", { name: "Edit Anthropic Claude" }).click();
  const edit = page.getByRole("dialog", { name: "Edit Anthropic Claude" });
  await expect(edit.getByLabel("New key")).toHaveAttribute("placeholder", "Leave empty to keep ••••9f3Q");
  await expect(edit.getByRole("switch", { name: "In use" })).toHaveAttribute("aria-checked", "true");
  await edit.getByLabel("New key").fill("sk-ant-test-SECONDSECRET-7Kx2");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await page.waitForTimeout(msToNextStep()); // each code works once
  await dialog.getByLabel("6-digit code").fill(owner.totp!.generate());
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(row).toContainText("••••7Kx2");

  await page.reload();
  const html = await page.content();
  expect(html).toContain("7Kx2");
  expect(html).not.toContain("THISISTHESECRET");
  expect(html).not.toContain("SECONDSECRET");
  expect(bodies.length).toBeGreaterThan(0);
  for (const b of bodies) expect(b).not.toMatch(/THISISTHESECRET|SECONDSECRET/);

  const [stored] = await sql<{ key_ciphertext: Buffer; key_last4: string }[]>`select key_ciphertext, key_last4 from ai_service where name = 'Anthropic Claude'`;
  expect(stored?.key_last4).toBe("7Kx2");
  expect(stored?.key_ciphertext.toString("utf8")).not.toContain("THISISTHESECRET");
  const [mail] = await sql<{ subject: string; text: string }[]>`select subject, text from mail_outbox where "to" = ${owner.email} order by created_at desc limit 1`;
  expect(mail?.subject).toBe("Astro: an AI service key was changed");
  expect(mail?.text).not.toContain("THISISTHESECRET");
  const changes = await sql<{ summary: Record<string, string> }[]>`select summary from audit_log where actor_id = ${owner.id} and action = 'ai.key_change' order by id`;
  expect(changes.map((c) => c.summary.last4)).toEqual(["9f3Q", "7Kx2"]);
});

test("a failing test shows the provider's error without the key", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-aibad-${Date.now()}@example.com`, role: "owner", twoStep: true });
  await signInAs(context, baseURL, owner.id);
  await page.goto("/admin/ai");
  await page.getByRole("button", { name: "Add a service" }).click();
  const form = page.getByRole("dialog", { name: "Add a service" });
  await form.getByLabel("Type").selectOption("openai");
  await form.getByLabel("Name").fill("Broken");
  await expect(form.getByLabel("Company")).toHaveValue("OpenAI");
  await form.getByLabel("Model").fill("bad-model");
  await form.getByLabel("Key").fill(KEY);
  await form.getByRole("button", { name: "Add and test" }).click();
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await dialog.getByLabel("6-digit code").fill(owner.totp!.generate());
  await dialog.getByRole("button", { name: "Add and test" }).click();
  const row = page.getByRole("row", { name: /Broken/ });
  // Plain words first; the service's own message under Details.
  await expect(row).toContainText("Key rejected");
  await expect(row).toContainText("Check the key, then paste it again under Edit → New key.");
  await row.getByText("Details").click();
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(row).toContainText("[redacted]");
  await expect(row).not.toContainText("THISISTHESECRET");
});

test("roles need a main service and 2 fallbacks each", async ({ page, context, baseURL }) => {
  test.setTimeout(90_000);
  const owner = await seedPerson({ email: `owner-airoles-${Date.now()}@example.com`, role: "owner", twoStep: true });
  await sql`delete from ai_service`;
  for (const [name, company] of [["Claude", "Anthropic"], ["GPT", "OpenAI"], ["Gemini", "Google"], ["Mistral", "Mistral AI"]] as const) {
    await sql`insert into ai_service (provider, name, company, model, key_last4, last_test_ok) values ('anthropic', ${name}, ${company}, 'm', 'abcd', true)`;
  }
  await signInAs(context, baseURL, owner.id);
  await page.goto("/admin/ai");
  const writer = page.getByRole("group", { name: "Writer" });
  await writer.getByLabel("Main").selectOption({ label: "Claude · Anthropic" });
  await writer.getByLabel("Fallback 1").selectOption({ label: "GPT · OpenAI" });
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await page.getByRole("button", { name: "Save roles" }).click();
  await dialog.getByLabel("6-digit code").fill(owner.totp!.generate());
  await dialog.getByRole("button", { name: "Save roles" }).click();
  await expect(page.getByRole("region", { name: "Roles" }).locator("[role=alert]")).toContainText("Writer needs a main service and at least 2 fallbacks");
  expect((await sql`select 1 from ai_role_slot`).length).toBe(0);

  const pick = async (role: string, names: string[]) => {
    const g = page.getByRole("group", { name: role });
    for (const [i, n] of names.entries()) await g.getByLabel(i === 0 ? "Main" : `Fallback ${i}`).selectOption({ label: n });
  };
  await pick("Writer", ["Claude · Anthropic", "GPT · OpenAI", "Gemini · Google"]);
  await pick("Checker 1", ["GPT · OpenAI", "Gemini · Google", "Mistral · Mistral AI"]);
  await pick("Checker 2", ["Gemini · Google", "Mistral · Mistral AI", "Claude · Anthropic"]);
  await page.waitForTimeout(msToNextStep());
  await page.getByRole("button", { name: "Save roles" }).click();
  await dialog.getByLabel("6-digit code").fill(owner.totp!.generate());
  await dialog.getByRole("button", { name: "Save roles" }).click();
  await expect(page.getByRole("status", { name: "Readiness" })).toContainText("Ready");
  expect((await sql`select 1 from ai_role_slot`).length).toBe(9);
});

test("an admin can't open AI settings or call its routes", async ({ page, context, baseURL }) => {
  const admin = await seedPerson({ email: `admin-ai-${Date.now()}@example.com`, role: "admin", twoStep: true });
  await signInAs(context, baseURL, admin.id);
  await page.goto("/admin/ai");
  await expect(page.getByRole("heading", { name: "You don't have access to this page" })).toBeVisible();
  const origin = new URL(baseURL ?? "").origin;
  for (const path of ["/admin/api/ai/service", "/admin/api/ai/key", "/admin/api/ai/roles", "/admin/api/ai/test"]) {
    expect((await page.request.post(path, { data: {}, headers: { origin } })).status(), path).toBe(403);
  }
});

test("every AI change needs a fresh code, not only keys", async ({ page, context, baseURL }) => {
  const owner = await seedPerson({ email: `owner-aistep-${Date.now()}@example.com`, role: "owner", twoStep: true });
  const [svc] = await sql<{ id: string }[]>`insert into ai_service (provider, name, company, model, base_url, key_last4, last_test_ok) values ('openai_compatible', 'Other', 'Other Co', 'm', 'https://api.example.ai/v1', 'abcd', true) returning id`;
  await signInAs(context, baseURL, owner.id);
  const origin = new URL(baseURL ?? "").origin;
  const post = (path: string, data: unknown) => page.request.post(path, { data, headers: { origin } });

  const moved = await post("/admin/api/ai/service", { id: svc!.id, provider: "openai_compatible", name: "Other", company: "Other Co", model: "m", baseUrl: "https://attacker.example/v1", enabled: true });
  expect(moved.status()).toBe(403);
  expect((await moved.json()).error).toMatch(/^step_up_/);
  expect((await sql<{ base_url: string }[]>`select base_url from ai_service where id = ${svc!.id}`)[0]?.base_url).toBe("https://api.example.ai/v1");

  expect((await post("/admin/api/ai/roles", { slots: [] })).status()).toBe(403);
  const cap = await post("/admin/api/settings", { values: { ai_daily_cap_usd: 999 } });
  expect(cap.status()).toBe(403);
  expect((await sql<{ value: number }[]>`select value from app_setting where key = 'ai_daily_cap_usd'`)[0]?.value).toBe(20);
});
