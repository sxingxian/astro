// Photographs every card the Telegram bot can show into public/cards/<deck>/<card id>[-r].jpg, served by astro-api's
// static assets at APP_URL/cards/…. Run after a change to how cards look: `pnpm --filter @astro/web render:cards`.
// Uses the app's own CardFace and styles through Vite, so the images match the app.
import { mkdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = fileURLToPath(new URL("../public/cards/", import.meta.url));

const server = await createServer({ root, configFile: `${root}/vite.config.ts`, logLevel: "warn", server: { port: 5199, strictPort: true } });
await server.listen();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  // 3x: a 128 × 216 card becomes about 480 × 744 with its margin, sharp in Telegram on any phone.
  const page = await browser.newPage({ deviceScaleFactor: 3, viewport: { width: 1400, height: 900 } });
  await page.goto("http://127.0.0.1:5199/scripts/cards/index.html");
  await page.waitForSelector("body[data-ready='1']");
  await page.waitForSelector("[data-card]");
  const ids = await page.$$eval("[data-card]", (els) => els.map((e) => e.getAttribute("data-card")));
  await rm(out, { recursive: true, force: true });
  for (const deck of new Set(ids.map((id) => id.split("/")[0]))) await mkdir(`${out}${deck}`, { recursive: true });
  for (const id of ids) {
    await page.locator(`[data-card="${id}"]`).screenshot({ path: `${out}${id}.jpg`, type: "jpeg", quality: 86 });
  }
  console.log(`Rendered ${ids.length} cards into public/cards/`);
} finally {
  await browser.close();
  await server.close();
}
