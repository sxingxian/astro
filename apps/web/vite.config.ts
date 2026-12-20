import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, transformWithOxc, type Plugin } from "vite";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * The app's wording registry carries the portal's label, place and length limit for every line; the browser needs only
 * each line's default. This ships `{ key: { default } }` instead, keeping first-load JavaScript inside its budget.
 */
const copyDefaults = (): Plugin => ({
  name: "astro-copy-defaults",
  enforce: "pre",
  async transform(code, id) {
    if (!id.replaceAll("\\", "/").endsWith("/packages/copy/src/app.ts")) return null;
    const js = (await transformWithOxc(code, id, { lang: "ts" })).code;
    const { app } = (await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`)) as { app: Record<string, { default: string }> };
    const defaults = Object.fromEntries(Object.entries(app).map(([k, v]) => [k, { default: v.default }]));
    return { code: `export const app = ${JSON.stringify(defaults)};`, map: null };
  }
});

// The pages are built ahead into static files (free-plan design). Client components are shared with the old Next.js
// app until Stage 2 removes it: "@/…" points at apps/app, and next/navigation at a small shim.
export default defineConfig({
  plugins: [copyDefaults(), react(), tailwindcss()],
  resolve: {
    alias: [
      { find: "next/navigation", replacement: at("./src/shims/navigation.ts") },
      { find: "@/lib/go", replacement: at("./src/nav.ts") },
      { find: /^@\/(.*)$/, replacement: `${at("../app/")}$1` }
    ]
  },
  build: { outDir: "dist", sourcemap: false, assetsInlineLimit: 0 },
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:8791" } }
});
