// Stage 0 measurements: the browser chunk's size and the server-side chart check's CPU time.
// Run: pnpm --filter @astro/ziwei size
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { castChart } from "../src/engine.ts";
import { chartProblems } from "../src/chart.ts";

const out = await build({
  entryPoints: [new URL("../src/engine.ts", import.meta.url).pathname],
  bundle: true,
  minify: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  write: false,
  metafile: true
});
const code = out.outputFiles[0]!.contents;
const gz = gzipSync(code, { level: 9 }).length;
const inputs = Object.entries(out.metafile.inputs)
  .map(([k, v]) => [k.replace(/^.*node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?/, ""), v.bytes] as const)
  .reduce<Record<string, number>>((acc, [k, b]) => {
    const pkg = k.startsWith("@") ? k.split("/").slice(0, 2).join("/") : k.split("/")[0]!;
    acc[pkg] = (acc[pkg] ?? 0) + b;
    return acc;
  }, {});
console.log(`engine chunk: ${(code.length / 1024).toFixed(0)} KB minified, ${(gz / 1024).toFixed(0)} KB gzipped`);
console.log("largest inputs (KB):", Object.entries(inputs).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, b]) => `${k} ${(b / 1024).toFixed(0)}`).join(", "));

const chart = castChart("1992-08-16", 7, "female");
const body = JSON.stringify(chart);
for (let i = 0; i < 200; i++) chartProblems(JSON.parse(body));
const t0 = performance.now();
const N = 2000;
for (let i = 0; i < N; i++) chartProblems(JSON.parse(body));
console.log(`chart check (parse + validate, ${body.length} bytes): ${(((performance.now() - t0) / N) * 1000).toFixed(0)} µs each`);
