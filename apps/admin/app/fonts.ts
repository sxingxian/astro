import localFont from "next/font/local";

// Self-hosted from @fontsource (OFL); no runtime request to Google. Orbit look: Geist everywhere, Geist Mono for labels.
// next/font needs the options written out as literals, so the file list can't be shared.
export const ui = localFont({
  variable: "--font-ui",
  display: "swap",
  src: [
    { path: "../node_modules/@fontsource/geist/files/geist-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../node_modules/@fontsource/geist/files/geist-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "../node_modules/@fontsource/geist/files/geist-latin-600-normal.woff2", weight: "600", style: "normal" }
  ]
});

export const mono = localFont({
  variable: "--font-mono",
  display: "swap",
  src: [
    { path: "../node_modules/@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../node_modules/@fontsource/geist-mono/files/geist-mono-latin-500-normal.woff2", weight: "500", style: "normal" }
  ]
});
