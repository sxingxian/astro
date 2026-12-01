import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export",
  // "/zh/" is a folder with its own index.html, so both pages have clean addresses.
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@astro/tokens", "@astro/cards", "@astro/ui", "@astro/copy"]
};

export default config;
