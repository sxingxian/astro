import type { AnyDb } from "@astro/db";

/** Records what the reader earned for a delivered reading. Filled in by the earnings task; a no-op until then. */
export async function recordEarning(_db: AnyDb, _readingId: string, _now: Date): Promise<void> {}
