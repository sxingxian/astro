import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";

const config: NextConfig = {
  // The portal lives at astro.midnightpoetry.studio/admin; everything else on that host is the landing page.
  basePath: "/admin",
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@astro/copy", "@astro/cards", "@astro/meanings", "@astro/tokens", "@astro/db", "@astro/server", "@astro/draw", "@astro/ui"]
};

export default config;

// No remote bindings (Workers AI) for local dev and builds, so CI needs no Cloudflare sign-in. The deployed portal
// gets the real binding from wrangler.jsonc.
initOpenNextCloudflareForDev({ remoteBindings: false });
