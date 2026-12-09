import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export { schema };
// Neon's HTTPS client is on its own entry (`@astro/db/http`) so the Next.js apps never load its driver.
export { rowsOf, runBatch, runInOrder, type AnyDb } from "./rows";
export type Db = ReturnType<typeof createDb>;

/** A Drizzle client on postgres.js. On Workers, pass Hyperdrive's connection string. */
export function createDb(connectionString: string) {
  const client = postgres(connectionString, { max: 5, fetch_types: false, prepare: true, onnotice: () => {} });
  return drizzle(client, { schema });
}

// Query helpers from the same drizzle-orm copy as the schema, so apps never mix two copies.
export { and, asc, count, desc, eq, getTableColumns, gt, gte, inArray, isNotNull, notInArray, isNull, lt, lte, ne, not, or, sql, type SQL } from "drizzle-orm";
