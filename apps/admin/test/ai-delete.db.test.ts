import { createDb, schema } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteService, listSlots } from "@/lib/ai";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const db = createDb(url);
const ids = { a: crypto.randomUUID(), b: crypto.randomUUID(), c: crypto.randomUUID(), d: crypto.randomUUID() };

beforeAll(async () => {
  await resetAndMigrate(url);
  await db.insert(schema.aiService).values(Object.entries(ids).map(([n, id]) => ({ id, provider: "openai" as const, name: `S${n}`, company: `C${n}`, model: "m", enabled: true, lastTestOk: true })));
  const order = { writer: [ids.a, ids.b, ids.c], checker_1: [ids.b, ids.c, ids.d], checker_2: [ids.c, ids.a, ids.d] };
  await db.insert(schema.aiRoleSlot).values(Object.entries(order).flatMap(([role, list]) => list.map((serviceId, position) => ({ role: role as "writer", position, serviceId }))));
});
afterAll(async () => {
  await db.$client.end();
});

describe("deleteService", () => {
  it("deletes the service and its key, empties only its spots, and names them", async () => {
    const gone = await deleteService(db, ids.a);
    expect(gone).toMatchObject({ name: "Sa", company: "Ca", provider: "openai", spots: ["Checker 2 · Fallback 1", "Writer · Main"] });
    expect(await db.select().from(schema.aiService)).toHaveLength(3);
    // The other services keep their positions, so the page shows the emptied spots in place.
    const slots = await listSlots(db);
    expect(slots.filter((s) => s.role === "writer").map((s) => [s.position, s.serviceId])).toEqual([[1, ids.b], [2, ids.c]]);
    expect(slots.filter((s) => s.role === "checker_2").map((s) => [s.position, s.serviceId])).toEqual([[0, ids.c], [2, ids.d]]);
    expect(slots.filter((s) => s.role === "checker_1")).toHaveLength(3);
  });

  it("refuses a service that doesn't exist", async () => {
    await expect(deleteService(db, crypto.randomUUID())).rejects.toMatchObject({ status: 404 });
  });
});
