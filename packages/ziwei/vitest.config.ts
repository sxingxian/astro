import { defineConfig } from "vitest/config";

// Casting a chart takes ~25 ms; the golden and cross-check tests cast hundreds, slower on a busy CI runner.
export default defineConfig({ test: { testTimeout: 120_000 } });
