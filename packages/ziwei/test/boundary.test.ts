import { build } from "esbuild";
import { describe, expect, it } from "vitest";

describe("package boundary", () => {
  it("keeps the engine out of the main entry, so the server can import it without casting code", async () => {
    const out = await build({ entryPoints: [new URL("../src/index.ts", import.meta.url).pathname], bundle: true, write: false, metafile: true, format: "esm", platform: "neutral" });
    const inputs = Object.keys(out.metafile.inputs);
    expect(inputs.filter((p) => /iztro|lunar-lite|lunar-typescript|i18next|dayjs/.test(p))).toEqual([]);
    // The check that runs on every saved chart stays small.
    expect(out.outputFiles[0]!.contents.length).toBeLessThan(80_000);
  });
});
