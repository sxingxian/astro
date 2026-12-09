import { defineConfig } from "vitest/config";

// The rules tests work out a few thousand lists; give a busy CI runner room.
export default defineConfig({ test: { testTimeout: 120_000 } });
